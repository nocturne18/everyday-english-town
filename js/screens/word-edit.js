// 單字編輯：新增、編輯、刪除單字，拍照或上傳圖片
//
// 網址：
//   #/edit/pharmacy/new             → 在藥局新增一個字
//   #/edit/pharmacy/pharmacy:copay  → 編輯 copay
//
// 照片：<input type="file" accept="image/*"> 在 Android 上會讓你選「相機」或「相簿」。
// 選好的照片先縮小，按「儲存」時才真的存進資料庫。

import { escapeHtml } from '../utils.js';
import * as db from '../db.js';
import { makeWordId, getThemeContent } from '../themes.js';
import { resizeImage, saveImage, deleteImage, getImageUrl } from '../images.js';
import { speak } from '../speech.js';
import { imageProvider } from '../image-finder.js';

const KIND_OPTIONS = [
  ['thing', '物品（看得到、摸得到的東西）'],
  ['action', '動作'],
  ['concept', '概念／片語'],
];

export async function renderWordEdit(container, themeId, wordId) {
  const theme = await db.getOne('themes', themeId);
  if (!theme) {
    location.hash = '#/';
    return;
  }
  const isNew = wordId === 'new';
  const word = isNew ? null : await db.getOne('words', wordId);
  if (!isNew && !word) {
    location.hash = `#/theme/${encodeURIComponent(themeId)}`;
    return;
  }

  const v = (key) => escapeHtml(word?.[key] ?? ''); // 表單欄位的預設值
  const currentImageUrl = word ? await getImageUrl(word.imageId) : null;
  const backHref = `#/theme/${encodeURIComponent(themeId)}`;

  container.innerHTML = `
    <section class="word-edit" style="--theme-color:${escapeHtml(theme.color)}">
      <a class="back-link" href="${backHref}">← 回${escapeHtml(theme.nameZh)}</a>
      <h1 class="page-title">${isNew ? '＋ 新增單字' : '✏️ 編輯單字'}</h1>

      <form class="edit-form" novalidate>
        <div class="photo-box">
          <div class="photo-preview">
            ${currentImageUrl ? `<img src="${currentImageUrl}" alt="">` : '<span class="photo-empty">還沒有照片</span>'}
          </div>
          <div class="photo-buttons">
            <label class="big-btn photo-pick">
              📷 拍照／選照片
              <input type="file" accept="image/*" name="photo" hidden>
            </label>
            <button type="button" class="big-btn secondary" id="search-photo">🔍 從圖庫找</button>
            <button type="button" class="big-btn secondary" id="remove-photo" ${currentImageUrl ? '' : 'hidden'}>🗑️ 移除照片</button>
          </div>
        </div>
        <p class="photo-credit" ${word?.imageSource === 'pixabay' && currentImageUrl ? '' : 'hidden'}>
          圖片來源：<a href="${imageProvider.SOURCE_URL}" target="_blank" rel="noopener">${imageProvider.SOURCE_NAME}</a>
        </p>

        <div class="image-search" hidden>
          <div class="field-row">
            <input class="image-query" value="${escapeHtml(word?.imageQuery || word?.en || '')}" placeholder="用英文搜尋，例如 receipt" autocapitalize="off">
            <button type="button" class="mini-btn" id="do-search">搜尋</button>
          </div>
          <p class="hint search-status"></p>
          <div class="image-results"></div>
          <small class="hint">圖片來自 <a href="${imageProvider.SOURCE_URL}" target="_blank" rel="noopener">${imageProvider.SOURCE_NAME}</a>。點一張就會選用。</small>
        </div>

        <label class="field">英文 *
          <span class="field-row">
            <input name="en" value="${v('en')}" required autocomplete="off" autocapitalize="off" spellcheck="false">
            <button type="button" class="mini-btn" id="speak-en" aria-label="念出來">🔊</button>
          </span>
        </label>
        <label class="field">中文 *（盡量簡短，會顯示在字卡上）
          <input name="zh" value="${v('zh')}" required autocomplete="off">
        </label>
        <label class="field">類型
          <select name="kind">
            ${KIND_OPTIONS.map(([value, label]) =>
              `<option value="${value}" ${(word?.kind ?? 'thing') === value ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
        </label>
        <label class="field">詞性（選填，例如 noun、verb phrase）
          <input name="pos" value="${v('pos')}" autocomplete="off" autocapitalize="off">
        </label>
        <label class="field">例句（選填）
          <textarea name="example" rows="2" autocapitalize="sentences">${v('example')}</textarea>
        </label>
        <label class="field">例句中文（選填）
          <textarea name="exampleZh" rows="2">${v('exampleZh')}</textarea>
        </label>
        <label class="field">小提醒（選填）
          <textarea name="noteZh" rows="2">${v('noteZh')}</textarea>
        </label>
        <label class="field">Emoji（選填，沒有照片時顯示；不貼切就留空）
          <input name="emoji" value="${v('emoji')}" autocomplete="off" maxlength="8">
        </label>

        <p class="form-error" hidden></p>
        <button type="submit" class="big-btn save-btn">💾 儲存</button>
        ${isNew ? '' : '<button type="button" class="big-btn danger" id="delete-word">刪除這個字</button>'}
      </form>
    </section>`;

  const form = container.querySelector('.edit-form');
  const preview = container.querySelector('.photo-preview');
  const removeButton = container.querySelector('#remove-photo');

  const credit = container.querySelector('.photo-credit');

  // 照片的狀態：
  //   newPhoto = 新選的照片 { blob, source: 'upload' | 'pixabay', ref }
  //   removePhoto = 要移除舊照片
  let newPhoto = null;
  let removePhoto = false;

  const useNewPhoto = (photo) => {
    newPhoto = photo;
    removePhoto = false;
    preview.innerHTML = `<img src="${URL.createObjectURL(photo.blob)}" alt="">`;
    removeButton.hidden = false;
    credit.hidden = photo.source !== 'pixabay';
  };

  form.photo.addEventListener('change', async () => {
    const file = form.photo.files[0];
    if (!file) return;
    preview.innerHTML = '<span class="photo-empty">處理中…</span>';
    try {
      useNewPhoto({ blob: await resizeImage(file), source: 'upload', ref: null });
    } catch (error) {
      console.error(error);
      preview.innerHTML = '<span class="photo-empty">這張照片讀不出來，換一張試試</span>';
    }
  });

  removeButton.addEventListener('click', () => {
    newPhoto = null;
    removePhoto = true;
    form.photo.value = '';
    preview.innerHTML = '<span class="photo-empty">還沒有照片</span>';
    removeButton.hidden = true;
    credit.hidden = true;
  });

  // 從圖庫找：顯示搜尋區，列出 9 張小圖，點一張就下載並選用
  const searchBox = container.querySelector('.image-search');
  const queryInput = container.querySelector('.image-query');
  const status = container.querySelector('.search-status');
  const results = container.querySelector('.image-results');

  const runSearch = async () => {
    const query = queryInput.value.trim() || form.en.value.trim();
    if (!query) return;
    status.textContent = '搜尋中…';
    results.innerHTML = '';
    try {
      const hits = await imageProvider.searchImages(query, { perPage: 9 });
      status.textContent = hits.length ? '' : '找不到圖，換個英文關鍵字試試（越具體越好，例如 pill bottle）。';
      results.innerHTML = hits.map((hit, i) =>
        `<button type="button" class="image-result" data-i="${i}"><img src="${hit.previewUrl}" alt=""></button>`).join('');
      results.querySelectorAll('.image-result').forEach((button) => {
        button.addEventListener('click', async () => {
          const hit = hits[Number(button.dataset.i)];
          status.textContent = '下載中…';
          try {
            useNewPhoto({ blob: await imageProvider.downloadImage(hit), source: 'pixabay', ref: hit.ref });
            status.textContent = '✓ 已選用，記得按「儲存」。';
            searchBox.hidden = true;
            preview.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch (error) {
            status.textContent = error.message;
          }
        });
      });
    } catch (error) {
      status.textContent = error.message;
    }
  };

  container.querySelector('#search-photo').addEventListener('click', () => {
    searchBox.hidden = !searchBox.hidden;
    if (!searchBox.hidden && !results.innerHTML) runSearch();
  });
  container.querySelector('#do-search').addEventListener('click', runSearch);
  queryInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault(); // 不要送出整個表單
      runSearch();
    }
  });

  container.querySelector('#speak-en').addEventListener('click', () => speak(form.en.value));

  form.addEventListener('submit', async (event) => {
    event.preventDefault(); // 不要讓瀏覽器自己送出表單、重新整理頁面
    const error = await saveWord({ form, theme, word, newPhoto, removePhoto });
    if (error) {
      const box = container.querySelector('.form-error');
      box.textContent = error;
      box.hidden = false;
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    location.hash = backHref;
  });

  const deleteButton = container.querySelector('#delete-word');
  if (deleteButton) {
    deleteButton.addEventListener('click', async () => {
      if (!confirm(`確定要刪除「${word.en}」嗎？這個字的答題紀錄和照片也會一起刪除。`)) return;
      await deleteWord(theme, word);
      location.hash = backHref;
    });
  }
}

// 儲存；有問題時回傳錯誤訊息（字串），成功回傳 null
async function saveWord({ form, theme, word, newPhoto, removePhoto }) {
  const text = (name) => form[name].value.trim();
  const data = {
    en: text('en'),
    zh: text('zh'),
    kind: form.kind.value,
    pos: text('pos'),
    example: text('example'),
    exampleZh: text('exampleZh'),
    noteZh: text('noteZh') || null,
    emoji: text('emoji') || null,
  };
  if (!data.en || !data.zh) return '英文和中文都要填喔。';

  // 同一個主題裡不能有重複的英文
  const { words } = await getThemeContent(theme.id);
  const duplicate = words.find((w) => w.en.toLowerCase() === data.en.toLowerCase() && w.id !== word?.id);
  if (duplicate) return `「${data.en}」已經在這個主題裡了。`;

  let saved;
  if (!word) {
    // 新增
    const id = makeWordId(theme.id, data.en);
    if (await db.getOne('words', id)) return `「${data.en}」已經在這個主題裡了。`;
    saved = {
      ...data,
      id,
      themeId: theme.id,
      order: words.reduce((max, w) => Math.max(max, w.order), -1) + 1, // 排在最後面
      imageQuery: data.en,
      imageId: null,
      imageRef: null,
      imageSource: null,
      custom: true, // 自己新增的字
      stats: { correct: 0, wrong: 0, lastSeen: null },
    };
  } else {
    // 編輯：保留 id、答題紀錄等；標記 edited，內建主題改版時就不會蓋掉你的修改
    saved = { ...word, ...data, edited: true };
  }

  // 照片：換新照片或移除時，把舊的圖刪掉
  if (newPhoto || removePhoto) {
    await deleteImage(saved.imageId);
    saved.imageId = null;
    saved.imageRef = null;
  }
  if (newPhoto) {
    saved.imageId = await saveImage(newPhoto.blob, newPhoto.source);
    saved.imageRef = newPhoto.ref;
    saved.imageSource = newPhoto.source;
  }
  // 沒有圖：有 emoji 用 emoji，都沒有用中文字卡
  if (!saved.imageId) saved.imageSource = saved.emoji ? 'emoji' : 'text';

  await db.putOne('words', saved);
  return null;
}

// 刪除單字。內建的字會記在主題的 deletedWordIds，內建主題改版時才不會又加回來
async function deleteWord(theme, word) {
  await deleteImage(word.imageId);
  await db.deleteOne('words', word.id);
  if (!word.custom) {
    const deleted = new Set(theme.deletedWordIds ?? []);
    deleted.add(word.id);
    await db.putOne('themes', { ...theme, deletedWordIds: [...deleted] });
  }
}
