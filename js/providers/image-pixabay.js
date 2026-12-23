// 圖片 provider：Pixabay（免費圖庫）
//
// 對外提供：
//   searchImages(query, { perPage })  → [{ ref, previewUrl, imageUrl, pageUrl, tags, user }]
//   getImageByRef(ref)                → 同上的一筆（用備份裡的 pixabay:12345 重抓同一張）
//   downloadImage(hit)                → 圖片 Blob（要存進本機）
//   testConnection(apiKey)
//   SOURCE_NAME / SOURCE_URL          → 顯示圖片來源用
//
// Pixabay 規定：
//   - 搜尋結果的網址只能暫時顯示，要用的圖必須下載存起來（我們存進 IndexedDB）
//   - 要讓使用者知道圖片來自 Pixabay
//   - 每分鐘最多 100 次搜尋
// Pixabay 只接受把 key 放在網址參數裡（這是它的 API 規定）。

import { getSettings } from '../app-settings.js';

export const SOURCE_NAME = 'Pixabay';
export const SOURCE_URL = 'https://pixabay.com/';
const API_URL = 'https://pixabay.com/api/';

async function getKey() {
  const { pixabayApiKey } = await getSettings();
  if (!pixabayApiKey) throw new Error('還沒有設定 Pixabay API key（到 ⚙️ 設定頁填寫）。');
  return pixabayApiKey;
}

// 呼叫 Pixabay API；params 是額外的網址參數
async function callApi(key, params) {
  const url = new URL(API_URL);
  url.search = new URLSearchParams({
    key, image_type: 'photo', safesearch: 'true', lang: 'en', ...params,
  }).toString();
  let response;
  try {
    response = await fetch(url);
  } catch {
    // Pixabay 回錯誤時不帶跨網域標頭，瀏覽器只會說「連不上」，所以 key 錯也會跑到這裡
    throw new Error('連不上 Pixabay：可能是 API key 不正確，或沒有網路。');
  }
  if (response.status === 429) throw new Error('Pixabay 每分鐘次數用完了，等 1 分鐘再試。');
  if (!response.ok) throw new Error(`Pixabay 回傳錯誤（${response.status}），請檢查 API key。`);
  const data = await response.json();
  return (data.hits ?? []).map((hit) => ({
    ref: `pixabay:${hit.id}`,
    previewUrl: hit.previewURL,     // 小圖（最長 150px），選圖時顯示
    imageUrl: hit.webformatURL,     // 中圖（最長 640px），下載存起來用
    pageUrl: hit.pageURL,
    tags: hit.tags ?? '',           // 英文標籤，例如 "receipt, shopping, paper"，用來判斷貼不貼切
    user: hit.user,
  }));
}

// 搜尋圖片（per_page 最少 3）
export async function searchImages(query, { perPage = 9 } = {}) {
  const key = await getKey();
  return callApi(key, { q: query.slice(0, 100), per_page: String(Math.max(3, perPage)) });
}

// 用編號重抓（例如換手機、匯入備份之後）
export async function getImageByRef(ref) {
  const id = String(ref).replace(/^pixabay:/, '');
  const key = await getKey();
  const hits = await callApi(key, { id });
  return hits[0] ?? null;
}

// 下載圖片成 Blob
export async function downloadImage(hit) {
  let response;
  try {
    response = await fetch(hit.imageUrl);
  } catch {
    throw new Error('圖片下載失敗，請檢查網路。');
  }
  if (!response.ok) throw new Error(`圖片下載失敗（${response.status}）。`);
  return response.blob();
}

// 測試 key：搜一次 coffee，回傳找到幾張
export async function testConnection(apiKey) {
  const hits = await callApi(apiKey, { q: 'coffee', per_page: '3' });
  return hits.length;
}
