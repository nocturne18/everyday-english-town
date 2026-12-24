// 設定頁：遊戲參數、外部服務（API key）、備份（匯出／匯入）、版本與強制更新

import { APP_VERSION } from '../version.js';
import { getSettings, saveSetting, SETTING_RANGES, DEFAULT_SETTINGS } from '../app-settings.js';
import { exportBackup, downloadText, readBackupFile, restoreBackup } from '../backup.js';
import { todayString } from '../review.js';
import { escapeHtml } from '../utils.js';
import { isInstalledApp, promptInstall } from '../install.js';
import * as gemini from '../providers/ai-gemini.js';
import * as pixabay from '../providers/image-pixabay.js';

export async function renderSettings(container) {
  const settings = await getSettings();

  container.innerHTML = `
    <section class="settings-page">
      <a class="back-link" href="#/">← 回地圖</a>
      <h1>⚙️ 設定</h1>

      <div class="card">
        <h2>🎮 遊戲</h2>
        ${Object.entries(SETTING_RANGES).map(([key, r]) => `
          <label class="slider-field">
            <span class="slider-head">
              <span>${r.label}</span>
              <b><span data-value-of="${key}">${settings[key]}</span> ${r.unit}</b>
            </span>
            <input type="range" name="${key}" min="${r.min}" max="${r.max}" step="${r.step}" value="${settings[key]}">
            ${r.hint ? `<small class="hint">${r.hint}</small>` : ''}
          </label>`).join('')}
        <button class="big-btn secondary" id="reset-settings">↩️ 恢復預設值</button>
        <p class="saved-note" hidden>✓ 已儲存</p>
      </div>

      <div class="card">
        <h2>🔑 外部服務（選填）</h2>
        <p class="hint">key 只存在這台裝置，不會出現在程式碼，也不會匯出到備份檔。不填也能玩內建主題。</p>

        <label class="field">Pixabay API key（找實物照片）
          <span class="field-row">
            <input type="password" name="pixabayApiKey" value="${escapeHtml(settings.pixabayApiKey)}" autocomplete="off" spellcheck="false">
            <button type="button" class="mini-btn" data-toggle="pixabayApiKey" aria-label="顯示">👁️</button>
          </span>
        </label>
        <small class="hint">免費註冊 pixabay.com → 登入後打開 pixabay.com/api/docs/，頁面中間「key」後面那串就是。</small>
        <button class="big-btn secondary" id="test-pixabay">測試 Pixabay</button>
        <p class="test-result" id="pixabay-result" hidden></p>

        <label class="field">Gemini API key（AI 產生新地點）
          <span class="field-row">
            <input type="password" name="geminiApiKey" value="${escapeHtml(settings.geminiApiKey)}" autocomplete="off" spellcheck="false">
            <button type="button" class="mini-btn" data-toggle="geminiApiKey" aria-label="顯示">👁️</button>
          </span>
        </label>
        <small class="hint">免費申請：aistudio.google.com → Get API key → Create API key。</small>
        <label class="field">Gemini model 名稱
          <input name="geminiModel" value="${escapeHtml(settings.geminiModel)}" list="model-list" autocomplete="off" autocapitalize="off" spellcheck="false">
          <datalist id="model-list"></datalist>
        </label>
        <small class="hint">免費 model 常常改名。按「測試 Gemini」會列出你的 key 能用的 model，點輸入框就能選。</small>
        <button class="big-btn secondary" id="test-gemini">測試 Gemini</button>
        <p class="test-result" id="gemini-result" hidden></p>
      </div>

      <div class="card">
        <h2>💾 備份</h2>
        <p class="hint">資料只存在這台裝置的瀏覽器裡。偶爾匯出一份備份，換手機或清除瀏覽器資料後可以匯入還原。自己拍的照片也會一起備份。</p>
        <button class="big-btn" id="export">📤 匯出備份</button>
        <label class="big-btn secondary file-btn">
          📥 匯入備份
          <input type="file" accept=".json,application/json" id="import-file" hidden>
        </label>
        <p class="hint">⚠️ 匯入會<b>取代</b>這台裝置上目前所有的單字、紀錄和照片。</p>
        <p class="backup-status" hidden></p>
      </div>

      ${isInstalledApp() ? '' : `
      <div class="card">
        <h2>📲 安裝</h2>
        <p class="hint">安裝後會有自己的圖示，像一般 App 一樣打開。資料和現在這個瀏覽器共用，不會不見。</p>
        <button class="big-btn" id="install">📲 安裝到桌面／主畫面</button>
        <p class="hint" id="install-help" hidden></p>
      </div>`}

      <div class="card">
        <h2>版本</h2>
        <p class="version">${APP_VERSION}</p>
        <button class="big-btn secondary" id="force-update">🔄 強制更新</button>
        <p class="hint">卡在舊版時再按。只會清除程式快取，<b>不會</b>刪除單字和答題紀錄。</p>
      </div>
    </section>`;

  setupSliders(container);
  setupServices(container);
  setupBackup(container);
  container.querySelector('#force-update').addEventListener('click', forceUpdate);

  container.querySelector('#install')?.addEventListener('click', async () => {
    const result = await promptInstall();
    const help = container.querySelector('#install-help');
    help.hidden = result === 'dismissed';
    help.textContent = result === 'accepted'
      ? '✓ 安裝中，等一下就會出現圖示。'
      : '瀏覽器沒有提供安裝視窗（可能已經裝過了）。也可以手動安裝：Android Chrome 按右上角 ⋮ →「加到主畫面」→「安裝」；電腦 Chrome 按右上角 ⋮ →「投放、儲存與分享」→「安裝頁面為應用程式」；電腦 Edge 按 ⋯ →「應用程式」→「安裝此網站」。';
  });
}

// ===== 遊戲參數滑桿：拖動時更新數字，放開時儲存 =====
function setupSliders(container) {
  const savedNote = container.querySelector('.saved-note');
  let hideTimer = null;
  const showSaved = () => {
    savedNote.hidden = false;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { savedNote.hidden = true; }, 1500);
  };

  container.querySelectorAll('input[type="range"]').forEach((slider) => {
    const valueText = container.querySelector(`[data-value-of="${slider.name}"]`);
    slider.addEventListener('input', () => { valueText.textContent = slider.value; });
    slider.addEventListener('change', async () => {
      await saveSetting(slider.name, Number(slider.value));
      showSaved();
    });
  });

  container.querySelector('#reset-settings').addEventListener('click', async () => {
    // 只恢復遊戲參數（不動 API key）
    for (const key of Object.keys(SETTING_RANGES)) {
      const value = DEFAULT_SETTINGS[key];
      await saveSetting(key, value);
      container.querySelector(`input[name="${key}"]`).value = value;
      container.querySelector(`[data-value-of="${key}"]`).textContent = value;
    }
    showSaved();
  });
}

// ===== 外部服務：key 輸入完就存；測試按鈕 =====
function setupServices(container) {
  ['pixabayApiKey', 'geminiApiKey', 'geminiModel'].forEach((name) => {
    const input = container.querySelector(`input[name="${name}"]`);
    input.addEventListener('change', () => saveSetting(name, input.value.trim()));
  });

  // 👁️：切換顯示／隱藏 key
  container.querySelectorAll('[data-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = container.querySelector(`input[name="${button.dataset.toggle}"]`);
      input.type = input.type === 'password' ? 'text' : 'password';
    });
  });

  const show = (id, text, ok) => {
    const p = container.querySelector(id);
    p.textContent = text;
    p.className = `test-result ${ok ? 'ok' : 'error'}`;
    p.hidden = false;
  };

  container.querySelector('#test-pixabay').addEventListener('click', async (event) => {
    const key = container.querySelector('input[name="pixabayApiKey"]').value.trim();
    if (!key) return show('#pixabay-result', '請先填 key。', false);
    await saveSetting('pixabayApiKey', key);
    event.target.disabled = true;
    try {
      const count = await pixabay.testConnection(key);
      show('#pixabay-result', `✓ 成功！搜尋 coffee 找到 ${count} 張圖。`, true);
    } catch (error) {
      show('#pixabay-result', error.message, false);
    }
    event.target.disabled = false;
  });

  container.querySelector('#test-gemini').addEventListener('click', async (event) => {
    const key = container.querySelector('input[name="geminiApiKey"]').value.trim();
    const modelInput = container.querySelector('input[name="geminiModel"]');
    if (!key) return show('#gemini-result', '請先填 key。', false);
    await saveSetting('geminiApiKey', key);
    event.target.disabled = true;
    try {
      const models = await gemini.testConnection(key);
      // 把可用的 model 放進輸入框的下拉選單
      container.querySelector('#model-list').innerHTML =
        models.map((m) => `<option value="${escapeHtml(m)}">`).join('');
      const current = modelInput.value.trim();
      const isAlias = /-latest$/.test(current); // 「-latest」是別名，清單裡不一定有，但可以用
      if (models.includes(current) || isAlias) {
        show('#gemini-result', `✓ key 可以用！目前的 model「${current}」${isAlias ? '是自動跟隨最新版的別名' : '可用'}。`, true);
      } else {
        show('#gemini-result', `key 可以用，但清單裡沒有「${current}」。點 model 輸入框，從下拉選單選一個（名稱有 flash 的通常免費）。`, false);
      }
    } catch (error) {
      show('#gemini-result', error.message, false);
    }
    event.target.disabled = false;
  });
}

// ===== 備份 =====
function setupBackup(container) {
  const status = container.querySelector('.backup-status');
  const showStatus = (text, isError = false) => {
    status.textContent = text;
    status.className = `backup-status ${isError ? 'error' : ''}`;
    status.hidden = false;
  };

  const exportButton = container.querySelector('#export');
  exportButton.addEventListener('click', async () => {
    exportButton.disabled = true;
    try {
      const { json, summary } = await exportBackup();
      downloadText(json, `english-town-backup-${todayString()}.json`);
      const sizeKb = Math.round(json.length / 1024);
      showStatus(`✓ 已匯出：${summary.themes} 個主題、${summary.words} 個單字、${summary.images} 張照片（${sizeKb} KB）。檔案在「下載」資料夾。`);
    } catch (error) {
      console.error(error);
      showStatus(`匯出失敗：${error.message}`, true);
    }
    exportButton.disabled = false;
  });

  const fileInput = container.querySelector('#import-file');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // 清掉，下次選同一個檔案也會觸發
    if (!file) return;
    try {
      const { backup, summary } = await readBackupFile(file);
      const when = summary.exportedAt ? new Date(summary.exportedAt).toLocaleString() : '不明';
      const ok = confirm(
        `要還原這份備份嗎？\n\n匯出時間：${when}\n${summary.themes} 個主題、${summary.words} 個單字、${summary.images} 張照片\n\n` +
        '這台裝置目前的單字、答題紀錄和照片都會被取代。');
      if (!ok) return;
      showStatus('還原中…');
      await restoreBackup(backup);
      showStatus('✓ 還原完成，重新載入中…');
      setTimeout(() => { location.hash = '#/'; location.reload(); }, 800);
    } catch (error) {
      console.error(error);
      showStatus(error.message, true);
    }
  });
}

// 強制更新：檢查有沒有新版 Service Worker、清掉程式快取，再重新載入
// 不解除 Service Worker，因為重新載入時要靠它「網路優先」去拿新檔案；
// 解除的話，瀏覽器會改用自己的 HTTP 快取，反而可能拿到舊檔。
// （IndexedDB 裡的資料完全不動）
async function forceUpdate(event) {
  // 沒網路時不能清快取，不然會整個打不開
  const online = await fetch('js/version.js?check', { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false);
  if (!online) {
    alert('現在連不上網路，等有網路再更新。');
    return;
  }
  event.target.disabled = true;
  event.target.textContent = '更新中…';
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) await registration.update().catch(() => {}); // 沒網路時就略過
  }
  if ('caches' in window) {
    const names = await caches.keys();
    await Promise.all(names.map((n) => caches.delete(n)));
  }
  location.reload();
}
