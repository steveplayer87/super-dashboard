# Super Dashboard 專案協作守則

本文件是 Super Dashboard repository 的唯一專案守則入口。跨專案共同原則另見父目錄 `../AGENTS.md`；所有協作者開始工作前必須讀取兩者及本專案的 `AI_STATUS.md`。

> 規則整併說明：原 `.agents/rules/interaction-stability.md`、`no-emoji.md`、`release-versioning.md` 已移除。通用原則統一放在父目錄 `Projects/AGENTS.md`；本檔只保留 Super Dashboard 的技術例外與專屬操作。

## 1. 守則載入、同步與適用範圍

1. 開始工作時先確認 repository、分支與工作目錄，再 `git fetch origin` 取得最新遠端資訊；不得假設本機分支已是最新。
2. 每次開始工作都必須讀取父目錄跨專案守則（若存在）、本檔及 `AI_STATUS.md`。本專案不再使用 `.agents/rules/` 作為正式規則來源。
3. 若無法取得遠端最新守則，先回報同步失敗及目前可確認的版本；除非使用者明確授權離線繼續，否則不得進行可能受規則版本影響的修改。
4. 正式專案守則必須納入 Git 版本控制。新增／修改守則後，檢查、commit、push，並確認遠端 SHA 已包含變更。
5. 跨專案協作、品質、安全、UI 與發版原則均適用本專案；本檔內標示的特定檔名、路徑、工具及平台流程，只在相應條件成立時適用。
6. 使用者本輪明確指示優先；規則有衝突時，先揭露衝突，再依使用者指示與更具體的專案條件處理。
7. 只修改完成本次需求所必要的檔案，不順手重構、格式化或清理無關內容。

## 2. 通用工作流程與 Git 交付

1. **先盤點再修改：**確認 repository、分支、HEAD、遠端狀態、工作目錄差異、相關程式入口與文件。
2. **保護既有工作：**不得覆蓋、清理或納入 commit 的未追蹤檔案、使用者資料、建置產物或暫存資料。提交時只 stage 本次明確修改的檔案。
3. **先驗證再交付：**依變更範圍執行適當的測試、語法／靜態檢查、建置或人工驗收。檢查失敗須修正或列為未完成。
4. **Git 同步：**完成修改及必要檢查後，建立清楚描述內容的 commit，push 至目前工作分支的 `origin`，並確認遠端分支已包含該 commit。
5. **逐層標示狀態：**分別標示已修改、已測試、已建置、已安裝、已推送、已部署及已驗收，不可互相替代。
6. **進度同步：**每個有意義的工作階段結束前更新 `AI_STATUS.md`，記錄狀態、證據、commit 與下一步。

## 3. 通用工程品質與安全

1. 最小必要變更：優先採用可理解、可維護、範圍明確的修改。
2. 資料與相容性：涉及資料格式、資料庫、設定、API 或檔案結構時，評估舊資料相容性、遷移、回復及失敗處理。
3. 安全與隱私：不得將密鑰、憑證、個資或敏感資料寫入程式碼、日誌、截圖、commit 或公開文件；外部輸入須適當驗證並採最小權限。
4. 錯誤處理：對網路、權限、檔案、外部服務及非預期輸入提供可理解的錯誤處理，不得吞掉錯誤。
5. 依賴管理：新增或更新套件前，確認必要性、維護狀態、授權、版本相容性及安全影響。
6. 可及性與易用性：考慮可讀性、鍵盤／輔助操作、對比、焦點、觸控目標及不同螢幕尺寸。
7. 文件同步：修改功能、設定、操作流程或對外介面時，檢查是否需同步更新 README、使用說明、API 文件、範例與測試。
8. 外部依賴揭露：明確說明網路、CDN、權限、檔案格式、容量、平台或硬體限制。
9. 測試設計：重要邏輯至少考慮正常流程、錯誤流程、邊界值、空資料、重複操作及既有功能回歸；修正 Bug 時優先新增可重現問題的測試。
10. 效能與資源：避免不必要的網路請求、重複計算、過量記憶體占用及未釋放資源；媒體效能須檢查載入、解碼、快取與釋放的完整生命週期。
11. 可觀測性：必要時加入足以診斷問題的日誌與狀態回報，但不得記錄密鑰、個資或不必要的使用者內容。

## 4. 本專案 UI 與互動技術補充

- 修改本專案 Web UI 時，優先沿用現有局部 DOM 更新、穩定識別碼及既有元件模式，避免無條件 `innerHTML` 整批覆寫。
- 修改 iOS／Web 混合介面時，額外確認觸控、系統邊緣返回手勢及 WKWebView 生命週期。
- 通用的版面穩定、最小範圍更新、動畫及互動驗收原則，統一遵循父目錄 `Projects/AGENTS.md`。

## 5. 本專案指定圖示系統

- Web 前端使用 Lucide SVG 圖示（例如 `<svg class="icon">` 或既有 `safeSetIcon`／`icon(...)` 工具）。
- iOS 原生介面使用 SF Symbols（例如 `Image(systemName: ...)`）。
- 本專案介面維持乾淨、極簡與專業科技質感。
- 裝飾性 Emoji 的通用限制遵循父目錄 `Projects/AGENTS.md`。

## 6. 本專案 iOS 版本欄位與發版操作

每次修改完成並準備建置／部署本專案 iOS App 時，另外檢查以下指定項目：

1. 將 `www/index.html` 的 `APP_VERSION`、更新公告標題 `已更新至 vN`、更多頁「系統資訊」的 `aboutVersionLabel`，以及 `ios/App/App.xcodeproj/project.pbxproj` 的 `MARKETING_VERSION` 更新為同一個新版本號。
2. 同步遞增 `CURRENT_PROJECT_VERSION`；主 App、鍵盤與訊息延伸目標的版本設定保持一致。
3. iOS Capacitor 實際載入 `www/index.html`；修改後執行 `npx cap sync ios`，確認 `ios/App/App/public/index.html` 與 `www/index.html` 一致。根目錄 `index.html` 是另一份工作來源；若本次也維護它，必須同步版本與更新公告，不能假設 Capacitor 會自動讀取根目錄檔案。
4. 發版前搜尋整個專案的 `APP_VERSION`、`已更新至 vN`、`aboutVersionLabel`、`MARKETING_VERSION`、`CURRENT_PROJECT_VERSION`，確認沒有舊版本號或過期公告殘留；執行 `git diff --check`、JavaScript 語法檢查及 Xcode build。
5. 若本次沒有修改或發行 iOS App，以上 iOS 專屬檢查不適用；不可因此略過該平台實際需要的版本與發版檢查。

通用版本管理、更新公告與發版驗收原則，統一遵循父目錄 `Projects/AGENTS.md`。

## 7. 本專案 iPhone CLI 交付流程與歷史復盤

以下只適用於本專案 iOS App 與已驗證的 iPhone CLI 流程。

- 使用者要求 CLI 操作時，只用 Terminal 指令（`xcodebuild`、`xcrun devicectl`、`git`）；不要開 Xcode／Finder／系統監視器視窗，也不要用 UI 自動化反覆查裝置。
- 已驗證可用流程：先用目標 UDID 執行 `xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -destination 'id=<DEVICE_UDID>' -derivedDataPath /private/tmp/super-dashboard-derived build`；Build 成功後用 `xcrun devicectl device install app --device <DEVICE_UDID> <DERIVED_DATA>/Build/Products/Debug-iphoneos/App.app` 安裝。使用者指定同一輪只安裝一次時，所有修改收斂後才做一次正式安裝，安裝後不呼叫 launch。
- 裝置清單／CoreDevice 探測逾時不等於 iPhone 未連線。若清單服務逾時，不要改走 UI 或無限重試；可用已知 UDID 做一次目標 build，再以 install 結果判定。
- 插入 Swift delegate 方法前，必須用 `rg` 找出目標類別與結束大括號，並讀取方法前後完整片段；若有相似的 WKWebView delegate 方法，修改後先確認新方法仍在正確類別內，再開始 build。
- 2026-11-23 復盤：兩次 build 失敗是因 WebKit process-termination 回呼被插入錯誤類別範圍，導致編譯器找不到 `MainViewController` 的節流狀態；第三次移到正確類別後 build 成功。避免方式是先檢查類別邊界與縮排範圍。
- 2026-11-23 v32 交付復盤：版本與資產雜湊一致，不代表功能修正有效；必須驗收使用者回報的實際問題。Build、安裝與實機功能驗證是不同階段。
- 相片庫效能復盤：只減少 DOM 首批數量，沒有減少啟動時讀入 `dataUrl`／影片 Base64 原檔的記憶體，因此不能宣稱已修復記憶體根因。效能工作應沿資料載入、解碼與釋放流程檢查。
- 編輯列定位曾使用推算的 `top:12px`，沒有實機畫面證據證明已對齊；版面修正須核對實際 containing block 與正常／編輯模式座標。
- 推送後立即以 `git ls-remote origin refs/heads/<BRANCH>` 比對本機 `git rev-parse HEAD`。若 push 與緊接其後的 SHA 比對已成功，稍後單次網路查詢失敗不得誤報成 push 失敗。
