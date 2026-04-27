/**
 * Translator Engine — AI Translation, Glossary, Translation Memory, Validation
 */

class TranslatorEngine {
  constructor() {
    this.glossary = new Map();
    this.memory = new Map();
    this.translations = {};
    this.statuses = {};
    this.aiProvider = 'mymemory';
    this.aiDelay = 1200;
    this._loadFromStorage();
  }

  // ══════════════════════════════════════════
  //  GLOSSARY
  // ══════════════════════════════════════════

  addGlossaryTerm(en, ar, category = 'other') {
    this.glossary.set(en.toLowerCase(), { en, ar, category });
    this._saveGlossary();
  }

  removeGlossaryTerm(en) {
    this.glossary.delete(en.toLowerCase());
    this._saveGlossary();
  }

  getGlossaryTerms(filter = '') {
    const all = [...this.glossary.values()];
    if (!filter) return all;
    const f = filter.toLowerCase();
    return all.filter(t => t.en.toLowerCase().includes(f) || t.ar.includes(f));
  }

  applyGlossary(text) {
    if (!text) return text;
    let result = text;
    const sorted = [...this.glossary.values()].sort((a, b) => b.en.length - a.en.length);
    for (const term of sorted) {
      const re = new RegExp('\\b' + this._escapeRegex(term.en) + '\\b', 'gi');
      result = result.replace(re, term.ar);
    }
    return result;
  }

  loadDefaultGlossary() {
    const defaults = [
      // Characters
      ['Rex', 'ريكس', 'character'], ['Pyra', 'بايرا', 'character'],
      ['Mythra', 'ميثرا', 'character'], ['Nia', 'نيا', 'character'],
      ['Tora', 'تورا', 'character'], ['Poppi', 'بوبي', 'character'],
      ['Zeke', 'زيك', 'character'], ['Pandoria', 'باندوريا', 'character'],
      ['Morag', 'موراغ', 'character'], ['Brighid', 'برايد', 'character'],
      ['Malos', 'مالوس', 'character'], ['Jin', 'جين', 'character'],
      ['Amalthus', 'أمالثوس', 'character'], ['Gramps', 'الجد', 'character'],
      ['Vandham', 'فاندام', 'character'], ['Cole', 'كول', 'character'],
      ['Fan la Norne', 'فان لا نورن', 'character'], ['Mikhail', 'ميخائيل', 'character'],
      ['Patroka', 'باتروكا', 'character'], ['Akhos', 'أخوس', 'character'],
      ['Bana', 'بانا', 'character'], ['Dughall', 'دوغال', 'character'],
      ['Pneuma', 'بنيوما', 'character'], ['Addam', 'آدم', 'character'],
      ['Lora', 'لورا', 'character'], ['Haze', 'هايز', 'character'],
      ['Hugo', 'هوغو', 'character'], ['Minoth', 'مينوث', 'character'],
      ['Aegaeon', 'إيجايون', 'character'],
      // Locations
      ['Alrest', 'ألريست', 'location'], ['Argentum', 'أرجنتوم', 'location'],
      ['Gormott', 'غورموت', 'location'], ['Uraya', 'أورايا', 'location'],
      ['Fonsa Myma', 'فونسا ميما', 'location'], ['Mor Ardain', 'مور أردين', 'location'],
      ['Alba Cavanich', 'ألبا كافانيتش', 'location'], ['Tantal', 'تانتال', 'location'],
      ['Leftheria', 'ليفثيريا', 'location'], ['Indol', 'إندول', 'location'],
      ['Torigoth', 'توريغوث', 'location'], ['Spirit Crucible Elpys', 'بوتقة الأرواح إلبيس', 'location'],
      ['World Tree', 'شجرة العالم', 'location'], ['Elysium', 'الجنة', 'location'],
      ['Land of Morytha', 'أرض موريثا', 'location'], ['Cliffs of Morytha', 'جرف موريثا', 'location'],
      ['Temperantia', 'تيمبرانتيا', 'location'], ['Genbu', 'غينبو', 'location'],
      // Titans
      ['Titan', 'التيتان', 'story'], ['Titans', 'التيتانات', 'story'],
      ['Architect', 'المهندس المعماري', 'story'],
      // Game Terms
      ['Blade', 'النصل', 'item'], ['Blades', 'النصال', 'item'],
      ['Driver', 'السائق', 'item'], ['Drivers', 'السائقين', 'item'],
      ['Core Crystal', 'بلورة الجوهر', 'item'],
      ['Aegis', 'إيجيس', 'item'],
      ['Affinity Chart', 'مخطط الألفة', 'ui'],
      ['Aux Core', 'نواة مساعدة', 'item'],
      ['Arts', 'فنون', 'skill'], ['Blade Arts', 'فنون النصل', 'skill'],
      ['Driver Arts', 'فنون السائق', 'skill'],
      ['Special', 'خاص', 'skill'], ['Chain Attack', 'هجمة متسلسلة', 'skill'],
      ['Blade Combo', 'كومبو النصل', 'skill'], ['Driver Combo', 'كومبو السائق', 'skill'],
      ['Fusion Combo', 'كومبو الاندماج', 'skill'],
      ['Break', 'كسر', 'skill'], ['Topple', 'إسقاط', 'skill'],
      ['Launch', 'إطلاق', 'skill'], ['Smash', 'سحق', 'skill'],
      ['Seal', 'ختم', 'skill'], ['Elemental Burst', 'انفجار عنصري', 'skill'],
      ['Full Burst', 'انفجار كامل', 'skill'],
      // Elements
      ['Fire', 'نار', 'skill'], ['Water', 'ماء', 'skill'],
      ['Ice', 'جليد', 'skill'], ['Wind', 'رياح', 'skill'],
      ['Earth', 'أرض', 'skill'], ['Electric', 'كهرباء', 'skill'],
      ['Light', 'نور', 'skill'], ['Dark', 'ظلام', 'skill'],
      // UI Terms
      ['Quest', 'مهمة', 'ui'], ['Side Quest', 'مهمة جانبية', 'ui'],
      ['Merc Mission', 'مهمة مرتزقة', 'ui'], ['Heart-to-Heart', 'حوار خاص', 'ui'],
      ['Inn', 'نُزل', 'ui'], ['Skip Travel', 'سفر سريع', 'ui'],
      ['Item', 'عنصر', 'ui'], ['Accessory', 'ملحق', 'ui'],
      ['Pouch', 'حقيبة', 'ui'], ['Weapon', 'سلاح', 'item'],
      ['Save', 'حفظ', 'ui'], ['Load', 'تحميل', 'ui'],
      ['Level', 'مستوى', 'ui'], ['Experience', 'خبرة', 'ui'],
      ['HP', 'نقاط صحة', 'ui'], ['Attack', 'هجوم', 'ui'],
      ['Defense', 'دفاع', 'ui'], ['Agility', 'رشاقة', 'ui'],
      ['Luck', 'حظ', 'ui'], ['Gold', 'ذهب', 'ui'],
      ['New Game Plus', 'لعبة جديدة+', 'ui'],
      // Groups
      ['Torna', 'تورنا', 'story'], ['Praetorium', 'البرايتوريوم', 'story'],
      ['Nopon', 'نوبون', 'story'], ['Praetor', 'القائد الأعلى', 'story'],
      ['Flesh Eater', 'آكل اللحم', 'story'], ['Blade Eater', 'آكل النصل', 'story'],
      // Story
      ['Elysium', 'الجنة', 'story'], ['Conduit', 'القناة', 'story'],
      ['Monado', 'مونادو', 'story'],
      ['Salvager', 'مُنقذ', 'story'], ['Salvaging', 'إنقاذ', 'story'],
    ];
    for (const [en, ar, cat] of defaults) this.addGlossaryTerm(en, ar, cat);
    return defaults.length;
  }

  exportGlossary() {
    return JSON.stringify([...this.glossary.values()], null, 2);
  }

  importGlossary(json) {
    try {
      const data = JSON.parse(json);
      if (!Array.isArray(data)) return 0;
      let count = 0;
      for (const item of data) {
        if (item.en && item.ar) {
          this.addGlossaryTerm(item.en, item.ar, item.category || 'other');
          count++;
        }
      }
      return count;
    } catch { return 0; }
  }

  // ══════════════════════════════════════════
  //  TRANSLATION MEMORY
  // ══════════════════════════════════════════

  addToMemory(original, translation) {
    if (!original || !translation) return;
    this.memory.set(original, translation);
    this._saveMemory();
  }

  findSimilar(original, threshold = 0.6) {
    if (!original) return [];
    const results = [];
    for (const [src, tgt] of this.memory) {
      const sim = this._similarity(original, src);
      if (sim >= threshold) results.push({ original: src, translation: tgt, similarity: sim });
    }
    return results.sort((a, b) => b.similarity - a.similarity).slice(0, 5);
  }

  // ══════════════════════════════════════════
  //  AI TRANSLATION
  // ══════════════════════════════════════════

  async translateSingle(text) {
    if (!text || !text.trim()) return '';
    try {
      let translated;
      if (this.aiProvider === 'mymemory') {
        translated = await this._translateMyMemory(text);
      } else {
        translated = await this._translateLibre(text);
      }
      return translated ? this.applyGlossary(translated) : '';
    } catch (e) {
      console.error('Translation error:', e);
      return '';
    }
  }

  async translateBatch(entries, onProgress) {
    let done = 0;
    for (const entry of entries) {
      if (entry.translation && entry.status !== 'untranslated') { done++; continue; }

      // Check memory first
      const memMatch = this.findSimilar(entry.original, 0.95);
      if (memMatch.length > 0 && memMatch[0].similarity >= 0.95) {
        entry.translation = memMatch[0].translation;
        entry.status = 'translated';
        this.setTranslation(entry.table, entry.rowIndex, entry.column, entry.translation, 'translated');
      } else {
        const result = await this.translateSingle(entry.original);
        if (result) {
          entry.translation = result;
          entry.status = 'translated';
          this.setTranslation(entry.table, entry.rowIndex, entry.column, result, 'translated');
          this.addToMemory(entry.original, result);
        }
      }
      done++;
      if (onProgress) onProgress(done, entries.length);
      await this._sleep(this.aiDelay);
    }
    return done;
  }

  async _translateMyMemory(text) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|ar`;
    const res = await fetch(url);
    const data = await res.json();
    if (data?.responseData?.translatedText) {
      const t = data.responseData.translatedText;
      return t === text ? '' : t;
    }
    return '';
  }

  async _translateLibre(text) {
    const res = await fetch('https://libretranslate.de/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, source: 'en', target: 'ar' })
    });
    const data = await res.json();
    return data?.translatedText || '';
  }

  // ══════════════════════════════════════════
  //  TRANSLATION STATE
  // ══════════════════════════════════════════

  setTranslation(table, rowIndex, column, text, status = 'translated') {
    const key = `${table}:${rowIndex}:${column}`;
    this.translations[key] = text;
    this.statuses[key] = status;
    this._autoSave();
  }

  getTranslation(table, rowIndex, column) {
    return this.translations[`${table}:${rowIndex}:${column}`] || '';
  }

  getStatus(table, rowIndex, column) {
    return this.statuses[`${table}:${rowIndex}:${column}`] || 'untranslated';
  }

  // ══════════════════════════════════════════
  //  VALIDATION
  // ══════════════════════════════════════════

  validate(entries, options = {}) {
    const issues = [];
    const {
      checkLength = true, checkVars = true,
      checkEmpty = true, checkGlossary = true,
      checkDuplicates = true
    } = options;

    const seen = new Map();
    for (const e of entries) {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      const tr = this.translations[key];

      if (checkEmpty && e.original && (!tr || !tr.trim())) {
        issues.push({ type: 'warning', key, message: 'غير مترجم', entry: e });
      }
      if (checkLength && tr) {
        const origBytes = new TextEncoder().encode(e.original).length;
        const trBytes = new TextEncoder().encode(tr).length;
        if (trBytes > origBytes * 3) {
          issues.push({ type: 'warning', key, message: `الترجمة طويلة جداً (${trBytes} بايت مقابل ${origBytes} أصلي)`, entry: e });
        }
      }
      if (checkVars && tr && e.original) {
        const origVars = (e.original.match(/\{[^}]+\}/g) || []);
        const trVars = (tr.match(/\{[^}]+\}/g) || []);
        const missing = origVars.filter(v => !trVars.includes(v));
        for (const v of missing) {
          issues.push({ type: 'error', key, message: `متغير مفقود: ${v}`, entry: e });
        }
      }
      if (checkGlossary && tr) {
        for (const [, term] of this.glossary) {
          const re = new RegExp('\\b' + this._escapeRegex(term.en) + '\\b', 'gi');
          if (re.test(e.original) && !tr.includes(term.ar)) {
            issues.push({ type: 'info', key, message: `مصطلح غير مطبق: ${term.en} → ${term.ar}`, entry: e });
          }
        }
      }
      if (checkDuplicates && tr) {
        if (seen.has(tr)) {
          issues.push({ type: 'info', key, message: `ترجمة مكررة مع: ${seen.get(tr)}`, entry: e });
        } else {
          seen.set(tr, key);
        }
      }
    }
    return issues;
  }

  // ══════════════════════════════════════════
  //  SEARCH & REPLACE
  // ══════════════════════════════════════════

  search(entries, query, options = {}) {
    const { regex = false, caseSensitive = false, target = 'both' } = options;
    if (!query) return [];
    let re;
    try { re = regex ? new RegExp(query, caseSensitive ? 'g' : 'gi') : new RegExp(this._escapeRegex(query), caseSensitive ? 'g' : 'gi'); }
    catch { return []; }

    return entries.filter(e => {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      const tr = this.translations[key] || '';
      if (target === 'original' || target === 'both') { if (re.test(e.original)) return true; re.lastIndex = 0; }
      if (target === 'translation' || target === 'both') { if (re.test(tr)) return true; re.lastIndex = 0; }
      return false;
    });
  }

  replaceAll(entries, query, replacement, options = {}) {
    const { regex = false, caseSensitive = false, target = 'translation' } = options;
    if (!query || target === 'original') return 0;
    let re;
    try { re = regex ? new RegExp(query, caseSensitive ? 'g' : 'gi') : new RegExp(this._escapeRegex(query), caseSensitive ? 'g' : 'gi'); }
    catch { return 0; }

    let count = 0;
    for (const e of entries) {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      const tr = this.translations[key];
      if (tr && re.test(tr)) {
        re.lastIndex = 0;
        this.translations[key] = tr.replace(re, replacement);
        count++;
      }
    }
    this._autoSave();
    return count;
  }

  // ══════════════════════════════════════════
  //  EXPORT
  // ══════════════════════════════════════════

  exportTranslations(entries, format = 'json') {
    if (format === 'json') {
      const data = entries.map(e => ({
        table: e.table, row: e.rowIndex, column: e.column,
        original: e.original,
        translation: this.translations[`${e.table}:${e.rowIndex}:${e.column}`] || '',
        status: this.statuses[`${e.table}:${e.rowIndex}:${e.column}`] || 'untranslated'
      }));
      return JSON.stringify(data, null, 2);
    }
    if (format === 'csv') {
      let csv = 'Table,Row,Column,Original,Translation,Status\n';
      for (const e of entries) {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        csv += `"${e.table}",${e.rowIndex},"${e.column}","${(e.original||'').replace(/"/g,'""')}","${(this.translations[key]||'').replace(/"/g,'""')}","${this.statuses[key]||'untranslated'}"\n`;
      }
      return csv;
    }
    if (format === 'txt') {
      return entries.map(e => {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        return `[${e.table}:${e.rowIndex}:${e.column}]\nEN: ${e.original}\nAR: ${this.translations[key] || ''}\n`;
      }).join('\n');
    }
    return '';
  }

  importTranslations(text) {
    // Try JSON first
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data)) {
        let count = 0;
        for (const item of data) {
          if (item.table !== undefined && item.translation) {
            const key = `${item.table}:${item.row}:${item.column}`;
            this.translations[key] = item.translation;
            this.statuses[key] = item.status || 'translated';
            count++;
          }
        }
        this._autoSave();
        return count;
      }
    } catch {}

    // Try TSV/CSV (key\ttranslation or key,translation)
    const lines = text.split('\n').filter(l => l.trim());
    let count = 0;
    for (const line of lines) {
      // Skip header lines
      if (line.startsWith('Key') || line.startsWith('key') || line.startsWith('#')) continue;
      const sep = line.includes('\t') ? '\t' : ',';
      const parts = line.split(sep);
      if (parts.length >= 2) {
        const key = parts[0].trim().replace(/^"|"$/g, '');
        const translation = parts[parts.length >= 3 ? 2 : 1].trim().replace(/^"|"$/g, '');
        if (key.includes(':') && translation) {
          this.translations[key] = translation;
          this.statuses[key] = 'translated';
          count++;
        }
      }
    }
    this._autoSave();
    return count;
  }

  /**
   * Export all English source texts for external translation
   * Format: TSV with key + original text (easy to paste into any translation tool)
   */
  exportSourceTexts(entries, format = 'tsv') {
    if (format === 'tsv') {
      let tsv = 'Key\tOriginal\tTranslation\n';
      for (const e of entries) {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        const tr = this.translations[key] || '';
        tsv += `${key}\t${(e.original || '').replace(/\t/g, ' ').replace(/\n/g, '\\n')}\t${tr.replace(/\t/g, ' ').replace(/\n/g, '\\n')}\n`;
      }
      return tsv;
    }
    if (format === 'json') {
      return JSON.stringify(entries.map(e => {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        return { key, original: e.original, translation: this.translations[key] || '' };
      }), null, 2);
    }
    // Plain text: one per line with separator
    return entries.map(e => {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      return `${key}|||${e.original}|||${this.translations[key] || ''}`;
    }).join('\n');
  }

  /**
   * Export only entries that have Arabic translations
   */
  exportArabicOnly(entries, format = 'json') {
    const translated = entries.filter(e => {
      const key = `${e.table}:${e.rowIndex}:${e.column}`;
      return !!this.translations[key];
    });
    if (format === 'json') {
      return JSON.stringify(translated.map(e => {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        return {
          key, table: e.table, row: e.rowIndex, column: e.column,
          original: e.original, translation: this.translations[key],
          status: this.statuses[key] || 'translated'
        };
      }), null, 2);
    }
    if (format === 'csv') {
      let csv = 'Key,Table,Row,Column,Original,Translation,Status\n';
      for (const e of translated) {
        const key = `${e.table}:${e.rowIndex}:${e.column}`;
        csv += `"${key}","${e.table}",${e.rowIndex},"${e.column}","${(e.original||'').replace(/"/g,'""')}","${(this.translations[key]||'').replace(/"/g,'""')}","${this.statuses[key]||'translated'}"\n`;
      }
      return csv;
    }
    return this.exportTranslations(translated, format);
  }

  /**
   * Import translations from external tool output
   * Supports: JSON array, TSV (key\toriginal\ttranslation), pipe-separated (key|||original|||translation)
   */
  importExternalTranslations(text) {
    // Try JSON
    try {
      const data = JSON.parse(text);
      if (Array.isArray(data)) {
        let count = 0;
        for (const item of data) {
          const key = item.key || (item.table !== undefined ? `${item.table}:${item.row}:${item.column}` : null);
          const tr = item.translation || item.ar || item.arabic || '';
          if (key && tr) {
            this.translations[key] = tr;
            this.statuses[key] = item.status || 'translated';
            count++;
          }
        }
        this._autoSave();
        return count;
      }
    } catch {}

    // Try TSV / pipe-separated
    const lines = text.split('\n').filter(l => l.trim());
    let count = 0;
    for (const line of lines) {
      if (line.startsWith('Key') || line.startsWith('key') || line.startsWith('#')) continue;

      let key = '', translation = '';
      if (line.includes('|||')) {
        const parts = line.split('|||');
        key = parts[0].trim();
        translation = (parts[2] || parts[1] || '').trim();
      } else {
        const sep = line.includes('\t') ? '\t' : ',';
        const parts = line.split(sep);
        if (parts.length >= 2) {
          key = parts[0].trim().replace(/^"|"$/g, '');
          // Last non-empty field is the translation
          translation = (parts.length >= 3 ? parts[2] : parts[1]).trim().replace(/^"|"$/g, '');
        }
      }

      if (key && key.includes(':') && translation) {
        this.translations[key] = translation.replace(/\\n/g, '\n');
        this.statuses[key] = 'translated';
        count++;
      }
    }
    this._autoSave();
    return count;
  }

  // ══════════════════════════════════════════
  //  PROJECT SAVE/LOAD
  // ══════════════════════════════════════════

  saveProject() {
    return JSON.stringify({
      version: 2,
      translations: this.translations,
      statuses: this.statuses,
      glossary: [...this.glossary.values()],
      memory: [...this.memory.entries()],
      timestamp: new Date().toISOString()
    }, null, 2);
  }

  loadProject(json) {
    try {
      const data = JSON.parse(json);
      if (data.translations) this.translations = data.translations;
      if (data.statuses) this.statuses = data.statuses;
      if (data.glossary) {
        this.glossary.clear();
        for (const t of data.glossary) this.glossary.set(t.en.toLowerCase(), t);
      }
      if (data.memory) {
        this.memory.clear();
        for (const [k, v] of data.memory) this.memory.set(k, v);
      }
      this._autoSave();
      return true;
    } catch { return false; }
  }

  // ══════════════════════════════════════════
  //  STATS
  // ══════════════════════════════════════════

  getStats(entries) {
    let translated = 0, review = 0, approved = 0;
    for (const e of entries) {
      const s = this.statuses[`${e.table}:${e.rowIndex}:${e.column}`];
      if (s === 'translated') translated++;
      else if (s === 'review') review++;
      else if (s === 'approved') approved++;
    }
    return { total: entries.length, translated, review, approved, untranslated: entries.length - translated - review - approved };
  }

  // ══════════════════════════════════════════
  //  STORAGE
  // ══════════════════════════════════════════

  _autoSave() {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._saveToStorage(), 1500);
  }

  _saveToStorage() {
    try {
      localStorage.setItem('xc2_translations', JSON.stringify(this.translations));
      localStorage.setItem('xc2_statuses', JSON.stringify(this.statuses));
    } catch {}
  }

  _saveGlossary() {
    try { localStorage.setItem('xc2_glossary', JSON.stringify([...this.glossary.values()])); } catch {}
  }

  _saveMemory() {
    try { localStorage.setItem('xc2_memory', JSON.stringify([...this.memory.entries()])); } catch {}
  }

  _loadFromStorage() {
    try {
      const tr = localStorage.getItem('xc2_translations');
      if (tr) this.translations = JSON.parse(tr);
      const st = localStorage.getItem('xc2_statuses');
      if (st) this.statuses = JSON.parse(st);
      const gl = localStorage.getItem('xc2_glossary');
      if (gl) for (const t of JSON.parse(gl)) this.glossary.set(t.en.toLowerCase(), t);
      const mem = localStorage.getItem('xc2_memory');
      if (mem) for (const [k, v] of JSON.parse(mem)) this.memory.set(k, v);
    } catch {}
  }

  // ══════════════════════════════════════════
  //  UTILS
  // ══════════════════════════════════════════

  _escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  _similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const la = a.length, lb = b.length;
    const max = Math.max(la, lb);
    if (max === 0) return 1;
    const d = this._levenshtein(a, b);
    return 1 - d / max;
  }

  _levenshtein(a, b) {
    const la = a.length, lb = b.length;
    const dp = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
    for (let i = 0; i <= la; i++) dp[i][0] = i;
    for (let j = 0; j <= lb; j++) dp[0][j] = j;
    for (let i = 1; i <= la; i++)
      for (let j = 1; j <= lb; j++)
        dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] !== b[j-1] ? 1 : 0));
    return dp[la][lb];
  }

  _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
}

window.TranslatorEngine = TranslatorEngine;
