// 設定頁：遊戲參數、備份（匯出／匯入）、版本與強制更新
// 階段 6 會加入 API key。

import { APP_VERSION } from '../version.js';
import { getSettings, saveSetting, SETTING_RANGES, DEFAULT_SETTINGS } from '../app-settings.js';
import { exportBackup, downloadText, readBackupFile, restoreBackup } from '../backup.js';
import { todayString } from '../review.js';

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

      <div class="card">
        <h2>版本</h2>
        <p class="version">${APP_VERSION}</p>
        <button class="big-btn secondary" id="force-update">🔄 強制更新</button>
        <p class="hint">卡在舊版時再按。只會清除程式快取，<b>不會</b>刪除單字和答題紀錄。</p>
      </div>
    </section>`;

  setupSliders(container);
  setupBackup(container);
  container.querySelector('#force-update').addEventListener('click', forceUpdate);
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
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await saveSetting(key, value);
      container.querySelector(`input[name="${key}"]`).value = value;
      container.querySelector(`[data-value-of="${key}"]`).textContent = value;
    }
    showSaved();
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
