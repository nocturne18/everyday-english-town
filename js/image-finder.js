// 幫整個主題找圖：所有主題（內建、AI、匯入）共用這個流程
//
// 原則是「寧缺勿濫」：圖不貼切比沒有圖更糟，所以對不上就維持 emoji／中文字卡。
//   - 只找「物品」（kind: thing）；動作和概念用照片很難表達，不找
//   - 照片的標籤要對得上單字才用（規則見 pickMatch）
//   - 自己拍的照片、自己新增或編輯過的字的圖，一律不動
//   - 以前用舊規則自動抓的圖（沒有 imageChecked），會重新檢查，不貼切就拿掉
//
// 圖庫 provider 目前是 Pixabay；要換只改下面這行 import。

import * as db from './db.js';
import * as imageProvider from './providers/image-pixabay.js';
import { saveImage, getImageUrl, deleteImage } from './images.js';
import { getThemeContent } from './themes.js';

const DELAY_MS = 700;  // 每次搜尋間隔：Pixabay 限制每分鐘 100 次，這樣大約 85 次
const CANDIDATES = 30; // 每次搜尋看幾張候選圖

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ===== 判斷照片貼不貼切 =====

const STOP_WORDS = new Set(['the', 'of', 'for', 'to', 'and', 'in', 'on', 'at', 'with']);

// 複數變單數，這樣 "pills" 才對得上 "pill"
function singular(word) {
  if (word.length <= 3 || word.endsWith('ss')) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

// "Child-proof caps" → ['child', 'proof', 'cap']
function toKeywords(text) {
  return String(text ?? '').toLowerCase().split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
    .map(singular);
}

// 從候選圖挑出最貼切的一張；都不貼切就回傳 null
//   1. 單字裡的每個字都要出現在標籤裡（"pill bottle" 要同時有 pill 和 bottle）
//   2. 單字只有一個字、而搜尋詞有更多線索時，線索也要對上至少一個
//      （"aisle" 搜 "supermarket aisle"，避免拿到教堂的走道）
//   3. 同一主題不用重複的圖（usedRefs）
export function pickMatch(word, hits, usedRefs = new Set()) {
  const wanted = toKeywords(word.en);
  if (!wanted.length) return null;
  const clues = toKeywords(word.imageQuery).filter((w) => !wanted.includes(w));

  let best = null;
  let bestScore = -1;
  for (const hit of hits) {
    if (usedRefs.has(hit.ref)) continue;
    const tags = new Set(toKeywords(hit.tags));
    if (!wanted.every((w) => tags.has(w))) continue;
    const score = clues.filter((w) => tags.has(w)).length;
    if (wanted.length === 1 && clues.length && score === 0) continue;
    if (score > bestScore) { // 線索對上越多越好；同分用排在前面的
      best = hit;
      bestScore = score;
    }
  }
  return best;
}

// ===== 找圖流程 =====

// 用舊規則自動抓的圖？（自己新增或編輯過的字，圖可能是你親手挑的，不算）
function isOldAutoImage(word) {
  return word.imageSource === 'pixabay' && !word.imageChecked && !word.edited && !word.custom;
}

// 下載圖片並換到單字上
async function setImage(word, hit) {
  const blob = await imageProvider.downloadImage(hit); // 先下載成功，才刪舊圖
  await deleteImage(word.imageId);
  const imageId = await saveImage(blob, 'pixabay');
  await db.putOne('words', { ...word, imageId, imageRef: hit.ref, imageSource: 'pixabay', imageChecked: true });
}

// 拿掉圖片，回到 emoji 或中文字卡
async function removeImage(word) {
  await deleteImage(word.imageId);
  await db.putOne('words', {
    ...word, imageId: null, imageRef: null, imageSource: word.emoji ? 'emoji' : 'text',
  });
}

// 幫一個主題找圖。onProgress(done, total) 用來顯示進度
// 回傳 { found: 找到幾張, removed: 拿掉幾張舊圖, notFound: 沒有貼切的圖, total }
export async function findImagesForTheme(themeId, onProgress = () => {}) {
  const { words } = await getThemeContent(themeId);
  const result = { found: 0, removed: 0, notFound: 0, total: 0 };
  const usedRefs = new Set();
  const todo = [];

  for (const word of words) {
    const isOld = isOldAutoImage(word);
    const hasImage = !!(await getImageUrl(word.imageId));
    if (hasImage && !isOld) {
      if (word.imageRef) usedRefs.add(word.imageRef);
    } else if (isOld && word.kind !== 'thing') {
      await removeImage(word); // 動作、概念的舊圖直接拿掉
      result.removed++;
    } else if (word.kind === 'thing' || (word.imageRef && !isOld)) {
      todo.push(word); // 沒有圖的物品、要重新檢查的舊圖、備份還原後要抓回來的圖
    }
  }
  result.total = todo.length;

  // 每次呼叫 API 前都先等一下，避免超過每分鐘次數
  let calls = 0;
  const throttled = async (callApi) => {
    if (calls++ > 0) await sleep(DELAY_MS);
    return callApi();
  };

  for (const [index, word] of todo.entries()) {
    onProgress(index, todo.length);
    const isOld = isOldAutoImage(word);
    let hit = null;

    // 備份還原後：用編號抓回同一張
    if (word.imageRef && !isOld) {
      hit = await throttled(() => imageProvider.getImageByRef(word.imageRef)).catch(() => null);
    }
    // 先用搜尋詞找，沒有貼切的再用單字本身找
    // 搜尋出錯（例如 key 錯、次數用完）就整個停下來，讓使用者看到錯誤
    if (!hit && word.kind === 'thing') {
      for (const query of new Set([word.imageQuery || word.en, word.en])) {
        const hits = await throttled(() => imageProvider.searchImages(query, { perPage: CANDIDATES }));
        hit = pickMatch(word, hits, usedRefs);
        if (hit) break;
      }
    }

    if (hit) {
      await setImage(word, hit);
      usedRefs.add(hit.ref);
      result.found++;
    } else {
      result.notFound++;
      if (isOld) {
        await removeImage(word);
        result.removed++;
      }
    }
  }
  onProgress(todo.length, todo.length);
  return result;
}

export { imageProvider };
