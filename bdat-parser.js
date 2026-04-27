/**
 * BDAT Parser — Full Round-Trip for Xenoblade Chronicles 2 (Legacy Format)
 *
 * Based on bdat-rs LEGACY.md specification:
 * - Little-endian (XC2/XCDE)
 * - 64-byte table header (XCDE/XC2) or 32-byte (Wii/3DS)
 * - XOR scramble on name table + string table
 * - String pointers are ABSOLUTE (relative to table start)
 * - Strings null-terminated, padded to even length
 * - Table size padded to multiple of 64
 *
 * Supports: parse → translate → rebuild (same format, same scrambling)
 */

class BDATParser {
  constructor() {
    /** @type {ParsedTable[]} */
    this.tables = [];
    /** file name → original ArrayBuffer */
    this.rawBuffers = new Map();
  }

  // ══════════════════════════════════════════════════
  //  PUBLIC: parse a .bdat file
  // ══════════════════════════════════════════════════

  /**
   * @param {ArrayBuffer} buffer
   * @param {string} fileName
   * @returns {ParsedTable[]}
   */
  parse(buffer, fileName) {
    this.rawBuffers.set(fileName, buffer.slice(0));
    const data = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const results = [];

    const magic = this._ascii(data, 0, 4);

    if (magic === 'BDAT') {
      // Modern multi-table: BDAT + version(u32) + count(u32) + fileSize(u32) + offsets(u32 * count)
      const version = view.getUint32(4, true);
      const tableCount = view.getUint32(8, true);
      const fileSize = view.getUint32(12, true);

      if (version === 0x3004 || tableCount > 10000) {
        // Single modern table or unrecognized — parse single
        const t = this._parseTable(data, 0);
        if (t) { t.fileName = fileName; results.push(t); }
      } else {
        const offsets = [];
        for (let i = 0; i < tableCount; i++) offsets.push(view.getUint32(16 + i * 4, true));
        const sorted = [...offsets].sort((a, b) => a - b);
        for (let i = 0; i < offsets.length; i++) {
          const off = offsets[i];
          const si = sorted.indexOf(off);
          const nextOff = si + 1 < sorted.length ? sorted[si + 1] : data.length;
          try {
            const t = this._parseTable(data, off, nextOff - off);
            if (t) { t.fileName = fileName; results.push(t); }
          } catch (e) { console.warn(`Table @${off}:`, e); }
        }
      }
    } else {
      // Legacy multi-table: tableCount(u32) + offsets(u32 * (count+1))
      // Last offset is sentinel (file size or end marker)
      const tableCount = view.getUint32(0, true);

      if (tableCount > 0 && tableCount < 50000) {
        // Read all offsets (count+1 entries, last is sentinel)
        const allOffsets = [];
        for (let t = 0; t <= tableCount; t++) {
          if (4 + t * 4 + 4 <= data.length) allOffsets.push(view.getUint32(4 + t * 4, true));
        }

        // Filter to valid BDAT offsets (deduplicated)
        const seen = new Set();
        const validOffsets = [];
        for (const off of allOffsets) {
          if (seen.has(off)) continue;
          seen.add(off);
          if (off + 4 <= data.length && data[off] === 0x42 && data[off+1] === 0x44 && data[off+2] === 0x41 && data[off+3] === 0x54) {
            validOffsets.push(off);
          }
        }

        console.log(`[BDAT] Legacy multi-table: ${tableCount} entries, ${validOffsets.length} valid tables`);

        const sorted = [...validOffsets].sort((a, b) => a - b);
        for (let i = 0; i < validOffsets.length; i++) {
          const off = validOffsets[i];
          const si = sorted.indexOf(off);
          const nextOff = si + 1 < sorted.length ? sorted[si + 1] : data.length;
          try {
            const t = this._parseTable(data, off, nextOff - off);
            if (t) { t.fileName = fileName; results.push(t); }
          } catch (e) { console.warn(`Table @${off}:`, e); }
        }
      } else {
        // Fallback: try as single table
        const t = this._parseTable(data, 0);
        if (t) { t.fileName = fileName; results.push(t); }
      }
    }

    this.tables.push(...results);
    return results;
  }

  // ══════════════════════════════════════════════════
  //  INTERNAL: parse one table
  // ══════════════════════════════════════════════════

  _parseTable(fileData, tableOffset, maxExtent) {
    const magic = this._ascii(fileData, tableOffset, 4);
    if (magic !== 'BDAT' && magic !== 'TADB') return null;

    const v = new DataView(fileData.buffer, fileData.byteOffset + tableOffset);

    // ── Header fields ──
    const flags         = fileData[tableOffset + 4];
    const isScrambled   = (flags & 0x02) !== 0;
    const nameTableOff  = v.getUint16(0x06, true);
    const rowLen        = v.getUint16(0x08, true);
    const hashTableOff  = v.getUint16(0x0A, true);
    const hashSlotCount = v.getUint16(0x0C, true);
    const rowDataOff    = v.getUint16(0x0E, true);
    const rowCount      = v.getUint16(0x10, true);
    const baseId        = v.getUint16(0x12, true);
    const scrambleKey   = v.getUint16(0x16, true);
    const strTableOff   = v.getUint32(0x18, true);
    const strTableLen   = v.getUint32(0x1C, true);

    // Detect header size: XCDE/XC2 = 64, Wii/3DS = 32
    let headerSize = nameTableOff >= 0x40 ? 64 : 32;
    let colNodeOff = 0, colNodeCount = 0;
    if (headerSize === 64) {
      colNodeOff   = v.getUint16(0x20, true);
      colNodeCount = v.getUint16(0x22, true);
    }

    // Table extent
    const parsedSize = strTableOff + strTableLen;
    const tableSize  = maxExtent ? Math.max(parsedSize, maxExtent) : parsedSize;

    // Slice: original (for untouched regions) + working copy (for unscramble)
    const originalBytes = fileData.slice(tableOffset, tableOffset + tableSize);
    const td = originalBytes.slice(); // working copy

    // ── Unscramble ──
    if (isScrambled && scrambleKey !== 0) {
      this._unscramble(td, nameTableOff, hashTableOff, scrambleKey);
      this._unscramble(td, strTableOff, strTableOff + strTableLen, scrambleKey);
    }

    const tv = new DataView(td.buffer, td.byteOffset);

    // ── Table name ──
    const tableName = this._readStr(td, nameTableOff);

    // ── Column nodes ──
    const nodes = [];
    if (colNodeCount > 0 && colNodeOff > 0) {
      for (let i = 0; i < colNodeCount; i++) {
        const nb = colNodeOff + i * 6;
        if (nb + 6 > td.length) break;
        nodes.push({
          infoOff: tv.getUint16(nb, true),
          linkOff: tv.getUint16(nb + 2, true),
          nameOff: tv.getUint16(nb + 4, true),
          name:    this._readStr(td, tv.getUint16(nb + 4, true))
        });
      }
    }

    // ── Column info (variable-length entries between header end and name table) ──
    const columns = [];
    let pos = headerSize, ci = 0;
    while (pos < nameTableOff && pos + 4 <= td.length) {
      const cellType = td[pos];
      let name = `col_${ci}`;
      for (const n of nodes) { if (n.infoOff === pos) { name = n.name; break; } }

      if (cellType === 1) {
        columns.push({ cellType, valueType: td[pos+1], rowOffset: tv.getUint16(pos+2, true), name, idx: ci });
        pos += 4;
      } else if (cellType === 2) {
        columns.push({ cellType, valueType: td[pos+1], rowOffset: tv.getUint16(pos+2, true), listCount: tv.getUint16(pos+4, true), name, idx: ci });
        pos += 6;
      } else if (cellType === 3) {
        columns.push({ cellType, shift: td[pos+1], mask: tv.getUint32(pos+2, true), parentNode: tv.getUint16(pos+6, true), name, idx: ci });
        pos += 8;
      } else { break; }
      ci++;
    }

    // ── Rows ──
    const rows = [];
    for (let r = 0; r < rowCount; r++) {
      const rb = rowDataOff + r * rowLen;
      const row = { id: baseId + r, values: {} };
      for (const col of columns) {
        if (col.cellType === 3) continue;
        const off = rb + col.rowOffset;
        if (col.cellType === 2) {
          const arr = [];
          const sz = this._typeSize(col.valueType);
          for (let j = 0; j < col.listCount; j++) arr.push(this._readVal(tv, td, off + j * sz, col.valueType));
          row.values[col.name] = arr;
        } else {
          row.values[col.name] = this._readVal(tv, td, off, col.valueType);
        }
      }
      rows.push(row);
    }

    return {
      name: tableName || `Table_${tableOffset}`,
      flags, rowCount, baseId, columns, rows, fileName: '',
      _raw: {
        tableOffset, headerSize,
        nameTableOff, rowLen,
        hashTableOff, hashSlotCount,
        rowDataOff, rowCount, baseId,
        strTableOff, strTableLen,
        colNodeOff, colNodeCount,
        scrambleKey, isScrambled,
        tableSize,
        originalBytes, // on-disk bytes (scrambled)
        tableData: td  // unscrambled working copy
      }
    };
  }

  // ══════════════════════════════════════════════════
  //  REBUILD — create new BDAT binary with translations
  // ══════════════════════════════════════════════════

  /**
   * @param {string} fileName
   * @param {Object} translations  { "tableName:rowIndex:colName": "translated text" }
   * @returns {Uint8Array|null}
   */
  rebuildFile(fileName, translations) {
    const tables = this.tables.filter(t => t.fileName === fileName);
    if (!tables.length) return null;

    const rebuilt = tables.map(t => this._rebuildTable(t, translations));

    if (rebuilt.length === 1) return rebuilt[0];

    // Multi-table file: count(u32) + offsets(u32 * (count+1))
    // Last offset is sentinel = total file size
    const headerSize = 4 + (tables.length + 1) * 4;
    // Align first table to a reasonable boundary
    const firstTableOff = Math.ceil(headerSize / 64) * 64;
    let currentOff = firstTableOff;
    const offsets = [];
    for (const b of rebuilt) { offsets.push(currentOff); currentOff += b.length; }
    const totalSize = currentOff;

    const out = new Uint8Array(totalSize);
    const ov = new DataView(out.buffer);
    ov.setUint32(0, tables.length, true);
    // Write offsets (count entries) + sentinel
    for (let i = 0; i < tables.length; i++) ov.setUint32(4 + i * 4, offsets[i], true);
    ov.setUint32(4 + tables.length * 4, totalSize, true); // sentinel
    for (let i = 0; i < rebuilt.length; i++) out.set(rebuilt[i], offsets[i]);

    return out;
  }

  _rebuildTable(table, translations) {
    const raw = table._raw;
    const src = raw.tableData; // unscrambled

    const enc = new TextEncoder();

    // ── 1. Build new string table ──
    const stringMap = new Map(); // text → offset within string table
    let strBuf = [0]; // byte 0 = null (empty-string sentinel)

    const addStr = (text) => {
      if (!text) return 0;
      if (stringMap.has(text)) return stringMap.get(text);
      const encoded = enc.encode(text);
      // Align start to even
      if (strBuf.length % 2 !== 0) strBuf.push(0);
      const off = strBuf.length;
      stringMap.set(text, off);
      for (const b of encoded) strBuf.push(b);
      strBuf.push(0); // null terminator
      // Pad to even
      if (strBuf.length % 2 !== 0) strBuf.push(0);
      return off;
    };

    // Collect all strings: name table strings + row data strings
    // First re-add table name and column names from name table
    addStr(table.name);
    for (const col of table.columns) { if (col.name) addStr(col.name); }

    // Process row string columns
    const ptrUpdates = []; // { cellOffset, newAbsPtr }
    const strCols = table.columns.filter(c => c.valueType === 7 && c.cellType !== 3);

    for (let r = 0; r < table.rowCount; r++) {
      const row = table.rows[r];
      for (const col of strCols) {
        const key = `${table.name}:${r}:${col.name}`;
        const text = translations[key] || row.values[col.name] || '';
        const strRelOff = addStr(text);
        // String pointer = strTableOff + relative offset (ABSOLUTE from table start)
        ptrUpdates.push({
          cellOffset: raw.rowDataOff + r * raw.rowLen + col.rowOffset,
          newAbsPtr: raw.strTableOff + strRelOff
        });
      }
    }

    // ── 2. Determine new table size ──
    const newStrLen = strBuf.length;
    const rawSize = raw.strTableOff + newStrLen;
    const newTableSize = Math.ceil(rawSize / 64) * 64;
    const newStrFieldVal = newTableSize - raw.strTableOff; // strTableLen + padding

    // ── 3. Assemble ──
    const out = new Uint8Array(newTableSize);
    const ov = new DataView(out.buffer);

    // Copy everything before string table from unscrambled source
    out.set(src.subarray(0, Math.min(raw.strTableOff, src.length)), 0);

    // Write new string table
    for (let i = 0; i < strBuf.length && raw.strTableOff + i < out.length; i++) {
      out[raw.strTableOff + i] = strBuf[i];
    }

    // ── 4. Update string pointers in row data ──
    for (const u of ptrUpdates) {
      if (u.cellOffset + 4 <= out.length) {
        ov.setUint32(u.cellOffset, u.newAbsPtr, true);
      }
    }

    // ── 5. Update header: string table length field ──
    ov.setUint32(0x18, raw.strTableOff, true);
    ov.setUint32(0x1C, newStrFieldVal, true);

    // ── 6. Re-scramble if originally scrambled ──
    if (raw.isScrambled && raw.scrambleKey !== 0) {
      this._scramble(out, raw.nameTableOff, raw.hashTableOff, raw.scrambleKey);
      this._scramble(out, raw.strTableOff, raw.strTableOff + newStrLen, raw.scrambleKey);
    }

    return out;
  }

  // ══════════════════════════════════════════════════
  //  TEXT EXTRACTION
  // ══════════════════════════════════════════════════

  getStringColumns(table) {
    return table.columns.filter(c => c.valueType === 7 && c.cellType !== 3);
  }

  extractTextEntries(tables) {
    const entries = [];
    for (const t of tables) {
      for (const col of this.getStringColumns(t)) {
        for (let r = 0; r < t.rows.length; r++) {
          const v = t.rows[r].values[col.name];
          if (v && typeof v === 'string' && v.trim()) {
            entries.push({
              table: t.name, rowId: t.rows[r].id, rowIndex: r,
              column: col.name, original: v,
              translation: '', status: 'untranslated', notes: ''
            });
          }
        }
      }
    }
    return entries;
  }

  // ══════════════════════════════════════════════════
  //  VERIFY
  // ══════════════════════════════════════════════════

  verifyRebuild(originalTable, rebuiltBuffer, translations) {
    try {
      const vp = new BDATParser();
      const ts = vp.parse(rebuiltBuffer, '__verify__');
      const rt = ts.find(t => t.name === originalTable.name);
      if (!rt) return { ok: false, error: 'Table not found' };

      let mismatches = 0;
      for (const col of this.getStringColumns(originalTable)) {
        for (let r = 0; r < originalTable.rows.length; r++) {
          const key = `${originalTable.name}:${r}:${col.name}`;
          const expected = translations[key] || originalTable.rows[r].values[col.name] || '';
          const actual = rt.rows[r] ? (rt.rows[r].values[col.name] || '') : '';
          if (expected !== actual) mismatches++;
        }
      }
      return { ok: mismatches === 0, mismatches };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  // ══════════════════════════════════════════════════
  //  LOW-LEVEL HELPERS
  // ══════════════════════════════════════════════════

  _readVal(view, buf, off, vt) {
    if (off < 0 || off + this._typeSize(vt) > buf.length) return null;
    switch (vt) {
      case 1: return view.getUint8(off);
      case 2: return view.getUint16(off, true);
      case 3: return view.getUint32(off, true);
      case 4: return view.getInt8(off);
      case 5: return view.getInt16(off, true);
      case 6: return view.getInt32(off, true);
      case 7: {
        const ptr = view.getUint32(off, true);
        return ptr === 0 ? '' : this._readStr(buf, ptr);
      }
      case 8: return view.getFloat32(off, true);
      default: return view.getUint8(off);
    }
  }

  _typeSize(vt) {
    if (vt === 1 || vt === 4) return 1;
    if (vt === 2 || vt === 5) return 2;
    return 4;
  }

  _readStr(buf, off) {
    if (off < 0 || off >= buf.length) return '';
    let end = off;
    while (end < buf.length && buf[end] !== 0) end++;
    return new TextDecoder('utf-8').decode(buf.subarray(off, end));
  }

  _ascii(buf, off, len) {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(buf[off + i]);
    return s;
  }

  /**
   * Unscramble (decrypt) — matches bdat-rs reference
   * Keys update with ORIGINAL (encrypted) bytes
   */
  _unscramble(buf, start, end, key) {
    let k1 = ((key >> 8) & 0xFF) ^ 0xFF;
    let k2 = (key & 0xFF) ^ 0xFF;
    for (let p = start; p + 1 < end && p + 1 < buf.length; p += 2) {
      const a = buf[p], b = buf[p + 1];
      buf[p]   ^= k1;
      buf[p+1] ^= k2;
      k1 = (k1 + a) & 0xFF;
      k2 = (k2 + b) & 0xFF;
    }
  }

  /**
   * Scramble (encrypt) — inverse of unscramble
   * XOR first, then update keys with ENCRYPTED bytes
   */
  _scramble(buf, start, end, key) {
    let k1 = ((key >> 8) & 0xFF) ^ 0xFF;
    let k2 = (key & 0xFF) ^ 0xFF;
    for (let p = start; p + 1 < end && p + 1 < buf.length; p += 2) {
      buf[p]   ^= k1;
      buf[p+1] ^= k2;
      k1 = (k1 + buf[p])   & 0xFF;
      k2 = (k2 + buf[p+1]) & 0xFF;
    }
  }
}

window.BDATParser = BDATParser;
