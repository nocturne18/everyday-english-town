// 設定頁：目前有版本號和「強制更新」
// 階段 5 加入題數、時限、衰退天數、備份；階段 6 加入 API key。

import { APP_VERSION } from '../version.js';

export function renderSettings(container) {
  container.innerHTML = `
    <section class="settings-page">
      <a class="back-link" href="#/">← 回地圖</a>
      <h1>⚙️ 設定</h1>

      <div class="card">
        <h2>版本</h2>
        <p class="version">${APP_VERSION}</p>
        <button class="big-btn secondary" id="force-update">🔄 強制更新</button>
        <p class="hint">卡在舊版時再按。只會清除程式快取，<b>不會</b>刪除單字和答題紀錄。</p>
      </div>

      <p class="placeholder">題數、時限、備份等設定會在階段 5 加入；API key 在階段 6 加入。</p>
    </section>`;

  container.querySelector('#force-update').addEventListener('click', forceUpdate);
}

// 強制更新：檢查有沒有新版 Service Worker、清掉程式快取，再重新載入
// 不解除 Service Worker，因為重新載入時要靠它「網路優先」去拿新檔案；
// 解除的話，瀏覽器會改用自己的 HTTP 快取，反而可能拿到舊檔。
// （IndexedDB 裡的資料完全不動）
async function forceUpdate(event) {
  event.target.disabled = true;
  event.target.textContent = '更新中…';
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) await registration.update().catch(() => {}); // 沒網路時就略過
  }
  if ('caches' in window) {
    const names = await caches.keys();
    await Promise.all(names.map((n) => caches.delete(n)));
  }
  location.reload();
}
