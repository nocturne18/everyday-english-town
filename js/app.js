// 主程式：準備資料，並依網址 # 後面的路徑切換畫面
//
// 畫面對應的網址：
//   #/               → 城鎮地圖
//   #/theme/pharmacy → 某個主題頁
//   #/settings       → 設定頁
// 用 # 切換畫面的好處：手機的「返回」鍵可以自然回到上一個畫面。

import { ensureBuiltinThemes } from './themes.js';
import { renderMap } from './screens/map.js';
import { renderTheme } from './screens/theme.js';
import { renderSettings } from './screens/settings.js';

const app = document.getElementById('app');

// 依目前網址決定要顯示哪個畫面
async function route() {
  // 例如 '#/theme/pharmacy' → ['theme', 'pharmacy']
  const parts = (location.hash || '#/').slice(2).split('/');
  window.scrollTo(0, 0);

  try {
    if (parts[0] === 'theme' && parts[1]) {
      await renderTheme(app, decodeURIComponent(parts[1]));
    } else if (parts[0] === 'settings') {
      renderSettings(app);
    } else {
      await renderMap(app);
    }
  } catch (error) {
    showError(error);
  }
}

function showError(error) {
  console.error(error);
  app.innerHTML = `
    <div class="error-box">
      <p>⚠️ 出錯了：${error.message}</p>
      <p>如果是在電腦上測試，請確認是用本機 server 開啟（在專案資料夾執行
      <code>python -m http.server 8000</code>，再打開 http://localhost:8000）。</p>
    </div>`;
}

// 啟動：先確保內建主題已存進 IndexedDB，再顯示畫面
async function start() {
  try {
    await ensureBuiltinThemes();
  } catch (error) {
    showError(error);
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

start();
