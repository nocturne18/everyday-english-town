// 主程式：準備資料，並依網址 # 後面的路徑切換畫面
//
// 畫面對應的網址：
//   #/               → 城鎮地圖
//   #/theme/pharmacy → 某個主題頁
//   #/hunt/pharmacy  → 場景尋寶
//   #/dialogue/pharmacy            → 對話列表
//   #/dialogue/pharmacy/對話id      → 對話冒險
//   #/edit/pharmacy/new            → 新增單字
//   #/edit/pharmacy/單字id          → 編輯單字
//   #/new                          → 蓋新地點（Gemini／貼 JSON）
//   #/settings       → 設定頁
// 用 # 切換畫面的好處：手機的「返回」鍵可以自然回到上一個畫面。

import './install.js'; // 要最早載入，才接得到瀏覽器的安裝事件
import { ensureBuiltinThemes } from './themes.js';
import { keepStorage } from './phone.js';
import { stopSpeaking } from './speech.js';
import { renderMap } from './screens/map.js';
import { renderTheme } from './screens/theme.js';
import { renderSettings } from './screens/settings.js';
import { renderSceneHunt } from './screens/scene-hunt.js';
import { renderDialogue } from './screens/dialogue.js';
import { renderWordEdit } from './screens/word-edit.js';
import { renderNewTheme } from './screens/new-theme.js';

const app = document.getElementById('app');

// 依目前網址決定要顯示哪個畫面
async function route() {
  // 例如 '#/theme/pharmacy' → ['theme', 'pharmacy']
  const parts = (location.hash || '#/').slice(2).split('/');
  window.scrollTo(0, 0);
  stopSpeaking(); // 換畫面時，不要繼續念上一個畫面的英文

  try {
    if (parts[0] === 'theme' && parts[1]) {
      await renderTheme(app, decodeURIComponent(parts[1]));
    } else if (parts[0] === 'hunt' && parts[1]) {
      await renderSceneHunt(app, decodeURIComponent(parts[1]));
    } else if (parts[0] === 'dialogue' && parts[1]) {
      // parts[2] 沒有的話（undefined）就顯示對話列表
      await renderDialogue(app, decodeURIComponent(parts[1]), parts[2] && decodeURIComponent(parts[2]));
    } else if (parts[0] === 'edit' && parts[1] && parts[2]) {
      await renderWordEdit(app, decodeURIComponent(parts[1]), decodeURIComponent(parts[2]));
    } else if (parts[0] === 'new') {
      await renderNewTheme(app);
    } else if (parts[0] === 'settings') {
      await renderSettings(app);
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

// 註冊 Service Worker（更新策略見 service-worker.js 和 PLAN.md 第 9 節）
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // 打開 App 時，如果已經有舊的 Service Worker 在管這個頁面，之後換新版時才需要提示
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('service-worker.js');
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) showUpdateToast();
  });
}

// 畫面下方的「有新版本」提示，點一下就重新載入
function showUpdateToast() {
  if (document.querySelector('.update-toast')) return;
  const toast = document.createElement('button');
  toast.className = 'update-toast';
  toast.textContent = '🎉 有新版本，點這裡重新整理';
  toast.addEventListener('click', () => location.reload());
  document.body.appendChild(toast);
  document.body.classList.add('has-toast'); // 頁面底部多留空間，提示才不會蓋住按鈕
}

// 啟動：先確保內建主題已存進 IndexedDB，再顯示畫面
async function start() {
  registerServiceWorker();
  keepStorage();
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
