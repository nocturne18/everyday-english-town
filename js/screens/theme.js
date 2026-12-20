// 主題頁：顯示主題名稱、遊戲按鈕，之後會加上單字列表
// 階段 0 只是佔位畫面；遊戲按鈕先停用，標示哪個階段會加入。

import { escapeHtml } from '../utils.js';

export function renderTheme(container, theme) {
  container.innerHTML = `
    <section class="theme-page" style="--theme-color:${escapeHtml(theme.color)}">
      <a class="back-link" href="#/">← 回地圖</a>

      <div class="theme-hero">
        <span class="theme-hero-icon">${escapeHtml(theme.icon)}</span>
        <h1>${escapeHtml(theme.name)}</h1>
        <p>${escapeHtml(theme.nameZh)}</p>
      </div>

      <div class="game-buttons">
        <button class="big-btn" disabled>
          🔍 場景尋寶 <small>階段 2 加入</small>
        </button>
        <button class="big-btn" disabled>
          💬 對話冒險 <small>階段 3 加入</small>
        </button>
      </div>

      <p class="placeholder">📖 單字列表會在階段 1 加入。</p>
    </section>`;
}
