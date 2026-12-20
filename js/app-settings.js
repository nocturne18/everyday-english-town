// App 設定：預設值，以及從 IndexedDB 讀寫設定
// 階段 5 會在設定頁加上調整介面；在那之前一律使用預設值。

import * as db from './db.js';

export const DEFAULT_SETTINGS = {
  questionsPerRound: 8,   // 場景尋寶每輪題數
  secondsPerQuestion: 10, // 每題時限（秒）
  decayDays: 14,          // 熟練衰退天數：超過幾天沒出現就不算熟練
};

// 讀取所有設定：資料庫裡有存的用存的，沒存的用預設值
export async function getSettings() {
  const rows = await db.getAll('settings'); // 每筆長這樣：{ key: 'decayDays', value: 14 }
  const settings = { ...DEFAULT_SETTINGS };
  rows.forEach((row) => { settings[row.key] = row.value; });
  return settings;
}

// 儲存一個設定
export async function saveSetting(key, value) {
  await db.putOne('settings', { key, value });
}
