// 設定頁：階段 0 只顯示版本號，方便部署後確認手機上是不是新版
// 階段 5 加入題數、時限、衰退天數、備份；階段 6 加入 API key。

import { APP_VERSION } from '../version.js';

export function renderSettings(container) {
  container.innerHTML = `
    <section class="settings-page">
      <a class="back-link" href="#/">← 回地圖</a>
      <h1>⚙️ 設定</h1>

      <div class="card">
        <h2>版本</h2>
        <p class="version">${APP_VERSION}</p>
      </div>

      <p class="placeholder">題數、時限、備份等設定會在階段 5 加入；API key 在階段 6 加入。</p>
    </section>`;
}
