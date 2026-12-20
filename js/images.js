// 圖片：縮小、存進 IndexedDB、取出來顯示
//
// 圖片存在 images 資料表：{ id, blob, source: 'upload' | 'pixabay', createdAt }
// 單字用 imageId 指到這裡。
//
// 顯示圖片時，要先把 Blob 轉成網址（object URL）才能放進 <img src>。
// 轉好的網址會記在 urlCache，同一張圖不用重複轉。

import * as db from './db.js';

const MAX_SIZE = 600;       // 最長邊縮到 600px：手機上夠清楚，檔案也小（約 50–100KB）
const JPEG_QUALITY = 0.82;

const urlCache = new Map(); // imageId → object URL

// 把使用者選的照片縮小成 JPEG Blob
export async function resizeImage(file) {
  // imageOrientation: 'from-image' → 依照片內的方向資訊轉正（手機直拍的照片才不會躺著）
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
}

// 存一張圖，回傳新的 imageId
export async function saveImage(blob, source = 'upload') {
  const id = `img_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await db.putOne('images', { id, blob, source, createdAt: Date.now() });
  return id;
}

// 刪除一張圖
export async function deleteImage(id) {
  if (!id) return;
  await db.deleteOne('images', id);
  if (urlCache.has(id)) {
    URL.revokeObjectURL(urlCache.get(id)); // 釋放記憶體
    urlCache.delete(id);
  }
}

// 取得某張圖的網址；找不到回傳 null
export async function getImageUrl(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const record = await db.getOne('images', id);
  if (!record) return null;
  const url = URL.createObjectURL(record.blob);
  urlCache.set(id, url);
  return url;
}

// 一次取得多個單字的圖片網址：回傳 Map（單字 id → 網址），沒有圖的單字不會在裡面
export async function getImageUrls(words) {
  const urls = new Map();
  for (const word of words) {
    const url = await getImageUrl(word.imageId);
    if (url) urls.set(word.id, url);
  }
  return urls;
}
