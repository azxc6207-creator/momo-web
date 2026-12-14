# 鼠家麻將欸波（網頁版）

純 HTML + CSS + JavaScript 的 PWA，部署在 GitHub Pages。舊的 Python/Streamlit 版在
[azxc6207-creator/momo](https://github.com/azxc6207-creator/momo)，**原封不動保留**。

目前只是階段 0：驗證 Google 登入與試算表讀寫、加入主畫面、離線開啟、IndexedDB、下載。
還沒有麻將功能。

## 公開與私人資料
- 這個 repository 與網站是公開的，**只放程式碼**。
- OAuth Client ID 本來就是公開資訊（沒有 Client Secret），可以放在畫面上或設定檔。
- 試算表 ID、玩家名單、牌局、Google 權杖都**不寫進程式碼**：試算表 ID 由你在畫面輸入，存在手機本機；
  權杖只放在記憶體。
- 備份檔不要提交到這裡（`.gitignore` 已擋常見檔名）。

## 部署（GitHub Pages）
1. GitHub → 這個 repository → Settings → Pages。
2. Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾 `/ (root)`，Save。
3. 約 1 分鐘後網址為 `https://azxc6207-creator.github.io/momo-web/`。

## 建立 Google OAuth 用戶端 ID（一次性）
介面文字可能和下面略有不同，以 Google 目前畫面為準。
1. 開啟 [Google Cloud Console](https://console.cloud.google.com/)，選你原本建服務帳戶的同一個專案。
2. 「API 和服務」→「程式庫」→ 確認 **Google Sheets API** 已啟用。
3. 「OAuth 同意畫面」（或 Google Auth Platform）：使用者類型選**外部**，填 App 名稱與你的 email；
   發布狀態維持**測試中**，在「測試使用者」加入**你自己的 Google 帳號**。
4. 「憑證」→ 建立憑證 → **OAuth 用戶端 ID** → 應用程式類型 **網頁應用程式**。
5. 「已授權的 JavaScript 來源」填 `https://azxc6207-creator.github.io`（不要有路徑、不要結尾斜線）。
   不需要填重新導向 URI。
6. 建立後複製「用戶端 ID」（`xxxx.apps.googleusercontent.com`），**不要**下載或使用用戶端密鑰。

## 手機實測清單（iPhone）
請用**空白的測試試算表**（不要用正式資料）。
- [ ] Safari 開網址，環境檢查顯示都「支援」
- [ ] 貼上 Client ID 與測試試算表網址，按「登入 Google」，能完成授權（會看到「未驗證」警告，個人使用可繼續）
- [ ] 「讀取測試表」「寫入一列」成功，試算表出現中文
- [ ] 分享 → 加入主畫面，從主畫面圖示開啟，環境檢查顯示「主畫面 App」
- [ ] 在主畫面 App 內再登入一次、寫入一列（重點：登入視窗在主畫面模式下是否正常）
- [ ] 「寫入計數」後完全關閉 App 再開，「讀取計數」還在
- [ ] 開飛航模式再開 App，畫面能開、計數還在
- [ ] 關掉飛航模式，等一小時後再寫入，看是否需要重新按登入
- [ ] 「下載測試檔」是否真的存進「檔案」；「分享選單」是否可用
把每一項的結果（成功、失敗、看到的錯誤文字）回報給 Claude。

## 使用與雲端同步

- 首頁 `/` 是記分畫面（牌局／紀錄／統計／設定）；`/proto.html` 是 Google 登入診斷頁。
- 資料先存在手機本機（IndexedDB），離線也能記分。
- 設定 → ☁️ 雲端存檔：填入 Client ID 與試算表網址，按「登入並同步」。登入後資料有變動約 4 秒會自動上傳；登入約 1 小時逾時，逾時後再按一次即可。
- 雲端格式與舊 Python 版相同（`mahjong_state` 分頁，另外多一列 `_meta` 記錄版本號）。「牌局紀錄」「過去牌局」「過去明細」是給人看的報表，每次上傳時重寫。
- 衝突處理：只有「本機沒改、雲端較新」才會自動拉取（拉取前自動留本機快照）。兩邊都改、第一次同步兩邊都有資料、或雲端版本倒退時，不會自動覆蓋，會跳出視窗讓你選「使用雲端／使用本機／先下載兩份備份」。
- 設定 → 🕘 自動快照：拉取雲端或還原備份前留的本機快照（最多 10 份）。
- 設定 → ℹ️ 版本與更新：「更新到最新版」會清除程式快取並重新載入（牌局資料不受影響）。

## 版本更新
改程式後修改 `js/version.js` 的版本號；Service Worker 會建立新快取，並在畫面上顯示「有新版本，點此更新」。

## 測試
```bash
npm test        # 需要 Node 22；沒有任何 npm 套件相依
```
`tests/core-parity.test.mjs` 會與舊版 Python 核心逐項比對。對照資料 `tests/fixtures/core-parity.json`
由 `python3 tests/gen_fixtures.py <舊版 momo 資料夾>` 產生，全部是合成資料（虛構名稱、隨機操作），不含個人資料。
