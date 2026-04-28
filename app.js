/**
 * XC2 Arabic Tool — Main Application Controller
 */

// ══════════════════════════════════════════
//  GLOBALS
// ══════════════════════════════════════════

const parser = new BDATParser();
const translator = new TranslatorEngine();
let allEntries = [];
let filteredEntries = [];
let currentPage = 0;
let pageSize = 20;
let currentTable = null;
let activeTab = 'editor';
let isDarkTheme = true;
let isTranslating = false;

// ══════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
  // Load settings
  loadSettingsUI();
  try {
    const saved = localStorage.getItem('xc2_settings');
    if (saved) {
      const s = JSON.parse(saved);
      if (s.theme === 'light') toggleTheme();
    }
  } catch {}

  // Drag & drop
  const body = document.body;
  let dragCount = 0;
  body.addEventListener('dragenter', e => { e.preventDefault(); dragCount++; document.getElementById('dragOverlay').classList.add('visible'); });
  body.addEventListener('dragleave', e => { e.preventDefault(); dragCount--; if (dragCount <= 0) { dragCount = 0; document.getElementById('dragOverlay').classList.remove('visible'); } });
  body.addEventListener('dragover', e => e.preventDefault());
  body.addEventListener('drop', e => {
    e.preventDefault();
    dragCount = 0;
    document.getElementById('dragOverlay').classList.remove('visible');
    if (e.dataTransfer.files.length) handleFilesDrop(e.dataTransfer.files);
  });

  // Settings listeners
  document.getElementById('aiDelay').addEventListener('change', e => { translator.aiDelay = parseInt(e.target.value) || 600; saveSettings(); });
  document.getElementById('pageSize').addEventListener('change', e => { pageSize = parseInt(e.target.value) || 50; saveSettings(); renderEntries(); });

  renderGlossary();
  updateMemoryCount();
});

// ══════════════════════════════════════════
//  VIEW MANAGEMENT
// ══════════════════════════════════════════

let previousView = 'home';
function showView(name) {
  const current = document.querySelector('.view.active');
  if (current) {
    const curId = current.id.replace('View', '');
    if (curId !== name && curId !== 'settings') previousView = curId;
  }
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById(name + 'View');
  if (el) el.classList.add('active');
}

function goBackFromSettings() {
  showView(previousView || 'editor');
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.mtab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));

  // Mobile panels
  const sidePanel = document.getElementById('sidePanel');
  const toolsOverlay = document.getElementById('toolsOverlay');

  sidePanel.classList.toggle('mobile-visible', tab === 'tables' || tab === 'stats');
  toolsOverlay.classList.toggle('open', tab === 'tools');

  if (tab === 'editor') {
    sidePanel.classList.remove('mobile-visible');
    toolsOverlay.classList.remove('open');
  }
}

function toggleTheme() {
  isDarkTheme = !isDarkTheme;
  document.documentElement.setAttribute('data-theme', isDarkTheme ? '' : 'light');
  saveSettings();
}

// ══════════════════════════════════════════
//  FILE HANDLING
// ══════════════════════════════════════════

async function handleFiles(event) {
  const files = event.target.files;
  if (!files || !files.length) return;
  await processFiles(files);
}

async function handleFilesDrop(files) {
  await processFiles(files);
}

async function processFiles(files) {
  showView('editor');
  const overlay = document.getElementById('loadingOverlay');
  const loadText = document.getElementById('loadingText');
  const loadSub = document.getElementById('loadingSub');
  overlay.classList.add('visible');
  loadText.textContent = 'جاري تحليل الملفات...';
  loadSub.textContent = '';

  // Yield to let UI update
  await new Promise(r => setTimeout(r, 50));

  let totalTables = 0;
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith('.bdat')) continue;
    try {
      loadSub.textContent = file.name + ` (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
      await new Promise(r => setTimeout(r, 10));
      const buf = await file.arrayBuffer();
      const tables = parser.parse(buf, file.name);
      totalTables += tables.length;
      loadText.textContent = `تم تحليل ${totalTables} جدول...`;
    } catch (e) {
      console.error(`Error parsing ${file.name}:`, e);
      toast(`خطأ في تحليل ${file.name}: ${e.message}`, 'error');
    }
  }

  if (totalTables > 0) {
    loadText.textContent = 'جاري استخراج النصوص...';
    loadSub.textContent = '';
    await new Promise(r => setTimeout(r, 10));

    allEntries = parser.extractTextEntries(parser.tables);
    // Restore translations
    for (const e of allEntries) {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      if (translator.translations[key]) {
        e.translation = translator.translations[key];
        e.status = translator.statuses[key] || 'translated';
      }
    }
    buildTableList();
    updateStats();
    updateProgress();
    toast(`تم تحليل ${totalTables} جدول — ${allEntries.length} نص`, 'success');
  } else {
    toast('لم يتم العثور على جداول BDAT صالحة', 'error');
  }

  overlay.classList.remove('visible');
}

// ══════════════════════════════════════════
//  SAMPLE DATA
// ══════════════════════════════════════════

function loadSampleData() {
  showView('editor');

  // Generate sample data that mimics XC2 BDAT structure
  const sampleTables = [
    { name: 'BTL_Arts_Dr', columns: ['name', 'caption'], rows: [
      { name: 'Rolling Smash', caption: 'Deals damage to a single enemy.' },
      { name: 'Anchor Shot', caption: 'Pulls the enemy towards the user and grants Topple.' },
      { name: 'Double Spinning Edge', caption: 'Deals continuous damage to the enemy.' },
      { name: 'Sword Bash', caption: 'Deals damage and causes Blowdown on Toppled enemy.' },
      { name: 'Back Slash', caption: 'Deals increased damage from behind.' },
    ]},
    { name: 'BTL_Arts_Bl', columns: ['name', 'caption'], rows: [
      { name: 'Flame Nova', caption: 'Deals Fire damage to enemies in a wide area.' },
      { name: 'Prominence Revolt', caption: 'Deals massive Fire damage to a single enemy.' },
      { name: 'Blazing End', caption: 'Continuous Fire damage with a fiery explosion.' },
      { name: 'Ray of Punishment', caption: 'Deals Light damage to all enemies ahead.' },
      { name: 'Photon Edge', caption: 'Lightning-fast Light attack on nearby enemies.' },
    ]},
    { name: 'FLD_maplist', columns: ['name', 'menuMapName'], rows: [
      { name: 'Argentum Trade Guild', menuMapName: 'Argentum' },
      { name: 'Gormott Province', menuMapName: 'Gormott' },
      { name: 'Kingdom of Uraya', menuMapName: 'Uraya' },
      { name: 'Empire of Mor Ardain', menuMapName: 'Mor Ardain' },
      { name: 'Kingdom of Tantal', menuMapName: 'Tantal' },
      { name: 'Leftherian Archipelago', menuMapName: 'Leftheria' },
      { name: 'Indoline Praetorium', menuMapName: 'Indol' },
      { name: 'World Tree', menuMapName: 'World Tree' },
    ]},
    { name: 'CHR_Bl', columns: ['name', 'kpiName'], rows: [
      { name: 'Pyra', kpiName: 'The Aegis (Fire)' },
      { name: 'Mythra', kpiName: 'The Aegis (Light)' },
      { name: 'Dromarch', kpiName: "Nia's Blade" },
      { name: 'Poppi α', kpiName: "Tora's Artificial Blade" },
      { name: 'Brighid', kpiName: "Mòrag's Blade, Jewel of Mor Ardain" },
      { name: 'Pandoria', kpiName: "Zeke's Blade, the Thunderbolt" },
      { name: 'Roc', kpiName: "Wind-element Blade" },
      { name: 'Wulfric', kpiName: "Earth-element Blade" },
    ]},
    { name: 'MNU_msg_main', columns: ['name'], rows: [
      { name: 'Save' }, { name: 'Load' }, { name: 'System' },
      { name: 'Party' }, { name: 'Items' }, { name: 'Quests' },
      { name: 'Skip Travel' }, { name: 'Options' },
    ]},
    { name: 'QST_task', columns: ['name', 'summary'], rows: [
      { name: "Bana's Betrayal", summary: "Discover Bana's secret dealings with Torna." },
      { name: 'Monster Hunt', summary: 'Defeat the specified monster terrorizing the area.' },
      { name: 'Salvage Run', summary: 'Salvage items from the Cloud Sea for a client.' },
      { name: 'Blade Resonance Test', summary: 'Test your bond with your Blades in combat.' },
    ]},
  ];

  allEntries = [];
  for (const t of sampleTables) {
    const table = {
      name: t.name, flags: 0, rowCount: t.rows.length, baseId: 1,
      columns: t.columns.map((c, i) => ({ cellType: 1, valueType: 7, rowOffset: i * 4, name: c, idx: i })),
      rows: t.rows.map((r, i) => ({ id: i + 1, values: r })),
      fileName: 'sample.bdat',
      _raw: { tableOffset: 0, headerSize: 64, nameTableOff: 64, rowLen: t.columns.length * 4,
              hashTableOff: 128, hashSlotCount: 61, rowDataOff: 192,
              rowCount: t.rows.length, baseId: 1,
              strTableOff: 256, strTableLen: 512,
              colNodeOff: 0, colNodeCount: 0, scrambleKey: 0, isScrambled: false,
              tableSize: 1024, originalBytes: new Uint8Array(1024), tableData: new Uint8Array(1024) }
    };
    parser.tables.push(table);
    for (const col of t.columns) {
      for (let r = 0; r < t.rows.length; r++) {
        const v = t.rows[r][col];
        if (v) {
          allEntries.push({
            table: t.name, rowId: r + 1, rowIndex: r,
            column: col, original: v,
            translation: translator.getTranslation(t.name, r, col),
            status: translator.getStatus(t.name, r, col), notes: ''
          });
        }
      }
    }
  }

  buildTableList();
  updateStats();
  toast('تم تحميل بيانات تجريبية — 6 جداول', 'success');
}

// ══════════════════════════════════════════
//  TABLE LIST
// ══════════════════════════════════════════

function buildTableList() {
  const names = [...new Set(allEntries.map(e => e.table))];
  const list = document.getElementById('tableList');
  list.innerHTML = '';

  // Group tables by prefix
  const groups = {};
  const groupLabels = {
    '01': 'الفصل 1', '02': 'الفصل 2', '03': 'الفصل 3', '04': 'الفصل 4',
    '05': 'الفصل 5', '06': 'الفصل 6', '07': 'الفصل 7', '08': 'الفصل 8',
    '09': 'الفصل 9', '10': 'الفصل 10', '11': 'الفصل 11', '12': 'الفصل 12',
    '13': 'الفصل 13', '14': 'الفصل 14', '15': 'الفصل 15', '16': 'الفصل 16',
    '17': 'الفصل 17', '19': 'الفصل 19', '20': 'الفصل 20', '21': 'الفصل 21',
    '23': 'الفصل 23', '24': 'الفصل 24', '25': 'الفصل 25', '26': 'الفصل 26',
    '50': 'إضافي',
    'add': 'محادثات إضافية',
    'qst': 'مهمات جانبية',
    'vs': 'مشاهد صوتية'
  };

  for (const name of names) {
    let prefix = '';
    if (name.startsWith('add')) prefix = 'add';
    else if (name.startsWith('qst')) prefix = 'qst';
    else if (name.startsWith('vs')) prefix = 'vs';
    else {
      const m = name.match(/^(\d{2})/);
      prefix = m ? m[1] : 'other';
    }
    if (!groups[prefix]) groups[prefix] = [];
    groups[prefix].push(name);
  }

  // Render grouped tables
  const sortedPrefixes = Object.keys(groups).sort((a, b) => {
    const order = ['01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','19','20','21','23','24','25','26','50','add','qst','vs','other'];
    return order.indexOf(a) - order.indexOf(b);
  });

  for (const prefix of sortedPrefixes) {
    const tableNames = groups[prefix];
    const groupCount = tableNames.reduce((sum, n) => sum + allEntries.filter(e => e.table === n).length, 0);
    const label = groupLabels[prefix] || prefix;

    // Group header (collapsible)
    const groupEl = document.createElement('div');
    groupEl.className = 'table-group';
    groupEl.innerHTML = `
      <div class="table-group-header" onclick="toggleTableGroup(this)">
        <span class="group-arrow">▶</span>
        <span class="group-label">${label}</span>
        <span class="group-info">${tableNames.length} جدول · ${groupCount} نص</span>
      </div>
      <div class="table-group-items" style="display:none"></div>
    `;
    const itemsContainer = groupEl.querySelector('.table-group-items');

    for (const name of tableNames) {
      const count = allEntries.filter(e => e.table === name).length;
      const el = document.createElement('div');
      el.className = 'table-item' + (currentTable === name ? ' active' : '');
      el.innerHTML = `<span class="table-name-text">${name}</span><span class="table-count">${count}</span>`;
      el.onclick = (ev) => { ev.stopPropagation(); selectTable(name); };
      itemsContainer.appendChild(el);
    }

    // Auto-expand group containing current table
    if (currentTable && tableNames.includes(currentTable)) {
      itemsContainer.style.display = '';
      groupEl.querySelector('.group-arrow').textContent = '▼';
    }

    list.appendChild(groupEl);
  }

  document.getElementById('tableCountBadge').textContent = names.length;

  // Auto-select first table if none selected
  if (!currentTable && names.length > 0) selectTable(names[0]);
}

function toggleTableGroup(header) {
  const items = header.nextElementSibling;
  const arrow = header.querySelector('.group-arrow');
  if (items.style.display === 'none') {
    items.style.display = '';
    arrow.textContent = '▼';
  } else {
    items.style.display = 'none';
    arrow.textContent = '▶';
  }
}

function filterTableList() {
  const q = document.getElementById('tableSearch').value.toLowerCase();
  document.querySelectorAll('.table-group').forEach(group => {
    const items = group.querySelectorAll('.table-item');
    let anyVisible = false;
    items.forEach(el => {
      const match = el.textContent.toLowerCase().includes(q);
      el.style.display = match ? '' : 'none';
      if (match) anyVisible = true;
    });
    group.style.display = anyVisible ? '' : 'none';
    // Auto-expand groups when searching
    if (q && anyVisible) {
      group.querySelector('.table-group-items').style.display = '';
      group.querySelector('.group-arrow').textContent = '▼';
    }
  });
}

function selectTable(name) {
  currentTable = name;
  currentPage = 0;
  document.getElementById('currentTableName').textContent = name;

  // Update active state
  document.querySelectorAll('.table-item').forEach(el => {
    const nameEl = el.querySelector('.table-name-text');
    el.classList.toggle('active', nameEl && nameEl.textContent === name);
  });

  // Update column filter
  const entries = allEntries.filter(e => e.table === name);
  const cols = [...new Set(entries.map(e => e.column))];
  const colSelect = document.getElementById('columnFilter');
  colSelect.innerHTML = '<option value="all">كل الأعمدة</option>';
  for (const c of cols) {
    colSelect.innerHTML += `<option value="${c}">${c}</option>`;
  }

  applyFilters();

  // Mobile: switch to editor tab
  if (window.innerWidth <= 768) switchTab('editor');
}

// ══════════════════════════════════════════
//  FILTERS & RENDERING
// ══════════════════════════════════════════

function applyFilters() {
  const status = document.getElementById('statusFilter').value;
  const column = document.getElementById('columnFilter').value;
  const searchText = (document.getElementById('textSearch')?.value || '').trim().toLowerCase();

  filteredEntries = allEntries.filter(e => {
    if (currentTable && e.table !== currentTable) return false;
    if (column !== 'all' && e.column !== column) return false;
    const key = `${e.table}:${e.rowIndex}:${e.column}`;
    const s = translator.statuses[key] || 'untranslated';
    const tr = translator.translations[key] || '';

    if (status === 'has-tags' && !(/\[\w+:/.test(e.original))) return false;
    else if (status === 'has-newlines' && !e.original.includes('\n')) return false;
    else if (status !== 'all' && status !== 'has-tags' && status !== 'has-newlines' && s !== status) return false;

    if (searchText) {
      const orig = (e.original || '').toLowerCase();
      const trans = tr.toLowerCase();
      if (!orig.includes(searchText) && !trans.includes(searchText) && !e.table.toLowerCase().includes(searchText)) return false;
    }
    return true;
  });

  currentPage = 0;
  renderEntries();
}

function renderEntries() {
  const container = document.getElementById('editorEntries');
  let empty = document.getElementById('emptyState');

  if (filteredEntries.length === 0) {
    if (!empty) {
      empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.id = 'emptyState';
      empty.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><p>اختر جدولاً من القائمة أو حمّل ملفات BDAT</p>';
    }
    container.innerHTML = '';
    container.appendChild(empty);
    empty.style.display = '';
    document.getElementById('entryCount').textContent = '';
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  if (empty) empty.style.display = 'none';
  const start = currentPage * pageSize;
  const end = Math.min(start + pageSize, filteredEntries.length);
  const page = filteredEntries.slice(start, end);

  document.getElementById('entryCount').textContent = `${start+1}-${end} / ${filteredEntries.length}`;

  let html = '';
  for (let i = 0; i < page.length; i++) {
    const e = page[i];
    const key = `${e.table}:${e.rowIndex}:${e.column}`;
    const tr = translator.translations[key] || '';
    const st = translator.statuses[key] || 'untranslated';
    const origBytes = new TextEncoder().encode(e.original).length;
    const trBytes = tr ? new TextEncoder().encode(tr).length : 0;
    const byteRatio = origBytes > 0 ? (trBytes / origBytes) : 0;
    const byteClass = trBytes === 0 ? '' : byteRatio > 3 ? ' byte-over' : byteRatio > 2 ? ' byte-warn' : ' byte-ok';
    const highlighted = highlightTags(escapeHtml(e.original));
    const lineCount = e.original.split('\n').length;

    html += `
      <div class="entry-card status-${st}" data-key="${key}" data-idx="${start + i}">
        <div class="entry-header">
          <div class="entry-badges">
            <span class="badge-table">${e.table}</span>
            <span class="badge-col">${e.column}</span>
            <span class="badge-row">صف ${e.rowId}</span>
            ${lineCount > 1 ? `<span class="badge-lines">↵ ${lineCount} أسطر</span>` : ''}
          </div>
          <div class="entry-indicators">
            <span class="status-indicator ${st}" title="${statusLabel(st)}"></span>
          </div>
        </div>
        <div class="entry-body">
          <div class="entry-original-section">
            <div class="section-label">النص الأصلي <span class="byte-info">${origBytes}B</span></div>
            <div class="entry-original-text" dir="auto">${highlighted}</div>
          </div>
          <div class="entry-translation-section">
            <div class="section-label">الترجمة العربية <span class="byte-info${byteClass}">${trBytes}B</span></div>
            <textarea class="entry-textarea" placeholder="اكتب الترجمة هنا..." dir="rtl"
              oninput="onTranslationInput(this, '${key}', ${start + i})"
              onfocus="onEntryFocus('${key}', '${escapeAttr(e.original)}')">${escapeHtml(tr)}</textarea>
          </div>
        </div>
        <div class="entry-footer">
          <div class="entry-actions-row">
            <button class="action-btn action-ai" onclick="aiTranslateSingle('${key}', ${start+i})" title="ترجمة ذكية">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
              <span>ترجمة</span>
            </button>
            <button class="action-btn action-status" onclick="cycleStatus('${key}', ${start+i})" title="تغيير الحالة">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
              <span>${statusLabel(st)}</span>
            </button>
            <button class="action-btn action-copy" onclick="copyOriginal('${key}', ${start+i})" title="نسخ">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span>نسخ</span>
            </button>
          </div>
        </div>
      </div>`;
  }

  container.innerHTML = html;
  renderPagination();
}

function renderPagination() {
  const totalPages = Math.ceil(filteredEntries.length / pageSize);
  const pag = document.getElementById('pagination');
  if (totalPages <= 1) { pag.innerHTML = ''; return; }

  let html = '';
  const start = Math.max(0, currentPage - 3);
  const end = Math.min(totalPages, currentPage + 4);

  if (currentPage > 0) html += `<button class="page-btn" onclick="goToPage(${currentPage-1})">«</button>`;
  for (let i = start; i < end; i++) {
    html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="goToPage(${i})">${i+1}</button>`;
  }
  if (currentPage < totalPages - 1) html += `<button class="page-btn" onclick="goToPage(${currentPage+1})">»</button>`;

  pag.innerHTML = html;
}

function goToPage(p) {
  currentPage = p;
  renderEntries();
  document.getElementById('editorEntries').scrollTop = 0;
}

// ══════════════════════════════════════════
//  ENTRY INTERACTIONS
// ══════════════════════════════════════════

function onTranslationInput(textarea, key, idx) {
  const text = textarea.value;
  const parts = key.split(':');
  translator.setTranslation(parts[0], parseInt(parts[1]), parts[2], text, text ? 'translated' : 'untranslated');

  // Update byte counter
  const entry = filteredEntries[idx];
  if (entry) {
    const origBytes = new TextEncoder().encode(entry.original).length;
    const trBytes = new TextEncoder().encode(text).length;
    const counter = textarea.parentElement.querySelector('.char-counter');
    if (counter) {
      counter.textContent = `${trBytes} / ${origBytes} bytes`;
      counter.className = 'char-counter' + (trBytes > origBytes * 3 ? ' over' : (trBytes > origBytes * 2 ? ' warn' : ''));
    }
    // Update status dot
    const row = textarea.closest('.entry-card');
    if (row) {
      const st = text ? 'translated' : 'untranslated';
      row.className = `entry-card status-${st}`;
      const dot = row.querySelector('.status-indicator');
      if (dot) dot.className = `status-indicator ${st}`;
    }
  }

  updateStats();
  updateProgress();

  // Add to TM
  if (text && entry) translator.addToMemory(entry.original, text);
}

function onEntryFocus(key, original) {
  // Show TM suggestions
  const matches = translator.findSimilar(original, 0.5);
  const container = document.getElementById('memoryMatches');
  if (matches.length === 0) {
    container.innerHTML = '<p class="text-muted">لا توجد ترجمات مشابهة</p>';
    return;
  }
  container.innerHTML = matches.map(m => `
    <div class="search-result-item" onclick="applyMemoryMatch('${escapeAttr(key)}', '${escapeAttr(m.translation)}')">
      <div style="font-size:.75rem;color:var(--text3);direction:ltr;text-align:left">${escapeHtml(m.original)}</div>
      <div style="margin-top:4px">${escapeHtml(m.translation)}</div>
      <div style="font-size:.65rem;color:var(--accent2);margin-top:2px">${Math.round(m.similarity * 100)}% تطابق</div>
    </div>
  `).join('');
}

function applyMemoryMatch(key, translation) {
  const parts = key.split(':');
  translator.setTranslation(parts[0], parseInt(parts[1]), parts[2], translation);
  renderEntries();
  updateStats();
  toast('تم تطبيق الترجمة من الذاكرة', 'success');
}

function cycleStatus(key, idx) {
  const current = translator.statuses[key] || 'untranslated';
  const order = ['untranslated', 'translated', 'review', 'approved'];
  const next = order[(order.indexOf(current) + 1) % order.length];
  translator.statuses[key] = next;
  translator._autoSave();

  const row = document.querySelector(`.entry-card[data-key="${key}"]`);
  if (row) {
    row.className = `entry-card status-${next}`;
    const dot = row.querySelector('.status-indicator');
    if (dot) dot.className = `status-indicator ${next}`;
  }
  updateStats();
}

function copyOriginal(key, idx) {
  const entry = filteredEntries[idx];
  if (!entry) return;
  const ta = document.querySelector(`.entry-card[data-key="${key}"] textarea`);
  if (ta) {
    ta.value = entry.original;
    onTranslationInput(ta, key, idx);
  }
}

// ══════════════════════════════════════════
//  AI TRANSLATION
// ══════════════════════════════════════════

async function aiTranslateSingle(key, idx) {
  const entry = filteredEntries[idx];
  if (!entry) return;
  const card = document.querySelector(`.entry-card[data-key="${key}"]`);
  const btn = card?.querySelector('.action-ai');
  if (btn) { btn.style.opacity = '.3'; btn.style.pointerEvents = 'none'; }

  toast('جاري الترجمة...', 'info');
  const result = await translator.translateSingle(entry.original);
  if (result) {
    entry.translation = result;
    entry.status = 'translated';
    translator.setTranslation(entry.table, entry.rowIndex, entry.column, result);
    translator.addToMemory(entry.original, result);
    // Update UI directly
    const ta = card?.querySelector('textarea');
    if (ta) ta.value = result;
    // Update byte counter
    const byteEl = card?.querySelector('.entry-translation-section .byte-info');
    if (byteEl) {
      const trBytes = new TextEncoder().encode(result).length;
      byteEl.textContent = trBytes + 'B';
    }
    // Update status
    if (card) {
      card.className = `entry-card status-translated`;
      const dot = card.querySelector('.status-indicator');
      if (dot) dot.className = 'status-indicator translated';
    }
    updateStats();
    updateProgress();
    toast('تمت الترجمة بنجاح', 'success');
  } else {
    toast('فشلت الترجمة — جرب محرك آخر من الإعدادات', 'error');
  }
  if (btn) { btn.style.opacity = ''; btn.style.pointerEvents = ''; }
}

async function aiTranslateAll() {
  if (isTranslating) return;
  if (!filteredEntries.length) { toast('لا توجد نصوص للترجمة', 'warning'); return; }

  const untranslated = filteredEntries.filter(e => {
    const key = `${e.table}:${e.rowIndex}:${e.column}`;
    return !translator.translations[key];
  });

  if (!untranslated.length) { toast('جميع النصوص مترجمة بالفعل', 'info'); return; }

  isTranslating = true;
  const pill = document.getElementById('progressPill');
  pill.style.display = '';

  toast(`بدء ترجمة ${untranslated.length} نص...`, 'info');

  await translator.translateBatch(untranslated, (done, total) => {
    const pct = Math.round((done / total) * 100);
    document.getElementById('progressFill').style.width = pct + '%';
    document.getElementById('progressText').textContent = `${pct}% (${done}/${total})`;
    if (done % 10 === 0) { updateStats(); renderEntries(); }
  });

  isTranslating = false;
  renderEntries();
  updateStats();
  updateProgress();
  toast('اكتملت الترجمة التلقائية', 'success');
  setTimeout(() => { pill.style.display = 'none'; }, 2000);
}

// ══════════════════════════════════════════
//  STATS & PROGRESS
// ══════════════════════════════════════════

function updateStats() {
  const stats = translator.getStats(allEntries);
  document.getElementById('statTotal').textContent = stats.total;
  document.getElementById('statDone').textContent = stats.translated + stats.approved;
  document.getElementById('statReview').textContent = stats.review;
  document.getElementById('statPending').textContent = stats.untranslated;
  updateMemoryCount();
}

function updateProgress() {
  const stats = translator.getStats(allEntries);
  if (stats.total === 0) return;
  const pct = Math.round(((stats.translated + stats.approved + stats.review) / stats.total) * 100);
  const pill = document.getElementById('progressPill');
  pill.style.display = '';
  document.getElementById('progressFill').style.width = pct + '%';
  document.getElementById('progressText').textContent = pct + '%';
}

function updateMemoryCount() {
  document.getElementById('memoryCount').textContent = translator.memory.size;
}

// ══════════════════════════════════════════
//  GLOSSARY UI
// ══════════════════════════════════════════

function renderGlossary() {
  const terms = translator.getGlossaryTerms(document.getElementById('glossarySearch')?.value || '');
  const list = document.getElementById('glossaryList');
  list.innerHTML = terms.map(t => `
    <div class="glossary-item">
      <span class="gl-en">${escapeHtml(t.en)}</span>
      <span class="gl-ar">${escapeHtml(t.ar)}</span>
      <span class="gl-cat">${t.category}</span>
      <button class="gl-del" onclick="deleteGlossaryTerm('${escapeAttr(t.en)}')" title="حذف">×</button>
    </div>
  `).join('');
  document.getElementById('glossaryCount').textContent = `${translator.glossary.size} مصطلح`;
}

function filterGlossary() { renderGlossary(); }

function addGlossaryEntry() {
  const en = document.getElementById('glossaryEN').value.trim();
  const ar = document.getElementById('glossaryAR').value.trim();
  const cat = document.getElementById('glossaryCategory').value;
  if (!en || !ar) { toast('أدخل المصطلح بالإنجليزية والعربية', 'warning'); return; }
  translator.addGlossaryTerm(en, ar, cat);
  document.getElementById('glossaryEN').value = '';
  document.getElementById('glossaryAR').value = '';
  renderGlossary();
  toast('تم إضافة المصطلح', 'success');
}

function deleteGlossaryTerm(en) {
  translator.removeGlossaryTerm(en);
  renderGlossary();
}

function loadDefaultGlossary() {
  const count = translator.loadDefaultGlossary();
  renderGlossary();
  toast(`تم تحميل ${count} مصطلح من قاموس XC2`, 'success');
}

function exportGlossary() {
  const json = translator.exportGlossary();
  download('xc2-glossary.json', json, 'application/json');
  toast('تم تصدير القاموس', 'success');
}

function importGlossary(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const count = translator.importGlossary(reader.result);
    renderGlossary();
    toast(`تم استيراد ${count} مصطلح`, count > 0 ? 'success' : 'error');
  };
  reader.readAsText(file);
}

// ══════════════════════════════════════════
//  TOOLS: Search & Replace
// ══════════════════════════════════════════

function performSearch() {
  const query = document.getElementById('searchQuery').value;
  const regex = document.getElementById('searchRegex').checked;
  const caseSensitive = document.getElementById('searchCase').checked;
  const target = document.getElementById('searchTarget').value;

  const results = translator.search(allEntries, query, { regex, caseSensitive, target });
  const container = document.getElementById('searchResults');

  if (results.length === 0) {
    container.innerHTML = '<p class="text-muted">لا توجد نتائج</p>';
    return;
  }

  container.innerHTML = `<p style="font-size:.75rem;color:var(--text3);margin-bottom:8px">${results.length} نتيجة</p>` +
    results.slice(0, 100).map(e => {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      return `<div class="search-result-item" onclick="jumpToEntry('${e.table}', ${e.rowIndex})">
        <div style="font-size:.7rem;color:var(--text3)">${e.table} / ${e.column} / ${e.rowId}</div>
        <div style="font-size:.82rem;direction:ltr;text-align:left">${highlightSearch(e.original, query)}</div>
        ${translator.translations[key] ? `<div style="font-size:.82rem;color:var(--accent2);margin-top:2px">${highlightSearch(translator.translations[key], query)}</div>` : ''}
      </div>`;
    }).join('');
}

function performReplace() {
  const query = document.getElementById('searchQuery').value;
  const replacement = document.getElementById('replaceQuery').value;
  const regex = document.getElementById('searchRegex').checked;
  const caseSensitive = document.getElementById('searchCase').checked;

  const count = translator.replaceAll(allEntries, query, replacement, { regex, caseSensitive });
  renderEntries();
  toast(`تم استبدال ${count} نتيجة`, count > 0 ? 'success' : 'warning');
}

function jumpToEntry(tableName, rowIndex) {
  selectTable(tableName);
  const idx = filteredEntries.findIndex(e => e.rowIndex === rowIndex);
  if (idx >= 0) {
    currentPage = Math.floor(idx / pageSize);
    renderEntries();
    setTimeout(() => {
      const row = document.querySelector(`.entry-card[data-idx="${idx}"]`);
      if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  }
  if (window.innerWidth <= 768) switchTab('editor');
}

function highlightSearch(text, query) {
  if (!query || !text) return escapeHtml(text || '');
  try {
    const re = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    return escapeHtml(text).replace(re, '<span class="search-highlight">$1</span>');
  } catch { return escapeHtml(text); }
}

// ══════════════════════════════════════════
//  TOOLS: Validation
// ══════════════════════════════════════════

function runValidation() {
  const options = {
    checkLength: document.getElementById('checkLength').checked,
    checkVars: document.getElementById('checkVars').checked,
    checkEmpty: document.getElementById('checkEmpty').checked,
    checkGlossary: document.getElementById('checkGlossary').checked,
    checkDuplicates: document.getElementById('checkDuplicates').checked,
  };

  const issues = translator.validate(allEntries, options);
  const container = document.getElementById('validateResults');

  if (issues.length === 0) {
    container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--green)"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg><p style="margin-top:8px">لا توجد مشكلات!</p></div>';
    toast('التدقيق اكتمل — لا مشكلات', 'success');
    return;
  }

  const icons = { error: '❌', warning: '⚠️', info: 'ℹ️' };
  container.innerHTML = `<p style="font-size:.75rem;margin-bottom:8px;color:var(--text3)">${issues.length} مشكلة</p>` +
    issues.slice(0, 200).map(i => `
      <div class="validate-item" onclick="jumpToEntry('${i.entry.table}', ${i.entry.rowIndex})" style="cursor:pointer">
        <span class="validate-icon ${i.type}">${icons[i.type]}</span>
        <div>
          <div style="font-size:.7rem;color:var(--text3)">${i.key}</div>
          <div>${escapeHtml(i.message)}</div>
        </div>
      </div>
    `).join('');

  toast(`التدقيق اكتمل — ${issues.length} مشكلة`, 'warning');
}

// ══════════════════════════════════════════
//  TOOLS TABS
// ══════════════════════════════════════════

function selectTool(name) {
  document.querySelectorAll('.tool-tab').forEach(t => t.classList.toggle('active', t.textContent.includes(
    name === 'glossary' ? 'القاموس' : name === 'memory' ? 'ذاكرة' : name === 'search' ? 'بحث' : 'التدقيق'
  )));
  document.querySelectorAll('.tool-content').forEach(c => c.classList.remove('active'));
  const el = document.getElementById('tool' + name.charAt(0).toUpperCase() + name.slice(1));
  if (el) el.classList.add('active');
}

function clearMemory() {
  translator.memory.clear();
  localStorage.removeItem('xc2_memory');
  updateMemoryCount();
  toast('تم مسح ذاكرة الترجمة', 'success');
}

// ══════════════════════════════════════════
//  PROJECT SAVE/LOAD
// ══════════════════════════════════════════

function saveProject() {
  const json = translator.saveProject();
  download('xc2-project.json', json, 'application/json');
  toast('تم حفظ المشروع', 'success');
}

function loadProject() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (translator.loadProject(reader.result)) {
        // Restore translations to entries
        for (const e of allEntries) {
          const key = `${e.table}:${e.rowIndex}:${e.column}`;
          e.translation = translator.translations[key] || '';
          e.status = translator.statuses[key] || 'untranslated';
        }
        renderEntries();
        updateStats();
        renderGlossary();
        updateMemoryCount();
        toast('تم تحميل المشروع', 'success');
      } else {
        toast('خطأ في تحميل المشروع', 'error');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

// ══════════════════════════════════════════
//  EXPORT DIALOG
// ══════════════════════════════════════════

function showExportDialog() {
  const trCount = Object.keys(translator.translations).length;
  const modal = document.getElementById('modalOverlay');
  document.getElementById('modalTitle').textContent = 'تصدير واستيراد';
  document.getElementById('modalBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:16px">

      <!-- Export Arabic Translations -->
      <div class="export-section">
        <h4 style="font-size:.9rem;color:var(--accent2)">تصدير الترجمات العربية</h4>
        <p style="font-size:.8rem;color:var(--text2)">تصدير النصوص المترجمة فقط (${trCount} ترجمة) — يمكن استيرادها لاحقاً</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-sm btn-outline" onclick="exportArabicOnly('json')">JSON</button>
          <button class="btn btn-sm btn-outline" onclick="exportArabicOnly('csv')">CSV</button>
        </div>
      </div>

      <!-- Import Arabic Translations -->
      <div class="export-section">
        <h4 style="font-size:.9rem;color:var(--green)">استيراد ترجمات عربية</h4>
        <p style="font-size:.8rem;color:var(--text2)">استيراد ترجمات سابقة (JSON أو CSV أو TSV)</p>
        <label class="btn btn-sm btn-outline" for="importArabicFile" style="cursor:pointer">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          اختر ملف الترجمات
        </label>
        <input type="file" id="importArabicFile" accept=".json,.csv,.tsv,.txt" onchange="importArabicFile(event)" hidden>
      </div>

      <hr style="border-color:var(--border)">

      <!-- Export English for External Translation -->
      <div class="export-section">
        <h4 style="font-size:.9rem;color:var(--cyan)">تصدير النصوص الإنجليزية للترجمة الخارجية</h4>
        <p style="font-size:.8rem;color:var(--text2)">تصدير جميع النصوص الأصلية لترجمتها في أي أداة خارجية ثم استيراد الترجمات</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <select id="exportSourceScope" class="input-field" style="width:auto;font-size:.8rem;padding:6px 10px">
            <option value="all">جميع النصوص (${allEntries.length})</option>
            <option value="current">الجدول الحالي فقط</option>
            <option value="untranslated">غير المترجمة فقط</option>
          </select>
          <button class="btn btn-sm btn-outline" onclick="exportSourceTexts('tsv')">TSV</button>
          <button class="btn btn-sm btn-outline" onclick="exportSourceTexts('json')">JSON</button>
        </div>
      </div>

      <!-- Import External Translations -->
      <div class="export-section">
        <h4 style="font-size:.9rem;color:var(--amber)">استيراد ترجمات من أداة خارجية</h4>
        <p style="font-size:.8rem;color:var(--text2)">استيراد الترجمات بعد ترجمتها خارجياً (نفس الصيغة: TSV أو JSON أو نص مفصول)</p>
        <label class="btn btn-sm btn-outline" for="importExternalFile" style="cursor:pointer">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          اختر ملف الترجمات الخارجية
        </label>
        <input type="file" id="importExternalFile" accept=".json,.csv,.tsv,.txt" onchange="importExternalFile(event)" hidden>
      </div>

      <hr style="border-color:var(--border)">

      <!-- Export/Import All (Project) -->
      <div class="export-section">
        <h4 style="font-size:.9rem;color:var(--purple)">تصدير/استيراد كل شيء (الترجمات + القاموس + الذاكرة)</h4>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-sm btn-outline" onclick="exportAs('json')">تصدير الكل JSON</button>
          <button class="btn btn-sm btn-outline" onclick="exportAs('csv')">تصدير الكل CSV</button>
        </div>
      </div>

      <hr style="border-color:var(--border)">

      <!-- Build BDAT -->
      <div class="export-section">
        <h4 style="font-size:.9rem;color:var(--green)">بناء ملفات BDAT</h4>
        <p style="font-size:.8rem;color:var(--text2)">إعادة بناء ملفات BDAT الثنائية بنفس الصيغة والتشفير مع النصوص المترجمة</p>
        <button class="btn btn-primary" onclick="exportBDAT()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          بناء وتصدير BDAT
        </button>
      </div>

    </div>
  `;
  modal.classList.add('open');
}

// ── Export Arabic only ──
function exportArabicOnly(format) {
  const data = translator.exportArabicOnly(allEntries, format);
  const ext = format === 'json' ? 'json' : 'csv';
  download(`xc2-arabic-translations.${ext}`, data, format === 'json' ? 'application/json' : 'text/csv');
  const count = Object.keys(translator.translations).length;
  toast(`تم تصدير ${count} ترجمة عربية بصيغة ${ext.toUpperCase()}`, 'success');
}

// ── Import Arabic translations ──
function importArabicFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const count = translator.importTranslations(reader.result);
    if (count > 0) {
      // Apply imported translations to entries
      for (const e of allEntries) {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        if (translator.translations[key]) {
          e.translation = translator.translations[key];
          e.status = translator.statuses[key] || 'translated';
        }
      }
      renderEntries();
      updateStats();
      updateProgress();
      toast(`تم استيراد ${count} ترجمة عربية`, 'success');
    } else {
      toast('لم يتم العثور على ترجمات صالحة في الملف', 'error');
    }
    closeModal();
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ── Export source texts for external translation ──
function exportSourceTexts(format) {
  const scope = document.getElementById('exportSourceScope').value;
  let entries = allEntries;
  if (scope === 'current' && currentTable) {
    entries = allEntries.filter(e => e.table === currentTable);
  } else if (scope === 'untranslated') {
    entries = allEntries.filter(e => {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      return !translator.translations[key];
    });
  }
  const data = translator.exportSourceTexts(entries, format);
  const ext = format === 'tsv' ? 'tsv' : 'json';
  download(`xc2-source-texts.${ext}`, data, 'text/plain');
  toast(`تم تصدير ${entries.length} نص للترجمة الخارجية`, 'success');
}

// ── Import external translations ──
function importExternalFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const count = translator.importExternalTranslations(reader.result);
    if (count > 0) {
      for (const e of allEntries) {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        if (translator.translations[key]) {
          e.translation = translator.translations[key];
          e.status = translator.statuses[key] || 'translated';
        }
      }
      renderEntries();
      updateStats();
      updateProgress();
      toast(`تم استيراد ${count} ترجمة من أداة خارجية`, 'success');
    } else {
      toast('لم يتم العثور على ترجمات صالحة — تأكد من الصيغة (TSV أو JSON)', 'error');
    }
    closeModal();
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ── Export all translations ──
function exportAs(format) {
  const entries = currentTable ? allEntries.filter(e => e.table === currentTable) : allEntries;
  const data = translator.exportTranslations(entries, format);
  const ext = format === 'json' ? 'json' : format === 'csv' ? 'csv' : 'txt';
  download(`xc2-translations.${ext}`, data, format === 'json' ? 'application/json' : 'text/plain');
  toast(`تم التصدير بصيغة ${format.toUpperCase()}`, 'success');
}

function exportBDAT() {
  const fileNames = [...parser.rawBuffers.keys()];
  if (fileNames.length === 0) {
    toast('لا توجد ملفات BDAT محملة (حمّل ملفات أولاً)', 'error');
    return;
  }

  let exported = 0;
  for (const fn of fileNames) {
    const rebuilt = parser.rebuildFile(fn, translator.translations);
    if (rebuilt) {
      download(fn, rebuilt, 'application/octet-stream');
      exported++;
    }
  }

  if (exported > 0) {
    toast(`تم بناء وتصدير ${exported} ملف BDAT`, 'success');
  } else {
    toast('فشل بناء ملفات BDAT', 'error');
  }
  closeModal();
}

// ══════════════════════════════════════════
//  MODAL
// ══════════════════════════════════════════

function closeModal(event) {
  if (event && event.target !== document.getElementById('modalOverlay')) return;
  document.getElementById('modalOverlay').classList.remove('open');
}

// ══════════════════════════════════════════
//  TOAST
// ══════════════════════════════════════════

function toast(message, type = 'info', duration = 3000) {
  const icons = { success: '✓', error: '✗', warning: '⚠', info: 'ℹ' };
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="toast-icon">${icons[type]}</span><span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => { el.remove(); }, duration);
  return Date.now();
}

// ══════════════════════════════════════════
//  SETTINGS
// ══════════════════════════════════════════

function saveSettings() {
  translator.aiProvider = document.getElementById('aiProvider').value;
  translator.aiDelay = parseInt(document.getElementById('aiDelay').value) || 600;
  translator.customApiKey = document.getElementById('customApiKey').value;
  translator.customApiUrl = document.getElementById('customApiUrl').value;
  translator.customApiModel = document.getElementById('customApiModel').value;
  translator.preserveTags = document.getElementById('preserveTags').checked;
  translator.autoGlossary = document.getElementById('autoGlossary').checked;
  translator.retryCount = parseInt(document.getElementById('retryCount').value) || 2;
  pageSize = parseInt(document.getElementById('pageSize').value) || 50;

  try {
    localStorage.setItem('xc2_settings', JSON.stringify({
      pageSize,
      aiProvider: translator.aiProvider,
      aiDelay: translator.aiDelay,
      customApiKey: translator.customApiKey,
      customApiUrl: translator.customApiUrl,
      customApiModel: translator.customApiModel,
      preserveTags: translator.preserveTags,
      autoGlossary: translator.autoGlossary,
      retryCount: translator.retryCount,
      theme: isDarkTheme ? 'dark' : 'light'
    }));
  } catch {}
}

function onProviderChange() {
  const provider = document.getElementById('aiProvider').value;
  const apiSection = document.getElementById('apiKeySection');
  apiSection.style.display = (provider === 'openai' || provider === 'custom') ? '' : 'none';

  const names = { google: 'Google', mymemory: 'MyMemory', libre: 'Libre', lingva: 'Lingva', openai: 'GPT', custom: 'Custom' };
  const badge = document.getElementById('providerBadge');
  if (badge) badge.textContent = names[provider] || provider;

  saveSettings();
}

function loadSettingsUI() {
  try {
    const saved = JSON.parse(localStorage.getItem('xc2_settings') || '{}');
    if (saved.aiProvider) {
      translator.aiProvider = saved.aiProvider;
      document.getElementById('aiProvider').value = saved.aiProvider;
    }
    if (saved.aiDelay) {
      translator.aiDelay = saved.aiDelay;
      document.getElementById('aiDelay').value = saved.aiDelay;
    }
    if (saved.customApiKey) {
      translator.customApiKey = saved.customApiKey;
      document.getElementById('customApiKey').value = saved.customApiKey;
    }
    if (saved.customApiUrl) {
      translator.customApiUrl = saved.customApiUrl;
      document.getElementById('customApiUrl').value = saved.customApiUrl;
    }
    if (saved.customApiModel) {
      translator.customApiModel = saved.customApiModel;
      document.getElementById('customApiModel').value = saved.customApiModel;
    }
    if (saved.preserveTags !== undefined) {
      translator.preserveTags = saved.preserveTags;
      document.getElementById('preserveTags').checked = saved.preserveTags;
    }
    if (saved.autoGlossary !== undefined) {
      translator.autoGlossary = saved.autoGlossary;
      document.getElementById('autoGlossary').checked = saved.autoGlossary;
    }
    if (saved.retryCount !== undefined) {
      translator.retryCount = saved.retryCount;
      document.getElementById('retryCount').value = saved.retryCount;
    }
    if (saved.pageSize) {
      pageSize = saved.pageSize;
      document.getElementById('pageSize').value = saved.pageSize;
    }
    onProviderChange();
  } catch {}
}

// ══════════════════════════════════════════
//  UTILS
// ══════════════════════════════════════════

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return (str || '').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function statusLabel(st) {
  const m = { untranslated: 'غير مترجم', translated: 'مترجم', review: 'مراجعة', approved: 'معتمد' };
  return m[st] || st;
}

function highlightTags(html) {
  // Highlight XC2 game tags: [XENO:...], [System:...], [ML:...] etc.
  return html.replace(/\[(\w+):([^\]]*)\]/g, (m, tag, params) => {
    let cls = 'tag-xeno';
    const t = tag.toLowerCase();
    if (t === 'system') cls = 'tag-system';
    else if (t === 'ml') cls = 'tag-ml';
    else if (t === 'xeno') cls = 'tag-xeno';
    else cls = 'tag-other';
    return `<span class="game-tag ${cls}" title="${tag}:${params}">[${tag}:${params}]</span>`;
  }).replace(/\{(\w+)\}/g, '<span class="game-tag tag-var" title="متغير: {$1}">{$1}</span>')
    .replace(/\\n/g, '<span class="game-tag tag-newline" title="سطر جديد">↵</span>');
}

function download(filename, data, type) {
  const blob = data instanceof Uint8Array ? new Blob([data], { type }) : new Blob([data], { type: type + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
