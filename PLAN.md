# Everyday English Town — 開發計畫

> 狀態：計畫第 2 版（2026-12-20）。階段 0–6 完成（2026-12-21）；第 9 節的 Service Worker 更新策略提前完成（因為手機卡在舊快取）。階段 7 程式完成（2026-12-24）；第 10 節沒打勾的項目要在手機上用真的 key 確認。

---

## 1. 技術選擇

| 項目 | 選擇 | 理由 |
|---|---|---|
| 前端 | **純 HTML / CSS / JavaScript（ES modules），不用框架** | 不用裝 Node/npm、沒有 build 步驟，檔案直接就能跑。畫面約 6 個、狀態單純，框架的好處用不太到。 |
| 本機測試 | `python -m http.server 8000` | ES modules 和 Service Worker 不能用 `file://` 開，需要一個小 server。 |
| 資料庫 | **IndexedDB**，自己寫約 60 行的包裝 `db.js` | 圖片可直接存成 Blob；不引入套件。 |
| 發音 | Web Speech API `speechSynthesis` | 免費、離線、Android Chrome 內建。 |
| AI | **Gemini REST API**（JSON mode + `responseSchema`） | 強制回傳固定格式。model 名稱放在設定頁可改，因為免費 model 常變動。 |
| 圖庫 | **Pixabay**（已確認） | 註冊即拿 key、每分鐘 100 次、官方本來就要求下載存放（符合「存本機」）、可只搜插畫／向量圖。 |
| 部署 | **GitHub Pages**（公開 repo） | push 即上線、有 HTTPS（PWA 必要）。程式碼裡沒有 key，公開沒問題。 |

### 純 JavaScript vs 框架（為什麼不用框架）

| | 純 JavaScript | 框架（Vite + Vue/React） |
|---|---|---|
| 要安裝 | 不用 | Node.js、npm、`node_modules` |
| 怎麼跑 | `python -m http.server` | `npm run dev`；部署前要 `npm run build` |
| 部署 | 檔案推上 GitHub 即上線 | 要部署 build 結果，通常要設 CI |
| 學習成本 | 瀏覽器原生寫法 | 要另學框架語法 |
| 適合 | 小型、狀態單純 | 大型、畫面與狀態複雜 |

### 架構原則
- **可替換模組**：AI、圖庫都放在 `js/providers/`，每個 provider 實作同一個介面（例如 `searchImages(query)`、`generateTheme(name)`）。之後加 AI 插圖只要新增一個檔案。
- **API key** 只存在裝置上（IndexedDB 的 settings），絕不寫進程式碼或 git。
- **內建主題離線可玩**，不需要任何 key。

---

## 2. 檔案結構

```
everyday-english-town/
├─ index.html              # 唯一的 HTML，各畫面由 JS 切換
├─ manifest.json           # PWA 設定（名稱、圖示、全螢幕）
├─ service-worker.js       # 離線快取（更新策略見第 9 節）
├─ css/style.css
├─ icons/                  # App 圖示 192 / 512 px
├─ data/builtin/           # 內建主題（離線可玩）
│  ├─ supermarket.json
│  ├─ pharmacy.json
│  ├─ coffee-shop.json
│  └─ apartment.json
├─ js/
│  ├─ app.js               # 啟動、畫面切換
│  ├─ version.js           # 版本號（每次部署 +1，設定頁會顯示）
│  ├─ utils.js             # 共用小工具（例如把文字安全地放進 HTML）
│  ├─ db.js                # IndexedDB 存取
│  ├─ themes.js            # 載入內建主題、匯入主題包、列出主題
│  ├─ review.js            # 加權抽題、熟練度與衰退計算
│  ├─ app-settings.js      # 設定預設值（題數 8、時限 10 秒、衰退 14 天）與讀寫
│  ├─ speech.js            # 發音
│  ├─ backup.js            # 匯出／匯入、主題包驗證
│  ├─ phone.js             # 手機小工具：螢幕不關、資料不被自動清除
│  ├─ install.js           # 安裝到桌面／主畫面
│  ├─ content-rules.js     # 主題內容規格（給 Gemini prompt 和「複製 prompt」共用）
│  ├─ images.js            # 圖片縮小、存取
│  ├─ image-finder.js      # 幫主題找圖（呼叫圖庫 provider）
│  ├─ providers/
│  │  ├─ ai-gemini.js      # 產生主題
│  │  └─ image-pixabay.js  # 搜圖
│  └─ screens/
│     ├─ map.js            # 城鎮地圖
│     ├─ theme.js          # 主題頁：單字列表、新增／編輯、換圖
│     ├─ scene-hunt.js     # 遊戲 A：場景尋寶
│     ├─ dialogue.js       # 遊戲 B：對話冒險
│     ├─ word-edit.js      # 新增／編輯單字、拍照、從圖庫換圖
│     ├─ new-theme.js      # 蓋新地點（Gemini／複製 prompt／貼 JSON）
│     └─ settings.js       # 設定頁
├─ CLAUDE.md
├─ PLAN.md                 # 本文件
└─ README.md               # 本機測試與部署步驟
```

---

## 3. 主題內容規格

內建主題和 Gemini 產生的主題**都要符合這份規格**。規格寫在 `js/content-rules.js` 一個地方，Gemini 的 prompt 直接引用它，避免兩邊寫法不一致。設定頁另有一個「複製 prompt」按鈕，Gemini 額度用完時，可以把同一份 prompt 貼到 Claude 對話裡產生 JSON，再貼回 App 匯入。

### 3.1 數量
- **單字：盡量涵蓋這個場景會碰到的所有字**，不設硬上限
  - 內建主題：約 **50–70 個**
  - Gemini 產生：一次 **30–40 個**，確保 1 分鐘內完成；之後可以在主題頁按「補充更多單字」，請 Gemini 產生主題裡還沒有的字（階段 6）
  - 單字多也不影響遊戲長度：每輪只會抽出設定的題數
- 每個主題 **2–3 段對話**，每段 **3–5 步**
- 同一個主題內，emoji 不能重複（場景尋寶會分不出哪個是哪個）

### 3.2 程度
- 使用者有托福程度：**跳過基礎字**（milk、bread、money、doctor 這類）
- 選「國外生活才會碰到、課本不太教」的字和說法

### 3.3 內容方向
- 以**美國生活實際會遇到**的字和句子為主，例如：
  - 藥局：copay、pharmacist、refill、over-the-counter、"Is this your first time filling with us?"
  - 咖啡店：oat milk、drip coffee、"For here or to go?"、"Can I get a name for the order?"
- 單字類型要混合：大約一半 `thing`，其餘是 `action` 和 `concept`（含常用片語）
- 例句要是當地人真的會說的口語，不要課本句
- 對話要涵蓋該場景最常見的情境（例如藥局：領藥、問副作用、保險問題）

### 3.4 對話選項
- 每步 3 個選項，至少 1 個正確
- 可以同時有禮貌版和口語版兩個正確選項，讓使用者學到不同說法
- 錯誤選項要「好笑或尷尬」，而且是外國人真的可能犯的錯（字面直譯、用錯場合、太正式或太沒禮貌），不要毫無道理的亂答

---

## 4. 圖片策略

### 4.1 每個單字依序找最好的圖

| 優先 | 來源 | 例子 |
|---|---|---|
| 1 | 自己拍／上傳的照片 | 在 CVS 拍的處方藥袋 |
| 2 | Pixabay 照片／插畫 | receipt、aisle、thermometer |
| 3 | emoji（**只用在真的貼切的字**，不貼切就 `null`） | 🛒 shopping cart、💊 pill |
| 4 | **中文字卡**：主題色卡片寫中文 | deductible →「自付額」 |

### 4.2 取得圖片的流程
- 內建主題：一開始用 emoji／中文字卡，打開就能玩。
- 主題頁有「🔍 幫這個主題找圖」按鈕：一鍵為沒圖的**物品**類單字從 Pixabay 抓圖，存本機。寧缺勿濫：照片標籤對不上單字就不用，維持 emoji／中文字卡。
- Gemini 產生的新主題：若已設定 Pixabay key，產生後自動找圖。
- 個別單字：可從幾張候選圖挑一張，或上傳自己的照片。
- 所有主題（內建、AI、匯入）走同一條找圖流程。

### 4.3 單字類型 `kind` 與遊戲分配

| kind | 例子 | 主要出現在 |
|---|---|---|
| `thing` 具體物品 | shopping cart、receipt | 場景尋寶（優先用圖） |
| `action` 動作 | bag the groceries、swipe the card | 兩個遊戲都有 |
| `concept` 抽象概念／片語 | deductible、"Paper or plastic?" | 主要在對話冒險；場景尋寶中以中文字卡出現 |

場景尋寶可以混合圖片卡和中文字卡：聽到英文 "deductible"，找出寫著「自付額」的卡片。

---

## 5. 資料格式

分兩層：
- **主題包（Theme Pack）**：交換用格式。Gemini 產生、在 Claude 對話裡產生、內建主題都用這個格式。
- **App 內部資料**：匯入時自動補上 `id`、統計等欄位。

### 5.1 主題包範例

```json
{
  "format": "eet-theme-v1",
  "theme": {
    "id": "pharmacy",
    "name": "Pharmacy",
    "nameZh": "藥局",
    "icon": "💊",
    "color": "#26A69A"
  },
  "words": [
    {
      "en": "copay",
      "zh": "（看病、領藥時的）定額自付費用",
      "kind": "concept",
      "pos": "noun",
      "example": "Your copay for this prescription is $10.",
      "exampleZh": "這張處方你要自付 10 美元。",
      "emoji": null,
      "imageQuery": null
    },
    {
      "en": "pill bottle",
      "zh": "藥罐",
      "kind": "thing",
      "pos": "noun",
      "example": "The instructions are on the pill bottle label.",
      "exampleZh": "用法寫在藥罐的標籤上。",
      "emoji": "💊",
      "imageQuery": "prescription pill bottle"
    }
  ],
  "dialogues": [
    {
      "id": "pick-up-prescription",
      "title": "Picking up a prescription",
      "npc": { "name": "Pharmacist", "emoji": "🧑‍⚕️" },
      "steps": [
        {
          "npc": "Hi, are you picking up or dropping off?",
          "npcZh": "嗨，你是來領藥還是送處方？",
          "choices": [
            {
              "text": "Hi, I'm here to pick up a prescription, please.",
              "correct": true,
              "style": "polite",
              "reaction": "Sure! Can I get your last name and date of birth?"
            },
            {
              "text": "Picking up.",
              "correct": true,
              "style": "casual",
              "reaction": "Okay, last name and date of birth?"
            },
            {
              "text": "Dropping off... my body. I feel terrible.",
              "correct": false,
              "reaction": "Uh... do you need me to call someone? 😳",
              "funny": "藥師一臉緊張，手已經伸向電話。"
            }
          ]
        }
      ]
    }
  ]
}
```

欄位說明：
- `kind`：`thing` / `action` / `concept`。
- `zh`：盡量簡短，因為會顯示在中文字卡上。
- `noteZh`（選填）：用法說明或美國生活小提醒，例如「Buy One, Get One 的縮寫」。
- `emoji`：不貼切就 `null`，不硬塞。
- `imageQuery`：給圖庫的搜尋字（有些單字直接搜會搜到怪圖）；抽象字可為 `null`。
- 對話選項：
  - `correct`：**一步可以有多個 `true`**（至少 1 個）。
  - `style`（選填）：`polite` / `casual`，正確選項旁會顯示小標籤「禮貌」「口語」。
  - `reaction`：對方的回應，**正確和錯誤選項都可以有**。
  - `funny`：只有錯誤選項有，用中文描述尷尬結果。
- 遊戲邏輯維持**線性**：選到任一正確選項 → 顯示 `reaction` → 下一步；選錯 → 顯示 `reaction` + `funny` → 重選這一步。
- 選對後，會一併顯示這一步的其他正確說法（例如你選了禮貌版，也讓你看到口語版）。

### 5.2 App 內部：每個單字額外儲存

```json
{
  "id": "w_k3f9a2",
  "themeId": "pharmacy",
  "imageId": "img_77b1",
  "imageSource": "pixabay",
  "imageRef": "pixabay:12345",
  "stats": { "correct": 3, "wrong": 1, "lastSeen": "2026-12-20", "lastCorrect": true }
}
```

- `imageSource`：`"upload"` / `"pixabay"` / `"emoji"` / `"text"`。
- 圖片 Blob 另存在 `images` 表，以 `imageId` 對應。
- `lastSeen`：單字最後一次在遊戲中出題的日期（不論答對答錯都更新）。
- `lastCorrect`：上一次出題是否答對（還沒出過題時沒有這個欄位）。

### 5.3 IndexedDB 資料表

| 表 | 內容 |
|---|---|
| `themes` | 主題資訊（含地圖位置、是否內建） |
| `words` | 單字（含 stats） |
| `dialogues` | 對話 |
| `images` | 圖片 Blob |
| `settings` | API key、model 名稱、每輪題數、時限、**熟練衰退天數**（預設 14） |

> 階段 1 完成後，把最終格式同步寫進 `CLAUDE.md` 的「資料格式」段落；之後格式有變動也同步更新。

---

## 6. 複習與熟練度

### 6.1 抽題
- **抽題權重** = `(1 + 3 × wrong) / (1 + correct)`，依權重隨機抽題。答錯越多越常出現。
- **上次答錯的字權重 ×3**（`stats.lastCorrect === false`）：讓「答錯的字下一輪明顯變多」。實測 68 字抽 8 題時，上一輪答錯的字下一輪出現機率約 75%，沒練過的字約 10%。
  （原本計畫的 `(wrong + 1) / (correct + 1)` 只會讓答錯的字變成 2 倍機率，約 20%，效果不明顯，所以加強。）
- **場景尋寶另外依類型調整**：物品 ×1、動作 ×0.6、概念 ×0.4。
- **已衰退的字權重 ×2**（見 6.3），讓它們優先回來。

### 6.2 熟練
單字同時符合以下三點才算「熟練」：
1. `correct ≥ 3`
2. `correct > 2 × wrong`
3. **距離 `lastSeen` 不超過 N 天**（N = 設定裡的「熟練衰退天數」，預設 14）

### 6.3 衰退
- 單字超過 N 天沒在遊戲中出現，就**不算熟練**（答題紀錄不會刪除）。
- 只要再出題一次，`lastSeen` 更新，若前兩點仍成立就恢復熟練。
- 熟練度在每次打開地圖時依今天日期重新計算，不需要背景程式。

### 6.4 地圖建築
- **主題熟練度** = 熟練單字比例。建築依熟練度從灰階逐漸上色、發光。
- 久沒複習 → 熟練字衰退 → 建築**自動變暗**，提醒你回來玩。

---

## 7. 備份（匯出／匯入）

只有一個「匯出」按鈕，不用勾選：

| 圖片來源 | 備份存什麼 | 換裝置後 |
|---|---|---|
| 自己上傳 | 整張照片（base64） | 直接還原（找不回來的，一定要存） |
| Pixabay | 只存編號 `pixabay:12345` | 用編號重新抓回同一張圖 |
| emoji／中文字卡 | 只存文字 | 直接還原 |

- 備份檔小很多。
- 限制：新裝置要先填 Pixabay key 才會重抓圖；在那之前顯示 emoji／中文字卡，照樣能玩。
- 匯入是「整個取代」，匯入前會顯示備份的時間和數量讓你確認。
- API key 不會進備份檔；匯入時保留這台裝置原本的 key。

---

## 8. 分階段開發計畫

原則：**盡早玩到遊戲**。管理和外部服務的功能往後放；需要調整的數值在設定頁做好之前先用預設值。

| 階段 | 內容 | 完成後可以測試 |
|---|---|---|
| **0. 骨架 + 部署** | `index.html`、畫面切換、地圖顯示 4 個內建主題（先用靜態資料）；推上 GitHub Pages | 電腦用 `python -m http.server` 打開；手機打開網址看到地圖。之後每階段都能用手機測。 |
| **1. 資料層 + 內建主題** | IndexedDB、首次啟動載入 4 個內建主題（照第 3 節規格撰寫）、主題頁**唯讀**單字列表（英文、中文、例句、emoji／中文字卡、發音按鈕） | 點地圖上的建築看到單字列表，點喇叭聽發音；關掉再開仍正常（資料來自 IndexedDB）。更新 `CLAUDE.md` 資料格式。 |
| **2. 場景尋寶 + 複習** | 散放圖片卡／中文字卡、發音、計時、計分、加權抽題、熟練度與衰退、建築點亮（題數、時限、衰退天數先用預設值） | 玩一輪有分數和回饋；故意答錯幾個字，下一輪這些字明顯變多；多玩幾輪後地圖建築變亮。 |
| **3. 對話冒險** | NPC 對話、3 選 1（可多個正確）、正確／錯誤 reaction、好笑結果、重試、顯示其他正確說法、發音 | 每個內建主題完整玩一段對話；試選錯看尷尬結果；選對後看到禮貌版／口語版。 |
| **4. 單字管理** | 手動新增／編輯／刪除單字、拍照或上傳圖片 | 新增一個自己的單字並拍照，它會出現在場景尋寶裡；關掉再開仍在。 |
| **5. 設定頁 + 備份** | 每輪題數、時限、衰退天數、匯出／匯入（版本號、「強制更新」已提前完成） | 改題數和時限，遊戲跟著變；把衰退天數調小（最小 1 天），超過天數沒玩的建築立刻變暗；電腦匯出、手機匯入，資料一致。 |
| **6. 外部服務** | 設定頁加 API key 與 model 名稱、Pixabay 找圖／換圖、Gemini 產生主題、「補充更多單字」、「複製 prompt」、貼 JSON 匯入主題包 | 輸入 "DMV"，1 分鐘內地圖出現新地點；一鍵為內建主題找圖；換某個字的圖；斷網照樣能玩已存的內容。 |
| **7. PWA 收尾** | manifest、App 圖示、離線快取補強（例如預先快取內建主題 JSON）、手機操作細節（Service Worker 更新策略已提前完成） | Android「加到主畫面」；飛航模式能開；部署新版後照第 9 節步驟拿到新版本；程式碼搜不到 key。 |

> 注意：階段 5 之前沒有匯出功能，期間的答題紀錄只存在那台裝置上。

---

## 9. Service Worker 與更新策略

目標：**有網路時一定拿到新版；沒網路時用快取照樣能玩。**

### 9.1 怎麼做
| 機制 | 說明 |
|---|---|
| **App 檔案用「網路優先」** | HTML／JS／CSS／內建主題 JSON 都先向網路拿最新版（帶 `cache: 'no-cache'`，避開 GitHub Pages 約 10 分鐘的 HTTP 快取），拿到就順便更新快取；網路失敗或超過約 3 秒才改用快取。所以只要有網路，幾乎不會卡舊版。 |
| **安裝時先存好所有檔案** | `service-worker.js` 的 `APP_FILES` 列出所有檔案，新版安裝時一次存進新快取，全部成功才換版。所以剛更新完就沒網路也打得開。 |
| **版本號** | `js/version.js` 和 `service-worker.js` 裡各有一個版本號（例如 `2026.12.20-1`），**每次部署由我一起 +1**。Service Worker 檔案只要有任何改變，瀏覽器就會安裝新的。 |
| **新版立即接手** | 新 Service Worker 安裝後直接接手（`skipWaiting` + `clients.claim`），並清掉舊版快取。 |
| **畫面提示** | 偵測到新版時，畫面下方跳出「🎉 有新版本，點這裡重新整理」，點一下就換上新版。 |
| **設定頁顯示版本號** | 可以對照確認手機上跑的是哪一版。 |
| **「強制更新」按鈕**（設定頁） | 萬一真的卡住：檢查有沒有新版 Service Worker、清除**程式快取**後重新載入。不解除 Service Worker，因為解除後瀏覽器會改用自己的 HTTP 快取，反而可能拿到舊檔。**不會動到 IndexedDB 裡的單字和紀錄。** |

### 9.2 每次部署後，手機上的步驟
1. 電腦 push 到 GitHub 後，等 1–2 分鐘讓 GitHub Pages 部署完成（repo 的 Actions 頁面會顯示綠色勾勾）。
2. 手機打開 App（從主畫面圖示打開即可）。
3. 看到「有新版本」提示就點它；沒看到的話，把 App 完全關掉（從多工畫面滑掉）再開一次。
4. 到設定頁確認版本號是新的。
5. 還是舊的 → 按設定頁的「強制更新」。

### 9.3 不要做的事
- **不要用 Chrome 的「清除網站資料」**：那會連 IndexedDB 一起刪掉，單字和答題紀錄都會不見。真的要用之前，先匯出備份。

---

## 10. 驗收標準

- [ ] Android 可「加到主畫面」，像 app 一樣開啟
- [x] 內建 4 個主題，打開就能玩，不需 API key
- [x] 內建主題符合第 3 節規格（約 50–70 字、2–3 段對話、無基礎字、美國生活實用）
- [ ] 輸入新主題（例如 "DMV"），1 分鐘內產生單字與對話，地圖出現新地點
- [x] 場景尋寶、對話冒險各能完整玩一輪，有計分與回饋
- [x] 答錯的單字在下一輪出現頻率明顯變高
- [x] 超過設定天數沒複習，建築會變暗
- [x] 關掉再打開資料仍在；匯出的 JSON 可在電腦匯入
- [ ] 部署新版後，手機能照第 9 節步驟拿到新版本
- [x] 程式碼中找不到任何 API key

---

## 11. 注意事項

- Gemini 免費方案的輸入內容可能被 Google 用於改善產品：只用來產生單字沒問題，不要放私人資料。
- 免費額度和 model 隨時可能改變，所以 model 名稱可在設定頁修改，provider 可替換。
