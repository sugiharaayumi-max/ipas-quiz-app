// 離線用：自己的檔案「先連網、連不到才用上次存的」；題庫與附圖是固定版本，存過就一直用。
const SHELL = 'ipas-shell-v16';
const BANK_PREFIXES = [
  'https://cdn.jsdelivr.net/gh/yazelin/ipas-ai-quiz@',
  'https://raw.githubusercontent.com/yazelin/ipas-ai-quiz/',
  // 非官方自編題（固定版本）
  'https://cdn.jsdelivr.net/gh/zero2005x/ipasAI@',
  'https://raw.githubusercontent.com/zero2005x/ipasAI/',
  'https://cdn.jsdelivr.net/gh/alvinlin/iPAS-AIAP-Exam-Site@',
  'https://raw.githubusercontent.com/alvinlin/iPAS-AIAP-Exam-Site/',
];
const SHELL_FILES = ['./', 'index.html', 'app.css', 'app.js', 'core.js', 'glossary.js', 'icon-180.png'];

// 新版的檔案沒有全部抓到就不換版：安裝失敗時瀏覽器會留著舊版繼續用，下次開再試
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(SHELL_FILES.map((f) => new Request(f, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ipas-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 連得上就用新的並更新快取；連不上、伺服器回錯誤、或 3 秒沒回應（訊號很差）就用上次存的
async function networkFirst(e) {
  const req = e.request;
  const cache = await caches.open(SHELL);
  const cached = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('./') : null);
  // no-cache：每次都跟伺服器確認有沒有新版，改完程式手機重開就是新的
  const net = fetch(req, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(req, res.clone()).catch(() => {}); // 手機滿了存不進去也照樣把檔案交出去
    else if (cached) return cached;
    return res;
  });
  if (!cached) return net;
  e.waitUntil(net.catch(() => {})); // 就算先回了快取，也等背景那份存完
  return Promise.race([net.catch(() => cached), new Promise((resolve) => setTimeout(() => resolve(cached), 3000))]);
}

// 題庫與附圖由頁面（app.js）負責存進快取，這裡只管「有存過就不連網」
async function cacheFirst(req) {
  return (await caches.match(req.url)) || fetch(req);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (BANK_PREFIXES.some((p) => req.url.startsWith(p))) e.respondWith(cacheFirst(req));
  else if (new URL(req.url).origin === self.location.origin) e.respondWith(networkFirst(e));
});
