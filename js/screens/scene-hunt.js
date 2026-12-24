// 遊戲 A：場景尋寶 Scene Hunt
//
// 玩法：場景裡散放 12 個物品（emoji 或中文字卡）。上方顯示並念出一個英文，
//       要在時限內點出對的物品。
//   - 第一次就點對：100 分 + 剩餘秒數 × 10
//   - 點錯後才找到：50 分，這個字記為答錯
//   - 超時：0 分，記為答錯，並標出正確答案
//   - 點錯的物品會短暫顯示它的英文，順便學到
//
// 一輪的流程：startRound() → askQuestion() → 點擊／超時 → nextQuestion() → … → showResult()

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { getThemeContent } from '../themes.js';
import { getSettings } from '../app-settings.js';
import { speak } from '../speech.js';
import { wordWeight, pickWeighted, shuffle, recordAnswer, themeMastery } from '../review.js';
import { getImageUrls } from '../images.js';

const BOARD_SIZE = 12; // 場景裡的物品數

// 不同類型的字出現在場景尋寶的機率：物品最常出現，抽象概念較少
const KIND_WEIGHT = { thing: 1, action: 0.6, concept: 0.4 };

export async function renderSceneHunt(container, themeId) {
  const theme = await db.getOne('themes', themeId);
  if (!theme) {
    location.hash = '#/';
    return;
  }
  const settings = await getSettings();
  const { words } = await getThemeContent(themeId);
  const imageUrls = await getImageUrls(words); // 有照片的單字 → 照片網址
  startRound(container, theme, words, settings, imageUrls);
}

// ===== 準備一輪 =====
function startRound(container, theme, words, settings, imageUrls) {
  const questionCount = Math.min(settings.questionsPerRound, words.length, BOARD_SIZE);

  // 1. 依權重抽出這輪要考的字（答錯多的、上次答錯的、衰退的字比較容易被抽到）
  const targets = pickWeighted(words, questionCount,
    (w) => wordWeight(w, settings.decayDays) * (KIND_WEIGHT[w.kind] ?? 1));
  // 2. 其他位置隨機放不考的字當干擾
  const fillers = shuffle(words.filter((w) => !targets.includes(w)))
    .slice(0, BOARD_SIZE - targets.length);
  // 3. 打亂位置
  const board = shuffle([...targets, ...fillers]);

  // 這一輪的狀態
  const state = {
    theme, words, settings, imageUrls, targets, board,
    index: 0,             // 第幾題（從 0 開始）
    score: 0,
    correctCount: 0,
    missed: [],           // 答錯或超時的字
    missedThisQuestion: false,
    locked: false,        // 等待下一題時，暫時不接受點擊
    timerId: null,
    deadline: 0,
    masteryBefore: themeMastery(words, settings.decayDays),
  };

  container.innerHTML = `
    <section class="hunt" style="--theme-color:${escapeHtml(theme.color)}">
      <div class="hunt-top">
        <a class="back-link" href="#/theme/${encodeURIComponent(theme.id)}">✕ 離開</a>
        <span class="hunt-progress"></span>
        <span class="hunt-score">0 分</span>
      </div>
      <div class="hunt-timer"><div class="hunt-timer-fill"></div></div>
      <button class="hunt-prompt" aria-label="再念一次">
        <span class="hunt-prompt-label">找出</span>
        <span class="hunt-prompt-word"></span>
        <span class="hunt-prompt-speak">🔊</span>
      </button>
      <div class="hunt-scene">
        ${board.map((w) => itemHtml(w, imageUrls.get(w.id))).join('')}
      </div>
    </section>`;

  state.root = container.querySelector('.hunt');
  // 點上方的英文可以再聽一次
  state.root.querySelector('.hunt-prompt').addEventListener('click', () => {
    speak(state.targets[state.index]?.en ?? '');
  });
  // 點場景裡的物品
  state.root.querySelectorAll('.hunt-item').forEach((button) => {
    button.addEventListener('click', () => onItemTap(state, button));
  });

  askQuestion(state);
}

// 場景裡的一個物品：隨機一點點旋轉和位移，看起來像散放的
function itemHtml(word, imageUrl) {
  const rotate = Math.round(Math.random() * 16 - 8);  // -8～8 度
  const dx = Math.round(Math.random() * 10 - 5);      // -5～5 px
  const dy = Math.round(Math.random() * 10 - 5);
  // 有照片：照片下方加中文
  // 有 emoji：emoji 下方加中文，避免看不懂 emoji 在畫什麼
  // 都沒有：整張是中文字卡
  const visual = imageUrl
    ? `<span class="hunt-photo-wrap">
         <img class="hunt-photo" src="${imageUrl}" alt="">
         <span class="hunt-emoji-zh">${escapeHtml(word.zh)}</span>
       </span>`
    : word.emoji
    ? `<span class="hunt-emoji-wrap">
         <span class="hunt-emoji">${escapeHtml(word.emoji)}</span>
         <span class="hunt-emoji-zh">${escapeHtml(word.zh)}</span>
       </span>`
    : `<span class="hunt-text ${word.zh.length > 6 ? 'long' : ''}">${escapeHtml(word.zh)}</span>`;
  return `
    <button class="hunt-item" data-id="${escapeHtml(word.id)}"
            style="--rot:${rotate}deg; --dx:${dx}px; --dy:${dy}px">
      ${visual}
      <span class="hunt-label">${escapeHtml(word.en)}</span>
    </button>`;
}

// ===== 出一題 =====
function askQuestion(state) {
  const target = state.targets[state.index];
  state.missedThisQuestion = false;
  state.locked = false;

  state.root.querySelector('.hunt-progress').textContent = `${state.index + 1} / ${state.targets.length}`;
  state.root.querySelector('.hunt-prompt-word').textContent = target.en;
  speak(target.en);

  // 計時：每 0.1 秒更新一次時間條
  const totalMs = state.settings.secondsPerQuestion * 1000;
  state.deadline = Date.now() + totalMs;
  const fill = state.root.querySelector('.hunt-timer-fill');
  clearInterval(state.timerId);
  let lastTick = Date.now();
  state.timerId = setInterval(() => {
    // 使用者已經離開這個畫面 → 停止計時
    if (!state.root.isConnected) return clearInterval(state.timerId);
    // 鎖螢幕、切到別的 App 時暫停：把離開的時間加回期限，才不會被當成超時
    // （手機可能整個凍結計時器，所以兩次更新隔太久也算離開）
    const now = Date.now();
    const gap = now - lastTick;
    lastTick = now;
    if (document.hidden || gap > 1000) state.deadline += gap;
    const left = state.deadline - now;
    fill.style.width = `${Math.max(0, left / totalMs) * 100}%`;
    fill.classList.toggle('urgent', left < 3000);
    if (left <= 0) onTimeout(state);
  }, 100);
}

// ===== 點了一個物品 =====
function onItemTap(state, button) {
  if (state.locked) return;
  const target = state.targets[state.index];

  if (button.dataset.id === target.id) {
    // 點對了
    state.locked = true;
    clearInterval(state.timerId);
    const firstTry = !state.missedThisQuestion;
    const secondsLeft = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
    const points = firstTry ? 100 + secondsLeft * 10 : 50;
    state.score += points;
    if (firstTry) state.correctCount++;
    else state.missed.push(target);
    recordAnswer(target, firstTry);

    button.classList.add('found');
    showFloatingText(button, `+${points}`);
    updateScore(state);
    setTimeout(() => nextQuestion(state, button), 900);
  } else {
    // 點錯了：搖一下，顯示它的英文（順便學）
    state.missedThisQuestion = true;
    button.classList.remove('wrong');
    void button.offsetWidth; // 重新觸發動畫的小技巧
    button.classList.add('wrong');
    setTimeout(() => button.classList.remove('wrong'), 1200);
  }
}

// ===== 超時 =====
function onTimeout(state) {
  if (state.locked) return;
  state.locked = true;
  clearInterval(state.timerId);
  const target = state.targets[state.index];
  state.missed.push(target);
  recordAnswer(target, false);

  // 標出正確答案
  const answer = state.root.querySelector(`.hunt-item[data-id="${CSS.escape(target.id)}"]`);
  answer.classList.add('reveal');
  setTimeout(() => nextQuestion(state, answer), 1800);
}

// ===== 下一題或結束 =====
function nextQuestion(state, lastButton) {
  if (!state.root.isConnected) return;
  lastButton.classList.remove('found', 'reveal');
  state.index++;
  if (state.index < state.targets.length) askQuestion(state);
  else showResult(state);
}

function updateScore(state) {
  state.root.querySelector('.hunt-score').textContent = `${state.score} 分`;
}

// 在物品上方飄出「+120」之類的文字
function showFloatingText(button, text) {
  const float = document.createElement('span');
  float.className = 'hunt-float';
  float.textContent = text;
  button.appendChild(float);
  setTimeout(() => float.remove(), 900);
}

// ===== 結果畫面 =====
function showResult(state) {
  const { theme, words, settings } = state;
  const before = Math.round(state.masteryBefore * 100);
  const after = Math.round(themeMastery(words, settings.decayDays) * 100);
  const total = state.targets.length;
  const stars = state.correctCount === total ? '🌟🌟🌟' : state.correctCount >= total * 0.6 ? '🌟🌟' : '🌟';
  // 同一個字只列一次
  const missed = [...new Set(state.missed)];

  state.root.innerHTML = `
    <div class="hunt-result">
      <div class="result-stars">${stars}</div>
      <div class="result-score">${state.score} 分</div>
      <p class="result-line">第一次就答對 <b>${state.correctCount} / ${total}</b></p>
      <p class="result-line">${escapeHtml(theme.nameZh)}熟練度 ${before}% → <b>${after}%</b></p>

      ${missed.length ? `
        <h2 class="section-title">📌 要多練習的字（下一輪會優先出現）</h2>
        <ul class="word-list">
          ${missed.map((w) => `
            <li class="word-row compact">
              <div class="word-body">
                <span class="word-en">${escapeHtml(w.en)}</span>
                <div class="word-zh">${escapeHtml(w.zh)}</div>
              </div>
              <button class="speak-btn" data-speak="${escapeHtml(w.en)}" aria-label="念單字">🔊</button>
            </li>`).join('')}
        </ul>` : '<p class="result-line">全部第一次就答對，太強了！🎉</p>'}

      <div class="game-buttons">
        <button class="big-btn" id="play-again">🔁 再玩一輪</button>
        <a class="big-btn secondary" href="#/theme/${encodeURIComponent(theme.id)}">← 回${escapeHtml(theme.nameZh)}</a>
      </div>
    </div>`;

  state.root.querySelectorAll('[data-speak]').forEach((b) => {
    b.addEventListener('click', () => speak(b.dataset.speak));
  });
  state.root.querySelector('#play-again').addEventListener('click', () => {
    startRound(state.root.parentElement, theme, words, settings, state.imageUrls);
  });
}
