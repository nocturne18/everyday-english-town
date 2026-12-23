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
      ...(keepImage && old.imageChecked ? { imageChecked: true } : {}), // 找圖時檢查過了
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

// ===== 檢查與整理主題包（Gemini 產生、貼上的 JSON 都要先經過這裡）=====
// 小問題自動修正（例如重複的 emoji 改成 null），大問題丟出中文錯誤訊息。
// 回傳 { pack: 整理好的主題包, notes: 修正了什麼（給使用者看）}
const KINDS = ['thing', 'action', 'concept'];

export function slugify(text) {
  return String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// 整理單字陣列：去掉缺英文／中文的、重複的，重複的 emoji 改成 null
// usedIds、usedEmoji：已經存在的（補充單字時用），避免跟舊的重複
export function cleanWords(rawWords, themeId, { usedIds = new Set(), usedEmoji = new Set() } = {}) {
  const words = [];
  let skipped = 0;
  for (const raw of Array.isArray(rawWords) ? rawWords : []) {
    const en = String(raw?.en ?? '').trim();
    const zh = String(raw?.zh ?? '').trim();
    const id = makeWordId(themeId, en);
    if (!en || !zh || !slugify(en) || usedIds.has(id)) {
      skipped++;
      continue;
    }
    usedIds.add(id);
    let emoji = raw.emoji ? String(raw.emoji).trim() : null;
    if (emoji && usedEmoji.has(emoji)) emoji = null; // 同一主題 emoji 不能重複
    if (emoji) usedEmoji.add(emoji);
    words.push({
      en,
      zh,
      kind: KINDS.includes(raw.kind) ? raw.kind : 'thing',
      pos: String(raw.pos ?? ''),
      example: String(raw.example ?? ''),
      exampleZh: String(raw.exampleZh ?? ''),
      noteZh: raw.noteZh ? String(raw.noteZh) : null,
      emoji,
      imageQuery: raw.imageQuery ? String(raw.imageQuery) : null,
    });
  }
  return { words, skipped };
}

// 整理對話：每步至少 2 個選項、至少 1 個正確，不合格的對話整段拿掉
function cleanDialogues(rawDialogues) {
  const dialogues = [];
  const usedIds = new Set();
  for (const raw of Array.isArray(rawDialogues) ? rawDialogues : []) {
    const steps = (Array.isArray(raw?.steps) ? raw.steps : []).filter((step) =>
      step?.npc && Array.isArray(step.choices) && step.choices.length >= 2 &&
      step.choices.every((c) => c?.text) && step.choices.some((c) => c.correct === true));
    if (!steps.length) continue;
    let id = slugify(raw.id || raw.title) || 'dialogue';
    while (usedIds.has(id)) id += '-2';
    usedIds.add(id);
    dialogues.push({
      id,
      title: String(raw.title ?? id),
      npc: { name: String(raw.npc?.name ?? ''), emoji: String(raw.npc?.emoji ?? '🙂') },
      steps: steps.map((step) => ({
        npc: String(step.npc),
        npcZh: String(step.npcZh ?? ''),
        choices: step.choices.map((c) => ({
          text: String(c.text),
          correct: c.correct === true,
          ...(c.style ? { style: c.style } : {}),
          reaction: String(c.reaction ?? ''),
          ...(c.funny ? { funny: String(c.funny) } : {}),
        })),
      })),
    });
  }
  return dialogues;
}

export function validateThemePack(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('內容不是主題包（應該是 { "theme": ..., "words": [...] }）。');
  if (raw.format && raw.format !== 'eet-theme-v1') throw new Error(`不支援的格式：${raw.format}（應該是 eet-theme-v1）。`);
  const t = raw.theme ?? {};
  const name = String(t.name ?? '').trim();
  const nameZh = String(t.nameZh ?? '').trim();
  if (!name && !nameZh) throw new Error('主題包缺少 theme.name（主題名稱）。');
  const id = slugify(t.id) || slugify(name) || `theme-${Date.now().toString(36)}`;
  const color = /^#[0-9a-f]{6}$/i.test(t.color ?? '') ? t.color : '#5C6BC0';

  const { words, skipped } = cleanWords(raw.words, id);
  if (words.length < 5) throw new Error(`可用的單字太少（${words.length} 個），至少要 5 個。`);
  const dialogues = cleanDialogues(raw.dialogues);

  const notes = [];
  if (skipped) notes.push(`略過 ${skipped} 個缺欄位或重複的單字`);
  const rawDialogueCount = Array.isArray(raw.dialogues) ? raw.dialogues.length : 0;
  if (dialogues.length < rawDialogueCount) notes.push(`略過 ${rawDialogueCount - dialogues.length} 段格式不對的對話`);

  return {
    pack: {
      format: 'eet-theme-v1',
      theme: { id, name: name || nameZh, nameZh: nameZh || name, icon: String(t.icon || '🏠'), color },
      words,
      dialogues,
    },
    notes,
  };
}

// 新主題排在地圖最後面
export async function nextThemeOrder() {
  const themes = await db.getAll('themes');
  return themes.reduce((max, t) => Math.max(max, t.order ?? 0), -1) + 1;
}

// 把新單字加進現有主題（補充更多單字用）；回傳實際加入的單字
export async function addWordsToTheme(themeId, rawWords) {
  const theme = await db.getOne('themes', themeId);
  const { words: existing } = await getThemeContent(themeId);
  const usedIds = new Set([...existing.map((w) => w.id), ...(theme?.deletedWordIds ?? [])]);
  const usedEmoji = new Set(existing.map((w) => w.emoji).filter(Boolean));
  const { words } = cleanWords(rawWords, themeId, { usedIds, usedEmoji });
  let order = existing.reduce((max, w) => Math.max(max, w.order), -1) + 1;
  const added = words.map((w) => ({
    ...w,
    id: makeWordId(themeId, w.en),
    themeId,
    order: order++,
    imageId: null,
    imageRef: null,
    imageSource: w.emoji ? 'emoji' : 'text',
    stats: { correct: 0, wrong: 0, lastSeen: null },
  }));
  await db.putMany('words', added);
  return added;
}

// 刪除整個主題（只允許非內建主題）：單字、對話、圖片一起刪
export async function deleteTheme(themeId) {
  const theme = await db.getOne('themes', themeId);
  if (!theme || theme.builtIn) return;
  const { words, dialogues } = await getThemeContent(themeId);
  for (const w of words) {
    if (w.imageId) await db.deleteOne('images', w.imageId);
    await db.deleteOne('words', w.id);
  }
  for (const d of dialogues) await db.deleteOne('dialogues', d.id);
  await db.deleteOne('themes', themeId);
}

// 依主題和英文產生固定的單字 id，例如 ('pharmacy', 'Over-the-counter') → 'pharmacy:over-the-counter'
export function makeWordId(themeId, en) {
  return `${themeId}:${slugify(en)}`;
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
