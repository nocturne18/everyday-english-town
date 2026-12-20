# Everyday English Town

個人用的生活英文學習 PWA。開發計畫見 [PLAN.md](PLAN.md)。

## 在電腦上測試

1. 在 VS Code 打開這個資料夾，開一個終端機（Terminal → New Terminal）
2. 執行：
   ```powershell
   python -m http.server 8000
   ```
3. 用瀏覽器打開 http://localhost:8000
4. 想看手機版面：按 `F12` 打開開發者工具，再按 `Ctrl + Shift + M` 切換成手機尺寸
5. 測完在終端機按 `Ctrl + C` 停止 server

> 不能直接雙擊 `index.html` 開啟：瀏覽器在 `file://` 模式下不允許程式讀取資料檔。

## 第一次部署到 GitHub Pages

### A. 在 GitHub 建立 repo（只做一次）
1. 打開 https://github.com/new
2. Repository name 填 `everyday-english-town`
3. 選 **Public**（GitHub Pages 免費版需要公開；程式碼裡沒有任何 key）
4. **不要**勾選 Add a README、.gitignore、license（本機已經有了）
5. 按 **Create repository**

### B. 把本機程式推上去（只做一次）
在專案資料夾的終端機執行（把 `你的帳號` 換成你的 GitHub 帳號）：
```powershell
git remote add origin https://github.com/你的帳號/everyday-english-town.git
git push -u origin main
```
第一次 push 會跳出視窗要你登入 GitHub，登入後就會繼續。

### C. 開啟 GitHub Pages（只做一次）
1. 到 repo 頁面 → **Settings** → 左側 **Pages**
2. Source 選 **Deploy from a branch**
3. Branch 選 **main**、資料夾選 **/ (root)**，按 **Save**
4. 等 1–2 分鐘，到 repo 的 **Actions** 頁面看到綠色勾勾就完成了
5. 網址是：`https://你的帳號.github.io/everyday-english-town/`

## 之後每次更新

```powershell
git add .
git commit -m "說明這次改了什麼"
git push
```
等 1–2 分鐘後，手機重新打開網址，到設定頁確認版本號（`js/version.js`）是新的。
