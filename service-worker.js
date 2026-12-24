// Service Worker：在背景攔截 App 的檔案請求，決定要拿網路上的新版還是本機快取
//
// 策略：「網路優先」
//   有網路 → 一律向網路拿最新版（並順便存一份到快取）
//   沒網路，或網路超過 3 秒沒回應 → 改用快取，照樣能玩
//
// ⚠️ 每次部署都要把 VERSION 改成跟 js/version.js 一樣。
//    這個檔案只要有任何改變，手機就會安裝新的 Service Worker 並清掉舊快取。

const VERSION = '2026.12.24-1';
const CACHE_NAME = `town-${VERSION}`;
const NETWORK_TIMEOUT_MS = 3000;

// App 的所有檔案：安裝時一次全部存好，之後沒網路也一定打得開
// ⚠️ 新增或刪除 js、圖示、內建主題檔案時，這裡也要跟著改
//    （名稱打錯會讓整個安裝失敗，手機就會停在舊版）
const APP_FILES = [
  './',
  'manifest.json',
  'css/style.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'data/builtin/apartment.json',
  'data/builtin/coffee-shop.json',
  'data/builtin/pharmacy.json',
  'data/builtin/supermarket.json',
  'js/app-settings.js',
  'js/app.js',
  'js/backup.js',
  'js/content-rules.js',
  'js/db.js',
  'js/image-finder.js',
  'js/images.js',
  'js/install.js',
  'js/phone.js',
  'js/providers/ai-gemini.js',
  'js/providers/image-pixabay.js',
  'js/review.js',
  'js/screens/dialogue.js',
  'js/screens/map.js',
  'js/screens/new-theme.js',
  'js/screens/scene-hunt.js',
  'js/screens/settings.js',
  'js/screens/theme.js',
  'js/screens/word-edit.js',
  'js/speech.js',
  'js/themes.js',
  'js/utils.js',
  'js/version.js',
];

// 安裝：先把所有檔案存進新快取，全部成功才接手（不用等舊版關掉）
// 只要有一個檔案失敗，就繼續用舊版，不會變成半套
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_FILES.map((file) => new Request(file, { cache: 'no-cache' })));
    await self.skipWaiting();
  })());
});

// 啟用：刪掉舊版本的快取，並立刻接管已經打開的頁面
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// 攔截請求：只處理本網站的 GET；外部網址（之後的 Gemini、Pixabay）不經過這裡
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const url = request.url.split('#')[0];

  // cache: 'no-cache' → 跳過瀏覽器的 10 分鐘 HTTP 快取，每次都向 GitHub 確認是否有新版
  const network = fetch(url, { cache: 'no-cache' }).then((response) => {
    if (response.ok) cache.put(url, response.clone()); // 成功就更新快取
    return response;
  });
  network.catch(() => {}); // 避免網路失敗時在主控台留下錯誤訊息

  const cached = await cache.match(url);
  if (!cached) return network; // 第一次載入、還沒有快取，只能等網路

  // 網路和「3 秒計時」賽跑：網路先回來就用新版，否則用快取
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
  try {
    return await Promise.race([network, timeout]);
  } catch {
    return cached; // 網路失敗（例如飛航模式）→ 用快取
  }
}
