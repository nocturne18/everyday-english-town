// 遊戲 B：對話冒險 Dialogue Adventure
//
// 網址：
//   #/dialogue/pharmacy                 → 這個主題的對話列表
//   #/dialogue/pharmacy/pharmacy:pick-up → 玩某一段對話
//
// 玩法（像聊天室）：
//   1. 對方說一句話（自動念出，可以點「中文」看翻譯）
//   2. 從 3 個回覆中選一個（順序每次打亂）
//   3. 選對 → 對方回應，並列出其他也正確的說法（例如禮貌版／口語版）→ 下一步
//      選錯 → 對方的尷尬反應 + 中文的好笑結果 → 選錯的選項劃掉，再選一次
//   4. 每一步第一次就選對得一顆星；結束時記錄最佳成績

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { getThemeContent } from '../themes.js';
import { speak, speakAll } from '../speech.js';
import { shuffle } from '../review.js';

const STYLE_LABELS = { polite: '禮貌', casual: '口語' };
const enc = encodeURIComponent;

export async function renderDialogue(container, themeId, dialogueId) {
  const theme = await db.getOne('themes', themeId);
  if (!theme) {
    location.hash = '#/';
    return;
  }
  if (!dialogueId) return renderList(container, theme);

  const dialogue = await db.getOne('dialogues', dialogueId);
  if (!dialogue || dialogue.themeId !== themeId) {
    location.hash = `#/dialogue/${enc(themeId)}`;
    return;
  }
  startDialogue(container, theme, dialogue);
}

// ===== 對話列表 =====
async function renderList(container, theme) {
  const { dialogues } = await getThemeContent(theme.id);
  container.innerHTML = `
    <section class="dialogue-list" style="--theme-color:${escapeHtml(theme.color)}">
      <a class="back-link" href="#/theme/${enc(theme.id)}">← 回${escapeHtml(theme.nameZh)}</a>
      <h1 class="page-title">💬 對話冒險・${escapeHtml(theme.nameZh)}</h1>
      <p class="hint">選一段對話。對方說完話後，從 3 個回覆裡選一個；選錯會有尷尬的後果 😳</p>
      ${dialogues.map((d) => `
        <a class="dialogue-card" href="#/dialogue/${enc(theme.id)}/${enc(d.id)}">
          <span class="dialogue-card-npc">${escapeHtml(d.npc?.emoji ?? '🙂')}</span>
          <span class="dialogue-card-body">
            <b>${escapeHtml(d.title)}</b>
            <small>${escapeHtml(d.npc?.name ?? '')} · ${d.steps.length} 步</small>
          </span>
          <span class="dialogue-card-best">${d.best != null ? `⭐ ${d.best}/${d.steps.length}` : '還沒玩過'}</span>
        </a>`).join('')}
    </section>`;
}

// ===== 開始一段對話 =====
function startDialogue(container, theme, dialogue) {
  container.innerHTML = `
    <section class="dialogue" style="--theme-color:${escapeHtml(theme.color)}">
      <div class="hunt-top">
        <a class="back-link" href="#/dialogue/${enc(theme.id)}">✕ 離開</a>
        <span class="dialogue-progress"></span>
        <span class="dialogue-stars"></span>
      </div>
      <div class="npc-header">
        <span class="npc-avatar">${escapeHtml(dialogue.npc?.emoji ?? '🙂')}</span>
        <span>
          <b class="npc-name">${escapeHtml(dialogue.npc?.name ?? '')}</b>
          <small class="npc-title">${escapeHtml(dialogue.title)}</small>
        </span>
      </div>
      <div class="chat"></div>
      <div class="choices"></div>
    </section>`;

  const root = container.querySelector('.dialogue');
  const state = {
    theme, dialogue, root,
    chat: root.querySelector('.chat'),
    choicesBox: root.querySelector('.choices'),
    index: 0,        // 第幾步
    stars: 0,        // 第一次就選對的步數
    triedWrong: false,
    choices: [],     // 這一步打亂後的選項
    tried: new Set(), // 這一步已經選錯的選項
  };
  showStep(state);
}

// 在聊天區加一個泡泡，並捲到看得到的位置
function addBubble(state, className, html) {
  const div = document.createElement('div');
  div.className = className;
  div.innerHTML = html;
  state.chat.appendChild(div);
  // 有 🔊 的泡泡：點了就念 data-speak 裡的英文
  div.querySelectorAll('[data-speak]').forEach((b) => {
    b.addEventListener('click', () => speak(b.dataset.speak));
  });
  return div;
}

function scrollToBottom(state) {
  state.choicesBox.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

function speakButton(text) {
  return `<button class="mini-btn" data-speak="${escapeHtml(text)}" aria-label="念出來">🔊</button>`;
}

// ===== 顯示一步：對方說話 + 選項 =====
function showStep(state) {
  const step = state.dialogue.steps[state.index];
  state.triedWrong = false;
  state.tried = new Set();
  state.choices = shuffle(step.choices); // 打亂順序，正確答案不會固定在同一個位置

  state.root.querySelector('.dialogue-progress').textContent =
    `${state.index + 1} / ${state.dialogue.steps.length}`;
  updateStars(state);

  const bubble = addBubble(state, 'bubble npc', `
    <div class="bubble-text">${escapeHtml(step.npc)}</div>
    <div class="bubble-tools">
      ${speakButton(step.npc)}
      ${step.npcZh ? '<button class="mini-btn" data-act="zh">中文</button>' : ''}
    </div>
    ${step.npcZh ? `<div class="bubble-zh" hidden>${escapeHtml(step.npcZh)}</div>` : ''}`);

  // 「中文」按鈕：顯示／隱藏翻譯
  const zhButton = bubble.querySelector('[data-act="zh"]');
  if (zhButton) {
    zhButton.addEventListener('click', () => {
      const zh = bubble.querySelector('.bubble-zh');
      zh.hidden = !zh.hidden;
    });
  }

  speak(step.npc);
  renderChoices(state, '你要怎麼回？');
}

// 顯示選項按鈕；已經選錯的會劃掉、不能再按
function renderChoices(state, label) {
  state.choicesBox.innerHTML = `
    <p class="choices-label">${label}</p>
    ${state.choices.map((c, i) => `
      <button class="choice-btn" data-i="${i}" ${state.tried.has(c) ? 'disabled' : ''}>
        ${escapeHtml(c.text)}
      </button>`).join('')}`;
  state.choicesBox.querySelectorAll('.choice-btn').forEach((button) => {
    button.addEventListener('click', () => onChoose(state, state.choices[Number(button.dataset.i)]));
  });
  scrollToBottom(state);
}

// ===== 選了一個回覆 =====
function onChoose(state, choice) {
  const step = state.dialogue.steps[state.index];
  state.choicesBox.innerHTML = '';

  // 我說的話（右邊）
  const styleTag = choice.correct && choice.style
    ? `<span class="style-tag">${STYLE_LABELS[choice.style] ?? choice.style}</span>` : '';
  addBubble(state, `bubble me ${choice.correct ? '' : 'wrong'}`,
    `<div class="bubble-text">${escapeHtml(choice.text)} ${styleTag}</div>`);

  // 對方的反應（左邊）
  if (choice.reaction) {
    addBubble(state, 'bubble npc', `
      <div class="bubble-text">${escapeHtml(choice.reaction)}</div>
      <div class="bubble-tools">${speakButton(choice.reaction)}</div>`);
  }
  speakAll([choice.text, choice.reaction]); // 先念我說的，再念對方的反應

  if (choice.correct) {
    if (!state.triedWrong) state.stars++;
    updateStars(state);

    // 其他也正確的說法
    const others = step.choices.filter((c) => c.correct && c !== choice);
    if (others.length) {
      addBubble(state, 'alt-card', `
        <div class="alt-title">💡 也可以這樣說</div>
        ${others.map((o) => `
          <div class="alt-line">
            ${speakButton(o.text)}
            <span>${escapeHtml(o.text)}</span>
            ${o.style ? `<span class="style-tag">${STYLE_LABELS[o.style] ?? o.style}</span>` : ''}
          </div>`).join('')}`);
    }

    const isLast = state.index === state.dialogue.steps.length - 1;
    state.choicesBox.innerHTML = `
      <button class="big-btn next-btn">${isLast ? '看結果 🎉' : '下一步 →'}</button>`;
    state.choicesBox.querySelector('.next-btn').addEventListener('click', () => {
      state.choicesBox.innerHTML = '';
      if (isLast) showResult(state);
      else {
        state.index++;
        showStep(state);
      }
    });
    scrollToBottom(state);
  } else {
    // 選錯：顯示好笑的後果，劃掉這個選項，再選一次
    state.triedWrong = true;
    state.tried.add(choice);
    if (choice.funny) addBubble(state, 'funny-card', `😳 ${escapeHtml(choice.funny)}`);
    renderChoices(state, '再試一次 💪');
  }
}

function updateStars(state) {
  state.root.querySelector('.dialogue-stars').textContent = `⭐ ${state.stars}`;
}

// ===== 結果 =====
async function showResult(state) {
  const { theme, dialogue, stars } = state;
  const total = dialogue.steps.length;

  // 記錄最佳成績（存在對話資料裡）
  const isNewBest = dialogue.best == null || stars > dialogue.best;
  if (isNewBest) {
    dialogue.best = stars;
    await db.putOne('dialogues', dialogue);
  }

  const message = stars === total ? '完美！你已經可以應付這個場面了 🎉'
    : stars >= total / 2 ? '不錯喔！再玩一次就能全對 💪'
    : '有點尷尬，但這就是練習的意義 😅';

  addBubble(state, 'dialogue-result', `
    <div class="result-stars">${'⭐'.repeat(stars)}${'☆'.repeat(total - stars)}</div>
    <p class="result-line">第一次就選對 <b>${stars} / ${total}</b> 步${isNewBest ? '（新紀錄！）' : ''}</p>
    <p class="result-line">${message}</p>`);

  state.choicesBox.innerHTML = `
    <div class="game-buttons">
      <button class="big-btn" id="replay">🔁 再玩一次</button>
      <a class="big-btn secondary" href="#/dialogue/${enc(theme.id)}">💬 選別段對話</a>
      <a class="big-btn secondary" href="#/theme/${enc(theme.id)}">← 回${escapeHtml(theme.nameZh)}</a>
    </div>`;
  state.choicesBox.querySelector('#replay').addEventListener('click', () => {
    startDialogue(state.root.parentElement, theme, dialogue);
    window.scrollTo(0, 0);
  });
  scrollToBottom(state);
}
