// 主題相關：載入內建主題、匯入主題包、列出所有主題
//
// 「主題包」格式見 CLAUDE.md 的「資料格式」。內建主題、之後 Gemini 產生的主題、
// 手動貼上的 JSON，全部都走 importThemePack() 存進 IndexedDB。

import * as db from './db.js';

// 內建主題清單。
// ⚠️ 修改 data/builtin/ 裡某個主題的內容後，要把這裡對應的 version +1，
//    已經裝過 App 的手機才會重新匯入（答題紀錄會保留）。
const BUILTIN_THEMES = [
  { id: 'supermarket', version: 2 },
  { id: 'pharmacy', version: 2 },
  { id: 'coffee-shop', version: 2 },
  { id: 'apartment', version: 2 },
];

// 啟動時呼叫：資料庫裡沒有、或版本比較舊的內建主題，才去讀 JSON 匯入
export async function ensureBuiltinThemes() {
  for (const [order, builtin] of BUILTIN_THEMES.entries()) {
    const existing = await db.getOne('themes', builtin.id);
    if (existing && existing.version >= builtin.version) continue; // 已是最新，跳過

    const response = await fetch(`data/builtin/${builtin.id}.json`);
    if (!response.ok) throw new Error(`讀不到 ${builtin.id}.json（${response.status}）`);
    const pack = await response.json();
    await importThemePack(pack, { builtIn: true, order, version: builtin.version });
  }
}

// 把一個主題包存進資料庫。
// 如果主題已經存在（例如內建主題改版），會保留：
//   - 答題紀錄和圖片
//   - 你編輯過的字（edited: true）的內容
//   - 你刪除的字不會被加回來（記在主題的 deletedWordIds）
//   - 你自己新增的字（不在主題包裡，不會被動到）
export async function importThemePack(pack, { builtIn = false, order = Date.now(), version = 1 } = {}) {
  const themeId = pack.theme.id;
  const oldTheme = await db.getOne('themes', themeId);
  const oldWords = await db.getAllByTheme('words', themeId);
  const oldWordsById = new Map(oldWords.map((w) => [w.id, w]));

  const deletedIds = new Set(oldTheme?.deletedWordIds ?? []);

  // 主題
  const theme = {
    ...pack.theme,
    builtIn,
    version,
    order: oldTheme?.order ?? order, // 地圖上的排列順序，改版時不變
    deletedWordIds: [...deletedIds],
  };

  // 單字：補上 App 內部用的欄位
  const words = pack.words.map((w, index) => {
    const id = makeWordId(themeId, w.en);
    const old = oldWordsById.get(id);
    if (deletedIds.has(id)) return null;                  // 你刪掉的字，不要加回來
    if (old?.edited) return { ...old, order: index };    // 你改過的字，保留你的版本
    // 自己上傳或圖庫的圖要保留；否則依有沒有 emoji 決定顯示方式
    const keepImage = old && (old.imageSource === 'upload' || old.imageSource === 'pixabay');
    return {
      emoji: null,
      imageQuery: null,
      noteZh: null,
      ...w,
      id,
      themeId,
      order: index, // 列表顯示順序 = 主題包裡的順序
      imageId: keepImage ? old.imageId : null,
      imageRef: keepImage ? old.imageRef : null,
      imageSource: keepImage ? old.imageSource : (w.emoji ? 'emoji' : 'text'),
      stats: old?.stats ?? { correct: 0, wrong: 0, lastSeen: null },
    };
  }).filter(Boolean); // 去掉上面回傳 null 的（被刪除的字）

  // 對話：id 加上主題前綴，避免不同主題撞名；保留原本的最佳成績 best
  const oldDialogues = await db.getAllByTheme('dialogues', themeId);
  const oldBestById = new Map(oldDialogues.map((d) => [d.id, d.best]));
  const dialogues = pack.dialogues.map((d, index) => {
    const id = `${themeId}:${d.id}`;
    return { ...d, id, themeId, order: index, best: oldBestById.get(id) ?? null };
  });

  await db.putOne('themes', theme);
  await db.putMany('words', words);
  await db.putMany('dialogues', dialogues);
  return theme;
}

// 依主題和英文產生固定的單字 id，例如 ('pharmacy', 'Over-the-counter') → 'pharmacy:over-the-counter'
export function makeWordId(themeId, en) {
  const slug = en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${themeId}:${slug}`;
}

// 所有主題，依地圖順序排列
export async function listThemes() {
  const themes = await db.getAll('themes');
  return themes.sort((a, b) => a.order - b.order);
}

// 某個主題的單字和對話，依主題包裡的順序排列
export async function getThemeContent(themeId) {
  const byOrder = (a, b) => a.order - b.order;
  const words = (await db.getAllByTheme('words', themeId)).sort(byOrder);
  const dialogues = (await db.getAllByTheme('dialogues', themeId)).sort(byOrder);
  return { words, dialogues };
}
