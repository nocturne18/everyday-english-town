// 備份：把所有資料匯出成一個 JSON 檔，或從 JSON 檔還原
//
// 備份檔格式（format: 'eet-backup-v1'）：
// {
//   "format": "eet-backup-v1",
//   "exportedAt": "2026-12-21T...",
//   "appVersion": "2026.12.21-8",
//   "themes": [...], "words": [...], "dialogues": [...], "settings": [...],
//   "images": [ { "id": "img_xxx", "source": "upload", "createdAt": 0, "dataUrl": "data:image/jpeg;base64,..." } ]
// }
//
// - 自己上傳的照片：整張存進去（base64），換裝置也找得回來
// - 圖庫（Pixabay）的圖：不存圖片本身，單字裡的 imageRef（例如 pixabay:12345）之後可以重抓
// - API key 不會放進備份（備份檔可能會傳來傳去，key 只留在原本的裝置）

import * as db from './db.js';
import { APP_VERSION } from './version.js';

const FORMAT = 'eet-backup-v1';

// 不放進備份的設定（階段 6 的 API key 會用這些名稱）
const SECRET_SETTING_KEYS = ['geminiApiKey', 'pixabayApiKey'];

// Blob ↔ data URL（base64 文字），JSON 裡只能放文字
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl) {
  const response = await fetch(dataUrl); // 瀏覽器可以直接 fetch data URL，拿到 Blob
  return response.blob();
}

// ===== 匯出 =====
// 回傳 { json: 文字, summary: 數量統計 }
export async function exportBackup() {
  const [themes, words, dialogues, settings, images] = await Promise.all(
    ['themes', 'words', 'dialogues', 'settings', 'images'].map((name) => db.getAll(name)));

  // 只備份自己上傳的照片
  const uploadImages = [];
  for (const image of images) {
    if (image.source !== 'upload') continue;
    uploadImages.push({
      id: image.id,
      source: image.source,
      createdAt: image.createdAt,
      dataUrl: await blobToDataUrl(image.blob),
    });
  }

  const backup = {
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    themes,
    words,
    dialogues,
    settings: settings.filter((s) => !SECRET_SETTING_KEYS.includes(s.key)),
    images: uploadImages,
  };
  return {
    json: JSON.stringify(backup),
    summary: { themes: themes.length, words: words.length, images: uploadImages.length },
  };
}

// 讓瀏覽器下載一個文字檔
export function downloadText(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ===== 匯入 =====
// 先讀檔、檢查格式，回傳統計給使用者確認；確認後再呼叫 restoreBackup
export async function readBackupFile(file) {
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error('這個檔案不是 JSON，讀不出來。');
  }
  if (backup?.format !== FORMAT) {
    throw new Error('這不是生活英文小鎮的備份檔（format 不是 eet-backup-v1）。');
  }
  for (const key of ['themes', 'words', 'dialogues', 'settings', 'images']) {
    if (!Array.isArray(backup[key])) throw new Error(`備份檔缺少 ${key}，可能已經損壞。`);
  }
  return {
    backup,
    summary: {
      exportedAt: backup.exportedAt,
      themes: backup.themes.length,
      words: backup.words.length,
      images: backup.images.length,
    },
  };
}

// 還原：清掉目前所有資料，換成備份裡的（API key 保留不動）
export async function restoreBackup(backup) {
  const images = [];
  for (const image of backup.images) {
    images.push({
      id: image.id,
      source: image.source,
      createdAt: image.createdAt,
      blob: await dataUrlToBlob(image.dataUrl),
    });
  }

  // 保留這台裝置上的 API key
  const currentSettings = await db.getAll('settings');
  const secrets = currentSettings.filter((s) => SECRET_SETTING_KEYS.includes(s.key));
  const settings = [
    ...backup.settings.filter((s) => !SECRET_SETTING_KEYS.includes(s.key)),
    ...secrets,
  ];

  await db.replaceAll({
    themes: backup.themes,
    words: backup.words,
    dialogues: backup.dialogues,
    settings,
    images,
  });
}
