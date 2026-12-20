// 主題頁：主題名稱、熟練度、遊戲按鈕、唯讀單字列表
// 點 🔊 可以聽單字或例句的發音。單字旁顯示答對／答錯次數，熟練 ⭐、衰退 💤。

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { getThemeContent } from '../themes.js';
import { speak } from '../speech.js';
import { getSettings } from '../app-settings.js';
import { isMastered, isDecayed, themeMastery } from '../review.js';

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
  const mastery = Math.round(themeMastery(words, decayDays) * 100);
  const masteredCount = words.filter((w) => isMastered(w, decayDays)).length;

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
        <a class="big-btn" href="#/hunt/${encodeURIComponent(theme.id)}">🔍 場景尋寶 <small>聽英文，找出東西</small></a>
        <a class="big-btn" href="#/dialogue/${encodeURIComponent(theme.id)}">💬 對話冒險 <small>選回覆，看對方反應</small></a>
      </div>

      <h2 class="section-title">📖 單字</h2>
      <ul class="word-list">
        ${words.map((w) => wordRowHtml(w, decayDays)).join('')}
      </ul>
    </section>`;

  // 所有 🔊 按鈕：念出 data-speak 裡的英文
  container.querySelectorAll('[data-speak]').forEach((button) => {
    button.addEventListener('click', () => speak(button.dataset.speak));
  });
}

// 單字的圖：有 emoji 用 emoji，否則用主題色的中文字卡
// （階段 4、6 會加上自己上傳的照片和圖庫照片）
function visualHtml(word) {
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
function wordRowHtml(word, decayDays) {
  return `
    <li class="word-row">
      <div class="word-visual">${visualHtml(word)}</div>
      <div class="word-body">
        <div class="word-head">
          <span class="word-en">${escapeHtml(word.en)}</span>
          <span class="kind-badge kind-${escapeHtml(word.kind)}">${KIND_LABELS[word.kind] ?? ''}</span>
          ${statusHtml(word, decayDays)}
        </div>
        <div class="word-zh">${escapeHtml(word.zh)}</div>
        ${word.noteZh ? `<div class="word-note">💡 ${escapeHtml(word.noteZh)}</div>` : ''}
        <div class="word-example">
          <button class="speak-btn small" data-speak="${escapeHtml(word.example)}" aria-label="念例句">🔊</button>
          <span>${escapeHtml(word.example)}</span>
        </div>
        <div class="word-example-zh">${escapeHtml(word.exampleZh)}</div>
      </div>
      <button class="speak-btn" data-speak="${escapeHtml(word.en)}" aria-label="念單字">🔊</button>
    </li>`;
}
