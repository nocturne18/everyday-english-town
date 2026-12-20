// 主題頁：主題名稱、熟練度、遊戲按鈕、單字列表
// 點 🔊 可以聽單字或例句的發音；點 ✏️ 編輯單字；「＋ 新增單字」加自己的字。
// 單字旁顯示答對／答錯次數，熟練 ⭐、衰退 💤。

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { getThemeContent } from '../themes.js';
import { speak } from '../speech.js';
import { getSettings } from '../app-settings.js';
import { isMastered, isDecayed, themeMastery } from '../review.js';
import { getImageUrls } from '../images.js';

// 單字類型的中文標籤
const KIND_LABELS = { thing: '物品', action: '動作', concept: '概念' };

export async function renderTheme(container, themeId) {
  const theme = await db.getOne('themes', themeId);
  if (!theme) {
    location.hash = '#/'; // 找不到主題就回地圖
    return;
  }
  const { words, dialogues } = await getThemeContent(themeId);
  const { decayDays } = await getSettings();
  const imageUrls = await getImageUrls(words); // 有照片的單字 → 照片網址
  const mastery = Math.round(themeMastery(words, decayDays) * 100);
  const masteredCount = words.filter((w) => isMastered(w, decayDays)).length;
  const themeHref = encodeURIComponent(theme.id);

  container.innerHTML = `
    <section class="theme-page" style="--theme-color:${escapeHtml(theme.color)}">
      <a class="back-link" href="#/">← 回地圖</a>

      <div class="theme-hero">
        <span class="theme-hero-icon">${escapeHtml(theme.icon)}</span>
        <h1>${escapeHtml(theme.name)}</h1>
        <p>${escapeHtml(theme.nameZh)}</p>
        <p class="theme-hero-count">${words.length} 個單字 · ${dialogues.length} 段對話</p>
        <p class="theme-hero-count">熟練度 ${mastery}%（${masteredCount} 個字已熟練）</p>
      </div>

      <div class="game-buttons">
        <a class="big-btn" href="#/hunt/${themeHref}">🔍 場景尋寶 <small>聽英文，找出東西</small></a>
        <a class="big-btn" href="#/dialogue/${themeHref}">💬 對話冒險 <small>選回覆，看對方反應</small></a>
      </div>

      <div class="section-head">
        <h2 class="section-title">📖 單字</h2>
        <a class="add-word-btn" href="#/edit/${themeHref}/new">＋ 新增單字</a>
      </div>
      <ul class="word-list">
        ${words.map((w) => wordRowHtml(w, decayDays, imageUrls.get(w.id), themeHref)).join('')}
      </ul>
    </section>`;

  // 所有 🔊 按鈕：念出 data-speak 裡的英文
  container.querySelectorAll('[data-speak]').forEach((button) => {
    button.addEventListener('click', () => speak(button.dataset.speak));
  });
}

// 單字的圖：照片 > emoji > 主題色的中文字卡
function visualHtml(word, imageUrl) {
  if (imageUrl) return `<img class="word-photo" src="${imageUrl}" alt="${escapeHtml(word.en)}" loading="lazy">`;
  if (word.emoji) return `<span class="word-emoji">${escapeHtml(word.emoji)}</span>`;
  // 字數多的字卡用小一點的字，才放得下
  const sizeClass = word.zh.length > 5 ? 'text-card long' : 'text-card';
  return `<span class="${sizeClass}">${escapeHtml(word.zh)}</span>`;
}

// 單字的狀態標記：熟練 ⭐、衰退 💤，加上答對／答錯次數
function statusHtml(word, decayDays) {
  const { correct, wrong } = word.stats;
  if (correct === 0 && wrong === 0) return '';
  let mark = '';
  if (isMastered(word, decayDays)) mark = '⭐ ';
  else if (isDecayed(word, decayDays)) mark = '💤 ';
  return `<span class="word-stats">${mark}✓${correct} ✗${wrong}</span>`;
}

// 一列單字
function wordRowHtml(word, decayDays, imageUrl, themeHref) {
  // 自己新增的字可能沒有例句，沒有就不顯示
  const example = word.example ? `
        <div class="word-example">
          <button class="speak-btn small" data-speak="${escapeHtml(word.example)}" aria-label="念例句">🔊</button>
          <span>${escapeHtml(word.example)}</span>
        </div>
        ${word.exampleZh ? `<div class="word-example-zh">${escapeHtml(word.exampleZh)}</div>` : ''}` : '';
  return `
    <li class="word-row">
      <div class="word-visual">${visualHtml(word, imageUrl)}</div>
      <div class="word-body">
        <div class="word-head">
          <span class="word-en">${escapeHtml(word.en)}</span>
          <span class="kind-badge kind-${escapeHtml(word.kind)}">${KIND_LABELS[word.kind] ?? ''}</span>
          ${statusHtml(word, decayDays)}
        </div>
        <div class="word-zh">${escapeHtml(word.zh)}</div>
        ${word.noteZh ? `<div class="word-note">💡 ${escapeHtml(word.noteZh)}</div>` : ''}
        ${example}
      </div>
      <div class="word-actions">
        <button class="speak-btn" data-speak="${escapeHtml(word.en)}" aria-label="念單字">🔊</button>
        <a class="edit-btn" href="#/edit/${themeHref}/${encodeURIComponent(word.id)}" aria-label="編輯">✏️</a>
      </div>
    </li>`;
}
