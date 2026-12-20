// App 設定：預設值、可調整的範圍，以及從 IndexedDB 讀寫設定
// 在設定頁調整（js/screens/settings.js）。

import * as db from './db.js';

export const DEFAULT_SETTINGS = {
  questionsPerRound: 8,   // 場景尋寶每輪題數
  secondsPerQuestion: 10, // 每題時限（秒）
  decayDays: 14,          // 熟練衰退天數：超過幾天沒出現就不算熟練
  // 外部服務（key 只存在這台裝置，不會匯出到備份檔）
  geminiApiKey: '',
  geminiModel: 'gemini-flash-latest', // 「最新的 Flash」別名；不能用時到設定頁按「測試」換一個
  pixabayApiKey: '',
};

// 設定頁的滑桿：範圍、間隔、說明
export const SETTING_RANGES = {
  questionsPerRound: { min: 4, max: 20, step: 1, label: '場景尋寶每輪題數', unit: '題' },
  secondsPerQuestion: { min: 5, max: 30, step: 1, label: '每題時限', unit: '秒' },
  decayDays: { min: 1, max: 60, step: 1, label: '熟練衰退天數', unit: '天',
    hint: '熟練的字超過這麼多天沒出現，就不算熟練（建築會變暗），並且更常出現在遊戲裡。' },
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
