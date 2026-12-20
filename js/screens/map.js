// 城鎮地圖：每個主題是一棟建築
// 建築會依熟練度（0～1）從灰暗變成彩色發光。
// 目前還沒有答題紀錄，所以全部是 0（偏灰）；階段 2 起會依實際熟練度計算。

import { escapeHtml } from '../utils.js';
import { listThemes } from '../themes.js';

export async function renderMap(container) {
  const themes = await listThemes(); // 從 IndexedDB 讀出所有主題
  container.innerHTML = `
    <section class="town">
      <p class="town-hint">點一棟建築開始練習 👇</p>
      <div class="town-grid">
        ${themes.map(buildingHtml).join('')}
        <div class="lot empty-lot">
          <span class="empty-lot-icon">🚧</span>
          <span>空地</span>
          <small>之後可以用 AI 蓋新主題</small>
        </div>
      </div>
    </section>`;
}

// 產生一棟建築的 HTML
function buildingHtml(theme) {
  const mastery = theme.mastery ?? 0; // 熟練度 0～1
  const percent = Math.round(mastery * 100);
  // --theme-color 和 --mastery 是 CSS 變數，style.css 用它們決定顏色與亮度
  return `
    <div class="lot">
      <a class="building" href="#/theme/${encodeURIComponent(theme.id)}"
         style="--theme-color:${escapeHtml(theme.color)}; --mastery:${mastery}">
        <span class="building-roof"></span>
        <span class="building-icon">${escapeHtml(theme.icon)}</span>
        <span class="building-name">${escapeHtml(theme.name)}</span>
        <span class="building-name-zh">${escapeHtml(theme.nameZh)}</span>
        <span class="mastery-bar" title="熟練度 ${percent}%">
          <span class="mastery-fill" style="width:${percent}%"></span>
        </span>
      </a>
    </div>`;
}
