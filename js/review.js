// 複習機制：熟練度、衰退、加權抽題、記錄答題結果
//
// 每個單字的 stats：
//   { correct: 答對次數, wrong: 答錯次數, lastSeen: 最後出題日期 'YYYY-MM-DD', lastCorrect: 上次答對嗎 }

import * as db from './db.js';

// 今天的日期字串（用手機當地時間，不是 UTC），例如 '2026-12-21'
export function todayString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 距離某個日期過了幾天；從來沒出現過就當作無限久
function daysSince(dateString) {
  if (!dateString) return Infinity;
  const [y, m, d] = dateString.split('-').map(Number);
  const then = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((today - then) / 86400000); // 86400000 毫秒 = 1 天
}

// 答題紀錄夠好嗎（不看日期）：至少答對 3 次，而且答對次數超過答錯的 2 倍
function hasGoodRecord(word) {
  const { correct, wrong } = word.stats;
  return correct >= 3 && correct > 2 * wrong;
}

// 熟練：紀錄夠好，而且最近 decayDays 天內有出現過
export function isMastered(word, decayDays) {
  return hasGoodRecord(word) && daysSince(word.stats.lastSeen) <= decayDays;
}

// 衰退：紀錄夠好，但太久沒出現了
export function isDecayed(word, decayDays) {
  return hasGoodRecord(word) && daysSince(word.stats.lastSeen) > decayDays;
}

// 主題熟練度：熟練單字的比例（0～1），用來決定地圖建築亮度
export function themeMastery(words, decayDays) {
  if (words.length === 0) return 0;
  return words.filter((w) => isMastered(w, decayDays)).length / words.length;
}

// 抽題權重：數字越大，越容易被抽到
//   基本：(1 + 3 × 答錯) / (1 + 答對)   → 答錯越多越常出現，答對越多越少出現
//   上次答錯：× 3                        → 剛答錯的字，下一輪幾乎一定會再出現
//   已衰退：× 2                          → 太久沒複習的字優先回來
export function wordWeight(word, decayDays) {
  const { correct, wrong, lastCorrect } = word.stats;
  let weight = (1 + 3 * wrong) / (1 + correct);
  if (lastCorrect === false) weight *= 3;
  if (isDecayed(word, decayDays)) weight *= 2;
  return weight;
}

// 依權重隨機抽 n 個（不重複）。weightOf 是一個函式：給一個項目，回傳它的權重
export function pickWeighted(items, n, weightOf) {
  const pool = items.map((item) => ({ item, weight: weightOf(item) }));
  const picked = [];
  while (picked.length < n && pool.length > 0) {
    const total = pool.reduce((sum, p) => sum + p.weight, 0);
    let r = Math.random() * total; // 在 0～總權重之間丟一個點，看落在誰的區間
    let i = 0;
    for (; i < pool.length - 1; i++) {
      r -= pool[i].weight;
      if (r <= 0) break;
    }
    picked.push(pool.splice(i, 1)[0].item);
  }
  return picked;
}

// 打亂陣列順序（回傳新陣列）
export function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 記錄一題的結果，並存回資料庫
export async function recordAnswer(word, isCorrect) {
  word.stats = {
    ...word.stats,
    correct: word.stats.correct + (isCorrect ? 1 : 0),
    wrong: word.stats.wrong + (isCorrect ? 0 : 1),
    lastSeen: todayString(),
    lastCorrect: isCorrect,
  };
  await db.putOne('words', word);
}
