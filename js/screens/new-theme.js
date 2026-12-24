// 蓋新地點：三種方法
//   1. 🤖 Gemini 自動產生（要 Gemini key）
//   2. 📋 複製 prompt → 貼到 Claude／ChatGPT 等 → 把回覆的 JSON 貼回來（不用 key，額度用完時的備案）
//   3. 📥 貼上主題包 JSON 或選 .json 檔
// 三種最後都走 importNewPack()：檢查格式 → 存進資料庫 → 有 Pixabay key 就自動找圖 → 打開新主題
//
// 網址：#/new

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { validateThemePack, importThemePack, nextThemeOrder } from '../themes.js';
import { buildThemePrompt } from '../content-rules.js';
import { getSettings } from '../app-settings.js';
import { findImagesForTheme } from '../image-finder.js';
import { withScreenOn } from '../phone.js';
import * as ai from '../providers/ai-gemini.js';

export async function renderNewTheme(container) {
  const { geminiApiKey } = await getSettings();

  container.innerHTML = `
    <section class="new-theme">
      <a class="back-link" href="#/">← 回地圖</a>
      <h1 class="page-title">🏗️ 蓋新地點</h1>

      <div class="card">
        <h2>🤖 用 Gemini 自動產生</h2>
        <label class="field">想練習哪個地方？（中英文都可以）
          <input id="place-name" placeholder="例如：DMV 監理站、Costco、hair salon" autocomplete="off">
        </label>
        ${geminiApiKey ? '' : '<p class="hint">要先在 <a href="#/settings">⚙️ 設定</a> 填 Gemini API key。沒有 key 可以用下面的「複製 prompt」。</p>'}
        <button class="big-btn" id="generate" ${geminiApiKey ? '' : 'disabled'}>✨ 產生</button>
        <p class="new-status" id="generate-status" hidden></p>
      </div>

      <div class="card">
        <h2>📋 沒有額度時：用其他 AI</h2>
        <p class="hint">1. 填上面的地點名稱 → 2. 按「複製 prompt」→ 3. 貼到 Claude 或 ChatGPT → 4. 複製它回覆的 JSON，貼到下面。</p>
        <button class="big-btn secondary" id="copy-prompt">📋 複製 prompt</button>
        <p class="new-status" id="copy-status" hidden></p>
      </div>

      <div class="card">
        <h2>📥 貼上主題包 JSON</h2>
        <textarea id="pack-json" rows="6" placeholder='{ "format": "eet-theme-v1", "theme": { ... }, "words": [ ... ], "dialogues": [ ... ] }' spellcheck="false"></textarea>
        <div class="row-buttons">
          <button class="big-btn" id="import-json">匯入</button>
          <label class="big-btn secondary file-btn">選 .json 檔
            <input type="file" accept=".json,application/json" id="pack-file" hidden>
          </label>
        </div>
        <p class="new-status" id="import-status" hidden></p>
      </div>
    </section>`;

  const placeInput = container.querySelector('#place-name');
  const status = (id) => (html, isError = false) => {
    const p = container.querySelector(id);
    p.innerHTML = html;
    p.className = `new-status ${isError ? 'error' : ''}`;
    p.hidden = false;
  };

  // 1. Gemini 產生
  const generateButton = container.querySelector('#generate');
  generateButton.addEventListener('click', async () => {
    const place = placeInput.value.trim();
    const show = status('#generate-status');
    if (!place) return show('請先填地點名稱。', true);
    generateButton.disabled = true;
    show(`✨ Gemini 正在蓋「${escapeHtml(place)}」…（通常 1 分鐘內，請不要離開這頁或關螢幕）`);
    try {
      const { pack, warning } = await withScreenOn(() =>
        ai.generateTheme(place, (text) => show(`✨ ${escapeHtml(text)}`)));
      await importNewPack(pack, show, warning);
      generateButton.disabled = false; // 按了「取消」時還留在這頁，要能再按
    } catch (error) {
      show(escapeHtml(error.message), true);
      generateButton.disabled = false;
    }
  });

  // 2. 複製 prompt
  container.querySelector('#copy-prompt').addEventListener('click', async () => {
    const place = placeInput.value.trim();
    const show = status('#copy-status');
    if (!place) return show('請先在上面填地點名稱。', true);
    const prompt = buildThemePrompt(place);
    try {
      await navigator.clipboard.writeText(prompt);
      show('✓ 已複製！貼到 Claude 或 ChatGPT，再把回覆的 JSON 貼到下面。');
    } catch {
      // 有些瀏覽器不允許直接寫入剪貼簿：放進文字框讓使用者自己複製
      show(`沒辦法自動複製，請長按下面文字全選複製：<textarea rows="5" readonly>${escapeHtml(prompt)}</textarea>`, true);
    }
  });

  // 3. 貼上 JSON / 選檔
  const importFromText = async (text) => {
    const show = status('#import-status');
    let raw;
    try {
      // AI 有時會包在 ```json ... ``` 裡，先拿掉
      raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''));
    } catch {
      return show('這不是正確的 JSON，請確認有完整複製（從第一個 { 到最後一個 }）。', true);
    }
    try {
      await importNewPack(raw, show);
    } catch (error) {
      show(escapeHtml(error.message), true);
    }
  };
  container.querySelector('#import-json').addEventListener('click', () =>
    importFromText(container.querySelector('#pack-json').value));
  container.querySelector('#pack-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) importFromText(await file.text());
  });
}

// 檢查 → 存進資料庫 → 自動找圖 → 打開新主題
async function importNewPack(rawPack, show, warning = '') {
  const { pack, notes } = validateThemePack(rawPack);
  if (warning) notes.push(warning);

  // id 撞到已有的主題：內建主題不能被蓋掉，自動換個 id；自己的主題問要不要更新
  // （單字 id 會在 importThemePack 裡依最後的主題 id 產生）
  let existing = await db.getOne('themes', pack.theme.id);
  while (existing?.builtIn) {
    pack.theme.id = `${pack.theme.id}-2`;
    existing = await db.getOne('themes', pack.theme.id);
  }
  if (existing && !confirm(`已經有「${existing.nameZh}」了。要用新內容更新它嗎？（答題紀錄會保留）`)) {
    show('已取消。');
    return;
  }

  const theme = await importThemePack(pack, {
    builtIn: false,
    order: existing?.order ?? await nextThemeOrder(),
    version: (existing?.version ?? 0) + 1,
  });
  const summary = `✓ 「${escapeHtml(theme.nameZh)}」蓋好了：${pack.words.length} 個單字、${pack.dialogues.length} 段對話${notes.length ? `（${notes.join('、')}）` : ''}。`;

  const { pixabayApiKey } = await getSettings();
  if (pixabayApiKey) {
    try {
      await withScreenOn(() =>
        findImagesForTheme(theme.id, (done, total) => show(`${summary}<br>🔍 找圖中… ${done} / ${total}`)));
    } catch (error) {
      show(`${summary}<br>找圖失敗：${escapeHtml(error.message)}（之後可以在主題頁再按「幫這個主題找圖」）`, true);
      setTimeout(() => { location.hash = `#/theme/${encodeURIComponent(theme.id)}`; }, 3000);
      return;
    }
  }
  show(`${summary}<br>打開中…`);
  // 有提醒時多停一下，才來得及看
  setTimeout(() => { location.hash = `#/theme/${encodeURIComponent(theme.id)}`; }, warning ? 5000 : 1200);
}
