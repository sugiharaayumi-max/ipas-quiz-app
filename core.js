// core.js：純邏輯（題庫整理、作答紀錄、錯題本、今晚報告）。
// 瀏覽器（app.js）與 node 測試（tests/）共用，這裡不碰 DOM、不碰網路、不讀時鐘。

// 中級、初級都有「科目1」「科目2」：配科目一定要連 level 一起比。中級排前面（報告、統計、題庫順序都照這個）。
export const LEVELS = ['中級', '初級'];
export const SUBJECTS = [
  { code: 'L21', level: '中級', tag: '必考', name: '人工智慧技術應用與規劃', match: '科目1' },
  { code: 'L22', level: '中級', tag: '大數據', name: '大數據處理分析與應用', match: '科目2' },
  { code: 'L23', level: '中級', tag: '機器學習', name: '機器學習技術與應用', match: '科目3' },
  { code: 'L11', level: '初級', tag: '基礎概論', name: '人工智慧基礎概論', match: '科目1' },
  { code: 'L12', level: '初級', tag: '生成式 AI', name: '生成式AI應用與規劃', match: '科目2' },
];
export const subjectsOf = (level) => SUBJECTS.filter((s) => s.level === level);
const MID = subjectsOf('中級'); // 非官方自編題只收中級三科
const isBeginner = (x) => !!x && (x.level === '初級' || SUBJECTS.some((s) => s.code === x.subj && s.level === '初級'));

export const BOOK_EXIT_STREAK = 2; // 錯題本：連對幾次才移出
export const VOICE_RESULTS = ['獨立答對', '提示後答對', '仍混淆'];

const LETTERS = ['A', 'B', 'C', 'D'];
const TZ = 8 * 3600e3; // 台灣時間，沒有日光節約
const DAY_CUT = 4 * 3600e3; // 凌晨 4 點前算前一天（熬夜刷題不會被切成兩天）
const DAY = 86400e3;
const FIG_KIND = { code: '程式碼', table: '表格', chart: '圖表', mixed: '程式碼與結果' };

// ---------- 時間 ----------
const p2 = (n) => String(n).padStart(2, '0');
export const dayKey = (ts) => Math.floor((ts + TZ - DAY_CUT) / DAY);
export function fmtTime(ts) {
  const d = new Date(ts + TZ);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}
export function fmtDay(key) {
  const d = new Date(key * DAY);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

// ---------- 題庫 ----------
// upstream：yazelin/ipas-ai-quiz 的 questions.json；overlay：自己補的附圖文字版與主題名稱。
export function buildBank(upstream, overlay) {
  const figs = (overlay && overlay.figures) || {};
  const topics = (overlay && overlay.topics) || {};
  const out = [];
  for (const q of (upstream && upstream.questions) || []) {
    const s = SUBJECTS.find((x) => x.level === q.level && String(q.subject || '').startsWith(x.match));
    if (!s || !q.id) continue;
    if (!Array.isArray(q.options) || q.options.length < 2) continue;
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) continue;
    const t = topics[q.id] || {};
    const upChapter = q.chapter && !String(q.chapter).startsWith('科目') ? q.chapter : '';
    out.push({
      id: q.id,
      subj: s.code,
      level: s.level,
      round: q.round || '',
      chapter: upChapter || t.chapter || '',
      topic: q.topic || t.topic || '',
      q: q.question || '',
      opts: q.options.map(String),
      ans: q.answer,
      exp: q.explanation || '',
      img: q.image || '',
      fig: figs[q.id] || null,
    });
  }
  // 原作者的檔案初級排在前面；這裡改成中級在前（同一級別裡維持原順序）
  return LEVELS.flatMap((lv) => out.filter((q) => q.level === lv));
}

export const conceptOf = (q) => q.topic || q.chapter || '未分類';

// ---------- 非官方自編題（網友自己出的練習題，不是 iPAS 官方試題）----------
// 跟官方題放在同一個 bank 裡，用 q.ext 分辨。「刷新題」「隨機抽題」只出官方題；「練自編題」只出自編題；錯題本兩種混在一起。
// 題目 ID 加 x- 前綴：不會跟官方題撞，而且接收端只收英數字與 -_（中文 ID 會被濾掉）。
export const EXT_PREFIX = 'x-';
export const isExt = (q) => !!(q && q.ext);
const bySrc = (bank, src) => (src === 'all' ? bank : bank.filter((q) => (src === 'ext') === isExt(q)));

// 評鑑內容（官方 115.06 評鑑範圍）：自編題的概念名稱用這個，跟學習指引的節一一對應
export const EVAL_CONTENT = {
  L21101: '自然語言處理技術與應用', L21102: '電腦視覺技術與應用', L21103: '生成式 AI 技術與應用', L21104: '多模態人工智慧應用',
  L21201: 'AI 導入評估', L21202: 'AI 導入規劃', L21203: 'AI 風險管理',
  L21301: '數據準備與模型選擇', L21302: 'AI 技術系統集成與部署',
  L22101: '敘述性統計與資料摘要技術', L22102: '機率分佈與資料分佈模型', L22103: '假設檢定與統計推論',
  L22201: '數據收集與清理', L22202: '數據儲存與管理', L22203: '數據處理技術與工具',
  L22301: '統計學在大數據中的應用', L22302: '常見的大數據分析方法', L22303: '數據可視化工具',
  L22401: '大數據與機器學習', L22402: '大數據在鑑別式 AI 中的應用', L22403: '大數據在生成式 AI 中的應用', L22404: '大數據隱私保護、安全與合規',
  L23101: '機率／統計之機器學習基礎應用', L23102: '線性代數之機器學習基礎應用', L23103: '數值優化技術與方法',
  L23201: '機器學習原理與技術', L23202: '常見機器學習演算法', L23203: '深度學習原理與框架',
  L23301: '數據準備與特徵工程', L23302: '模型選擇與架構設計', L23303: '模型訓練、評估與驗證', L23304: '模型調整與優化',
  L23401: '數據隱私、安全與合規', L23402: '演算法偏見與公平性',
};

// 外部 HTML → 純文字段落。不用 DOM、不留任何標籤：畫面一律用 esc() 當文字顯示，外部 HTML 沒有機會被執行。
// 回傳 [{ code: false, text }, { code: true, text }]：code 是 <pre> 裡的程式碼，保留原本的換行與縮排。
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEnt = (s) =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : m;
  });
const DROP_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'svg', 'math', 'noscript', 'textarea', 'title', 'head', 'select', 'button']);
const BREAK_TAGS = new Set(['p', 'div', 'br', 'tr', 'table', 'ul', 'ol', 'blockquote', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'figure', 'figcaption', 'dl', 'dt', 'dd']);

export function htmlToBlocks(html) {
  const blocks = [];
  let cur = '';
  let pre = null; // 在 <pre> 裡面時是字串
  let drop = null; // 在 <script> 這類標籤裡面時是標籤名稱，裡面的字全部丟掉
  const lists = [];
  const flush = () => {
    const text = cur
      .split('\n')
      .map((l) => l.replace(/ {2,}/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
    if (text) blocks.push({ code: false, text });
    cur = '';
  };
  const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>|<|[^<]+/g;
  for (const m of String(html || '').matchAll(re)) {
    const [tok, close, rawName] = m;
    if (tok.startsWith('<!--')) continue;
    const name = rawName && rawName.toLowerCase();
    if (drop) {
      if (name === drop && close) drop = null;
      continue;
    }
    if (name) {
      if (DROP_TAGS.has(name)) {
        if (!close && !tok.endsWith('/>')) drop = name;
        continue;
      }
      if (name === 'pre') {
        if (!close && pre == null) {
          flush();
          pre = '';
        } else if (close && pre != null) {
          const code = pre.replace(/^\r?\n/, '').replace(/\s+$/, '');
          if (code) blocks.push({ code: true, text: code });
          pre = null;
        }
        continue;
      }
      if (pre != null) {
        if (name === 'br') pre += '\n';
        continue;
      }
      if (name === 'ol' || name === 'ul') {
        if (close) lists.pop();
        else lists.push({ ol: name === 'ol', n: 0 });
      }
      if (name === 'li' && !close) {
        const l = lists[lists.length - 1];
        cur += '\n' + (l && l.ol ? `${++l.n}. ` : '・');
      } else if (name === 'td' || name === 'th') cur += ' ';
      else if (BREAK_TAGS.has(name)) cur += '\n';
      continue; // 其他標籤（code、strong、span…）只拿掉標籤、留下裡面的字
    }
    const text = decodeEnt(tok);
    if (pre != null) pre += text;
    else cur += text.replace(/[ \t\r\n\f]+/g, ' '); // 跟瀏覽器一樣：原始碼裡的換行當空白
  }
  if (pre != null && pre.trim()) blocks.push({ code: true, text: pre.replace(/^\r?\n/, '').replace(/\s+$/, '') });
  flush();
  return blocks;
}

export const htmlToText = (html) =>
  htmlToBlocks(html)
    .map((b) => b.text)
    .join('\n');

const toOpts = (o) => (o && typeof o === 'object' ? LETTERS.filter((k) => typeof o[k] === 'string') : []);

// zero2005x 有 18 題用 $…$ 寫數學式（$\alpha$、$Q_3 + 1.5 \times IQR$）：轉成手機上看得懂、GPT 唸得出來的符號
const TEX = {
  times: '×', div: '÷', pm: '±', ge: '≥', geq: '≥', le: '≤', leq: '≤', neq: '≠', approx: '≈', to: '→', infty: '∞',
  sum: 'Σ', Sigma: 'Σ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ',
  lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', phi: 'φ', log: 'log', ln: 'ln', exp: 'exp', cdot: '·', ldots: '…', cdots: '⋯',
};
export const texInline = (s) =>
  String(s).replace(/\$([^$\n]{1,160})\$/g, (_, t) =>
    t
      .replace(/\\text\{([^}]*)\}/g, '$1')
      .replace(/\\([%_{}$#&])/g, '$1')
      .replace(/\\([A-Za-z]+)/g, (m, c) => TEX[c] ?? c)
      .replace(/\^\{([^}]{2,})\}/g, '^($1)')
      .replace(/[{}]/g, ''),
  );

// 原作者那版轉檔轉壞的地方（固定版本，所以可以逐題補）：「99.6%」的「99.」被當成編號清單
const ZERO_FIX = { 'SIM-L22302-004': ['模型達到\n1. 6%', '模型達到 99.6%'] };

// zero2005x/ipasAI 的 docs/data/quiz_bank.json：只取中級三科（volume L21／L22／L23）。
// 題組（setTitle 相同的幾題）每一題的題幹都附了完整的共用程式，可以各自單獨出，不用綁在一起照順序。
export function buildExtZero(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || !MID.some((s) => s.code === x.volume)) continue; // 這份也有 L11、L12，只取中級
    if (typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{1,30}$/.test(x.id)) continue;
    const keys = toOpts(x.options);
    const ans = keys.indexOf(x.answer);
    if (keys.length < 2 || ans < 0) continue;
    const code = String(x.code || '').split(/[、,，\s]/)[0];
    const name = EVAL_CONTENT[code] || String(x.chapterTitle || '').replace(/^第\s*\d+\s*章\s*/, '');
    let blocks = x.stemHtml ? htmlToBlocks(x.stemHtml) : [{ code: false, text: String(x.stemText || '') }];
    const fix = ZERO_FIX[x.id];
    if (fix) {
      const joined = blocks.map((b) => b.text).join('\n');
      if (blocks.every((b) => !b.code) && joined.includes(fix[0])) blocks = [{ code: false, text: joined.replace(fix[0], fix[1]) }];
    }
    const optHtml = x.optionsHtml && typeof x.optionsHtml === 'object' ? x.optionsHtml : {};
    blocks = blocks.map((b) => (b.code ? b : { code: false, text: texInline(b.text) }));
    out.push({
      id: `${EXT_PREFIX}zero-${x.id}`,
      subj: x.volume,
      level: '中級',
      round: '',
      chapter: EVAL_CONTENT[code] ? `${code} ${name}` : name,
      topic: name,
      q: blocks.map((b) => b.text).join('\n'),
      blocks,
      opts: keys.map((k) => texInline(typeof optHtml[k] === 'string' ? htmlToText(optHtml[k]) : x.options[k])),
      ans,
      exp: texInline(htmlToText(x.explanationHtml || '')),
      img: '',
      fig: null,
      ext: { who: 'zero2005x', label: '非官方・zero2005x' },
    });
  }
  return out;
}

// alvinlin/iPAS-AIAP-Exam-Site 的 exam/data/questions-derived.js：內容是 `const DERIVED_BANK = [ ... ];`。
// 不執行這支 JS：只取第一個 [ 到最後一個 ] 當 JSON 解析。
export function parseAlvinJs(text) {
  const s = String(text || '');
  const a = s.indexOf('[');
  const b = s.lastIndexOf(']');
  if (a < 0 || b <= a) throw new Error('alvin-format');
  const arr = JSON.parse(s.slice(a, b + 1));
  if (!Array.isArray(arr)) throw new Error('alvin-format');
  return arr;
}

// sec31、sec4-3 → 學習指引第 3.1、4.3 節 → 評鑑內容代號（第 3 章起算：科目一 3–5 章、科目二三 3–6 章）
export function alvinCode(subject, sec) {
  const m = /^sec(\d)-?(\d)$/.exec(String(sec || ''));
  if (!m || ![1, 2, 3].includes(subject)) return '';
  const code = `L2${subject}${Number(m[1]) - 2}0${m[2]}`;
  return EVAL_CONTENT[code] ? code : '';
}

// 有 fig（附圖／附表）的題目排除，只收純文字就能作答的
export function buildExtAlvin(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || x.fig) continue;
    const m = /^延-中([123])-q(\d{1,4})$/.exec(String(x.id || ''));
    if (!m || Number(m[1]) !== x.subject) continue;
    const keys = toOpts(x.opts);
    const ans = keys.indexOf(x.answer);
    if (keys.length < 2 || ans < 0 || typeof x.stem !== 'string') continue;
    const code = alvinCode(x.subject, x.sec);
    const name = code ? EVAL_CONTENT[code] : '';
    out.push({
      id: `${EXT_PREFIX}alvin-${m[1]}-${m[2]}`,
      subj: MID[x.subject - 1].code,
      level: '中級',
      round: '',
      chapter: code ? `${code} ${name}` : '',
      topic: name,
      q: x.stem,
      blocks: null,
      opts: keys.map((k) => x.opts[k]),
      ans,
      exp: typeof x.exp === 'string' ? x.exp : '',
      img: '',
      fig: null,
      ext: { who: 'alvinlin', label: '非官方・alvinlin' },
    });
  }
  return out;
}
export const optLabel = (q, i) => (i >= 0 && i < q.opts.length ? `(${LETTERS[i] || i + 1}) ${q.opts[i]}` : '（沒有紀錄）');

// ---------- 作答紀錄 ----------
// attempts：{ 題目ID: [[時間ms, 選了第幾個選項], ...] }，只存事實，其他都用算的。
export function addAttempt(attempts, qid, choice, ts) {
  const list = (attempts[qid] || []).slice();
  list.push([ts, choice]);
  list.sort((a, b) => a[0] - b[0]);
  return { ...attempts, [qid]: list };
}

export function mergeAttempts(a, b) {
  const out = {};
  for (const src of [a || {}, b || {}]) {
    for (const [id, list] of Object.entries(src)) {
      if (!Array.isArray(list)) continue;
      const seen = out[id] || (out[id] = new Map());
      for (const it of list) {
        if (!Array.isArray(it) || typeof it[0] !== 'number' || typeof it[1] !== 'number') continue;
        if (!seen.has(it[0])) seen.set(it[0], it[1]);
      }
    }
  }
  const res = {};
  for (const [id, m] of Object.entries(out)) {
    if (m.size) res[id] = [...m.entries()].sort((x, y) => x[0] - y[0]);
  }
  return res;
}

export function countAttempts(attempts) {
  let n = 0;
  for (const list of Object.values(attempts || {})) n += list.length;
  return n;
}

export function attemptsSince(attempts, ts) {
  const out = {};
  for (const [id, list] of Object.entries(attempts || {})) {
    const part = list.filter((it) => it[0] > ts);
    if (part.length) out[id] = part;
  }
  return out;
}

export function maxTs(attempts) {
  let m = 0;
  for (const list of Object.values(attempts || {})) for (const it of list) if (it[0] > m) m = it[0];
  return m;
}

// ---------- 錯因（Ivy 答錯當下自己選的原因）----------
// 接收端只收 { ID: [[時間ms, 0–9 的整數], ...] }，所以錯因借用同一份 attempts，用假 ID 存：
//   key：y-<題目ID>；value：[[記下原因的時間ms, 原因代碼], ...]。
// 某一題第 k 次作答（時間 A，下一次作答時間 B，沒有就是無限大）的原因＝y- 清單裡時間在 (A, B) 之間的第一筆。
// 記下原因的時間一定要比那次答錯晚（答錯當下就同步過了，只送比上次同步新的）。
// 題庫走訪都是照 bank 的題目 ID 找，y- 開頭的 key 不會被當成題目。
export const WHY_PREFIX = 'y-';
export const WHY = [
  { code: 1, name: '題目看不懂' },
  { code: 2, name: '名詞沒概念' },
  { code: 3, name: '兩個選項搞混' },
  { code: 4, name: '粗心看錯' },
];
export const WHY_NAME = Object.fromEntries(WHY.map((w) => [w.code, w.name]));
export const whyKey = (qid) => WHY_PREFIX + qid;
export const isWhyKey = (id) => String(id).startsWith(WHY_PREFIX);

export function addWhy(attempts, qid, code, ts) {
  return addAttempt(attempts, whyKey(qid), code, ts);
}

// 題目 q 在時間 ts 那一次作答的原因代碼；答對、沒選原因、找不到那次作答都回 0
export function whyOf(q, attempts, ts) {
  const list = (attempts && attempts[q.id]) || [];
  const i = list.findIndex((it) => it[0] === ts);
  if (i < 0 || list[i][1] === q.ans) return 0;
  const next = i + 1 < list.length ? list[i + 1][0] : Infinity;
  const hit = ((attempts && attempts[whyKey(q.id)]) || []).find((it) => it[0] > ts && it[0] < next && WHY_NAME[it[1]]);
  return hit ? hit[1] : 0;
}

// ---------- 猜對（答對了，但 Ivy 自己標「猜的」）----------
// 跟錯因用同一條 y- 清單、同一種對應規則：某次「答對」之後、下一次作答之前有一筆代碼 5，那次就是猜對。
// 代碼 5 不在 WHY 裡：不會出現在錯因鍵、錯因統計，whyOf 也不認（whyOf 只看答錯的那次、只收 WHY_NAME 的代碼）。
// 猜對在錯題本裡等同答錯：題目進錯題本、連對次數歸零，之後要「有把握地」連對 2 次才移出。
export const GUESS_CODE = 5;

export function addGuess(attempts, qid, ts) {
  return addAttempt(attempts, whyKey(qid), GUESS_CODE, ts);
}

// 這一題哪幾次作答是猜對的：回傳那幾次作答時間的 Set。list：這題的作答；whyList：y- 清單
export function guessTimes(q, list, whyList) {
  const out = new Set();
  if (!whyList || !whyList.length) return out;
  const l = list || [];
  for (let i = 0; i < l.length; i++) {
    const [ts, c] = l[i];
    if (c !== q.ans) continue;
    const next = i + 1 < l.length ? l[i + 1][0] : Infinity;
    if (whyList.some((it) => it[0] > ts && it[0] < next && it[1] === GUESS_CODE)) out.add(ts);
  }
  return out;
}

// 題目 q 在時間 ts 那一次作答是不是猜對
export const guessOf = (q, attempts, ts) => guessTimes(q, attempts && attempts[q.id], attempts && attempts[whyKey(q.id)]).has(ts);

const WHY_ADVICE = {
  1: '主要卡在題目看不懂。今晚請 GPT 帶你把題目拆開：先找出題目到底在問什麼。',
  2: '主要卡在名詞沒概念。先不要硬刷，今晚請 GPT 從這幾個名詞的定義講起。',
  3: '主要卡在兩個選項搞混。今晚請 GPT 比較你選的和正解差在哪。',
  4: '主要是粗心看錯，概念是會的。作答前先看清楚題目問的是『正確』還是『錯誤』。',
};
// 同票時：先說哪幾種一樣多，再把各自的補法接在後面
const WHY_TIP = {
  1: '題目看不懂的，今晚請 GPT 帶你把題目拆開，先找出題目到底在問什麼。',
  2: '名詞沒概念的，先不要硬刷，今晚請 GPT 從這幾個名詞的定義講起。',
  3: '兩個選項搞混的，今晚請 GPT 比較你選的和正解差在哪。',
  4: '粗心看錯的，作答前先看清楚題目問的是『正確』還是『錯誤』。',
};

// 這一輪的錯因統計。items：這一輪每次作答 [{ q, ts, ok }]（照作答順序）。
// 回傳 { tries, wrong, reasons: [{ code, name, n, concepts }]（只列有的，照代碼順序）, none: { n, concepts }, top: [代碼], advice,
//         guess: { n, concepts }（答對但標了「猜的」；不算進 wrong、top、advice）}
export function roundWhy(items, attempts) {
  const tries = items.length;
  const by = new Map();
  const none = { n: 0, concepts: [] };
  const guess = { n: 0, concepts: [] };
  let wrong = 0;
  for (const { q, ts, ok } of items) {
    if (ok) {
      if (guessOf(q, attempts, ts)) {
        guess.n++;
        const c = conceptOf(q);
        if (!guess.concepts.includes(c)) guess.concepts.push(c);
      }
      continue;
    }
    wrong++;
    const code = whyOf(q, attempts, ts);
    let slot = none;
    if (code) {
      if (!by.has(code)) by.set(code, { code, name: WHY_NAME[code], n: 0, concepts: [] });
      slot = by.get(code);
    }
    slot.n++;
    const c = conceptOf(q);
    if (!slot.concepts.includes(c)) slot.concepts.push(c);
  }
  const reasons = WHY.filter((w) => by.has(w.code)).map((w) => by.get(w.code));
  const max = Math.max(0, ...reasons.map((r) => r.n));
  const top = reasons.filter((r) => r.n === max && max > 0).map((r) => r.code);
  let advice = '';
  if (wrong && !top.length) advice = '這一輪的錯題沒有選原因。';
  else if (top.length === 1) advice = WHY_ADVICE[top[0]];
  else if (top.length > 1) advice = `${top.map((c) => WHY_NAME[c]).join('、')}一樣多。${top.map((c) => WHY_TIP[c]).join('')}`;
  return { tries, wrong, reasons, none, top, advice, guess };
}

// 單題狀態。錯過（或猜對過）、且結尾還沒「有把握地」連對 BOOK_EXIT_STREAK 次 → 在錯題本裡。
// list：這題的作答；whyList：這題的 y- 清單（看哪幾次是猜對，沒給就當沒有猜對）。一般用 statOf(q, attempts)。
// wrong 只算真的選錯；guess 是猜對幾次。lastWrong：最近一次選錯；lastGuess：最近一次猜對；lastMiss：兩者較晚的那一次
// （lastMiss[1] === q.ans 就是猜對）。
export function qStat(q, list, whyList) {
  const guessed = guessTimes(q, list, whyList);
  let wrong = 0;
  let guess = 0;
  let streak = 0;
  let lastWrong = null;
  let lastGuess = null;
  for (const [ts, c] of list || []) {
    if (c !== q.ans) {
      wrong++;
      streak = 0;
      lastWrong = [ts, c];
    } else if (guessed.has(ts)) {
      guess++;
      streak = 0;
      lastGuess = [ts, c];
    } else streak++;
  }
  const n = (list || []).length;
  const lastMiss = !lastGuess || (lastWrong && lastWrong[0] > lastGuess[0]) ? lastWrong : lastGuess;
  return { n, wrong, guess, streak, inBook: wrong + guess > 0 && streak < BOOK_EXIT_STREAK, last: n ? list[n - 1] : null, lastWrong, lastGuess, lastMiss };
}
export const statOf = (q, attempts) => qStat(q, (attempts || {})[q.id], (attempts || {})[whyKey(q.id)]);

export function bookList(bank, attempts, subj) {
  return bank
    .filter((q) => (!subj || q.subj === subj) && statOf(q, attempts).inBook)
    .sort((a, b) => statOf(a, attempts).last[0] - statOf(b, attempts).last[0]);
}

// 選下一題。mode：new（沒做過的優先）／wrong（錯題本，官方與自編混在一起）／random／ext（自編題）。
// new、random 只出官方題。ext：先出沒做過的，都做過了就從最久沒碰的開始；seen 是這一輪出過的，同一輪不重複。
// rnd 預設 Math.random，測試可換。
export function pickNext({ bank, attempts, subj, mode, excludeId, seen, rnd = Math.random }) {
  const pool = bank.filter((q) => q.subj === subj && (mode === 'ext') === isExt(q));
  const pickRandom = (arr) => (arr.length ? arr[Math.floor(rnd() * arr.length)] : null);
  if (mode === 'ext') {
    const left = pool.filter((q) => !(seen && seen.has(q.id)) && q.id !== excludeId);
    const fresh = left.filter((q) => !(attempts[q.id] || []).length);
    if (fresh.length) return pickRandom(fresh);
    left.sort((a, b) => statOf(a, attempts).last[0] - statOf(b, attempts).last[0]);
    return left[0] || null;
  }
  if (mode === 'wrong') {
    const book = bookList(bank, attempts, subj);
    const rest = book.filter((q) => q.id !== excludeId);
    return rest[0] || book[0] || null;
  }
  if (mode === 'new') {
    const fresh = pool.filter((q) => !(attempts[q.id] || []).length);
    if (fresh.length) return pickRandom(fresh);
    // 全部做過了：挑最久沒碰的
    const rest = pool.filter((q) => q.id !== excludeId);
    rest.sort((a, b) => statOf(a, attempts).last[0] - statOf(b, attempts).last[0]);
    return rest[0] || pool[0] || null;
  }
  const rest = pool.filter((q) => q.id !== excludeId);
  return pickRandom(rest.length ? rest : pool);
}

// ---------- 讀一節再測（學習指引一節讀完，只出這一節對應的題）----------
// 一節的題目清單 questions：[{ id, concept, at }]（at 是閱讀內容裡那一段的錨點）。內容與清單都由接收端給，網站上沒有。
// 題庫這次沒讀到的題（例如自編題來源連不上）就不出，不算錯。
export function readingPool(bank, questions) {
  const byId = new Map(bank.map((q) => [q.id, q]));
  return (questions || []).map((x) => byId.get(x.id)).filter(Boolean);
}

// 同一輪每題只出一次：先出沒做過的（隨機），都做過了就從最久沒碰的開始
export function pickReading({ bank, attempts, questions, seen, rnd = Math.random }) {
  const left = readingPool(bank, questions).filter((q) => !(seen && seen.has(q.id)));
  const fresh = left.filter((q) => !(attempts[q.id] || []).length);
  if (fresh.length) return fresh[Math.floor(rnd() * fresh.length)];
  left.sort((a, b) => statOf(a, attempts).last[0] - statOf(b, attempts).last[0]);
  return left[0] || null;
}

// 這一輪的成績。items：這一輪每次作答 [{ id, ok, guess }]（guess：答對但標了「猜的」）。
// 回傳 { tries, right（實際選對，含猜對）, guess（其中猜的幾題）, wrong: [{ name, n, at }]（錯了的概念）,
//        miss: [{ name, n: 錯幾題, g: 猜對幾題, at }]（錯了或猜對的概念，結果頁列這個）}，概念照這一節內容的順序
export function readingResult(items, questions) {
  const info = new Map((questions || []).map((x) => [x.id, x]));
  const order = [...new Set((questions || []).map((x) => x.concept))];
  const wrong = new Map();
  const miss = new Map();
  let tries = 0;
  let right = 0;
  let guess = 0;
  const missOf = (x) => {
    if (!miss.has(x.concept)) miss.set(x.concept, { name: x.concept, n: 0, g: 0, at: x.at || '' });
    return miss.get(x.concept);
  };
  for (const it of items || []) {
    const x = info.get(it.id);
    if (!x) continue;
    tries++;
    if (it.ok) {
      right++;
      if (it.guess) {
        guess++;
        missOf(x).g++;
      }
    } else {
      const w = wrong.get(x.concept) || { name: x.concept, n: 0, at: x.at || '' };
      w.n++;
      wrong.set(x.concept, w);
      missOf(x).n++;
    }
  }
  const pick = (m) => order.filter((c) => m.has(c)).map((c) => m.get(c));
  return { tries, right, guess, wrong: pick(wrong), miss: pick(miss) };
}

// 自然順序：數字照大小比（3.9 < 3.10、3.1-2 < 3.1-10），其他照字
export function natCmp(a, b) {
  const tok = (s) => String(s == null ? '' : s).match(/\d+|\D+/g) || [];
  const x = tok(a);
  const y = tok(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    const dx = /^\d/.test(x[i]);
    const dy = /^\d/.test(y[i]);
    if (dx && dy && Number(x[i]) !== Number(y[i])) return Number(x[i]) - Number(y[i]);
    if (dx !== dy) return dx ? -1 : 1;
    if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return 0;
}

// 首頁清單：這個級別、這一科的節，照 num 自然順序排，同一個 group 排在一起（group 照它第一節出現的位置）。
// 回傳 [{ name: group（沒有 group 是 ''）, secs: [目錄項目…] }]
export function readingGroups(catalog, level, subj) {
  const secs = (catalog || [])
    .filter((s) => s && s.subj === subj && (!level || !s.level || s.level === level))
    .slice()
    .sort((a, b) => natCmp(a.num, b.num) || natCmp(a.id, b.id));
  const groups = [];
  const byName = new Map();
  for (const s of secs) {
    const name = typeof s.group === 'string' ? s.group : '';
    if (!byName.has(name)) {
      const g = { name, secs: [] };
      byName.set(name, g);
      groups.push(g);
    }
    byName.get(name).secs.push(s);
  }
  return groups;
}

// 一節的狀態。st：手機上記的 { d: 捲到底過, n: 最近一次答了幾題, r: 答對幾題 }；opened：打開讀過（有記讀到哪）
export function readingStatus(st, opened) {
  if (st && st.n > 0) return { key: 'tested', text: `測過 ${st.r || 0}／${st.n}` };
  if (st && st.d) return { key: 'read', text: '讀過' };
  if (opened) return { key: 'half', text: '讀到一半' };
  return { key: 'new', text: '沒讀過' };
}

// 這一節算不算讀完：內文最後一段進到畫面裡（差不到一個手指高）就算。
// 不要求捲到整頁最底：內文下面還有「測這一節」和一行小字，讀完最後一張卡時離最底還有約 250px，原本這樣會一直停在「讀到一半」。
// articleBottom、viewBottom：內文底、捲動區底在螢幕上的位置；max：捲動區能捲的距離（0＝一頁放得下）
export function readingDone({ articleBottom, viewBottom, max }) {
  if (!(max > 0)) return true;
  return typeof articleBottom === 'number' && typeof viewBottom === 'number' && articleBottom - viewBottom < 48;
}

// 預設展開哪一組：第一個「裡面還有節沒測過」的組；全都測過就 -1（都收著）
export function readingOpenGroup(groups, states) {
  return (groups || []).findIndex((g) => g.secs.some((s) => !((states || {})[s.id] && states[s.id].n > 0)));
}

// 閱讀頁的分組：白話卡（plain）後面的區塊，到下一張卡或下一個標題（h）為止，是這張卡的官方原文（預設收起來）。
// 連續幾張卡中間沒有原文：合成一疊，共用後面那段原文。h 永遠直接顯示；沒被卡蓋到的區塊也直接顯示。
// 回傳 [{ kind:'block', b } | { kind:'cards', cards:[plain…], body:[區塊…] }]
export function readingChunks(blocks) {
  const out = [];
  let cur = null;
  for (const b of blocks || []) {
    if (b && b.t === 'plain') {
      if (cur && !cur.body.length) cur.cards.push(b);
      else out.push((cur = { kind: 'cards', cards: [b], body: [] }));
    } else if (b && b.t === 'h') {
      cur = null;
      out.push({ kind: 'block', b });
    } else if (cur) cur.body.push(b);
    else out.push({ kind: 'block', b });
  }
  return out;
}

// src：off（只算官方題，預設）／ext（只算自編題）／all
export function subjectSummary(bank, attempts, subj, src = 'off') {
  const pool = bySrc(bank, src).filter((q) => q.subj === subj);
  let done = 0;
  let tries = 0;
  let right = 0;
  let guess = 0;
  let book = 0;
  for (const q of pool) {
    const list = attempts[q.id] || [];
    if (list.length) done++;
    tries += list.length;
    for (const it of list) if (it[1] === q.ans) right++; // 答對照實際選對算（猜對也算），另外用 guess 標出其中猜的
    const st = statOf(q, attempts);
    guess += st.guess;
    if (st.inBook) book++;
  }
  return { total: pool.length, done, tries, right, guess, book };
}

export function daySummary(bank, attempts, key, src = 'all') {
  let tries = 0;
  let wrong = 0;
  let guess = 0;
  for (const q of bySrc(bank, src)) {
    const list = attempts[q.id];
    if (!list) continue;
    const gs = guessTimes(q, list, attempts[whyKey(q.id)]);
    for (const [ts, c] of list) {
      if (dayKey(ts) !== key) continue;
      tries++;
      if (c !== q.ans) wrong++;
      else if (gs.has(ts)) guess++;
    }
  }
  return { tries, wrong, guess };
}

// ---------- 陪練紀錄（GPT 語音收工時寫的 Google 文件）----------
// 範本是五行「欄位：內容」。GPT 實際寫的時候可能加條列符號、編號、粗體，所以一行一行讀：
// 先把行首的符號拿掉，再看這一行是不是某個欄位的開頭；不是就算上一個欄位的續行。
const LOG_FIELDS = [
  ['date', '日期時間'],
  ['concepts', '今晚練的概念'],
  ['results', '每個概念的結果'],
  ['stuck', 'Ivy 卡住的地方'],
  ['next', '下次從哪裡開始'],
];
const LOG_MARK = '（以下開始記錄）';
// 行首的條列符號、編號（1. 1) 1、 (1) ①）、markdown 記號
const stripLead = (line) =>
  line
    .replace(/\*\*/g, '')
    .replace(/^[\s>#*•·\-–—]+/, '')
    .replace(/^(?:[（(]\d{1,2}[）)]|\d{1,2}[.)、．:：](?!\d)|[①-⑳])\s*/, '')
    .replace(/^[\s>#*•·\-–—]+/, '');
// 欄位標題後面可能帶一段括號說明（括號裡還可能有冒號），例如「每個概念的結果（三選一：…）：」
const LOG_LABELS = LOG_FIELDS.map(([key, name]) => [key, new RegExp(`^${name}\\s*(?:[（(][^）)\\n]*[）)])?\\s*[:：]\\s*(.*)$`)]);

// 行首是日期（2026-11-29、11/29、11月29日），或行首是欄位字眼後面接分隔、空白或直接結束
const NEW_ENTRY_CUE = /^(?:\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}|\d{1,2}\s*[/月]\s*\d{1,2}|(?:日期時間|日期|時間|今晚練的概念|概念|每個概念的結果|結果|Ivy\s*卡住的地方|卡住的地方|下次從哪裡開始|下次)\s*(?:[:：\-－—–|｜\s]|$))/;

export function parseLog(text) {
  if (!text) return [];
  const at = text.indexOf(LOG_MARK);
  const body = at >= 0 ? text.slice(at + LOG_MARK.length) : text;
  const entries = [];
  let cur = null;
  let field = null;
  const close = () => {
    if (!cur) return;
    // 最後一個欄位後面如果還黏著「像是新的一段」的行，多半是更新的一段、但欄位寫法整段認不得
    // （標題沒冒號、排成表格、欄位簡寫、整段寫成一行）。不逐種去認，直接切出來當成一段「讀不懂的紀錄」：
    // lastVoice 看到裡面提到某個概念，就回看不出來，不會再往更舊的那段拿結果頂替。
    // 怎樣算「像新的一段」：空一行之後又有字、行首是日期、或行首是欄位字眼。
    // 不看有沒有結果字樣：「下次從哪裡開始」分幾行寫、裡面有「確認能否獨立答對」是正常的。
    let stray = null;
    if (field && field !== 'date' && cur[field].length > 1) {
      const lines = cur[field];
      let cut = -1;
      for (let i = 1; i < lines.length && cut < 0; i++) {
        if (NEW_ENTRY_CUE.test(lines[i]) || (lines[i].trim() === '' && lines.slice(i + 1).some((x) => x.trim() !== ''))) cut = i;
      }
      if (cut > 0) {
        const tail = lines.slice(cut);
        cur[field] = lines.slice(0, cut);
        cur.raw = cur.raw.slice(0, cur.raw.length - tail.length);
        const text = tail.join('\n').trim();
        const d = text.match(/\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?|\d{1,2}\s*[/月]\s*\d{1,2}\s*日?/);
        stray = { date: d ? d[0] : '', concepts: '', results: '', stuck: '', next: '', raw: text, unparsed: true };
      }
    }
    for (const [key] of LOG_FIELDS) cur[key] = cur[key].join('\n').trim();
    cur.raw = cur.raw.join('\n');
    delete cur.seen;
    if (cur.date || cur.concepts || cur.results) entries.push(cur); // 只有範本、沒填內容的不算
    if (stray) entries.push(stray);
    cur = null;
  };
  for (const rawLine of body.split(/\r\n?|\n|\u000b|\u2028/)) {
    const line = stripLead(rawLine);
    let hit = null;
    for (const [key, re] of LOG_LABELS) {
      const m = line.match(re);
      if (m) {
        hit = [key, m[1]];
        break;
      }
    }
    // 遇到「日期時間」就是新的一段。日期那行如果寫成認不得的樣子，
    // 就靠「同一段裡同一個欄位又出現一次」來分段，免得新的一段黏在舊的後面。
    if (hit && (hit[0] === 'date' || !cur || cur.seen.has(hit[0]))) {
      close();
      cur = { date: [], concepts: [], results: [], stuck: [], next: [], raw: [], seen: new Set() };
      field = null;
    }
    if (!cur) continue;
    cur.raw.push(line);
    if (hit) {
      field = hit[0];
      cur.seen.add(field);
      cur[field].push(hit[1]);
    } else if (field) cur[field].push(line);
  }
  close();
  return entries;
}

// 比對用：去掉括號裡的補充、空白與標點。只做「完全相同」的比對，不做「包含」：
// 題庫的概念名稱有幾十組互相包含（BERT／BERT與GPT、PCA／PCA降維），用包含會把別的概念的結果配過來。
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s\-－—–_:：「」『』·・*→>＞=]/g, '');

const SEG_SPLIT = /[\n、；;，,。]/;
const PUNCT = /[\s\-－—–_:：「」『』·・*→>＞=。.，,、；;！!（()）]/g; // 只拿掉空白與標點，括號裡的字留著
const hasId = (text, qid) => new RegExp(`(^|[^A-Za-z0-9-])${qid.replace(/[^A-Za-z0-9-]/g, '')}($|[^A-Za-z0-9-])`).test(text);

// 把一句「概念－結果」拆開。回傳 { result, name, mixed }：
//   name：結果字樣「前面」那段（正規化後）；結果寫在最前面時改取後面那段。
//   mixed：看不出是哪一個結果——一句裡出現兩種以上的結果字樣（「仍混淆→獨立答對」、照抄三個選項），
//          或結果後面緊跟著幾個字在修飾它（「獨立答對（否）」）。
// 不去猜否定句：「PCA降維－未能獨立答對」拆出來的 name 是「pca降維未能」，跟任何概念都不會完全相同。
export function splitVoiceSeg(seg) {
  const text = stripLead(seg);
  const hits = VOICE_RESULTS.map((r) => [text.indexOf(r), r]).filter((x) => x[0] >= 0).sort((a, b) => a[0] - b[0]);
  if (!hits.length) return null;
  const [at, result] = hits[0];
  const clean = (t) => norm(t).replace(/[（()）]/g, ''); // 「概念（仍混淆）」這種只剩半邊的括號也拿掉
  const before = clean(text.slice(0, at));
  const afterRaw = text.slice(at + result.length);
  const after = clean(afterRaw);
  // 結果後面緊跟著很短的幾個字（「（否）」「✗」「仍有困難」）多半是在修飾結果，不是補充說明；這種也當看不出來
  const tail = afterRaw.replace(PUNCT, '');
  const mixed = hits.length > 1 || (before !== '' && tail.length > 0 && tail.length <= 4);
  return { result, name: before || after, mixed };
}

// 把結果欄拆成一組一組「概念－結果」。規則故意訂得很死（2026-11-30 第五次審查後定的，不再逐種補寫法）：
//   names：認得的概念名稱＝題庫的概念＋這一段「今晚練的概念」列的＋現在要查的那個。
//   小段的名稱跟 names 裡某一個完全相同 → 那個概念的一組。
//   名稱是 names 裡某一個再多幾個字（「PCA降維－未能獨立答對」）→ 也算那個概念的，但看不出結果；它前面那一組也變成看不出來。
//   其他帶結果字樣的小段（補的半句「但後來：獨立答對」「類題－仍混淆」、沒人認得的名稱）不自成一組，
//   而是讓它前面那一組變成看不出來——補的結果跟前面一樣也是（「…，但嚴格說不算獨立答對」）；
//   寫在一行最前面、前面沒有任何一組的，改讓同一行後面那一組看不出來。
// 寧可多回幾次「看不出來，請直接問 Ivy」，也不要把結果講錯。
function voiceClaims(field, names) {
  const byLen = [...names].filter(Boolean).sort((a, b) => b.length - a.length);
  const claims = [];
  let cur = null;
  for (const line of field.split('\n')) {
    let pending = false;
    for (const raw of line.split(SEG_SPLIT)) {
      const s = splitVoiceSeg(raw);
      if (!s) continue;
      const exact = names.has(s.name);
      const owner = exact ? s.name : byLen.find((k) => s.name.startsWith(k));
      if (owner) {
        // 名稱不完全相同（「資料漂移與概念漂移的區分－仍混淆」）：它可能是在補充前一組，前一組也當成看不出來
        if (!exact && cur) cur.mixed = true;
        cur = { ...s, name: owner, mixed: s.mixed || !exact || pending };
        pending = false;
        claims.push(cur);
      } else if (cur) cur.mixed = true;
      else pending = true;
    }
  }
  return claims;
}

// 整個結果欄是不是「只寫了一個結果、其他什麼字都沒有」（括號裡的字也算字）
function bareResult(field) {
  const hits = VOICE_RESULTS.filter((r) => field.includes(r));
  if (hits.length !== 1 || field.indexOf(hits[0]) !== field.lastIndexOf(hits[0])) return null;
  const rest = field.replace(hits[0], '').replace(PUNCT, '');
  return rest ? null : hits[0];
}

// 找某個概念最近一次的語音結果。
//   { result, date }：讀得出來。
//   { unclear: true, date }：最近一次有提到這個概念，但看不出是哪一種結果。
//     這時候「不」再往更舊的紀錄找——舊的結果已經不是「上次」了，拿來用等於說錯。
//   null：整份紀錄沒提過這個概念。
// knownNames：題庫所有概念名稱，用來分辨「BERT與GPT」是另一個概念、不是「BERT」加幾個字。
export function lastVoice(entries, concept, qid, knownNames = []) {
  const nc = norm(concept);
  if (!nc) return null;
  const known = new Set(knownNames.map(norm));
  const longer = [...known].filter((k) => k !== nc && k.includes(nc)).sort((a, b) => b.length - a.length);
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const unclear = { unclear: true, date: e.date };
    if (e.unparsed) {
      // 讀不懂的一段（見 parseLog）：有提到這個概念或這一題，就停在這裡回看不出來
      // 不用 norm()（它會把括號連裡面的字拿掉，名稱只寫在括號裡時會漏），也不遮掉名稱更長的別的概念：
      // 這一段本來就讀不懂，寧可多回一次看不出來
      const t = e.raw.toLowerCase().replace(PUNCT, '');
      if (t.includes(nc) || (qid && hasId(e.raw, qid))) return unclear;
      continue;
    }
    const listed = e.concepts.split(SEG_SPLIT).map((c) => norm(stripLead(c))).filter(Boolean);
    const mine = voiceClaims(e.results, new Set([...known, ...listed, nc])).filter((x) => x.name === nc);
    if (mine.length) {
      const same = mine.every((x) => !x.mixed && x.result === mine[0].result);
      return same ? { result: mine[0].result, date: e.date } : unclear;
    }
    // 這一段只練這個概念（或沒寫概念、但有寫到這題的題目 ID）：結果欄只寫了一個結果才算數
    const aboutMe = (listed.length === 1 && listed[0] === nc) || (listed.length === 0 && qid && hasId(e.raw, qid));
    if (aboutMe) {
      const r = bareResult(e.results);
      return r ? { result: r, date: e.date } : unclear;
    }
    // 其他情況：這一段有沒有提到這個概念？有提到卻讀不出結果，就停在這裡。
    let text = norm(`${e.concepts}\n${e.results}`);
    for (const k of longer) text = text.split(k).join('\u0000'); // 名稱更長的別的概念不算提到
    if (listed.includes(nc) || text.includes(nc)) return unclear;
  }
  return null;
}

// ---------- 今晚報告 ----------
// 概念或題目後面括號裡的科目；初級加註「初級」、自編題加註「非官方自編題」。比對「上次語音結果」時括號裡的字會被拿掉，不影響對名稱。
const subjTag = (x) => `${x.subj}${isBeginner(x) ? '，初級' : ''}${x.ext ? '，非官方自編題' : ''}`;
const begMark = (x, sep = '｜') => (isBeginner(x) ? `${sep}初級` : '');
// 格式照 PROJECT_HANDOFF.md（GPT 要的）：最上面更新時間、備考科目、今晚優先 1–3 個概念；
// 每個概念一題代表性錯題；完整統計放最後。輸出純文字，寫進 Google 文件「iPAS 今晚報告」。
export function buildReport({ bank, attempts, logText = '', now }) {
  const today = dayKey(now);
  const entries = parseLog(logText);
  // 自編題的概念名稱（評鑑內容名稱）固定算進來：自編題庫這次沒讀到時，比對結果也不會變
  const knownNames = [...new Set([...bank.map(conceptOf), ...Object.values(EVAL_CONTENT)])];
  const L = [];
  L.push('iPAS 中級｜今晚報告', '');
  L.push(`資料更新時間：${fmtTime(now)}（台灣時間，刷題 App 自動更新）`);
  L.push('備考科目：L21 人工智慧技術應用與規劃（必考）；選考的 L22 大數據處理分析與應用、L23 機器學習技術與應用還沒選定，兩科都在練。');

  // 每題整理
  const rows = [];
  for (const q of bank) {
    const list = attempts[q.id] || [];
    if (list.length) rows.push({ q, list, st: statOf(q, attempts), gs: guessTimes(q, list, attempts[whyKey(q.id)]) });
  }
  // 這次作答要不要再練：選錯，或答對但標了「猜的」。沒有猜對紀錄時就是 c !== 正解，報告跟加猜對之前一樣
  const miss = (r, ts, c) => c !== r.q.ans || r.gs.has(ts);
  const isGuess = (r, at) => at[1] === r.q.ans; // lastMiss 這一次是不是猜對
  // 手上有自編題的作答、題庫這次卻沒讀到：說一聲，免得 GPT 以為那些題沒錯過
  const inBank = new Set(bank.map((q) => q.id));
  const extGone = Object.keys(attempts).filter((id) => id.startsWith(EXT_PREFIX) && !inBank.has(id)).length;
  const extGoneLine = `（這次沒讀到非官方自編題的題庫，${extGone} 題自編題的作答沒有列進這份報告。）`;
  if (!rows.length) {
    if (extGone) L.push('', `目前讀得到的題目都還沒有作答紀錄。${extGoneLine}`);
    else L.push('', '目前還沒有作答紀錄。Ivy 在刷題 App 作答後，這份報告會自動更新。');
    return L.join('\n');
  }

  const days = new Set();
  for (const r of rows) for (const it of r.list) days.add(dayKey(it[0]));
  const focus = days.has(today) ? today : Math.max(...days);
  const isToday = focus === today;
  const focusName = isToday ? '今天' : `上次練習（${fmtDay(focus)}）`;

  const perSubj = SUBJECTS.map((s) => {
    let tries = 0;
    let wrong = 0;
    for (const r of rows) {
      if (r.q.subj !== s.code || isExt(r.q)) continue;
      for (const [ts, c] of r.list) {
        if (dayKey(ts) !== focus) continue;
        tries++;
        if (c !== r.q.ans) wrong++;
      }
    }
    return { s, tries, wrong };
  }).filter((x) => x.tries);
  // 自編題另計，不混進官方題的次數
  const extDay = daySummary(bank, attempts, focus, 'ext');
  const oTries = perSubj.reduce((a, x) => a + x.tries, 0);
  const oWrong = perSubj.reduce((a, x) => a + x.wrong, 0);
  const fTries = oTries + extDay.tries;
  const fWrong = oWrong + extDay.wrong;
  const subjLine = perSubj.map((x) => `${x.s.code}${x.s.level === '初級' ? '（初級）' : ' '}作答 ${x.tries} 次、錯 ${x.wrong} 次`).join('；');
  const dayHead = isToday ? `今天（${fmtDay(focus)}）刷題：` : `今天還沒刷題。最近一次練習是 ${fmtDay(focus)}：`;
  if (!extDay.tries) L.push(`${dayHead}作答 ${fTries} 次，答錯 ${fWrong} 次。${subjLine}。`);
  else {
    const off = oTries ? `官方題作答 ${oTries} 次、錯 ${oWrong} 次（${subjLine}）` : '官方題沒有作答';
    L.push(`${dayHead}作答 ${fTries} 次，答錯 ${fWrong} 次。${off}；非官方自編題作答 ${extDay.tries} 次、錯 ${extDay.wrong} 次（另計）。`);
  }
  // 錯因：以題為單位，取該題這天最後一次答錯時選的原因。一題都沒選就不加這行（報告跟沒有錯因功能時一樣）
  const dayWhy = new Map();
  let dayNoWhy = 0;
  for (const r of rows) {
    const dayWrongs = r.list.filter(([ts, c]) => c !== r.q.ans && dayKey(ts) === focus);
    if (!dayWrongs.length) continue;
    const code = whyOf(r.q, attempts, dayWrongs[dayWrongs.length - 1][0]);
    if (code) dayWhy.set(code, (dayWhy.get(code) || 0) + 1);
    else dayNoWhy++;
  }
  if (dayWhy.size) {
    const parts = WHY.filter((w) => dayWhy.has(w.code))
      .sort((a, b) => dayWhy.get(b.code) - dayWhy.get(a.code))
      .map((w) => `${w.name} ${dayWhy.get(w.code)} 題`);
    L.push(`${focusName}的錯因（Ivy 自己選的）：${parts.join('、')}${dayNoWhy ? `；沒選原因 ${dayNoWhy} 題` : ''}。`);
  }
  // 猜對：答對了但 Ivy 自己標「猜的」。一次都沒有就不加這行
  let fGuess = 0;
  for (const r of rows) for (const [ts] of r.list) if (r.gs.has(ts) && dayKey(ts) === focus) fGuess++;
  if (fGuess) L.push(`${focusName}答對的裡面有 ${fGuess} 次是 Ivy 自己標「猜的」：這些題當成還不會，跟錯題一起列在下面（標「猜對」）。`);
  if (extGone) L.push(extGoneLine);

  // 依概念分組。科目代碼本身分得出級別：初級 L11 的「AI治理」跟中級 L21 的「AI治理」是兩組
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.q.subj}|${isExt(r.q) ? 'x' : ''}|${conceptOf(r.q)}`; // 自編題跟官方題分開算
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { subj: r.q.subj, name: conceptOf(r.q), ext: isExt(r.q), rows: [], all: [] }));
    g.rows.push(r);
    for (const [ts, c] of r.list) g.all.push({ ts, ok: c === r.q.ans, guess: r.gs.has(ts) });
  }
  const cands = [];
  for (const g of groups.values()) {
    g.all.sort((a, b) => a.ts - b.ts);
    let focusWrong = 0;
    let recentWrong = 0;
    let lastWrongTs = 0;
    let inBook = 0;
    for (const r of g.rows) {
      if (r.st.inBook) inBook++;
      for (const [ts, c] of r.list) {
        if (!miss(r, ts, c)) continue; // 猜對跟答錯一樣算進優先順序
        if (dayKey(ts) === focus) focusWrong++;
        if (dayKey(ts) > today - 7) recentWrong++;
        if (ts > lastWrongTs) lastWrongTs = ts;
      }
    }
    if (!focusWrong && !inBook) continue;
    // 代表題：先看這天錯（含猜對）最多次的，再看最近錯的
    const rep = g.rows
      .filter((r) => r.st.wrong + r.st.guess > 0)
      .map((r) => ({ r, fw: r.list.filter(([ts, c]) => miss(r, ts, c) && dayKey(ts) === focus).length }))
      .sort((a, b) => b.fw - a.fw || b.r.st.inBook - a.r.st.inBook || b.r.st.lastMiss[0] - a.r.st.lastMiss[0])[0].r;
    const voice = lastVoice(entries, g.name, rep.q.id, knownNames);
    const boost = voice && voice.result ? { 仍混淆: 2, 提示後答對: 1, 獨立答對: -1 }[voice.result] : 0;
    cands.push({ g, rep, voice, focusWrong, lastWrongTs, score: focusWrong * 3 + recentWrong + inBook + boost });
  }
  // 中級官方題的概念排最前面（她考的是中級），再來是初級，自編題補在最後（不是真的考古題，不搶今晚的優先順序）
  const tier = (g) => (g.ext ? 2 : isBeginner(g) ? 1 : 0);
  cands.sort((a, b) => (b.focusWrong > 0) - (a.focusWrong > 0) || tier(a.g) - tier(b.g) || b.score - a.score || b.lastWrongTs - a.lastWrongTs);
  const top = cands.slice(0, 3);

  L.push('', '今晚優先的概念');
  if (!top.length) {
    L.push(`${focusName}沒有答錯，錯題本也是空的。可以抽考最近做過的概念，確認不是猜對的。`);
  } else {
    if (!fWrong && !fGuess) L.push(`（${focusName}沒有新的錯題，以下是錯題本裡還沒過關的。）`);
    top.forEach((c, i) => L.push(`${i + 1}. ${c.g.name}（${subjTag(c.g)}）`));
  }

  const detailed = new Set();
  let whyShown = dayWhy.size > 0;
  let guessShown = false;
  const lastWhy = (r) => {
    const code = whyOf(r.q, attempts, r.st.lastWrong[0]);
    if (code) whyShown = true;
    return code ? WHY_NAME[code] : '';
  };
  const block = (r, head) => {
    const { q, st } = r;
    const out = [];
    if (head) out.push(head);
    if (isExt(q)) out.push(`出處：非官方自編題（出題人 ${q.ext.who}），不是 iPAS 官方試題，解析僅供參考`);
    out.push(`題目 ID：${q.id}`);
    out.push(`題目：${q.q}`);
    if (q.fig && q.fig.text) {
      out.push(`附圖文字版（${FIG_KIND[q.fig.kind] || '附圖'}）：`, q.fig.text, '（附圖文字版結束）');
    } else if (q.img) {
      out.push('（這題有附圖，文字版還沒準備好，請 Ivy 口頭描述圖的內容。）');
    }
    out.push(`選項：${q.opts.map((_, i) => optLabel(q, i)).join('　')}`);
    // 寫最近一次要再練的那次：選錯的照舊；猜對的寫她選了正解、標了猜的
    const guessed = isGuess(r, st.lastMiss);
    if (guessed) guessShown = true;
    out.push(`Ivy 選了：${optLabel(q, st.lastMiss[1])}${guessed ? '（猜對：選到正解，但她答完自己標「猜的」）' : ''}`);
    const why = guessed ? '' : lastWhy(r);
    if (why) out.push(`錯因（Ivy 答錯當下自己選的）：${why}`);
    out.push(`正解：${optLabel(q, q.ans)}`);
    out.push(`判斷線索：${q.exp || '（題庫沒有附解析）'}`);
    return out;
  };

  top.forEach((c, i) => {
    const { g, rep, voice } = c;
    const recent = g.all.slice(-5);
    const rw = recent.filter((a) => !a.ok).length;
    const rg = recent.filter((a) => a.guess).length;
    L.push('', `【概念 ${i + 1}】${g.name}${g.ext ? '（非官方自編題）' : ''}${isBeginner(g) ? '（初級）' : ''}`);
    L.push(`科目：${g.subj}${isBeginner(g) ? '（初級）' : ''}${rep.q.chapter ? `｜範圍：${rep.q.chapter}` : ''}`);
    L.push(...block(rep, '代表性錯題'));
    L.push(
      `近幾次：這個概念最近 ${recent.length} 次作答錯了 ${rw} 次${rg ? `、猜對 ${rg} 次` : ''}；這一題做過 ${rep.st.n} 次、錯 ${rep.st.wrong} 次${
        rep.st.guess ? `、猜對 ${rep.st.guess} 次` : ''
      }，最近一次${isGuess(rep, rep.st.lastMiss) ? '猜對' : '答錯'}是 ${fmtDay(dayKey(rep.st.lastMiss[0]))}。`,
    );
    const vDate = voice && voice.date ? voice.date.split('\n')[0].slice(0, 40) : '';
    const vWhen = vDate ? `（${vDate}）` : '';
    if (!voice) L.push('上次語音結果：陪練紀錄裡還沒有這個概念的結果。');
    else if (voice.unclear) L.push(`上次語音結果：最近一次陪練${vWhen}有練到這個概念，但紀錄看不出是哪一種結果，請直接問 Ivy 當時的情況。`);
    else L.push(`上次語音結果：${voice.result}${vWhen}`);
    detailed.add(rep.q.id);
  });

  // 這天答錯（和猜對）的每一題都要出現在報告裡
  const focusWrongRows = rows
    .filter((r) => r.list.some(([ts, c]) => miss(r, ts, c) && dayKey(ts) === focus))
    .sort((a, b) => b.st.lastMiss[0] - a.st.lastMiss[0]);
  const focusGuessRows = focusWrongRows.filter((r) => isGuess(r, r.st.lastMiss)).length;
  const wrongWord = focusGuessRows ? '答錯和猜對' : '答錯';
  if (focusWrongRows.length && focusWrongRows.every((r) => detailed.has(r.q.id))) {
    L.push('', `${focusName}${wrongWord}的 ${focusWrongRows.length} 題都已列在上面。`);
  } else if (focusWrongRows.length) {
    L.push('', `${focusName}${wrongWord}的全部題目（共 ${focusWrongRows.length} 題${focusGuessRows ? `，其中猜對 ${focusGuessRows} 題` : ''}）`);
    let full = 0;
    for (const r of focusWrongRows) {
      if (detailed.has(r.q.id)) {
        L.push(`- ${r.q.id}｜${conceptOf(r.q)}${begMark(r.q)}${isExt(r.q) ? '｜非官方' : ''}｜已列在上面的代表性錯題`);
      } else if (full < 12) {
        full++;
        L.push('', ...block(r, `- ${conceptOf(r.q)}（${subjTag(r.q)}）`));
      } else {
        const guessed = isGuess(r, r.st.lastMiss);
        if (guessed) guessShown = true;
        const why = guessed ? '' : lastWhy(r);
        const tail = guessed ? '｜猜對' : why ? `｜錯因 ${why}` : '';
        L.push(`- ${r.q.id}｜${conceptOf(r.q)}（${subjTag(r.q)}）｜Ivy 選了 ${optLabel(r.q, r.st.lastMiss[1])}｜正解 ${optLabel(r.q, r.q.ans)}${tail}`);
      }
    }
  }

  L.push('', '給語音陪練的提醒');
  L.push('- 收工寫「iPAS 陪練紀錄」時，概念名稱請照這份報告的寫法（例如「' + (top[0] ? top[0].g.name : '概念漂移') + '－提示後答對」），下一版報告才對得上「上次語音結果」。');
  L.push('- 報告裡的題目 ID 是題庫編號，Ivy 不需要背；跟她講題目內容就好。');
  if (rows.some((r) => isExt(r.q))) {
    L.push('- 標「非官方」的是網友自己出的練習題，不是官方考古題；講到這些題時請跟 Ivy 說是自編題，解析可能有錯，以官方學習指引為準。');
  }
  if (whyShown) {
    L.push('- 「錯因」是 Ivy 答錯當下自己選的。名詞沒概念：先從這個名詞的定義和例子講起，不要直接考她。題目看不懂：帶她把題目拆開，先確認題目在問什麼。兩個選項搞混：比較她選的和正解差在哪。粗心看錯：不用重教，換一題類似的確認就好。');
  }
  if (guessShown) {
    L.push('- 標「猜對」的題，Ivy 選到了正解，但答完自己標「猜的」，請當成還不會：先請她講出為什麼選這個、其他選項錯在哪，講得出來才算會。');
  }
  const begRows = rows.filter((r) => isBeginner(r.q)).length;
  if (begRows) {
    L.push('- 標「初級」的是 iPAS 初級的官方題（L11、L12），Ivy 拿來打底，她要考的還是中級。初級和中級有些概念同名，這份報告是分開算的。');
  }

  // ---------- 完整統計 ----------
  L.push('', '完整統計');
  let allTries = 0;
  let allRight = 0;
  let allGuess = 0;
  let offRows = 0;
  for (const r of rows) {
    if (isExt(r.q)) continue;
    offRows++;
    allTries += r.st.n;
    allRight += r.st.n - r.st.wrong;
    allGuess += r.st.guess;
  }
  // 答對率照實際選對算；有猜對時在後面補一句其中幾次是猜的
  const guessPart = (g) => (g ? `（答對的裡面有 ${g} 次是猜的）` : '');
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const extRows = rows.length - offRows;
  const begPart = begRows ? `，其中初級 ${begRows} 題` : '';
  L.push(`${extRows ? '官方題累積' : '累積'}：作答 ${allTries} 次（不重複 ${offRows} 題${begPart}），答對率 ${pct(allRight, allTries)}${guessPart(allGuess)}。`);
  // 初級兩科只在有初級作答時才列，只刷中級的報告跟原本一樣
  for (const s of SUBJECTS.filter((x) => x.level !== '初級' || begRows)) {
    const sm = subjectSummary(bank, attempts, s.code);
    const sName = `${s.code} ${s.name}${s.level === '初級' ? '（初級）' : ''}`;
    if (!sm.tries) {
      L.push(`${sName}：還沒開始（題庫 ${sm.total} 題）。`);
      continue;
    }
    L.push(`${sName}：做過 ${sm.done}／${sm.total} 題，作答 ${sm.tries} 次，答對率 ${pct(sm.right, sm.tries)}${guessPart(sm.guess)}，錯題本 ${sm.book} 題。`);
  }
  if (extRows) {
    // 自編題的答對率另外列，不算進上面官方題的答對率
    const xs = SUBJECTS.map((s) => [s, subjectSummary(bank, attempts, s.code, 'ext')]).filter(([, sm]) => sm.tries);
    const xt = xs.reduce((a, [, sm]) => a + sm.tries, 0);
    const xr = xs.reduce((a, [, sm]) => a + sm.right, 0);
    const xg = xs.reduce((a, [, sm]) => a + sm.guess, 0);
    L.push(`非官方自編題（另計，不算進上面的官方題）：作答 ${xt} 次（不重複 ${extRows} 題），答對率 ${pct(xr, xt)}${guessPart(xg)}。`);
    for (const [s, sm] of xs) L.push(`- ${s.code} 自編題：做過 ${sm.done}／${sm.total} 題，作答 ${sm.tries} 次，答對率 ${pct(sm.right, sm.tries)}${guessPart(sm.guess)}，錯題本 ${sm.book} 題。`);
  }

  L.push('', '最近 7 天');
  for (let k = today; k > today - 7; k--) {
    const d = daySummary(bank, attempts, k, 'off');
    const x = daySummary(bank, attempts, k, 'ext');
    if (!d.tries && !x.tries) continue;
    const xPart = x.tries ? `；非官方自編題作答 ${x.tries} 次，錯 ${x.wrong} 次${x.guess ? `，猜對 ${x.guess} 次` : ''}` : '';
    L.push(`${fmtDay(k)}：${extRows ? '官方題' : ''}作答 ${d.tries} 次，錯 ${d.wrong} 次${d.guess ? `，猜對 ${d.guess} 次` : ''}${xPart}`);
  }

  const book = rows
    .filter((r) => r.st.inBook)
    .sort((a, b) => b.st.wrong + b.st.guess - (a.st.wrong + a.st.guess) || b.st.lastMiss[0] - a.st.lastMiss[0]);
  L.push('', `錯題本（連對 ${BOOK_EXIT_STREAK} 次才移出）：目前 ${book.length} 題`);
  book.slice(0, 40).forEach((r) => {
    L.push(`- ${r.q.id}｜${r.q.subj}｜${conceptOf(r.q)}${begMark(r.q)}${isExt(r.q) ? '｜非官方' : ''}｜錯 ${r.st.wrong} 次${r.st.guess ? `｜猜對 ${r.st.guess} 次` : ''}｜目前連對 ${r.st.streak} 次`);
  });
  if (book.length > 40) L.push(`（另外還有 ${book.length - 40} 題沒列出）`);

  const weak = [...groups.values()]
    .map((g) => ({ g, wrong: g.all.filter((a) => !a.ok).length, guess: g.all.filter((a) => a.guess).length, n: g.all.length }))
    .filter((x) => x.wrong + x.guess)
    .sort((a, b) => b.wrong + b.guess - (a.wrong + a.guess) || b.n - a.n)
    .slice(0, 10);
  if (weak.length) {
    L.push('', '錯最多的概念（累積）');
    weak.forEach((x) => L.push(`- ${x.g.name}（${subjTag(x.g)}）：作答 ${x.n} 次，錯 ${x.wrong} 次${x.guess ? `，猜對 ${x.guess} 次` : ''}`));
  }

  return L.join('\n');
}

// ---------- 英文名詞：切字（題目、選項、解析裡的英文標出來，名詞表有的給解釋，沒有的只給發音）----------
// 一段英文 = 英數字小段，中間用空白、連字號、斜線、緊貼的句點接起來（Feature Fusion、K-means、TCP/IP、Node.js）。
// 小段一定是「最長的英數字串」，所以 STORAGE 裡切不出 RAG。比對時連字號、斜線、句點、空白都當成一個空白，不分大小寫：
// No-Code、No Code、no code 是同一個詞。
// 連字號也收排版用的那幾種（‐ U+2010、‑ U+2011、– U+2013：Box–Cox、scikit‑learn）；減號 − U+2212 不收，題庫有很多 1−p、n−1。
const EN_RUN = /[A-Za-z0-9]+(?:(?: +|[-/\u2010\u2011\u2013]| ?[-\u2010\u2011\u2013] ?|\.(?=[A-Za-z0-9]))[A-Za-z0-9]+)*/g;
const EN_TOK = /[A-Za-z0-9]+/g;
// 縮寫要大小寫完全一樣才算：同樣三個字母，mAP 是偵測的分數、MAP 是最大後驗估計、Map 只是「圖」；
// ML 是機器學習、mL 是毫升；CLIP 是模型、clip 是程式裡的「裁剪」。一般的詞（Overfitting、token）照舊不分大小寫。
export const isAcronymName = (name) => /^[A-Za-z0-9]{2,6}$/.test(name) && (name.match(/[A-Z]/g) || []).length >= 2;
export const termKey = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const NO_MARK = new Set(['ai', 'vs']); // 單獨的 AI 到處都是、vs 只是「對比」，不畫線
// 不在名詞表的英文：至少要有一小段是兩個字母以上（單一字母、選項代號、L1、純數字都不標）
const markable = (toks) => toks.some((t) => /[A-Za-z].*[A-Za-z]/.test(t.s) && !NO_MARK.has(t.s.toLowerCase()));

// map：一般的詞（用 termKey 比，不分大小寫）；exact：縮寫（原樣比，大小寫要一樣）
export function buildTermIndex(glossary) {
  const map = new Map();
  const exact = new Map();
  let maxWords = 1;
  for (const e of glossary || []) {
    for (const name of [e.t, ...(e.alias || [])]) {
      if (isAcronymName(String(name))) {
        if (!exact.has(name)) exact.set(name, e);
        continue;
      }
      const k = termKey(name);
      if (!k || map.has(k)) continue;
      map.set(k, e);
      maxWords = Math.max(maxWords, k.split(' ').length);
    }
  }
  return { map, exact, maxWords };
}

// 回傳片段陣列：{ text } 一般文字、{ text, term } 名詞表的詞、{ text, en: true } 其他英文。片段接起來等於原文。
export function splitTerms(text, index) {
  const s = String(text ?? '');
  const out = [];
  let last = 0;
  const plain = (a, b) => {
    if (b <= a) return;
    const prev = out[out.length - 1];
    if (prev && !prev.term && !prev.en) prev.text += s.slice(a, b);
    else out.push({ text: s.slice(a, b) });
  };
  const map = (index && index.map) || new Map();
  const exact = (index && index.exact) || new Map();
  const maxWords = (index && index.maxWords) || 1;
  const find = (w) => exact.get(w) || map.get(termKey(w)) || null;
  for (const run of s.matchAll(EN_RUN)) {
    const base = run.index;
    const toks = [...run[0].matchAll(EN_TOK)].map((m) => ({ s: m[0], a: base + m.index, b: base + m.index + m[0].length }));
    // 程式裡的名字（SS_tot、clip_grad_norm_、X_train.std）不是名詞：緊貼底線的小段不標，
    // 用句點跟它接在一起的（torch.nn.utils.clip_grad_norm_ 的 torch、nn、utils）也不標
    for (const t of toks) t.code = s[t.a - 1] === '_' || s[t.b] === '_';
    const dotJoined = (x, y) => y.a - x.b === 1 && s[x.b] === '.';
    for (let i = 1; i < toks.length; i++) if (toks[i - 1].code && dotJoined(toks[i - 1], toks[i])) toks[i].code = true;
    for (let i = toks.length - 2; i >= 0; i--) if (toks[i + 1].code && dotJoined(toks[i], toks[i + 1])) toks[i].code = true;
    let pend = []; // 還沒配到名詞表、連在一起的小段
    const flushPend = () => {
      // 頭尾沒有英文字母的小段（純數字）不算進去；用連字號接著的版本號（GPT-4）留著
      const digits = (t) => !/[A-Za-z]/.test(t.s);
      while (pend.length && digits(pend[0])) pend.shift();
      while (pend.length && digits(pend[pend.length - 1]) && !(pend.length > 1 && s[pend[pend.length - 1].a - 1] === '-')) pend.pop();
      if (pend.length && markable(pend)) {
        plain(last, pend[0].a);
        out.push({ text: s.slice(pend[0].a, pend[pend.length - 1].b), en: true });
        last = pend[pend.length - 1].b;
      }
      pend = [];
    };
    for (let i = 0; i < toks.length; ) {
      if (toks[i].code) {
        flushPend();
        i++;
        continue;
      }
      let end = i + 1; // 往後最多看到哪：不跨過程式裡的名字
      while (end < toks.length && end < i + maxWords && !toks[end].code) end++;
      let hit = null;
      for (let j = end; j > i && !hit; j--) {
        const e = find(s.slice(toks[i].a, toks[j - 1].b));
        if (e) hit = { e, j };
      }
      if (!hit) {
        pend.push(toks[i]);
        i++;
        continue;
      }
      flushPend();
      plain(last, toks[i].a);
      out.push({ text: s.slice(toks[i].a, toks[hit.j - 1].b), term: hit.e });
      last = toks[hit.j - 1].b;
      i = hit.j;
    }
    flushPend();
  }
  plain(last, s.length);
  return out;
}

// 給語音唸的字：名詞表有寫 say、而且畫面上就是主要寫法時唸 say；
// 其他情況唸原字，但 2–5 個大寫字母的縮寫（SVM、FCNN）一個字母一個字母唸，免得被當成一個字亂唸。
const SPELL_SKIP = new Set(['AND', 'OR', 'NOT', 'THE', 'FOR', 'ALL', 'TRUE', 'NONE', 'NULL', 'OK']);
export function sayOf(text, entry) {
  const s = String(text ?? '');
  if (entry && entry.say && termKey(s) === termKey(entry.t)) return entry.say;
  return s.replace(/\b([A-Z]{2,5})(s?)\b/g, (m, w, pl) => (SPELL_SKIP.has(w) ? m : w.split('').join(' ') + pl));
}
