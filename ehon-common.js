/**
 * 本棚・絵本リーダー共通ユーティリティ（第2版）
 * library.json の読み込み、多言語リスト管理、localStorage への進捗・設定保存を行う
 */
window.EhonLib = (() => {
  const PROGRESS_KEY = 'ehon_shelf_progress_v1';
  const SETTINGS_KEY = 'ehon_reader_settings_v2';
  const LEGACY_SETTINGS_KEY = 'ehon_reader_settings_v1';

  const DEFAULT_VOICES = [
    { id: 'v01', label: 'あたたかい女性（えほん音声）', dir: 'v01', gender: 'female' },
    { id: 'v03', label: 'やさしい女性（えほん音声）', dir: 'v03', gender: 'female' },
    { id: 'v02', label: 'おだやかな男性（えほん音声）', dir: 'v02', gender: 'male' }
  ];

  // 最低限対応する14言語（library.json に languages があれば追加・上書き可）
  const DEFAULT_LANGUAGES = [
    { code: 'en', label: 'English', bcp47: 'en-US', aliases: ['en'], wordHighlight: true },
    { code: 'ja', label: '日本語', bcp47: 'ja-JP', aliases: ['ja'], wordHighlight: false },
    { code: 'zh', label: '中文（简体）', bcp47: 'zh-CN', aliases: ['zh-cn', 'zh-hans', 'zh'], wordHighlight: false },
    { code: 'ko', label: '한국어', bcp47: 'ko-KR', aliases: ['ko'], wordHighlight: false },
    { code: 'es', label: 'Español', bcp47: 'es-ES', aliases: ['es'], wordHighlight: true },
    { code: 'fr', label: 'Français', bcp47: 'fr-FR', aliases: ['fr'], wordHighlight: true },
    { code: 'pt', label: 'Português', bcp47: 'pt-BR', aliases: ['pt'], wordHighlight: true },
    { code: 'vi', label: 'Tiếng Việt', bcp47: 'vi-VN', aliases: ['vi'], wordHighlight: true },
    { code: 'fil', label: 'Filipino', bcp47: 'fil-PH', aliases: ['fil', 'tl'], wordHighlight: true },
    { code: 'id', label: 'Bahasa Indonesia', bcp47: 'id-ID', aliases: ['id', 'in'], wordHighlight: true },
    { code: 'th', label: 'ไทย', bcp47: 'th-TH', aliases: ['th'], wordHighlight: false },
    { code: 'hi', label: 'हिन्दी', bcp47: 'hi-IN', aliases: ['hi'], wordHighlight: false },
    { code: 'de', label: 'Deutsch', bcp47: 'de-DE', aliases: ['de'], wordHighlight: true },
    { code: 'it', label: 'Italiano', bcp47: 'it-IT', aliases: ['it'], wordHighlight: true }
  ];

  function mergeLanguages(customList) {
    const map = new Map();
    DEFAULT_LANGUAGES.forEach((l) => map.set(l.code, { ...l }));
    if (Array.isArray(customList)) {
      customList.forEach((raw) => {
        if (!raw || !raw.code) return;
        const code = String(raw.code).trim();
        const prev = map.get(code) || {};
        map.set(code, {
          code,
          label: raw.label || prev.label || code,
          bcp47: raw.bcp47 || prev.bcp47 || code,
          aliases: Array.isArray(raw.aliases) ? raw.aliases : (prev.aliases || [code.toLowerCase()]),
          wordHighlight: typeof raw.wordHighlight === 'boolean'
            ? raw.wordHighlight
            : (typeof prev.wordHighlight === 'boolean' ? prev.wordHighlight : true)
        });
      });
    }
    return Array.from(map.values());
  }

  async function loadLibrary() {
    const res = await fetch('library.json', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('library.json の読み込みに失敗しました (' + res.status + ')');
    }
    const data = await res.json();
    const languages = mergeLanguages(data.languages);
    const books = (data.books || []).map((b) => normalizeBook(b, languages));
    return {
      title: data.title || 'えほんの本棚',
      subtitle: data.subtitle || 'すきな おはなしと ことばを えらんでね',
      languages,
      books
    };
  }

  function normalizeBook(raw, globalLanguages = DEFAULT_LANGUAGES) {
    const folder = raw.folder || raw.id || '';
    const imgDir = raw.imgDir || 'ink';
    const legacyVoices = Array.isArray(raw.voices) && raw.voices.length
      ? raw.voices.map((v) => ({
          id: v.id,
          label: v.label || v.id,
          dir: v.dir || v.id,
          gender: v.gender || ''
        }))
      : DEFAULT_VOICES;

    const voicesByLang = {};
    if (raw.voicesByLang && typeof raw.voicesByLang === 'object') {
      Object.entries(raw.voicesByLang).forEach(([langCode, list]) => {
        if (Array.isArray(list)) {
          voicesByLang[langCode] = list.map((v) => ({
            id: v.id,
            label: v.label || v.id,
            dir: v.dir || v.id,
            gender: v.gender || ''
          }));
        }
      });
    }
    if (!voicesByLang.en && !raw.comingSoon) {
      voicesByLang.en = legacyVoices;
    }

    const shelfNum = Number(raw.shelf);
    return {
      id: raw.id || folder,
      title: raw.title || raw.titleJa || raw.id || 'Untitled',
      titleJa: raw.titleJa || raw.title || '',
      folder,
      imgDir,
      cover: raw.cover || (folder ? `${folder}/${imgDir}/p01.jpg` : ''),
      pages: Number(raw.pages) || 0,
      age: raw.age || '3さい〜',
      badge: raw.badge || (raw.comingSoon ? 'もうすぐ' : 'えほん'),
      spineColor: raw.spineColor || '#8f342b',
      spineAccent: raw.spineAccent || '#e6c278',
      ribbonColor: raw.ribbonColor || '#a62639',
      bgmTheme: raw.bgmTheme || '',
      description: raw.description || '',
      comingSoon: Boolean(raw.comingSoon),
      shelf: Number.isFinite(shelfNum) && shelfNum >= 1 ? Math.floor(shelfNum) : null,
      voices: legacyVoices,
      voicesByLang,
      languages: Array.isArray(raw.languages) ? mergeLanguages([...globalLanguages, ...raw.languages]) : globalLanguages
    };
  }

  function matchVoicesForLang(allSystemVoices, langMeta) {
    if (!Array.isArray(allSystemVoices) || !langMeta) return [];
    const targetBcp = (langMeta.bcp47 || langMeta.code).toLowerCase();
    const aliases = (langMeta.aliases || [langMeta.code]).map((a) => a.toLowerCase());

    const scored = [];
    for (const v of allSystemVoices) {
      const vl = (v.lang || '').replace(/_/g, '-').toLowerCase();
      if (!vl) continue;

      let score = 0;
      if (vl === targetBcp) {
        score = 100;
      } else if (aliases.some((a) => vl === a || vl.startsWith(a + '-'))) {
        score = 80;
      } else if (vl.split('-')[0] === langMeta.code.toLowerCase()) {
        score = 70;
      }
      // 簡体字中文に繁体字(tw/hk)が混ざった場合は優先度を下げる
      if (langMeta.code === 'zh' && (vl.includes('tw') || vl.includes('hk') || vl.includes('hant'))) {
        score = Math.min(score, 20);
      }
      if (score > 0) {
        // 定番の自然な読み上げ声を上位、キャラクター/エフェクト声を後ろにする
        const nameLower = (v.name || '').toLowerCase();
        const preferredNames = ['kyoko', 'otoya', 'yuna', 'sora', 'samantha', 'daniel', 'karen', 'tingting', 'meijia', 'monica', 'mónica', 'paulina', 'thomas', 'amelie', 'amélie', 'luciana', 'joana', 'linh', 'damayanti', 'kanya', 'lekha', 'anna', 'alice'];
        const noveltyNames = ['eddy', 'flo', 'grandma', 'grandpa', 'reed', 'rocko', 'sandy', 'shelley', 'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'good news', 'jester', 'organ', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox'];
        if (preferredNames.some((p) => nameLower.startsWith(p))) score += 25;
        if (noveltyNames.some((n) => nameLower.startsWith(n))) score -= 25;
        scored.push({ voice: v, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.voice.localService !== b.voice.localService) return a.voice.localService ? -1 : 1;
      return a.voice.name.localeCompare(b.voice.name);
    });

    return scored.map((s) => s.voice);
  }

  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJsonStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // プライベートブラウズ等で保存できない場合は無視
    }
  }

  function getAllProgress() {
    return readJsonStorage(PROGRESS_KEY, {});
  }

  function getBookProgress(bookId) {
    const map = getAllProgress();
    return map[bookId] || null;
  }

  function saveBookProgress(bookId, pageIndex, totalPages, finished = false) {
    if (!bookId) return;
    const map = getAllProgress();
    map[bookId] = {
      page: Math.max(0, Number(pageIndex) || 0),
      total: Number(totalPages) || 0,
      finished: Boolean(finished),
      updatedAt: Date.now()
    };
    writeJsonStorage(PROGRESS_KEY, map);
  }

  function clearBookProgress(bookId) {
    const map = getAllProgress();
    delete map[bookId];
    writeJsonStorage(PROGRESS_KEY, map);
  }

  function getSettings() {
    const saved = readJsonStorage(SETTINGS_KEY, null);
    if (saved) {
      if (!saved.voiceUpgradeV3) {
        const cleaned = {};
        if (saved.voicesByLang && typeof saved.voicesByLang === 'object') {
          Object.entries(saved.voicesByLang).forEach(([k, v]) => {
            // 端末音声の自動選択が残っている場合、新設の自然なえほん音声を初期選択させるためリセット
            if (typeof v === 'string' && v.startsWith('file:')) {
              cleaned[k] = v;
            }
          });
        }
        const upgraded = {
          readLang: saved.readLang || 'en',
          subLang: saved.subLang !== undefined ? saved.subLang : 'ja',
          voicesByLang: cleaned,
          speed: Number(saved.speed) || 1,
          autoPlay: Boolean(saved.autoPlay),
          bgm: saved.bgm !== undefined ? Boolean(saved.bgm) : true,
          se: saved.se !== undefined ? Boolean(saved.se) : true,
          voiceUpgradeV3: true
        };
        writeJsonStorage(SETTINGS_KEY, upgraded);
        return upgraded;
      }
      return {
        readLang: saved.readLang || 'en',
        subLang: saved.subLang !== undefined ? saved.subLang : 'ja',
        voicesByLang: saved.voicesByLang && typeof saved.voicesByLang === 'object' ? saved.voicesByLang : {},
        speed: Number(saved.speed) || 1,
        autoPlay: Boolean(saved.autoPlay),
        bgm: saved.bgm !== undefined ? Boolean(saved.bgm) : true,
        se: saved.se !== undefined ? Boolean(saved.se) : true,
        voiceUpgradeV3: true
      };
    }

    // 第1版からの引き継ぎ
    const legacy = readJsonStorage(LEGACY_SETTINGS_KEY, {});
    const legacyMode = legacy.langMode || (localStorage.getItem('ehonJ') === '0' ? 'en' : 'both');
    const readLang = legacyMode === 'ja' ? 'ja' : 'en';
    const subLang = legacyMode === 'both' ? 'ja' : 'none';
    const legacyVoice = legacy.voice || localStorage.getItem('ehonV') || 'v01';
    return {
      readLang,
      subLang,
      voicesByLang: { en: `file:${legacyVoice}` },
      speed: Number(legacy.speed || localStorage.getItem('ehonS') || 1),
      autoPlay: Boolean(legacy.autoPlay),
      bgm: true,
      se: true,
      voiceUpgradeV3: true
    };
  }

  function saveSettings(patch) {
    const cur = getSettings();
    const next = {
      ...cur,
      ...patch,
      voicesByLang: {
        ...(cur.voicesByLang || {}),
        ...((patch && patch.voicesByLang) || {})
      },
      voiceUpgradeV3: true
    };
    writeJsonStorage(SETTINGS_KEY, next);
    return next;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  return {
    DEFAULT_LANGUAGES,
    loadLibrary,
    normalizeBook,
    matchVoicesForLang,
    getAllProgress,
    getBookProgress,
    saveBookProgress,
    clearBookProgress,
    getSettings,
    saveSettings,
    esc,
    pad2
  };
})();
