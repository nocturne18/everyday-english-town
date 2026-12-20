// 幫整個主題找圖：所有主題（內建、AI、匯入）共用這個流程
//
// 哪些字要找：
//   - 抽象概念（kind: concept）不找，照片表達不出來，維持中文字卡
//   - 已經有圖的不找（自己拍的照片一定保留）
//   - 有 imageRef（例如從備份還原、圖片還沒抓回來）的，用編號抓回同一張
//   - 其他的用 imageQuery（沒有就用英文）搜尋，拿第一張
//
// 圖庫 provider 目前是 Pixabay；要換只改下面這行 import。

import * as db from './db.js';
import * as imageProvider from './providers/image-pixabay.js';
import { saveImage, getImageUrl } from './images.js';
import { getThemeContent } from './themes.js';

const DELAY_MS = 700; // 每次搜尋間隔：Pixabay 限制每分鐘 100 次，這樣大約 85 次

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 這個字需要找圖嗎？
async function needsImage(word) {
  if (word.kind === 'concept') return false;
  return !(await getImageUrl(word.imageId)); // 沒有圖（或圖不見了）才找
}

// 把找到的圖下載、存起來，並更新單字
export async function applyImageToWord(word, hit) {
  const blob = await imageProvider.downloadImage(hit);
  const imageId = await saveImage(blob, 'pixabay');
  const updated = { ...word, imageId, imageRef: hit.ref, imageSource: 'pixabay' };
  await db.putOne('words', updated);
  return updated;
}

// 幫一個主題找圖。onProgress(done, total) 用來顯示進度
// 回傳 { found, notFound, total }
export async function findImagesForTheme(themeId, onProgress = () => {}) {
  const { words } = await getThemeContent(themeId);
  const todo = [];
  for (const word of words) {
    if (await needsImage(word)) todo.push(word);
  }

  let found = 0;
  for (const [index, word] of todo.entries()) {
    onProgress(index, todo.length);
    let hit = null;
    if (word.imageRef?.startsWith('pixabay:')) {
      hit = await imageProvider.getImageByRef(word.imageRef).catch(() => null);
    }
    if (!hit) {
      // 搜尋失敗（例如 key 錯、次數用完）就整個停下來，讓使用者看到錯誤
      const hits = await imageProvider.searchImages(word.imageQuery || word.en, { perPage: 3 });
      hit = hits[0] ?? null;
    }
    if (hit) {
      await applyImageToWord(word, hit);
      found++;
    }
    if (index < todo.length - 1) await sleep(DELAY_MS);
  }
  onProgress(todo.length, todo.length);
  return { found, notFound: todo.length - found, total: todo.length };
}

export { imageProvider };
