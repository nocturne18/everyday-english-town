// 主程式：載入主題資料，並依網址 # 後面的路徑切換畫面
//
// 畫面對應的網址：
//   #/               → 城鎮地圖
//   #/theme/pharmacy → 某個主題頁
//   #/settings       → 設定頁
// 用 # 切換畫面的好處：手機的「返回」鍵可以自然回到上一個畫面。

import { renderMap } from './screens/map.js';
import { renderTheme } from './screens/theme.js';
import { renderSettings } from './screens/settings.js';

// 內建主題的 id，對應 data/builtin/ 底下的檔名
const BUILTIN_THEME_IDS = ['supermarket', 'pharmacy', 'coffee-shop', 'apartment'];

// 目前所有主題（階段 0 先從 JSON 檔讀；階段 1 起改從 IndexedDB 讀）
let themes = [];

// 讀取所有內建主題的 JSON 檔，只取出 theme 的部分
async function loadBuiltinThemes() {
  const packs = await Promise.all(
    BUILTIN_THEME_IDS.map(async (id) => {
      const response = await fetch(`data/builtin/${id}.json`);
      if (!response.ok) throw new Error(`讀不到 ${id}.json（${response.status}）`);
      return response.json();
    })
  );
  return packs.map((pack) => pack.theme);
}

// 依目前網址決定要顯示哪個畫面
function route() {
  const app = document.getElementById('app');
  // 例如 '#/theme/pharmacy' → ['theme', 'pharmacy']
  const parts = (location.hash || '#/').slice(2).split('/');
  window.scrollTo(0, 0);

  if (parts[0] === 'theme') {
    const theme = themes.find((t) => t.id === parts[1]);
    if (theme) return renderTheme(app, theme);
  }
  if (parts[0] === 'settings') return renderSettings(app);

  // 其他情況（包含找不到的主題）都回到地圖
  renderMap(app, themes);
}

// 啟動
async function start() {
  try {
    themes = await loadBuiltinThemes();
  } catch (error) {
    // 最常見的原因：直接雙擊 index.html 用 file:// 開啟，瀏覽器不允許讀檔
    document.getElementById('app').innerHTML = `
      <div class="error-box">
        <p>⚠️ 載入主題失敗：${error.message}</p>
        <p>請用本機 server 開啟（在專案資料夾執行 <code>python -m http.server 8000</code>，
        再打開 http://localhost:8000）。</p>
      </div>`;
    console.error(error);
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

start();
