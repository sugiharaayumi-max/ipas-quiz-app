// iPAS 刷題（中級、初級）：畫面、儲存、雲端硬碟同步。邏輯都在 core.js。
import * as core from './core.js';
import { GLOSSARY } from './glossary.js';

// 題庫不放在這個網站上：執行時直接讀原作者公開的固定版本（yazelin/ipas-ai-quiz，MIT；題幹著作權屬 iPAS 官方）。
const BANK_SHA = 'e4ab10885c9346e1ef8f43cccb9fec69bdb502e2';
const BANK_BASES = [
  `https://cdn.jsdelivr.net/gh/yazelin/ipas-ai-quiz@${BANK_SHA}/`,
  `https://raw.githubusercontent.com/yazelin/ipas-ai-quiz/${BANK_SHA}/`,
];
const BANK_CACHE = `ipas-bank-${BANK_SHA.slice(0, 7)}`;
// 非官方自編題：一樣不放在這個網站上，執行時讀原作者公開的固定版本（commit）
const EXT_SOURCES = [
  {
    key: 'zero',
    urls: ['https://cdn.jsdelivr.net/gh/zero2005x/ipasAI@a90be7badf56fae2cde1462a77c43f5741b481a5/docs/data/quiz_bank.json', 'https://raw.githubusercontent.com/zero2005x/ipasAI/a90be7badf56fae2cde1462a77c43f5741b481a5/docs/data/quiz_bank.json'],
    build: (text) => core.buildExtZero(JSON.parse(text)),
  },
  {
    key: 'alvin',
    urls: ['https://cdn.jsdelivr.net/gh/alvinlin/iPAS-AIAP-Exam-Site@d834be71944cb1d1b39c20eb486d15f1f1be4861/exam/data/questions-derived.js', 'https://raw.githubusercontent.com/alvinlin/iPAS-AIAP-Exam-Site/d834be71944cb1d1b39c20eb486d15f1f1be4861/exam/data/questions-derived.js'],
    build: (text) => core.buildExtAlvin(core.parseAlvinJs(text)), // 只當文字解析，不執行
  },
];
const EXT_CACHE = 'ipas-ext-a90be7b-d834be7';
const LETTERS = ['A', 'B', 'C', 'D'];
const MODE_NAME = { new: '新題', wrong: '錯題本', random: '隨機', ext: '自編題', read: '讀後測' };

// ---------- 本機儲存 ----------
// localStorage 裡的值不是物件（例如 null）就當作沒有，首頁才不會丟錯
const objOr = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('ipas.' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('ipas.' + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};

let attempts = store.get('attempts', {});
let cfg = store.get('cfg', null); // { u: 接收端網址, t: 通行碼 }
let overlay = store.get('overlay', null);
let logText = store.get('log', '');
let sync = store.get('sync', { lastSyncedTs: 0, okAt: 0, reportAt: 0, err: '' });
// ui：{ level: 目前級別, subjBy: { 級別: 上次選的科目 }, subj: 目前科目 }。舊資料只有 subj（一定是中級），照樣讀得懂
function normUi(raw) {
  const u = raw && typeof raw === 'object' ? raw : {};
  const level = core.LEVELS.includes(u.level) ? u.level : '中級';
  const subjBy = {};
  for (const lv of core.LEVELS) {
    const list = core.subjectsOf(lv);
    const want = (u.subjBy && u.subjBy[lv]) || (lv === '中級' && !u.subjBy ? u.subj : '');
    subjBy[lv] = list.some((s) => s.code === want) ? want : list[0].code;
  }
  return { level, subjBy, subj: subjBy[level] };
}
let ui = normUi(store.get('ui', null));
let upstream = null;
let bank = []; // 官方題＋已讀到的自編題（q.ext 分辨）
let bankError = '';
const ext = { zero: null, alvin: null }; // 各來源整理好的題目；讀不到是 null
let extState = 'loading'; // loading／ok／error（全部來源都讀不到）
let extLoading = false;
let saveFailed = false;
let view = { name: 'home' };
// 換新版：iPhone 從背景切回來不會重新載入頁面，要自己問有沒有新版、新版接手後重新載入
let swReg = null;
let reloadPending = false;
// 防連點：畫面剛換（剛作答、剛換下一題）的一小段時間不收作答、原因、下一題的點擊。
// 不然連點兩下，第二下會落在剛出現的按鈕上，記下一筆她沒選的原因或作答
let tapLock = 0;
const TAP_GUARD = 350;

const $app = document.getElementById('app');
const $scroll = document.getElementById('scroll'); // 整頁不捲，只捲這一塊（原因見 app.css）
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hhmm = (ts) => core.fmtTime(ts).slice(11);

// ---------- 英文名詞：虛線底線、小卡片（中文名稱＋白話解釋＋發音）----------
// 解釋要答完那一題才看得到（作答前看等於偷看答案）；發音隨時能聽。
const TERM_INDEX = core.buildTermIndex(GLOSSARY);
const TERM_NO = new Map(GLOSSARY.map((e, i) => [e, i]));
const synth = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null;

// 題庫文字 → HTML：一律先跳脫再包 span。名詞表的詞 .term（給解釋＋發音），其他英文 .en（只給發音，沒有語音就不標）
function termsHtml(text) {
  return core
    .splitTerms(text, TERM_INDEX)
    .map((x) => {
      const t = esc(x.text);
      if (x.term) return `<span class="term" data-g="${TERM_NO.get(x.term)}" tabindex="0" role="button" lang="en" aria-haspopup="dialog">${t}</span>`;
      if (x.en && synth) return `<span class="en" tabindex="0" role="button" lang="en" aria-haspopup="dialog">${t}</span>`;
      return t;
    })
    .join('');
}

// 挑一個美式英文的聲音。getVoices() 一開始可能是空的，等 voiceschanged 再挑一次。
// macOS 有一批搞笑聲音（Albert、Bells…）也標 en-US，排掉。
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Junior|Ralph|Fred|Kathy|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;
let enVoice = null;
function pickVoice() {
  const list = (synth && synth.getVoices()) || [];
  const us = list.filter((v) => /^en[-_]US$/i.test(v.lang) && !NOVELTY.test(v.name));
  enVoice = us.find((v) => /Samantha|Ava|Allison|Google US English|Aria|Jenny/.test(v.name)) || us.find((v) => v.localService) || us[0] || null;
}
if (synth) {
  pickVoice();
  if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice);
  else synth.onvoiceschanged = pickVoice;
}
// iOS：一定要在點擊事件裡直接呼叫，包在 setTimeout／await 後面會沒聲音
function speak(text) {
  if (!synth || !text) return;
  if (synth.speaking || synth.pending) synth.cancel(); // 沒在唸就不要 cancel：iOS 上 cancel 後馬上 speak，新的那句有時會被一起取消
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  if (enVoice) u.voice = enVoice;
  synth.speak(u);
}

const SPEAKER_SVG =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const $card = document.createElement('div');
$card.id = 'wordcard';
$card.className = 'wordcard';
$card.setAttribute('role', 'dialog');
$card.setAttribute('aria-label', '英文名詞');
$card.hidden = true;
document.body.appendChild($card);
const card = { word: null, say: '', openT: 0, closeT: 0 };
const canHover = window.matchMedia ? window.matchMedia('(hover: hover)') : { matches: false };
// 讀指引的時候沒有要作答，解釋直接看得到
const answered = () => (view.name === 'quiz' && view.chosen != null) || view.name === 'read';

function openCard(word, { focus = false } = {}) {
  clearTimeout(card.openT);
  clearTimeout(card.closeT);
  if (card.word && card.word !== word) card.word.removeAttribute('aria-expanded');
  const text = word.textContent;
  const e = word.classList.contains('term') ? GLOSSARY[Number(word.dataset.g)] : null;
  card.word = word;
  card.say = core.sayOf(text, e);
  let body = '';
  if (e && answered()) {
    const full = core.termKey(text) !== core.termKey(e.t) ? `<p class="wc-full" lang="en">${esc(e.t)}</p>` : '';
    body = `${full}<p class="wc-zh">${esc(e.zh)}</p><p class="wc-d">${esc(e.d)}</p>`;
  } else if (e) body = '<p class="wc-lock">答完這題才看得到解釋</p>';
  $card.innerHTML = `<div class="wc-head"><p class="wc-word" lang="en">${esc(text)}</p>${
    synth ? `<button type="button" class="wc-say" aria-label="唸出 ${esc(text)}">${SPEAKER_SVG}</button>` : ''
  }</div>${body}`;
  word.setAttribute('aria-expanded', 'true');
  word.setAttribute('aria-controls', 'wordcard');
  placeCard(word);
  if (focus) ($card.querySelector('.wc-say') || $card).focus({ preventScroll: true });
}

function closeCard({ refocus = false } = {}) {
  clearTimeout(card.openT);
  clearTimeout(card.closeT);
  if ($card.hidden) return;
  $card.hidden = true;
  const w = card.word;
  card.word = null;
  if (w) {
    w.removeAttribute('aria-expanded');
    if (refocus && w.isConnected) w.focus({ preventScroll: true });
  }
}

// 貼在那個詞的上方或下方（看哪邊有空間），不超出內容欄左右，不被底部固定的按鈕區（.next）蓋住
function placeCard(word) {
  const GAP = 6;
  const EDGE = 8;
  const cs = getComputedStyle($app);
  const col = $app.getBoundingClientRect();
  const colLeft = Math.max(EDGE, col.left + parseFloat(cs.paddingLeft || 0));
  const colRight = Math.min(window.innerWidth - EDGE, col.right - parseFloat(cs.paddingRight || 0));
  $card.style.maxWidth = `${Math.max(160, Math.min(340, colRight - colLeft))}px`;
  $card.style.left = '0px';
  $card.style.top = '0px';
  $card.style.visibility = 'hidden';
  $card.hidden = false;
  const cw = $card.offsetWidth;
  const ch = $card.offsetHeight;
  const rects = word.getClientRects();
  const first = rects[0] || word.getBoundingClientRect();
  const last = rects[rects.length - 1] || first;
  const next = $app.querySelector('.next');
  const bottom = Math.min(window.innerHeight, next ? next.getBoundingClientRect().top : Infinity) - EDGE;
  const top = EDGE;
  const below = bottom - last.bottom - GAP;
  const above = first.top - top - GAP;
  const anchor = below >= ch || below >= above ? last : first;
  let y = anchor === last ? last.bottom + GAP : first.top - GAP - ch;
  y = Math.max(top, Math.min(y, bottom - ch));
  let x = anchor.left + anchor.width / 2 - cw / 2;
  x = Math.max(colLeft, Math.min(x, colRight - cw));
  $card.style.left = `${Math.round(x)}px`;
  $card.style.top = `${Math.round(y)}px`;
  $card.style.visibility = '';
}

const wordOf = (t) => (t && t.closest ? t.closest('.term, .en') : null);

// 電腦（有滑鼠）：移上去稍等一下才出現；從詞移到卡片上不會消失；移開就收起
$app.addEventListener('mouseover', (e) => {
  if (!canHover.matches) return;
  const w = wordOf(e.target);
  if (!w) return;
  clearTimeout(card.closeT);
  if (card.word === w && !$card.hidden) return;
  clearTimeout(card.openT);
  card.openT = setTimeout(() => w.isConnected && openCard(w), 150);
});
const leaveSoon = (e) => {
  if (!canHover.matches) return;
  const to = e.relatedTarget;
  if (to && ($card.contains(to) || (card.word && card.word.contains(to)))) return;
  clearTimeout(card.openT);
  clearTimeout(card.closeT);
  card.closeT = setTimeout(() => closeCard(), 200);
};
$app.addEventListener('mouseout', (e) => {
  if (wordOf(e.target)) leaveSoon(e);
});
$card.addEventListener('mouseover', () => clearTimeout(card.closeT));
$card.addEventListener('mouseout', leaveSoon);
$card.addEventListener('click', (e) => {
  if (e.target.closest('.wc-say')) speak(card.say); // 直接在點擊裡唸（iOS 的限制）
});
// 點別的地方就關（點在詞上由 $app 的點擊處理）
document.addEventListener('click', (e) => {
  if ($card.hidden || $card.contains(e.target) || wordOf(e.target)) return;
  closeCard();
});
$scroll.addEventListener('scroll', () => closeCard(), { passive: true });
$scroll.addEventListener(
  'scroll',
  () => {
    if (view.name !== 'read' || !view.sec) return;
    clearTimeout(readPosT);
    readPosT = setTimeout(saveReadPos, 250);
  },
  { passive: true },
);
window.addEventListener('resize', () => closeCard());
$app.addEventListener('keydown', (e) => {
  const w = wordOf(e.target);
  if (!w || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault();
  openCard(w, { focus: true });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$card.hidden) closeCard({ refocus: true });
});
$card.addEventListener('focusout', (e) => {
  const to = e.relatedTarget;
  if (to && !$card.contains(to) && to !== card.word) closeCard();
});

// ---------- 雲端硬碟連線設定：從網址 # 後面讀（一次性的設定連結，加到主畫面時會一起被記住）----------
function readHashConfig() {
  const m = location.hash.match(/[#&]c=([A-Za-z0-9_-]+)/);
  if (!m) return;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
    const c = JSON.parse(json);
    // 只收 Google Apps Script 的網址（本機測試另收 localhost），別人做的連結沒辦法把作答導去別的地方
    const okUrl = typeof c.u === 'string' && (/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(c.u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(c.u));
    if (!okUrl || typeof c.t !== 'string' || c.t.length < 8) return;
    if (!cfg || cfg.u !== c.u || cfg.t !== c.t) {
      cfg = { u: c.u, t: c.t };
      store.set('cfg', cfg);
      sync = { lastSyncedTs: 0, okAt: 0, reportAt: 0, err: '' }; // 換了接收端就整份重傳
      store.set('sync', sync);
    }
    hideHashConfig(c);
  } catch {
    /* 設定連結壞了就當沒有，畫面會顯示還沒連上 */
  }
}

// 電腦：設定存好後把網址列 # 後面那串拿掉（裡面有通行碼，分享螢幕、截圖會被看到）。
// 手機、iPad 不拿：「加入主畫面」記的是當下的網址，拿掉的話主畫面那顆就沒有連線設定了。
// 判斷不出來是不是電腦（有觸控的筆電等）就當成不是，留著。瀏覽紀錄裡的那一筆拿不掉，這裡只管網址列。
function hideHashConfig(c) {
  try {
    const desktop = navigator.maxTouchPoints === 0 && matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!desktop) return;
    const saved = store.get('cfg', null); // 真的存進去了才拿掉，不然重新整理後就沒有設定了
    if (!saved || saved.u !== c.u || saved.t !== c.t) return;
    history.replaceState(history.state, '', location.pathname + location.search);
  } catch {
    /* 拿不掉就留著，不影響連線 */
  }
}

// ---------- 題庫 ----------
async function fetchBankJson() {
  const cache = 'caches' in window ? await caches.open(BANK_CACHE).catch(() => null) : null;
  if (cache) {
    for (const base of BANK_BASES) {
      const hit = await cache.match(base + 'questions.json');
      if (hit) return hit.json();
    }
  }
  for (const base of BANK_BASES) {
    try {
      const url = base + 'questions.json';
      const r = await fetch(url);
      if (!r.ok) continue;
      if (cache) await cache.put(url, r.clone()).catch(() => {});
      return await r.json();
    } catch {
      /* 換下一個來源 */
    }
  }
  throw new Error('offline');
}

function rebuildBank() {
  if (upstream) bank = [...core.buildBank(upstream, overlay), ...(ext.zero || []), ...(ext.alvin || [])];
}

// ---------- 非官方自編題 ----------
// 讀不到（離線又沒快取、網址壞了、格式變了）只影響「練自編題」那顆按鈕，官方題照常
async function fetchExtText(src) {
  const cache = 'caches' in window ? await caches.open(EXT_CACHE).catch(() => null) : null;
  if (cache) {
    for (const url of src.urls) {
      const hit = await cache.match(url).catch(() => null);
      if (hit) {
        const text = await hit.text();
        try {
          src.build(text);
          return text;
        } catch {
          await cache.delete(url).catch(() => {}); // 快取裡那份壞了就丟掉，重新抓
        }
      }
    }
  }
  for (const url of src.urls) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const text = await r.text();
      src.build(text); // 解析得了才存進快取
      if (cache) await cache.put(url, new Response(text, { headers: { 'Content-Type': 'text/plain;charset=utf-8' } })).catch(() => {});
      return text;
    } catch {
      /* 換下一個來源 */
    }
  }
  throw new Error('offline');
}

async function loadExt() {
  if (extLoading) return;
  extLoading = true;
  let changed = false;
  await Promise.all(
    EXT_SOURCES.map(async (src) => {
      if (ext[src.key]) return;
      try {
        const list = src.build(await fetchExtText(src));
        if (list.length) {
          ext[src.key] = list;
          changed = true;
        }
      } catch {
        /* 這個來源讀不到 */
      }
    }),
  );
  extLoading = false;
  extState = ext.zero || ext.alvin ? 'ok' : 'error';
  if (changed) rebuildBank();
  if (view.name === 'home') render();
  if (changed && bank.length) syncNow(); // 報告要把自編題的錯題補進去
}

async function loadBank() {
  try {
    upstream = await fetchBankJson();
    rebuildBank();
    bankError = bank.length ? '' : 'empty';
  } catch {
    bankError = 'offline';
  }
  render();
  if (bank.length) {
    syncNow({ full: true });
    warmImages();
  }
}

const imgUrl = (q) => BANK_BASES[0] + q.img;

// 有附圖的題目先把圖抓進快取，之後沒網路也看得到（由 sw.js 從快取回應）
async function warmImages() {
  if (!('caches' in window)) return;
  const cache = await caches.open(BANK_CACHE).catch(() => null);
  if (!cache) return;
  for (const q of bank) {
    if (!q.img) continue;
    const url = imgUrl(q);
    if (await cache.match(url)) continue;
    try {
      const r = await fetch(url, { mode: 'cors' });
      if (r.ok) await cache.put(url, r);
    } catch {
      return; // 沒網路就下次再說
    }
  }
}

// ---------- 讀一節再測：學習指引的內容 ----------
// 內容是官方學習指引，不放在這個網站上：由接收端（Ivy 自己的 Apps Script）給，跟附圖文字版一樣。
// 手機上存在 Cache Storage，讀過一次沒網路也能再讀；不放 localStorage（那 5MB 跟作答紀錄共用，之後要鋪到整本）。
// 快取名稱不是 ipas-shell- 開頭，sw.js 換版時不會被清掉；網址只當鑰匙用，不會真的去抓（sw.js 也就不會經手）。
const READ_CACHE = 'ipas-reading';
const readKey = (k) => new URL(`__reading/${encodeURIComponent(k)}`, location.href).href;
let readCat = null; // 目錄：[{ id, level, subj, num, title, pages, pageCount, version, qids }]
let readCatState = 'idle'; // idle／loading／ok／error
let readCatAt = 0; // 上次跟接收端拿目錄的時間
const readSecs = new Map(); // 這次開 App 讀到的節：id → 內容

async function readCacheGet(k) {
  try {
    if (!('caches' in window)) return null;
    const hit = await (await caches.open(READ_CACHE)).match(readKey(k));
    return hit ? await hit.json() : null;
  } catch {
    return null;
  }
}

async function readCachePut(k, v) {
  try {
    if (!('caches' in window)) return;
    await (await caches.open(READ_CACHE)).put(readKey(k), new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    /* 存不進去就算了，下次再跟接收端拿 */
  }
}

// 目錄：先拿手機上存的那份顯示，再跟接收端拿最新的（版本變了，開那一節時就會換新）
async function loadReadCat() {
  if (!cfg || readCatState === 'loading') return;
  readCatState = 'loading';
  readCatAt = Date.now();
  if (!readCat) readCat = await readCacheGet('catalog');
  try {
    const res = await post({ action: 'reading' });
    if (!Array.isArray(res.catalog)) throw new Error('format');
    readCat = res.catalog;
    readCatState = 'ok';
    await readCachePut('catalog', readCat);
  } catch (e) {
    // 接收端回 action：還是沒有這個功能的舊版（要重新部署）
    readCatState = readCat ? 'ok' : String((e && e.message) || '') === 'action' ? 'old' : 'error';
  }
  if (view.name === 'home') render();
}

const readMeta = (id) => (readCat || []).find((s) => s.id === id) || null;

// 一節的內容：手機上存的版本跟目錄一樣就直接用；不一樣（或沒存過）跟接收端拿新的；拿不到就先用舊的
async function getSection(id) {
  const meta = readMeta(id);
  const mem = readSecs.get(id);
  if (mem && (!meta || mem.version === meta.version)) return mem;
  const cached = await readCacheGet('sec-' + id);
  if (cached && meta && cached.version === meta.version) {
    readSecs.set(id, cached);
    return cached;
  }
  if (cfg) {
    try {
      const res = await post({ action: 'reading', id });
      if (res.section && res.section.id === id && Array.isArray(res.section.blocks)) {
        readSecs.set(id, res.section);
        await readCachePut('sec-' + id, res.section);
        return res.section;
      }
    } catch {
      /* 沒網路：下面用舊的 */
    }
  }
  const old = mem || cached;
  if (old) readSecs.set(id, old);
  return old || null;
}

// 讀到哪裡：存成「捲到全文的幾成」（很小，放 localStorage），字級、螢幕寬度變了也大致回得去
let readPosT = 0;
function saveReadPos() {
  clearTimeout(readPosT);
  if (view.name !== 'read' || !view.sec) return;
  const max = $scroll.scrollHeight - $scroll.clientHeight;
  const all = objOr(store.get('readPos', {}));
  all[view.id] = max > 0 ? Math.round(Math.min(1, Math.max(0, $scroll.scrollTop / max)) * 1000) / 1000 : 0;
  store.set('readPos', all);
  // 內文最後一段進到畫面（不用捲過下面的「測這一節」跟小字）就算讀過；整節一頁就放得下也算
  const art = $app.querySelector('article.reading');
  // 網路慢時可能拿到新的 app.js 配舊的 core.js（各檔各自跟快取賽跑）：沒有這個函式就退回「捲到最底」，不能讓按鈕全部失效
  const done =
    typeof core.readingDone === 'function' &&
    core.readingDone({
      articleBottom: art ? art.getBoundingClientRect().bottom : undefined,
      viewBottom: $scroll.getBoundingClientRect().bottom,
      max,
    });
  if (done || max - $scroll.scrollTop < 48) {
    const st = readSt();
    if (!(st[view.id] && st[view.id].d)) {
      st[view.id] = { ...(st[view.id] || {}), d: 1 };
      store.set('readSt', st);
    }
  }
}

function restoreReadPos() {
  if (view.name !== 'read' || !view.sec) return;
  if (view.to) {
    // 測完按「回去讀」：跳到第一個錯的概念那一段，焦點也移過去（螢幕閱讀器從那裡開始唸）
    const el = document.getElementById('rd-' + view.to);
    view.to = '';
    if (el) {
      (el.closest('.pc') || el).scrollIntoView({ block: 'start' }); // 白話卡：整張卡（含「白話」標籤）都要看得到
      el.focus({ preventScroll: true });
      return;
    }
  }
  const pos = objOr(store.get('readPos', {}))[view.id];
  const max = $scroll.scrollHeight - $scroll.clientHeight;
  $scroll.scrollTop = typeof pos === 'number' && max > 0 ? Math.round(pos * max) : 0;
}

async function openReading(id, { to = '' } = {}) {
  view = { name: 'read', id, sec: null, err: '', to };
  render();
  $scroll.scrollTop = 0;
  const sec = await getSection(id);
  if (view.name !== 'read' || view.id !== id) return; // 等的時候已經離開了
  view.sec = sec;
  view.err = sec ? '' : navigator.onLine === false ? 'offline' : 'fail';
  try {
    render();
  } catch {
    // 內容格式壞了畫不出來：顯示讀不到，不要停在「載入中」
    readSecs.delete(id);
    view.sec = null;
    view.err = 'fail';
    render();
  }
  restoreReadPos();
}

function startReadQuiz() {
  saveReadPos();
  const sec = view.sec;
  view = { name: 'quiz', mode: 'read', subj: sec.subj, readId: sec.id, q: null, chosen: null, seen: new Set(), count: 0, round: [] };
  nextQuestion();
}

const readQuestions = (id) => (readSecs.get(id) || { questions: [] }).questions || [];

// ---------- 同步：作答備份＋把「今晚報告」寫進雲端硬碟 ----------
let inFlight = false;
let again = false;
let retryTimer = 0;
let retryDelay = 5000;

const pendingCount = () => core.countAttempts(core.attemptsSince(attempts, sync.lastSyncedTs || 0));

const KEEPALIVE_LIMIT = 60000;
const byteSize = (obj) => new Blob([JSON.stringify(obj)]).size;

async function post(body, keepalive = false) {
  const payload = JSON.stringify({ ...body, token: cfg.t });
  // 不用 application/json：text/plain 才不會觸發預檢請求（Apps Script 不回應 OPTIONS）
  const r = await fetch(cfg.u, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: payload,
    keepalive,
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'server');
  return j;
}

async function loadOverlay() {
  const res = await post({ action: 'overlay' });
  if (res.overlay && res.overlay.version) {
    overlay = res.overlay;
    store.set('overlay', overlay);
    rebuildBank();
  }
}

const buildReportNow = () => (bank.length ? core.buildReport({ bank, attempts, logText, now: Date.now() }) : '');

// 把一次回應的結果收進本機。回傳 true 代表手上的資料變了（報告要重算）。
function absorb(res, sentTs) {
  let changed = false;
  if (res.attempts) {
    const before = core.countAttempts(attempts);
    attempts = core.mergeAttempts(attempts, res.attempts);
    if (core.countAttempts(attempts) !== before) {
      changed = true;
      saveFailed = !store.set('attempts', attempts);
    }
  }
  if (typeof res.log === 'string' && res.log !== logText) {
    logText = res.log; // 接收端讀不到陪練紀錄時回 null，這裡就沿用上次那份
    store.set('log', logText);
    changed = true;
  }
  // 接收端說筆數對得上、而且備份真的存進去了，才算「送到了」；否則下次連這些一起再送
  if (res.inSync && res.backup !== false) sync.lastSyncedTs = Math.max(sync.lastSyncedTs || 0, sentTs);
  sync.okAt = Date.now();
  if (res.reportSaved) sync.reportAt = Date.now();
  sync.backupFull = res.backup === false;
  sync.err = '';
  store.set('sync', sync);
  return changed;
}

async function syncNow({ full = false } = {}) {
  if (!cfg) return;
  if (inFlight) {
    again = true;
    return;
  }
  inFlight = true;
  clearTimeout(retryTimer);
  paintSync();
  try {
    let settled = false;
    for (let pass = 0; pass < 5 && !settled; pass++) {
      const sentTs = core.maxTs(attempts);
      const send = full ? attempts : core.attemptsSince(attempts, sync.lastSyncedTs || 0);
      // count：我手上共有幾筆。接收端合併後筆數不同就不寫報告（代表我還沒拿到別台裝置的作答），並把完整紀錄回給我
      const res = await post({ action: 'sync', attempts: send, count: core.countAttempts(attempts), report: buildReportNow(), want: full ? 'full' : '' });
      let changed = absorb(res, sentTs);
      if (res.ov && (!overlay || overlay.version !== res.ov)) {
        await loadOverlay();
        changed = true;
      }
      if (!res.inSync) {
        full = true; // 兩邊筆數對不起來：下一趟整份送，接收端合併完兩邊就一致了
        continue;
      }
      full = false;
      // 這一趟送出後手上的資料又變了（拿到新的陪練紀錄、附圖文字、或中途又答了一題）→ 報告重算再寫一次
      settled = !(changed && bank.length) && core.maxTs(attempts) <= sentTs;
    }
    if (!settled) throw new Error('unsettled');
    retryDelay = 5000;
  } catch (e) {
    sync.err = String((e && e.message) || e);
    store.set('sync', sync);
    retryTimer = setTimeout(() => syncNow(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 300000);
  } finally {
    inFlight = false;
    if (view.name === 'home') render();
    else paintSync();
    if (again) {
      again = false;
      syncNow();
    }
  }
}

// App 被滑掉或切到背景的那一刻：不管有沒有同步正在跑，另外送一筆「瀏覽器保證送達」的請求（keepalive）。
// 同樣的作答重複送沒關係，接收端只會留一筆。
function flushOnHide() {
  if (!cfg || !pendingCount()) return;
  const sentTs = core.maxTs(attempts);
  const body = { action: 'sync', attempts: core.attemptsSince(attempts, sync.lastSyncedTs || 0), count: core.countAttempts(attempts), report: buildReportNow() };
  const tooBig = byteSize({ ...body, token: cfg.t }) >= KEEPALIVE_LIMIT;
  // keepalive 一次最多帶 64KB。報告太大時，至少先把作答送到（報告等下次開 App 補寫）
  post(tooBig ? { ...body, report: '' } : body, true)
    .then((res) => {
      absorb(res, sentTs);
      paintSync();
    })
    .catch(() => {});
}

function syncInfo() {
  if (!cfg) return { cls: '', html: '<b>還沒連上雲端硬碟。</b>刷題照常記錄在這支手機，但「iPAS 今晚報告」不會更新。請用設定連結重新開一次。' };
  if (saveFailed) return { cls: 'wait', html: '<b>手機儲存空間寫不進去。</b>先不要關掉這個畫面，連上網路讓紀錄傳到雲端。' };
  const n = pendingCount();
  if (inFlight) return { cls: '', html: '正在更新雲端硬碟的「iPAS 今晚報告」…' };
  // 備份寫不進去時待送筆數不會歸零，所以這句要排在「還沒傳上去」前面
  if (sync.backupFull && !sync.err) return { cls: 'wait', html: '<b>雲端的作答備份寫不進去了。</b>「iPAS 今晚報告」照常更新，但換手機前請先跟 Claude 說一聲。' };
  if (sync.err || n) {
    return { cls: 'wait', html: `<b>有 ${n} 筆作答還沒傳上去。</b>連上網路後會自動補傳，不用做任何事。` };
  }
  if (sync.reportAt) return { cls: 'ok', html: `<b>「iPAS 今晚報告」已更新（${esc(hhmm(sync.reportAt))}）。</b>晚上直接開 ChatGPT 語音就可以。` };
  return { cls: '', html: '已連上雲端硬碟，作答後會自動更新「iPAS 今晚報告」。' };
}

function paintSync() {
  const el = document.querySelector('.sync');
  if (!el) return;
  const s = syncInfo();
  el.className = 'sync ' + s.cls;
  el.querySelector('.msg').innerHTML = s.html;
}

// ---------- 畫面 ----------
function render() {
  closeCard(); // 換題、作答、回首頁都會重畫，卡片一起收掉
  // 整頁換內容時唸一次是好的，但一整節指引換上來就整篇唸出來：閱讀頁不播報
  $app.setAttribute('aria-live', view.name === 'read' ? 'off' : 'polite');
  if (view.name === 'quiz') renderQuiz();
  else if (view.name === 'read') renderRead();
  else if (view.name === 'done') renderDone();
  else if (view.name === 'round') renderRound();
  else renderHome();
}

function renderHome() {
  if (!bank.length) {
    $app.innerHTML = bankError
      ? `<div class="empty"><h2>題庫還沒下載到</h2><p>第一次開啟需要網路把題庫抓下來，之後沒網路也能刷題。</p>
         <button class="btn primary" data-act="reload">再試一次</button></div>`
      : '<p class="boot">題庫載入中…</p>';
    return;
  }
  const level = ui.level;
  const subjects = core.subjectsOf(level);
  const subj = subjects.find((s) => s.code === ui.subj) || subjects[0];
  const lvBank = bank.filter((q) => q.level === level); // 統計、錯題本都只算這個級別
  const sums = Object.fromEntries(subjects.map((s) => [s.code, core.subjectSummary(bank, attempts, s.code)]));
  const sm = sums[subj.code];
  const xm = core.subjectSummary(bank, attempts, subj.code, 'ext');
  const book = core.bookList(bank, attempts, subj.code).length; // 錯題本官方、自編混在一起
  const today = core.daySummary(lvBank, attempts, core.dayKey(Date.now()));
  const bookAll = core.bookList(lvBank, attempts).length;
  const offTotal = lvBank.filter((q) => !core.isExt(q)).length;
  const extTotal = lvBank.length - offTotal;
  const NUM = ['', '一', '兩', '三', '四', '五'];
  // 「練自編題」只在這一科有自編題時出現。自編題只有中級：中級還在載入或讀不到時先留著這顆，說明狀況
  let extBtn = '';
  if (xm.total) extBtn = xm.total - xm.done > 0 ? `還有 ${xm.total - xm.done} 題自編題沒做過` : '都做過了，從最久沒碰的開始';
  else if (level === '中級' && extState === 'loading') extBtn = '自編題載入中…';
  else if (level === '中級' && extState === 'error') extBtn = '讀不到自編題，連上網路會再試';
  const s = syncInfo();
  $app.innerHTML = `
    <h1 class="title">iPAS 刷題</h1>
    <p class="sub">AI 應用規劃師${esc(level)}．官方題 ${offTotal} 題${extTotal ? `＋非官方自編題 ${extTotal} 題` : ''}</p>

    <div class="levels" role="group" aria-label="選級別">
      ${core.LEVELS.map((lv) => `<button class="level" data-act="level" data-level="${esc(lv)}" aria-pressed="${lv === level}">${esc(lv)}</button>`).join('')}
    </div>

    <p class="label">選科目</p>
    <div class="subjects">
      ${subjects.map(
        (x) => `<button class="subject" data-act="subj" data-subj="${x.code}" aria-pressed="${x.code === subj.code}">
          <b>${esc(x.code)}</b><span>${esc(x.tag)}</span><small>做過 ${sums[x.code].done}／${sums[x.code].total}</small></button>`,
      ).join('')}
    </div>
    <p class="subject-name">${esc(subj.name)}</p>

    <div class="actions">
      <button class="btn primary" data-act="start" data-mode="new">刷新題 <small>${
        sm.total - sm.done > 0 ? `還有 ${sm.total - sm.done} 題沒做過` : '都做過了，從最久沒碰的開始'
      }</small></button>
      <button class="btn" data-act="start" data-mode="wrong" ${book ? '' : 'disabled'}>練錯題本 <small>${
        book ? `${book} 題，連對 2 次才移出` : '這一科目前沒有錯題'
      }</small></button>
      <button class="btn" data-act="start" data-mode="random">隨機抽題 <small>做過的也會出</small></button>
      ${extBtn ? `<button class="btn" data-act="start" data-mode="ext" ${xm.total ? '' : 'disabled'}>練自編題 <small>${esc(extBtn)}</small></button>` : ''}
    </div>

    ${readEntryHtml(level, subj.code)}

    <div class="today" aria-label="今天的進度">
      <div><b>${today.tries}</b><span>今天作答</span></div>
      <div><b>${today.wrong}</b><span>今天答錯${today.guess ? `（另猜對 ${today.guess}）` : ''}</span></div>
      <div><b>${bookAll}</b><span>錯題本（${NUM[subjects.length] || subjects.length}科）</span></div>
    </div>

    <div class="sync ${s.cls}" role="status"><span class="dot" aria-hidden="true"></span><span class="msg">${s.html}</span></div>

    <p class="credit">題目是 iPAS 官方公告試題與學習指引範例，由
      <a href="https://github.com/yazelin/ipas-ai-quiz" target="_blank" rel="noopener">yazelin/ipas-ai-quiz</a>
      整理；歷屆題解析為該站自寫，僅供參考。這個頁面只供 Ivy 個人備考。</p>
    <p class="credit">「練自編題」是網友自己出的練習題，不是 iPAS 官方試題，解析僅供參考：
      <a href="https://github.com/zero2005x/ipasAI" target="_blank" rel="noopener">zero2005x/ipasAI</a>
      （<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hant" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>，這裡只把版面轉成純文字顯示）、
      <a href="https://github.com/alvinlin/iPAS-AIAP-Exam-Site" target="_blank" rel="noopener">alvinlin/iPAS-AIAP-Exam-Site</a>
      （原作者沒有標示授權）。題目都是執行時直接讀原作者的公開版本，這個網站沒有存題目。</p>`;
}

// 首頁「讀一節再測」入口：目前選的科目在目錄裡有節才出現。
// 一科可能有二十幾節：同一個 group 收成一組（原生 <details>），預設只打開第一個還有節沒測過的組；
// 她自己打開、收起的組記在 readOpen（這次開 App 期間），重畫首頁不會被打回預設。
const readOpen = new Map(); // `${級別}|${科目}|${group}` → true／false
const readSt = () => objOr(store.get('readSt', {})); // 節 id → { d: 捲到底過, n: 最近一次答了幾題, r: 答對幾題 }

function readEntryHtml(level, subjCode) {
  const head = '<p class="label">讀一節再測（學習指引）</p>';
  const msg = (t) => `${head}<div class="actions rd-entry"><p class="rd-entry-msg">${t}</p></div>`;
  const groups = core.readingGroups(readCat, level, subjCode);
  if (!groups.length) {
    // 還沒拿到過目錄（第一次、或接收端舊版）：只在中級提醒一次，其他科目沒有內容就不佔位置
    if (readCat || level !== '中級') return '';
    if (!cfg) return msg('要先連上雲端硬碟才讀得到學習指引。請用設定連結重新開一次。');
    if (readCatState === 'old') return msg('雲端接收端還是舊版，沒有學習指引的內容。要先更新接收端。');
    if (readCatState === 'error') return msg('讀不到學習指引的目錄。連上網路後重新打開 App 會再試。');
    return msg('學習指引目錄載入中…');
  }
  const states = readSt();
  const pos = objOr(store.get('readPos', {}));
  const defOpen = groups.length === 1 ? 0 : core.readingOpenGroup(groups, states);
  const row = (s) => {
    const n = core.readingPool(bank, (s.qids || []).map((id) => ({ id }))).length;
    const st = core.readingStatus(states[s.id], typeof pos[s.id] === 'number');
    return `<button class="btn rd-open" data-act="read" data-sec="${esc(s.id)}">
      <span class="rd-row"><span class="rd-name">${esc(s.num)} ${esc(s.title)}</span><small>${esc(s.pageCount)} 頁．${n} 題</small></span>
      <span class="rd-st rd-st-${st.key}">${esc(st.text)}</span></button>`;
  };
  const body = groups
    .map((g, i) => {
      const rows = g.secs.map(row).join('');
      if (!g.name) return `<div class="actions rd-entry">${rows}</div>`;
      const key = `${level}|${subjCode}|${g.name}`;
      const open = readOpen.has(key) ? readOpen.get(key) : i === defOpen;
      const tested = g.secs.filter((s) => states[s.id] && states[s.id].n > 0).length;
      return `<details class="rd-group" data-key="${esc(key)}"${open ? ' open' : ''}>
        <summary><span class="rd-g-name">${esc(g.name)}</span><small>${g.secs.length} 節．測過 ${tested}</small></summary>
        <div class="actions rd-entry">${rows}</div></details>`;
    })
    .join('');
  return `${head}<div class="rd-list">${body}</div>`;
}

$app.addEventListener(
  'toggle',
  (e) => {
    const d = e.target;
    if (d && d.classList && d.classList.contains('rd-group') && d.dataset.key) readOpen.set(d.dataset.key, d.open);
  },
  true, // toggle 不會冒泡，要在捕獲階段收
);

function startQuiz(mode) {
  // round：這一輪每次作答 { id, ts, ok }，回首頁前的「這一輪的錯因」用
  view = { name: 'quiz', mode, subj: ui.subj, q: null, chosen: null, seen: new Set(), count: 0, round: [] };
  nextQuestion();
}

function nextQuestion() {
  const prev = view.q;
  let q;
  if (view.mode === 'wrong') {
    // 同一輪每題只出一次：連續答同一題兩次不算真的會了
    q = core.bookList(bank, attempts, view.subj).find((x) => !view.seen.has(x.id)) || null;
  } else if (view.mode === 'read') {
    q = core.pickReading({ bank, attempts, questions: readQuestions(view.readId), seen: view.seen });
  } else {
    q = core.pickNext({ bank, attempts, subj: view.subj, mode: view.mode, excludeId: prev && prev.id, seen: view.mode === 'ext' ? view.seen : null });
  }
  if (!q) {
    view = { name: 'done', mode: view.mode, subj: view.subj, count: view.count, round: view.round, readId: view.readId };
    render();
    $scroll.scrollTop = 0;
    return;
  }
  view.q = q;
  view.chosen = null;
  view.seen.add(q.id);
  view.count++;
  render();
  $scroll.scrollTop = 0;
}

function answer(i) {
  if (view.name !== 'quiz' || view.chosen != null) return;
  view.chosen = i;
  view.ts = Date.now();
  view.round.push({ id: view.q.id, ts: view.ts, ok: i === view.q.ans });
  attempts = core.addAttempt(attempts, view.q.id, i, view.ts);
  saveFailed = !store.set('attempts', attempts);
  render();
  syncNow();
  const el = document.querySelector('.result');
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); // 底下有固定的「下一題」，置中才不會被蓋住
}

// 答錯後按原因鍵：記下原因就直接下一題
function chooseWhy(code) {
  if (view.name !== 'quiz' || view.chosen == null || view.chosen === view.q.ans || !core.WHY_NAME[code]) return;
  // 答錯當下已經同步過，原因的時間一定要比那次作答晚，才會被當成新的紀錄送出去
  attempts = core.addWhy(attempts, view.q.id, code, Math.max(Date.now(), view.ts + 1));
  saveFailed = !store.set('attempts', attempts);
  syncNow();
  nextQuestion();
}

// 答對後按「猜的」：這題當成還不會（進錯題本、報告列出來），記下來就直接下一題。按「有把握」走原本的下一題，不記任何東西
function chooseGuess() {
  if (view.name !== 'quiz' || view.chosen == null || view.chosen !== view.q.ans) return;
  // 跟錯因一樣：時間一定要比那次作答晚，才會被當成新的紀錄送出去
  attempts = core.addGuess(attempts, view.q.id, Math.max(Date.now(), view.ts + 1));
  const last = view.round[view.round.length - 1];
  if (last && last.id === view.q.id && last.ts === view.ts) last.guess = true; // 讀後測結果頁用
  saveFailed = !store.set('attempts', attempts);
  syncNow();
  nextQuestion();
}

function renderQuiz() {
  const { q, chosen } = view;
  const done = chosen != null;
  const ok = done && chosen === q.ans;
  const st = core.statOf(q, attempts);
  const fig = q.img
    ? `<figure class="figure">
        <img src="${esc(imgUrl(q))}" crossorigin="anonymous" alt="題目附圖${q.fig ? '（下面有文字版）' : ''}">
        ${q.fig ? `<details><summary>圖看不清楚？看文字版</summary><pre>${esc(q.fig.text)}</pre></details>` : ''}
      </figure>`
    : '';
  const opts = q.opts
    .map((t, i) => {
      let cls = '';
      let tag = '';
      if (done) {
        if (i === q.ans) {
          cls = 'right';
          tag = '<span class="tag">正解</span>';
        } else if (i === chosen) {
          cls = 'wrong';
          tag = '<span class="tag">你選的</span>';
        } else cls = 'dim';
      }
      // 作答前整顆是按鈕、裡面的英文不標（不然想選答案卻點到字）；
      // 答完改成 div：disabled 的 button 會吃掉滑鼠事件，裡面的英文就移不上去、點不到；也沒有 data-act，點了不會再作答
      if (!done) {
        return `<li><button class="opt" data-act="answer" data-i="${i}">
        <span class="k">${LETTERS[i] || i + 1}</span><span class="t">${esc(t)}</span></button></li>`;
      }
      return `<li><div class="opt ${cls}">
        <span class="k">${LETTERS[i] || i + 1}</span><span class="t">${termsHtml(t)}</span>${tag}</div></li>`;
    })
    .join('');
  let after = '';
  if (done) {
    const left = core.BOOK_EXIT_STREAK - st.streak;
    let book = '';
    if (!ok) book = '已放進錯題本，連對 2 次才會移出。';
    else if ((st.wrong || st.guess) && st.inBook) book = `這題還在錯題本，再答對 ${left} 次就移出。`;
    else if ((st.wrong || st.guess) && st.streak === core.BOOK_EXIT_STREAK) book = '連對 2 次，按「有把握」就移出錯題本。'; // 按「猜的」會留在錯題本，所以字要等她選
    after = `
      <div class="result ${ok ? 'right' : 'wrong'}" role="status">${
        ok ? '答對了' : `答錯了，正解是 (${LETTERS[q.ans]})`
      }${book ? `<small>${book}</small>` : ''}</div>
      <section class="exp"><h3>解析</h3><p>${q.exp ? termsHtml(q.exp) : '題庫沒有附解析。'}</p>
        <p class="meta">概念：${esc(core.conceptOf(q))}｜${esc(q.ext ? q.ext.label : q.round)}｜${esc(q.id)}</p></section>
      ${
        ok
          ? `<div class="next why"><p class="why-ask">有把握，還是猜的？選一個就到下一題</p><div class="why-grid">
              <button class="btn primary" data-act="next">有把握</button><button class="btn" data-act="guess">猜的</button></div></div>`
          : `<div class="next why"><p class="why-ask">這題為什麼錯？選一個就到下一題</p><div class="why-grid">${core.WHY.map(
              (w) => `<button class="btn" data-act="why" data-why="${w.code}">${esc(w.name)}</button>`,
            ).join('')}</div></div>`
      }`;
  }
  // 自編題的題幹可能夾著程式碼：程式碼用等寬字、保留換行（跟附圖文字版一樣），其他照一般題幹
  const stem = q.blocks
    ? q.blocks.map((b) => (b.code ? `<pre class="code">${esc(b.text)}</pre>` : `<p class="q">${termsHtml(b.text)}</p>`)).join('')
    : `<p class="q">${termsHtml(q.q)}</p>`;
  $app.innerHTML = `
    <div class="bar">
      <button class="back" data-act="home">‹ 回首頁</button>
      <span class="where">${esc(view.subj)}．${MODE_NAME[view.mode]}．第 ${view.count}${
        view.mode === 'read' ? `／${core.readingPool(bank, readQuestions(view.readId)).length}` : ''
      } 題</span>
    </div>
    ${saveWarn()}
    ${q.ext ? `<p class="src-tag">${esc(q.ext.label)}</p>` : ''}
    ${stem}
    ${fig}
    <ol class="opts">${opts}</ol>
    ${after}`;
}

// 手機存不進去時，作答只在記憶體裡：做題、這一輪的錯因、一輪出完這三頁都要提醒先別關
const saveWarn = () =>
  saveFailed
    ? '<div class="sync wait" role="alert"><span class="dot" aria-hidden="true"></span><span class="msg"><b>手機儲存空間寫不進去。</b>先不要關掉這個畫面，連上網路讓紀錄傳到雲端。</span></div>'
    : '';

function renderDone() {
  if (view.mode === 'read') return renderReadDone();
  const left = core.bookList(bank, attempts, view.subj).length;
  const wrongMode = view.mode === 'wrong';
  const extMode = view.mode === 'ext';
  const title = wrongMode ? (left ? '這一輪錯題練完了' : '這一科的錯題本清空了') : extMode ? '這一科的自編題這一輪都出過了' : '這一科沒有題目可以出了';
  const body = wrongMode
    ? left
      ? `還有 ${left} 題留在錯題本。同一題要隔一輪再答對，才算連對 2 次。`
      : '答錯的題都連對 2 次了。'
    : extMode
      ? '同一輪每題只出一次。回首頁再按一次「練自編題」，會從最久沒碰的開始。'
      : '';
  if (view.round && view.round.length) {
    $app.innerHTML = `${saveWarn()}<div class="empty round-head"><h2>${title}</h2>${body ? `<p>${body}</p>` : ''}</div>${roundHtml('h3')}
      <button class="btn primary round-home" data-act="home">回首頁</button>`;
    return;
  }
  $app.innerHTML = `${saveWarn()}<div class="empty"><h2>${title}</h2>${body ? `<p>${body}</p>` : ''}
    <button class="btn primary" data-act="home">回首頁</button></div>`;
}

// 刷到一半按「回首頁」：先看這一輪的錯因，再按一次「回首頁」才真的回去
function renderRound() {
  $app.innerHTML = `${saveWarn()}${roundHtml('h2')}<button class="btn primary round-home" data-act="home">回首頁</button>`;
}

// ---------- 閱讀頁 ----------
function renderRead() {
  const head = `<div class="bar"><button class="back" data-act="home">‹ 回首頁</button><span class="where">讀一節再測</span></div>`;
  const sec = view.sec;
  if (!sec) {
    if (!view.err) {
      $app.innerHTML = `${head}<p class="boot">這一節載入中…</p>`;
      return;
    }
    const why = view.err === 'offline' ? '現在沒有網路，這一節也還沒存在這台裝置上。連上網路再開一次。' : '接收端沒有給這一節的內容，等一下再試一次。';
    $app.innerHTML = `${head}<div class="empty"><h2>這一節還沒讀到</h2><p>${why}</p>
      <button class="btn primary" data-act="read" data-sec="${esc(view.id)}">再試一次</button></div>`;
    return;
  }
  const n = core.readingPool(bank, sec.questions).length;
  // 這一節沒有對得上的題（questions 是空的）：照常讀，只是不出「測這一節」
  const end = (sec.questions || []).length
    ? `<p>讀完了？只出這一節的題，${n} 題，每題出一次。</p>
      <button class="btn primary" data-act="readquiz" ${n ? '' : 'disabled'}>測這一節 <small>${n} 題</small></button>`
    : '<p class="rd-noq">這一段目前沒有對得上的題。</p>';
  $app.innerHTML = `${head}
    <article class="reading" aria-labelledby="rd-title">
      <p class="rd-src">${esc(sec.source)}．${esc(sec.pages)}（${esc(sec.pageCount)} 頁）</p>
      <h1 class="rd-title" id="rd-title"><span class="rd-num">${esc(sec.num)}</span> ${esc(sec.title)}</h1>
      ${sec.errata ? `<p class="rd-note">${esc(sec.errata)}</p>` : ''}
      ${readingHtml(sec.blocks)}
    </article>
    <div class="rd-end">${end}</div>
    <p class="credit">內容是 iPAS 官方學習指引，由 Ivy 自己的雲端接收端提供（這個網站上沒有），只供 Ivy 個人備考。</p>`;
}

const IMG_SRC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

// 一節的內文：有白話卡的，卡片直接顯示、官方原文收在卡片下面（原生 <details>，鍵盤、螢幕閱讀器都能開）。
// 沒有白話卡的舊格式：readingChunks 全部回 block，畫面跟以前一樣。
function readingHtml(blocks) {
  let lv = 1; // 目前在哪一層標題底下：卡片標題比它低一層
  return core
    .readingChunks(blocks)
    .map((c) => {
      if (c.kind === 'block') {
        if (c.b && c.b.t === 'h') lv = c.b.level === 2 ? 2 : 3;
        return blockHtml(c.b, 0);
      }
      const tag = `h${Math.min(lv + 1, 4)}`;
      const cards = c.cards.map((p) => plainHtml(p, tag)).join('');
      const more = c.cards.length > 1 ? `（上面 ${c.cards.length} 張卡）` : '';
      const src = c.body.length
        ? `<details class="pc-src"><summary>看官方原文${more}</summary><div class="pc-orig">${blocksHtml(c.body, 0)}</div></details>`
        : '';
      return `<div class="pc-group">${cards}${src}</div>`;
    })
    .join('');
}

function plainHtml(p, tag) {
  return `<section class="pc" aria-labelledby="rd-${esc(p.id)}">
    <p class="pc-kind" aria-hidden="true">白話</p>
    <${tag} class="pc-title" id="rd-${esc(p.id)}" tabindex="-1"><span class="sr-only">白話：</span>${termsHtml(p.title)}</${tag}>
    <p class="pc-say">${termsHtml(p.say)}</p>
    ${p.eg ? `<div class="pc-more"><p class="pc-label">例子</p><p>${termsHtml(p.eg)}</p></div>` : ''}
    ${p.exam ? `<div class="pc-more pc-exam"><p class="pc-label">考試會怎麼考</p><p>${termsHtml(p.exam)}</p></div>` : ''}
  </section>`;
}

function blocksHtml(blocks, depth) {
  return (blocks || []).map((b) => blockHtml(b, depth)).join('');
}

function blockHtml(b, depth) {
  const page = (n) => `<p class="rd-page">指引 ${esc(n)} 頁</p>`;
  switch (b && b.t) {
    case 'page':
      return page(b.n);
    case 'kicker':
      return `<p class="rd-kicker">${esc(b.text)}</p>`;
    case 'h': {
      const tag = b.level === 2 ? 'h2' : 'h3';
      const id = b.id ? ` id="rd-${esc(b.id)}" tabindex="-1"` : '';
      return `<${tag} class="rd-h${b.level === 2 ? 2 : 3}"${id}>${termsHtml(b.text)}</${tag}>`;
    }
    case 'p':
      return `<p class="rd-p">${termsHtml(b.text)}</p>`;
    case 'ul':
    case 'ol': {
      // 內容有給編號（marks）就照它印：一個條列被白話卡拆成幾段時，後半段才不會又從 A 開始
      const marks = b.t === 'ol' && Array.isArray(b.marks) && b.marks.length === (b.items || []).length ? b.marks : null;
      const items = (b.items || [])
        .map((it, i) => {
          if (it && it.page) return `<li class="rd-li-page">${page(it.page)}</li>`;
          const text = typeof it === 'string' ? it : (it && it.text) || '';
          const body = it && typeof it === 'object' && it.body ? blocksHtml(it.body, depth + 1) : '';
          const mark = marks ? `<span class="rd-mark">${esc(marks[i])}</span>` : '';
          return `<li>${mark}<span class="rd-li">${termsHtml(text)}</span>${body}</li>`;
        })
        .join('');
      if (b.t === 'ul') return `<ul class="rd-ul rd-d${Math.min(depth, 2)}">${items}</ul>`;
      return marks ? `<ol class="rd-ol rd-ol-m">${items}</ol>` : `<ol class="rd-ol" type="A">${items}</ol>`;
    }
    case 'math': {
      const part = (p) => {
        if (typeof p === 'string') return esc(p);
        if (p && p.frac) return `<span class="m-frac"><span class="m-num">${esc(p.frac[0])}</span><span class="m-den">${esc(p.frac[1])}</span></span>`;
        if (p && p.op) {
          return `<span class="m-op">${p.sup ? `<span class="m-lim">${esc(p.sup)}</span>` : ''}<span class="m-sym">${esc(p.op)}</span>${
            p.sub ? `<span class="m-lim">${esc(p.sub)}</span>` : ''
          }</span>`;
        }
        return '';
      };
      return `<div class="rd-math" role="img" aria-label="${esc(b.text)}"><span class="m-row" aria-hidden="true">${(b.parts || []).map(part).join('')}</span></div>`;
    }
    case 'table': {
      const head = (b.head || []).map((c) => `<th scope="col">${esc(c)}</th>`).join('');
      const rows = (b.rows || [])
        .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${termsHtml(c)}</td>`)).join('')}</tr>`)
        .join('');
      return `<div class="rd-table" role="region" aria-label="表格" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    case 'img':
      return IMG_SRC.test(b.src || '') ? `<figure class="rd-fig"><img src="${b.src}" alt="${esc(b.alt || '')}"></figure>` : '';
    default:
      return '';
  }
}

// 測完（或測到一半按回首頁）：這一節答對幾題、哪幾個概念錯了；錯因照舊列在下面
function renderReadDone() {
  const sec = readSecs.get(view.readId);
  const qs = sec ? sec.questions : [];
  const r = core.readingResult(view.round, qs);
  // 首頁那一列顯示「測過 答對／題數」：記最近一次（測到一半回首頁也算）
  if (sec && r.tries) {
    const st = readSt();
    st[sec.id] = { ...(st[sec.id] || {}), n: r.tries, r: r.right };
    store.set('readSt', st);
  }
  const title = view.quit ? '這一節先測到這裡' : `${sec ? sec.num + ' ' : ''}這一節測完了`;
  // 錯了或猜對的概念都算「還沒懂」，照這一節內容的順序
  const cnt = (m) => [m.n ? `錯 ${m.n} 題` : '', m.g ? `猜對 ${m.g} 題` : ''].filter(Boolean).join('、');
  const rows = r.miss
    .map((m) => `<li><div class="round-row"><b>${esc(m.name)}</b><span>${cnt(m)}</span></div></li>`)
    .join('');
  const wrongHtml = r.miss.length
    ? `<p class="rd-res-ask">這幾個概念還沒懂：</p><ul class="round-list">${rows}</ul>`
    : r.tries
      ? '<p class="round-advice">這一節的題都答對了。</p>'
      : '';
  const to = r.miss.length ? r.miss[0].at : '';
  const toWhat = r.guess ? '錯或猜對' : '錯';
  $app.innerHTML = `${saveWarn()}
    <section class="round rd-result"><h2>${esc(title)}</h2>
      <p class="round-sum">答對 ${r.right}／${r.tries} 題${r.guess ? `，其中 ${r.guess} 題是猜的` : ''}。</p>${wrongHtml}</section>
    ${sec ? `<button class="btn primary round-home" data-act="reread" data-sec="${esc(sec.id)}" data-to="${esc(to)}">回去讀這一節${to ? ` <small>從第一個${toWhat}的概念那段開始</small>` : ''}</button>` : ''}
    ${r.wrong.length ? roundHtml('h3', { guess: false }) : ''}
    <button class="btn round-home" data-act="home">回首頁</button>`;
}

// opt.guess：要不要列猜對的題（讀後測結果頁上面已經列過，傳 false）
function roundHtml(h, opt = {}) {
  const byId = new Map(bank.map((q) => [q.id, q]));
  const items = view.round.filter((x) => byId.has(x.id)).map((x) => ({ ...x, q: byId.get(x.id) }));
  const s = core.roundWhy(items, attempts);
  const g = opt.guess === false ? { n: 0, concepts: [] } : s.guess;
  const row = (name, r) => `<li><div class="round-row"><b>${esc(name)}</b><span>${r.n} 題</span></div>
      <p class="round-concepts">${r.concepts.map(esc).join('、')}</p></li>`;
  const guessRow = g.n ? [row('猜對的', g)] : [];
  const guessAdvice = g.n ? `<p class="round-advice">${esc(`猜對的 ${g.n} 題已放進錯題本，今晚語音陪練會問你為什麼選這個。`)}</p>` : '';
  if (!s.wrong) {
    if (!g.n) return `<section class="round"><${h}>這一輪 ${s.tries} 題全對</${h}></section>`;
    return `<section class="round"><${h}>這一輪 ${s.tries} 題全對，其中 ${g.n} 題是猜的</${h}>
      <ul class="round-list">${guessRow.join('')}</ul>${guessAdvice}</section>`;
  }
  const head = `<${h}>這一輪的錯因</${h}><p class="round-sum">答了 ${s.tries} 題，錯 ${s.wrong} 題${g.n ? `，猜對 ${g.n} 題` : ''}。</p>`;
  const rows = [...s.reasons.map((r) => row(r.name, r)), ...(s.none.n ? [row('沒選原因', s.none)] : []), ...guessRow].join('');
  return `<section class="round">${head}<ul class="round-list">${rows}</ul><p class="round-advice">${esc(s.advice)}</p>${guessAdvice}</section>`;
}

$app.addEventListener('click', (e) => {
  // 點英文詞：只開卡片，不做別的事（不經過下面的作答與防連點）
  const w = wordOf(e.target);
  if (w) {
    openCard(w);
    return;
  }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  if (view.name === 'read') saveReadPos(); // 離開閱讀頁前記下讀到哪
  if (act === 'subj') {
    ui = normUi({ ...ui, subjBy: { ...ui.subjBy, [ui.level]: el.dataset.subj } });
    store.set('ui', ui);
    render();
  } else if (act === 'level') {
    ui = normUi({ ...ui, level: el.dataset.level }); // 每個級別各自記得上次選的科目
    store.set('ui', ui);
    render();
  } else if (act === 'start') startQuiz(el.dataset.mode);
  else if (act === 'read') openReading(el.dataset.sec);
  else if (act === 'reread') openReading(el.dataset.sec, { to: el.dataset.to || '' });
  else if (act === 'readquiz') {
    if (view.name === 'read' && view.sec) startReadQuiz();
  }
  else if (act === 'answer' || act === 'next' || act === 'why' || act === 'guess') {
    if (Date.now() < tapLock) return; // 連點的第二下
    tapLock = Date.now() + TAP_GUARD;
    if (act === 'answer') answer(Number(el.dataset.i));
    else if (act === 'next') nextQuestion();
    else if (act === 'guess') chooseGuess();
    else chooseWhy(Number(el.dataset.why));
  }
  else if (act === 'home') {
    // 讀後測測到一半回首頁：先看這一節到目前的成績（錯因也在同一頁）
    if (view.name === 'quiz' && view.mode === 'read' && view.round.length) {
      view = { name: 'done', mode: 'read', subj: view.subj, count: view.count, round: view.round, readId: view.readId, quit: true };
      render();
      $scroll.scrollTop = 0;
      return;
    }
    // 刷到一半回首頁、這一輪有作答過：先出「這一輪的錯因」頁（換版重新載入等她在那頁按回首頁才做）
    if (view.name === 'quiz' && view.round.length) {
      view = { name: 'round', round: view.round };
      render();
      $scroll.scrollTop = 0;
      return;
    }
    if (reloadPending && !saveFailed) return location.reload(); // 做題中換了新版：回首頁時才載入，不打斷作答
    view = { name: 'home' };
    render();
    $scroll.scrollTop = 0;
  } else if (act === 'reload') location.reload();
});

// ---------- 什麼時候同步 ----------
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && swReg) swReg.update().catch(() => {}); // 切回來時問一次有沒有新版
  if (document.visibilityState === 'hidden') {
    saveReadPos();
    flushOnHide();
  }
  else if (cfg && bank.length && Date.now() - (sync.okAt || 0) > 60e3) syncNow({ full: true }); // 離開超過 1 分鐘再回來：整份對一次（別台的作答、最新的陪練紀錄）
  else if (cfg && (sync.err || pendingCount())) syncNow();
  // 切回來時順便看學習指引的目錄有沒有換版（App 留在背景好幾天不會自己重開）
  if (document.visibilityState === 'visible' && Date.now() - readCatAt > 60e3) loadReadCat();
});
window.addEventListener('pagehide', flushOnHide);
window.addEventListener('online', () => {
  syncNow();
  loadReadCat(); // 開 App 時沒網路、只拿到手機上存的目錄：連上後補拿最新的
  if (!ext.zero || !ext.alvin) loadExt(); // 上次有來源沒讀到，連上網路再試一次
});

// ---------- 開始 ----------
readHashConfig();
window.addEventListener('hashchange', () => {
  readHashConfig();
  render();
  syncNow({ full: true });
  loadReadCat();
});
if ('serviceWorker' in navigator) {
  // 原本就有舊版在管，換成新版接手時才重新載入。第一次安裝那一次不用載入，但之後同一個頁面再換版就要
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    // 手機存不進去時，作答只在記憶體裡：這時候重新載入會掉資料，寧可先停在舊版
    if (view.name === 'home' && !saveFailed) location.reload();
    else reloadPending = true;
  });
  navigator.serviceWorker
    .register('sw.js')
    .then((r) => (swReg = r))
    .catch(() => {});
}
render();
loadBank();
loadExt();
loadReadCat();
