// 城鎮地圖：每個主題是一棟建築
// 建築會依熟練度（0～1）從灰暗變成彩色發光；久沒複習、熟練字衰退後會再變暗。

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { listThemes } from '../themes.js';
import { getSettings } from '../app-settings.js';
import { themeMastery } from '../review.js';

export async function renderMap(container) {
  const themes = await listThemes(); // 從 IndexedDB 讀出所有主題
  const { decayDays } = await getSettings();

  // 算出每個主題的熟練度（每次打開地圖都依今天日期重新計算）
  for (const theme of themes) {
    const words = await db.getAllByTheme('words', theme.id);
    theme.mastery = themeMastery(words, decayDays);
  }

  container.innerHTML = `
    <section class="town">
      <p class="town-hint">點一棟建築開始練習 👇</p>
      <div class="town-grid">
        ${themes.map(buildingHtml).join('')}
        <a class="lot empty-lot" href="#/new">
          <span class="empty-lot-icon">🏗️</span>
          <span>空地</span>
          <small>點這裡蓋新地點</small>
        </a>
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
        <span class="mastery-text">${percent}%</span>
      </a>
    </div>`;
}
