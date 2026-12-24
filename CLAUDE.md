# Everyday English Town — 專案說明

## 這是什麼
個人用的生活英文學習 PWA。城鎮地圖 + 小遊戲，圖像化、有遊戲感。
只有我一個使用者，Android 為主、Windows 電腦為輔，多半睡前玩 5–10 分鐘。

## 使用者（我）
- 會 Python、R，不熟前端；請寫簡單、好懂、有中文註解的程式
- 偏好簡單做法，不要過度設計
- 說明用繁體中文，專有名詞保留英文

## 不可違反的原則
- 完全免費：不要引入需要付費的服務
- API key（Gemini、圖庫）只能存在使用者裝置上，絕不寫死在程式碼或 commit 進 git
- 資料存在本機（IndexedDB），透過 JSON 匯出／匯入備份
- 外部服務（AI、圖片來源）都要包成可替換的模組，因為免費額度隨時可能改變
- 內建主題要能離線玩，不依賴 API

## 目前範圍（MVP）
城鎮地圖、單字管理（手動 + Gemini 產生 + JSON 匯入）、圖片（圖庫 + 自己上傳）、
場景尋寶、對話冒險、簡單複習機制、設定頁

## 第二階段（先不要做）
AI 插圖、實物圖鑑（拍照收集卡）、購物任務、反向猜字、現實任務、雲端同步

## 工作習慣
- 改動前先說明要改什麼；大改動先給計畫讓我確認
- 每完成一個功能，告訴我怎麼在本機測試
- 資料格式有變動時，同步更新這份文件的「資料格式」段落
- 每次部署前，把 `js/version.js` 的 `APP_VERSION` 和 `service-worker.js` 的 `VERSION` 改成同一個新版本號（手機靠它更新）
- 新增或刪除 App 檔案（js、圖示、內建主題）時，同步更新 `service-worker.js` 的 `APP_FILES`（離線靠它）

## 資料格式
詳細說明與完整範例見 PLAN.md 第 5 節；內建主題範例見 `data/builtin/*.json`。

### 主題包（交換格式：內建主題、Gemini、手動匯入共用）
```json
{
  "format": "eet-theme-v1",
  "theme": { "id": "pharmacy", "name": "Pharmacy", "nameZh": "藥局", "icon": "💊", "color": "#26A69A" },
  "words": [
    { "en": "copay", "zh": "定額自付費", "kind": "concept", "pos": "noun",
      "example": "Your copay for this prescription is $10.", "exampleZh": "這張處方你要自付 10 美元。",
      "noteZh": "（選填）用法或美國生活小提醒", "emoji": null, "imageQuery": null }
  ],
  "dialogues": [
    { "id": "pick-up", "title": "Picking up a prescription",
      "npc": { "name": "Pharmacist", "emoji": "🧑‍⚕️" },
      "steps": [
        { "npc": "Hi, are you picking up or dropping off?", "npcZh": "嗨，你是來領藥還是交處方？",
          "choices": [
            { "text": "Picking up.", "correct": true, "style": "casual", "reaction": "Okay!" },
            { "text": "...", "correct": false, "reaction": "...", "funny": "中文的尷尬結果" }
          ] }
      ] }
  ]
}
```
- `kind`：`thing` / `action` / `concept`
- `emoji`：不貼切就 `null`；`zh` 盡量簡短（會顯示在中文字卡上），補充說明放 `noteZh`
- 對話：每步 3 個選項、至少 1 個 `correct: true`；`style`（`polite` / `casual`）選填；錯誤選項要有 `funny`

### IndexedDB（資料庫名稱 `everyday-english-town`，見 `js/db.js`）
| 資料表 | key | 內容 |
|---|---|---|
| `themes` | `id` | 主題包的 theme 欄位 + `builtIn`、`version`、`order`（地圖順序）、`deletedWordIds`（你刪掉的內建字，改版時不加回來） |
| `words` | `id` = `主題id:英文slug`（例 `pharmacy:copay`） | 主題包的單字欄位 + `themeId`、`order`、`imageId`、`imageRef`、`imageSource`（`upload`/`pixabay`/`emoji`/`text`）、`stats: { correct, wrong, lastSeen, lastCorrect }`；選填 `custom: true`（自己新增的字）、`edited: true`（改過的內建字，改版時不覆蓋）、`imageChecked: true`（自動找的圖，標籤已確認對得上單字） |
| `dialogues` | `id` = `主題id:對話id` | 主題包的對話欄位 + `themeId`、`order`、`best`（最佳成績＝第一次就選對的步數，沒玩過是 `null`） |
| `images` | `id`（例 `img_xxxx`） | `{ id, blob, source: 'upload'/'pixabay', createdAt }`；照片會先縮到最長邊 600px 的 JPEG（見 `js/images.js`） |
| `settings` | `key` | `{ key, value }`；目前的 key：`questionsPerRound`、`secondsPerQuestion`、`decayDays`、`geminiApiKey`、`geminiModel`、`pixabayApiKey`（預設值和可調範圍見 `js/app-settings.js`） |

- 匯入主題包一律透過 `js/themes.js` 的 `importThemePack()`；同 id 的單字會保留 `stats` 和自己上傳／圖庫的圖片，同 id 的對話會保留 `best`；`edited` 的字保留你的版本，`deletedWordIds` 裡的字不加回來
- 修改內建主題內容後，要把 `js/themes.js` 中 `BUILTIN_THEMES` 對應的 `version` +1
- 非內建主題（Gemini 產生、貼 JSON）：`builtIn: false`，進資料庫前一律經過 `validateThemePack()` 整理；id 撞到內建主題時自動加 `-2`
- 圖庫圖片：`imageSource: 'pixabay'`、`imageRef: 'pixabay:編號'`；找圖流程在 `js/image-finder.js`（只找 `thing`；照片標籤要對得上單字才用，寧缺勿濫；`custom`／`edited` 的字已有的圖不動）

### 外部服務（可替換模組，見 `js/providers/`）
- `ai-gemini.js`：`generateTheme(placeName, onStatus)` → `{ pack, warning }`、`generateMoreWords(theme, words, onStatus)`、`testConnection(key)`；prompt 與 responseSchema 在 `js/content-rules.js`。單字和對話分兩個請求同時跑；忙碌時自動重試，再不行就依 `FALLBACK_MODELS` 換 model
- `image-pixabay.js`：`searchImages(query)`、`getImageByRef(ref)`、`downloadImage(hit)`、`testConnection(key)`
- 換服務時：寫一個提供同樣函式的新檔案，再改 import 那一行

### 備份檔（設定頁匯出／匯入，見 `js/backup.js`）
```json
{ "format": "eet-backup-v1", "exportedAt": "ISO 時間", "appVersion": "2026.12.21-8",
  "themes": [], "words": [], "dialogues": [], "settings": [],
  "images": [ { "id": "img_xxx", "source": "upload", "createdAt": 0, "dataUrl": "data:image/jpeg;base64,..." } ] }
```
- `themes`／`words`／`dialogues`／`settings` 就是 IndexedDB 各資料表的原樣
- `images` 只放自己上傳的照片；圖庫圖片靠單字的 `imageRef` 重抓
- API key（`geminiApiKey`、`pixabayApiKey`）**不會**匯出；匯入時保留裝置上原本的 key
- 匯入＝整個取代（一個 transaction，失敗就全部不變）