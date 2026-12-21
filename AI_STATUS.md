# AI_STATUS — Super Dashboard

> 最後更新：2026-12-21T14:12:00+08:00（Asia/Taipei）
> 本文件是接手時的狀態快照，不是永久不變的事實。每次開工先重新核對 Git、工作目錄及實際功能。

## 0. 最新整合版本（2026-12-21，Release v80／Build 70；v81／Build 71 本機建置通過待雲端）

- v80 主線提交：a9b887e3aaedf2834f8097bd2ce0a7f408230464；GitHub Actions run 50739751337（iOS Cloud Build and SideStore Release）已成功。
- GitHub Release：https://github.com/steveplayer87/super-dashboard/releases/tag/v80。
- Release IPA：SuperDashboard.ipa，27,202,150 bytes；ZIP 完整性通過，Bundle ID com.steveplayer87.superdashboard、Version 80、Build 70、MinimumOSVersion 15.0。
- SideStore source：https://github.com/steveplayer87/super-dashboard/releases/latest/download/sidestore-source.json；JSON 已驗證，指向 v80 IPA，裝置端由 SideStore 簽名。
- 七個遠端分支已全部快轉至同一 v80 SHA a9b887e；feat/virtual-room-home 的六筆獨有提交也已納入 main 歷史。
- v81／Build 71：納入 StartAppLauncherLiveActivityIntent iOS 17 availability 修正；本機 Xcode generic iOS build 已成功，尚待推送與 GitHub Actions 雲端 Release。
- SideStore 尚未安裝到 iPhone；iLoader 已安裝、SideStore Nightly IPA 已下載，仍需裝置端 Apple Account 登入與授權。未宣稱已完成簽名或安裝。
- M2／Air 原始專案目錄尚待同步至 v81；同步時保留照片、Wrangler 本機設定與其他非專案建置資料。

## 1. 專案目標

Super Dashboard 是個人使用的 iOS／Web 儀表板，整合首頁、資料庫、相片庫、財務、錢包、更多功能與獨立 Mini App。目標是讓常用工具與個人資料在同一個入口中運作，同時保持各模組的資料與 UI 邊界。

- Repository：`https://github.com/steveplayer87/super-dashboard.git`
- GitHub Pages：`https://steveplayer87.github.io/super-dashboard/`
- 本機專案：`/Users/youhitoshiyasu/Projects/superdashboard`
- 主要平台：iOS App／Capacitor、Web、GitHub Pages。

## 2. 狀態快照與 Git 現況

### 遠端基準（2026-12-06 即時唯讀查核）

- Repository：`https://github.com/steveplayer87/super-dashboard.git`。
- 分支：`main`。
- 本輪開始基準：`aed0cea3af57b424b62a903a3a7a60c56cef11b9`。
- 功能提交：`76ef9cd3d025deab7283e16df3dd26c40c621725`；推送後 `git ls-remote origin refs/heads/main` 與本機 HEAD 回報相同 SHA。
- 接手時以 `git rev-parse HEAD`／`git ls-remote` 查詢當下最新 SHA。
- 目前已確認一般 CLI 執行環境的網路沙箱會阻擋 DNS／路由 socket；以授權的唯讀連線檢查可解析 GitHub 並取得遠端 SHA。這是 CLI 沙箱限制，不是 Git URL 或倉庫分支設定錯誤。

### 工作目錄

- tracked 檔案在本輪修改前乾淨；本輪的程式及文件修改見本文件第 9 節。
- 存在使用者未追蹤檔案及建置資料：`build_dev/`、`build_shortcut_open/`、`build_super_shortcut/`、`ios/App/App.xcworkspace/`、`ios/App/SourcePackages/`、多個 `ios/build_*`、`ios/iCHEF-Solo-Safari/`、`safari-extension/ichef-solo/`、`參考圖/`、`輕應用/`。均須保留，不得清理或混入本次提交。
- 本輪遠端先前不可連時，僅將本機分支快轉至當時快取 `origin/main`；之後已用 `git ls-remote` 確認該 SHA 與目前遠端 `main` 相同。

## 3. 遠端已有功能與近期變更

以下項目可由遠端 commit／專案文件確認已進入程式碼；實際功能驗收仍須依使用者需求重新測試：

- 主介面已包含 Dashboard、資料庫、相片庫、財務、錢包、更多等分頁。
- Mini App／輕應用入口持續整合；2026-11-30 有現場List整合及滑動入口更新。
- 阿鵝管家已有版本切換，且首頁展示照片元件可設定。
- 相片庫、Live Photo、媒體檢視及原生功能曾多輪修改；專案既有 v32 復盤明確指出，Build／安裝成功與使用者問題真正修復是不同狀態。
- 已有 iOS CLI build／install 流程與版本管理規範，詳見本專案 `AGENTS.md`。

## 4. 阿鵝管家 2.0

**目前狀態：規劃中。** 尚無證據顯示 2.0 的新資料模型與 UI 已完成實作或驗收。

### 已確認的方向

- 產品定位：生活紀錄＋飼養管理＋成長檔案（Hybrid）。
- 改造策略：先重做首頁與主要導覽，再逐步替換功能（Partial rewrite）。
- 目標導覽：首頁、照護、日誌、圖鑑。
- 採 Local-First；先保留舊資料來源，完成遷移與回讀驗證後才考慮退役舊 key。
- 詳細規劃見 `docs/GOOSE_BUTLER_2.0_PLAN.md`。

### 使用者近期提出、需要納入規格的需求

- 換羽紀錄區分「大換羽」與「掉毛期」，不要只用單一模糊狀態。
- 日常觀察可記錄羽毛光澤／顏色，例如偏白或偏黃。
- 體重以約每月一次的頻率記錄。
- 提醒功能。
- 動作圖鑑可索引 GIF，點開詳情並播放。
- 保留 3D 柯爾鴨／阿鵝模型方向，並研究 AR 整合可行性。

以上是需求，不代表已實作。部分細節尚未寫入目前遠端計畫文件，開始開發前應先把規格補齊並核對資料模型。

### 舊功能與資料保護

既有計畫盤點列出照護紀錄（洗澡、散步、剪指甲）、照片藝廊、飼料存量、GLB 3D 模型、動作圖鑑及撫摸互動。換羽週期、體重歷史、健康觀察時間軸、完整日誌與事件式飼料帳本屬新增或重整範圍，不得誤寫成已上線。

已知舊資料來源包括：
- `super-dashboard-goose-notion`
- `super-dashboard-goose-actions`
- IndexedDB `super-dashboard-goose-media`
- 現有相片圖庫、飼料罐紀錄與 Cloudflare Worker `/api/sync-goose`

遷移前必須盤點實際 object store、key schema、localStorage keys 與 Worker payload；不得先刪除舊資料。

## 5. 重要決策與歷史脈絡

### Antigravity Brain 可讀取的專案對話

- Brain thread：`16dbe069-416c-4c79-ace2-42f841e7a295`。
- 實際路徑：`~/.gemini/antigravity/brain/16dbe069-416c-4c79-ace2-42f841e7a295/`。
- 此 thread 可讀取的相關歷史涵蓋 2026-09-29 至 2026-11-21；它不是最新狀態來源，必須與遠端 Git 及本文件交叉核對。

從該 Brain thread 整理出的重要使用者要求：
- 介面修改後不能讓按鈕失效或整頁無法操作；先前曾因 JavaScript 初始化錯誤導致所有互動失效。
- 阿鵝管家是「更多」裡的一個獨立功能，不等於「更多」分頁本身。
- 相片庫的頂部／底部導覽、Live Photo、媒體匯入、後設資料與手勢有多輪具體要求；v32 復盤提醒不能只靠版本與安裝結果宣稱修復。
- 2026-11-21 曾討論把 `tyuiindex.html`（現場List）納入資料庫頁面。當時的資料庫是 JSON／Webhook 收納器，不能直接把 HTML 當文字資料塞入；應以獨立 Mini App／應用收納方式整合。2026-11-30 遠端已有現場List整合提交，但仍應實際驗收入口與操作。

## 6. 已知風險與待釐清事項

1. **執行來源不一致：**README 指定根目錄 `index.html` 為主編輯來源，但近期 v27／v28 相關提交主要修改 `www/index.html`。兩者曾出現不同步；開始大型修改前先確認 GitHub Pages、Capacitor 與 Xcode bundle 的實際來源鏈。
2. **原始工作目錄落後且有未提交變更：**不可直接 pull 或覆蓋；先確認哪些修改要保留，再採隔離 worktree 或逐檔安全同步。
3. **相片庫驗收：**歷史上曾有 Live Photo、匯入、媒體分享、返回手勢與記憶體載入問題。每次修正需按實際使用路徑驗收，不可只看 build。
4. **阿鵝 2.0 尚在規劃：**新需求尚需補入規格，且必須先確認舊資料 schema 與媒體 Blob 可回讀。
5. **Safari 擴充功能工作未提交：**目前原始工作目錄內有 ichef-solo 相關修改，需獨立處理，不得混入儀表板文件提交。

## 7. 下一步建議順序

1. 先安全處理原始工作目錄與遠端 main 的落差，保留所有未提交修改；先重新計算落後數，不要直接 pull。
2. 確認根目錄 `index.html`、`www/index.html`、`ios/App/App/public/index.html` 的真實編輯／部署關係，補上唯一來源說明。
3. 把阿鵝 2.0 最近提出的需求補入 `docs/GOOSE_BUTLER_2.0_PLAN.md`，明確定義大換羽／掉毛期、羽色觀察、月度體重、提醒、GIF 詳情與 AR 研究範圍。
4. 從 P0-A 開始：盤點現有儲存 schema、資料來源與媒體引用，再建立新頁面容器；先不刪舊資料。
5. 每一批完成後更新本文件，逐項記錄測試、建置、安裝、推送、部署及使用者驗收狀態。

## 8. 本次文件整併的範圍

- 本次只整理 AI 守則與交接文件，不修改 App 程式碼、不建置、不安裝、不部署。
- 三份獨立規則檔已刪除；通用規則位於父目錄 `Projects/AGENTS.md`，本專案技術例外位於本專案 `AGENTS.md`。
- 本文件中的 Git 狀態是整併前查核快照；接手時必須重新執行 `git fetch`、`git status` 與 `git rev-parse`。

## 9. v39 阿鵝新版沉浸導覽修正（2026-12-06）

- 目標：填滿新版輕應用安全區底色；避免首頁舊版切換鈕遮住阿鵝插圖；圖鑑／相簿等頁切換時底部分頁列固定在同一位置。
- 狀態：已推送（Web／版本資訊已修改；Capacitor copy、JavaScript 語法、plist、diff 檢查通過；generic iOS build 成功；功能提交 `76ef9cd3d025deab7283e16df3dd26c40c621725` 已推送且遠端 SHA 相符）。尚未實機視覺驗收或安裝。
- 修改範圍：`www/mini-apps/goose-butler-v2.html`、`www/index.html`、`ios/App/App.xcodeproj/project.pbxproj`、`DOCUMENTATION.md`、本文件。
- 版本：Web／Marketing Version 39，所有 Xcode targets Build Number 33。
- Git 基準：本輪開始時本機與即時遠端 `main` 均為 `aed0cea3af57b424b62a903a3a7a60c56cef11b9`；功能提交 `76ef9cd3d025deab7283e16df3dd26c40c621725` 已推送並核對。一般 CLI 沙箱網路受限；需要 GitHub 網路時使用授權的 CLI 連線。
- 建置證據：`xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -destination generic/platform=iOS -derivedDataPath /private/tmp/super-dashboard-derived -clonedSourcePackagesDirPath /private/tmp/super-dashboard-spm build` 成功；產物版本為 Marketing Version 39、Build 33。指定 UDID 在本次 CLI session 的 destination 清單不可用，因此未完成裝置指定 build。未安裝 App。
- 交付限制：指定 UDID 未列在本次 CLI session 的 destination 清單，故只完成 generic iOS build，沒有指定裝置 build、安裝或實機驗收。未追蹤檔案未納入提交。
- 下一步：使用者在手機操作新版阿鵝管家，確認安全區底色、舊版按鈕與插圖避讓、圖鑑／相簿切換時底列固定；如有偏差，再依畫面修正。


## 10. v40 阿鵝新版「舊版」按鈕無反應（2026-12-06）

- 證據：使用者在 `file:///.../www/index.html` 內嵌頁面點擊「舊版」按鈕無反應。檢查到新版 iframe 把 `location.origin` 當 `postMessage` 目標，父頁也只接受嚴格 origin 相等；此組合沒有處理 `file:` 的 opaque `null` origin。
- 修正狀態：已修改子頁訊息發送與父頁 origin 驗證；在 `file:` 使用 wildcard 傳送，父層僅接受自家 file context 的 `null` origin，並保留 iframe `event.source` 驗證。返回手勢共用相同 helper。
- 版本：Web／Marketing Version 40、Build 34。
- 狀態：已推送（訊息路由檢查、7 個 inline JavaScript 語法檢查、`plutil -lint`、`git diff --check` 通過；Capacitor 同步與 Generic iOS build 成功；功能提交 `0e86c30` 已推送至 `origin/main` 並核對 SHA）。未在瀏覽器 UI 實際點擊、未安裝或實機驗收。
- 範圍：`www/mini-apps/goose-butler-v2.html`、`www/index.html`、`ios/App/App.xcodeproj/project.pbxproj`、`DOCUMENTATION.md`、本文件。
- 驗證證據：Node 路由 harness 確認 `file:` 時以 wildcard 送達父頁，父頁只接受指定 iframe source；未知 source 與非 file origin 不觸發切換。7 個 inline JS blocks 通過 `node --check`；`npx cap sync ios` 成功且主頁 SHA-256 一致；generic iOS build 成功，產物版本 40 (34)。
- 下一步：使用者刷新本機預覽並實際點擊「舊版」按鈕確認；若仍無反應，再收集瀏覽器 console 和 iframe 來源狀態。


## 11. 現場List Cloudflare 圖片搜尋接手（2026-12-07）

- 工作範圍：沿用既有 super-dashboard-weather Worker，不另建 Worker；前端為 www/mini-apps/live-list.html。
- Git 基準：在隔離 worktree /private/tmp/superdashboard-imgsearch-wt，基準為當時最新 origin/main：0d191ccba8efd95df414325d7910933b4d94e710。原始工作目錄 /Users/youhitoshiyasu/Projects/superdashboard 有未提交修改且比遠端落後 17 個提交；本次未覆蓋、清理或合併原始目錄內容。
- Worker API：
  - GET /api/image-search?q=...：支援圖片搜尋。可選 Brave／Serper secrets；無金鑰時以 Wikimedia Commons、Wikipedia 作主要備援，Apple iTunes 音樂專輯圖由 Worker 嘗試查詢，前端也會在結果少於 4 張時直接查詢補足。
  - GET /api/image-proxy?url=...：HTTPS 圖片代理，含 CORS、redirect target 驗證、拒絕本機／私有樣式 host、12 MiB 回應上限。
  - Worker 部署版本：ef86f76b-aff6-43a4-8cec-b4482661bb81，部署至 https://super-dashboard-weather.jispig28.workers.dev。
- Git 功能提交：fb4dbc92c7404d3df518b2633f354c2bd86a42ee（feat: add Cloudflare-backed Live List image search）；交接文件提交：c16dc3ab36eb489ec7768c3cafe33e1c764a9d7b；後續部署驗證文件已一併推送 origin/main，git ls-remote 多次回傳 SHA 與本機 HEAD 相同。
- 現場List：修正圖片與批次尋圖改呼叫 Worker；移除 Google API key／cx 設定 UI 及舊設定處理。當 Worker 結果少於 4 張時，前端以 iTunes API 補足音樂藝人專輯圖（iTunes API 已確認支援 GitHub Pages origin CORS）。
- 已驗證：Worker Radiohead 與 Fuji Rock Festival 查詢回傳 Wikimedia Commons 圖片；繁中 美秀集團 查詢可回傳相符 Commons 圖片，前端另有 iTunes 備援。圖片代理對搜尋結果中的實際 Wikimedia 圖片回傳 200 image/jpeg；對 127.0.0.1 與非 HTTPS URL 回傳 400 invalid_url。GitHub Pages origin 的 Worker CORS preflight 回傳 200。
- 語法／同步：Worker source node --check 通過；現場List 2 個 inline script node --check 通過；git diff --check 通過。已將最終 www/ 複製至 Capacitor 忽略目錄 ios/App/App/public/，並比對 index.html 與 mini-apps/live-list.html 相同。npm ci 因本機 npm EALLOWSCRIPTS 政策失敗，因此沒有宣稱執行 npx cap copy ios；使用直接資產同步，尚未執行 Xcode build 或安裝。
- 已完成 Git 提交與 origin/main 推送，遠端 SHA 已核對相符；GitHub Pages 的 www/mini-apps/live-list.html 已以 cache-busting URL 驗證 HTTP 200，確認新 IMG_API 已上線且 Google key 設定 UI 已移除。原生 iOS App 的已安裝版本不會因 GitHub push 自動更新，需之後重新 Capacitor copy／Xcode build／安裝才能把新 Mini App 資產帶入 App。Brave／Serper 未設定金鑰時，搜尋結果主要取自 Commons／Wikipedia，並以 iTunes 補足音樂藝人圖片；這不是完整 Google Images 等級的全網索引。


## 11. v41 現場List圖片搜尋與 N2 iPhone 安裝（2026-12-07）

- 本輪使用電腦：N2 `MacBook-Pro-M2.local`；原始專案工作目錄 `/Users/youhitoshiyasu/Projects/superdashboard` 有多個未追蹤資料夾／建置產物，未被修改或清理。原始 `main` 起點 `b095839bbe7831e466c4b8d23501c089dc0f85ab`，比當時遠端 `main` 落後 6 個提交；已在 `/private/tmp/super-dashboard-n2-install` 建立隔離 worktree，基於 `2b8ef73c440ab7026b60ac0b225b0b6d04f4c42c`。
- 版本：Web／Marketing Version 41；所有 Xcode targets Build Number 35。更新公告說明現場List Cloudflare 圖片搜尋免設定 Google API key／cx。
- Capacitor：`npx cap sync ios` 成功。`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 均為 `c90dc8c9ddb9c9a4f32c4aa69995395713182f303adb19d9fd5c348e3e37e80c`；`www/mini-apps/live-list.html` 與 iOS bundle SHA-256 均為 `4c674a447d4e13d2304cd20dc60aa9023a6ff26b2b2ec4098eaec5b97f374329`。
- 檢查：主頁 6 個、現場List 2 個 inline JavaScript 區塊通過 `node --check`；`plutil -lint ios/App/App.xcodeproj/project.pbxproj` 與 `git diff --check` 通過。
- 建置／安裝：指定 iPhone 17 Pro `00008150-001A6CA23420401C` 的 Xcode App scheme build 成功；首次因缺少 provisioning profiles 失敗，使用 `-allowProvisioningUpdates` 後成功。v41／Build 35 已安裝，`xcrun devicectl device info apps` 確認裝置已安裝版本 41、Build 35。依規則未自動啟動 App。
- 尚未驗收：使用者尚未在手機實際開啟 App 測試現場List圖片搜尋、圖片代理下載與其他操作；Build／安裝成功不等於功能驗收。
- 下一步：使用者手動開啟手機上的超級儀錶板，進入「更多 > 現場List」，實測修正圖片與批次尋找圖片；若結果正常再標記實機驗收完成。


## 12. v42 鍵盤快速項目雙向同步（2026-12-07）

- 工作區：N2 `MacBook-Pro-M2.local`，隔離 worktree `/private/tmp/super-dashboard-n2-install`，分支 `install/n2-iphone-test`；遠端起點與當時 `origin/main` 為 `27f4abe6781883b8117a61630c5102ab4c1e817f`。原始工作目錄 `/Users/youhitoshiyasu/Projects/superdashboard` 未修改。
- 根因：主 App `saveData()` 已透過 `syncKeyboardQuickCopy()` 將 `state.copyItems` 單向同步至 App Group；鍵盤長按刪除只更新鍵盤端 JSON／UserDefaults，沒有回傳主 App，因此主 App 清單仍保留已刪除項目。
- 修正：鍵盤刪除後寫入 App Group `keyboardQuickCopyPendingChanges`（含 eventID、action、id）；主 App `sceneDidBecomeActive` 呼叫 `drainKeyboardQuickCopyChanges()`，將事件送入 Web `applyKeyboardQuickCopyChanges()`，依 ID 修改主 App `state.copyItems` 並寫入 localStorage。主 App 確認持久化成功後才清除已處理事件；頁面未就緒或儲存失敗時保留事件並有限次重試。
- 資料安全：不以鍵盤舊快照覆蓋主 App 清單；只套用刪除事件。重複刪除事件不會重複影響其他項目。主 App 原有新增／編輯／刪除推送至鍵盤的流程保留。
- 版本：Web／Marketing Version 42；所有 Xcode targets Build Number 36。Capacitor `npx cap sync ios` 成功，`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 均為 `301ebc8bed4930899df337e9c703424da0245f70e232c805b257a1444e1c865d`。
- 驗證：JS harness 通過刪除指定 ID、重複事件冪等、未知 ID 與持久化確認；主頁 6 個 inline JavaScript blocks 通過 `node --check`；`plutil -lint` 與 `git diff --check` 通過。Xcode 指定 iPhone 17 Pro build 成功（既有 deprecated／unused warnings，無編譯錯誤）。
- 安裝：v42／Build 36 已安裝至 iPhone 17 Pro `00008150-001A6CA23420401C`；`devicectl` 確認版本 42／Build 36。App 與內嵌 Keyboard extension 的簽署 entitlements 均包含 `group.com.steveplayer87.superdashboard`。未自動啟動 App。
- 尚未驗收：需使用者在手機鍵盤長按刪除一個快速項目，切回主 App 確認相同項目消失；再由主 App 新增一筆，確認鍵盤可看到新項目。
- Git：本輪修改範圍為 `www/index.html`、`ios/App/App/SceneDelegate.swift`、`ios/App/SuperDashboardKeyboard/KeyboardViewController.swift`、`ios/App/App.xcodeproj/project.pbxproj`、`DOCUMENTATION.md`、本文件；尚待 commit／push。
- 下一步：使用者手動開啟 App 並完成鍵盤刪除→主 App 回寫、主 App 新增→鍵盤讀取的雙向實機驗收。


## 13. v43 修正主 App 推送快速項目至鍵盤（2026-12-07）

- 工作區：N2 MacBook-Pro-M2.local，隔離 worktree /private/tmp/super-dashboard-n2-install；分支 install/n2-iphone-test，開始時 HEAD／origin/main 均為 c4e49d8。原始工作目錄 /Users/youhitoshiyasu/Projects/superdashboard 未修改。
- 問題：使用者回報主 App 後續新增快速項目沒有出現在鍵盤。檢查發現主 App 原本會同步至 App Group 的 keyboardQuickCopyItems Data 與 keyboardQuick_copy.json，但鍵盤 reloadSharedData() 優先讀 JSON 檔；若檔案未同步成功／舊檔存在，便會讀到舊清單，即使 UserDefaults 已更新。
- 修改：
  1. KeyboardViewController.reloadSharedData() 改為優先讀 App Group UserDefaults Data，舊 JSON 檔只作 fallback。
  2. 原生 sync-keyboard-quick-copy handler 加入 payload／App Group／JSON 編碼檢查、診斷筆數／時間與 legacy mirror 寫入錯誤日誌。
  3. 主 App MainViewController.viewDidAppear 於回到前景時主動以目前 Web state 再推送完整快速項目清單。
  4. 鍵盤 viewDidAppear 再讀取共享清單；快速項目不再因與剪貼簿歷史重複而被隱藏。
  5. 保留 v42 鍵盤刪除回主 App 的 pending event 雙向同步。
- 版本：Web／Marketing Version 43，Xcode targets Build Number 37。
- 驗證：Capacitor sync 成功；www/index.html 與 ios/App/App/public/index.html SHA-256 均為 42cd00599c67753ee02199de4516526516b8e9aec1456f15e9ed3819e055d70d；主頁 6 個 inline JS blocks 通過 node --check；SceneDelegate.swift 與 KeyboardViewController.swift 通過 swiftc -frontend -parse；plutil -lint 與 git diff --check 通過。
- 建置／安裝：指定 iPhone 17 Pro 00008150-001A6CA23420401C 的 Xcode App scheme build 成功；App 內含 com.steveplayer87.superdashboard.keyboard。v43／Build 37 已安裝，devicectl device info apps 確認版本 43／Build 37。
- 尚未驗收：未能在自動化流程中操作手機 UI；需要使用者主 App 新增一筆快速項目後開啟鍵盤確認可見，並測試鍵盤刪除回主 App 的反向同步。
- Git：本輪修改 www/index.html、ios/App/App/SceneDelegate.swift、ios/App/SuperDashboardKeyboard/KeyboardViewController.swift、ios/App/App.xcodeproj/project.pbxproj、DOCUMENTATION.md、本文件；待 commit／push。
- 下一步：使用者手動打開手機 v43，從主 App 新增快速項目，再切到鍵盤驗證；若仍未出現，查看共享 App Group 診斷鍵 keyboardQuickCopyDiagnostic／keyboardQuickCopyCount 的實際值，追查 message handler 送達狀態。

## 14. v44 台灣道路標誌圖片壓縮與同步（2026-12-08）

- 工作基準：已 `git fetch --all --prune`；遠端 `origin/main` 最新基準為 `f1278442005d2a4baf33c4e57082536d8e18067a`，包含 334 張台灣道路標誌 PNG。隔離 worktree `/private/tmp/superdashboard-traffic-signs-wt` 起始 HEAD 與 `origin/main` 相同；原始工作目錄 `~/Projects/superdashboard` 的未提交修改及落後狀態完整保留，未 pull、覆蓋或清理。
- 圖片調整：334 張 PNG 全部轉為 256 色索引 PNG，維持各張原始像素尺寸。檔案總和由 3,044,919 bytes 降至 1,218,691 bytes，減少 59.98%。全部 PNG 可正常解碼，尺寸逐張與 Git 原始版本相符；Alpha 通道有輕微量化誤差（RMSE 約 1.006/255，最大差 31），需在 iPhone 鍵盤實際檢查邊緣與透明背景觀感。
- 版本：Web／Marketing Version 44；所有 Xcode targets Build Number 38。沿用既有更新公告，新增 v44 圖片容量調整說明。
- 已驗證：334 張圖片數量、解碼及尺寸一致；`plutil -lint ios/App/App.xcodeproj/project.pbxproj` 與 `git diff --check` 通過。Xcode build／安裝未執行：目前連線的 xunans Mac 僅有 Command Line Tools，沒有完整 Xcode（`xcode-select -p` 指向 `/Library/Developer/CommandLineTools`）；具 Xcode 的 N2 `MacBook-Pro-M2.local` 當時離線。
- Git：本次修改限於 334 張 TrafficSigns PNG、`www/index.html`、`ios/App/App.xcodeproj/project.pbxproj`、本文件。當前隔離分支 `release/v44-traffic-signs`，基於 `f127844`；提交 `9111526d0ddb5eddf5dfc3fb5006f0b90a3da5a9` 已推送至 `origin/main`，並以 `git ls-remote` 核對遠端 SHA 相同。原始工作目錄未提交內容完整保留。
- 下一步：N2 MacBook-Pro-M2.local 上線後，在該機取得 `origin/main` 最新提交，執行指定 iPhone 17 Pro `00008150-001A6CA23420401C` build 與安裝，再由使用者檢查鍵盤標誌顯示品質。

## 11. v44 台灣道路標誌圖片壓縮與 iPhone 安裝（2026-12-08）

- 遠端程式來源：`main`，安裝建置所依據的程式碼 SHA 為 `0adb8197b4c4013694a7b97ddf107935c49ec8be`（v44 交通標誌鍵盤與 334 張壓縮 PNG）。
- M2 同步：原本本機 `main` 落後遠端 9 個提交；確認遠端變更路徑與 17 組未追蹤檔案沒有路徑衝突後，以 `git merge --ff-only origin/main` 快轉成功。未追蹤建置資料、Safari 擴充工作及其他資料均保留，沒有進行清理或混入提交。
- 建置環境：MacBook-Pro-M2，macOS 26.7.3、Xcode 27.2。隔離工作區 `/private/tmp/superdashboard-v44-install`，執行 `npm ci`、`npx cap sync ios`，再以 `xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS' -derivedDataPath /private/tmp/super-dashboard-v44-generic build` 建置成功（exit 0）。
- 產物驗證：Bundle ID `com.steveplayer87.superdashboard`；Marketing Version `44`；Build `38`；`codesign --verify --deep --strict` 通過。建置使用 Apple Development 簽署與自動佈建設定。
- 實機安裝：`xcrun devicectl device install app --device 00008150-001A6CA23420401C .../App.app` 成功，目標為已配對 iPhone 17 Pro「阿鵝五號」。本輪依既有 CLI 流程只安裝、不自動啟動 App；尚未完成使用者介面與鍵盤功能實機驗收。
- 依賴安裝：`npm ci` 完成；npm audit 回報 7 項既有相依套件弱點（5 moderate、1 high、1 critical），本輪未執行自動修補，以免擴大變更範圍。
- 下一步：使用者在 iPhone 開啟 Super Dashboard v44，確認主畫面及道路標誌鍵盤圖片透明邊緣、清晰度與操作正常；如鍵盤未出現，再到「設定 → 一般 → 鍵盤 → 鍵盤」確認已加入「超級儀表板」。


## 15. 2026-12-08 遠端 main 差異整合

- 即時 fetch origin 後，原始本機 main 相對 origin/main 為 ahead 1／behind 31；遠端基準 7286be1。遠端 31 筆提交涵蓋共用／專案守則整併、現場List 圖片搜尋、鍵盤快速項目雙向同步、v41–v44 發版及台灣道路標誌圖片壓縮等。
- 本機唯一獨有提交 2bf1874 Add recent task history log，只新增 AI_RECENT.md（8 行）。
- 原始工作目錄仍有多筆 tracked 修改／刪除及未追蹤 Safari 擴充功能、Cloudflare Wrangler cache 等資料；未對原始工作目錄執行 pull、reset、checkout 或清理。
- 已在隔離 worktree /private/tmp/superdashboard-sync-20261208 以 origin/main 為基準，將本機獨有提交 cherry-pick 為 26c1ea0；原始工作目錄內容未搬動。
- 本輪另更新本文件與 AI_RECENT.md，只記錄 Git 同步事實；未修改 App 程式碼，未執行 iOS build／安裝／功能驗收。
- 推送狀態以本輪最後 git push 結果及 git ls-remote origin refs/heads/main 核對為準。
- 原始工作目錄仍保留在舊 main checkout，因有未提交變更而未直接快轉；後續需在不覆蓋這些變更的前提下再同步其工作目錄。


## 16. v45 修正鍵盤交通標誌資源未打包（2026-12-09）

- 最後更新：2026-12-09T13:20:00+08:00（Asia/Taipei）
- 裝置與工作區：N2 `MacBook-Pro-M2.local`，隔離 worktree `/private/tmp/superdashboard-v45-fix`（分支 `fix/keyboard-traffic-signs-resources`，基於 `origin/main` `b28127a`）；原工作目錄未追蹤檔案均保留未更動。
- 根因：`ios/App/App.xcodeproj/project.pbxproj` 中 `SuperDashboardKeyboard` target 僅有 `Sources` 與 `Frameworks` 兩個 build phases，缺少 `PBXResourcesBuildPhase`（`Resources`），導致雖然 `TrafficSigns/` 在 Synchronized Root Group 內，Xcode 建置時仍不會把 `traffic_signs.json` 與 334 張 PNG 複製進 `SuperDashboardKeyboard.appex`。
- 修正：為 `SuperDashboardKeyboard` 補上 `PBXResourcesBuildPhase`（`F1EE135158F749F9BAF881B8`）；同步將 Web／Marketing Version 升至 `v45`、所有 Xcode targets `CURRENT_PROJECT_VERSION` 升至 `39`，並執行 `npx cap sync ios`（`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 均為 `54ea95286ac0b08a767edf39f169b498243b6173fb79d84d6ed3747151567093`）。
- 驗證與建置：`plutil -lint`、`git diff --check` 通過；指定 iPhone 17 Pro `00008150-001A6CA23420401C` 執行 `xcodebuild` 成功，`codesign --verify --deep --strict` 通過；實際檢查產物 `App.app/PlugIns/SuperDashboardKeyboard.appex` 已包含 `traffic_signs.json` 與全部 334 張 `tw_sign_*.png`。
- 安裝與驗收：已透過 `xcrun devicectl device install app` 安裝 v45／Build 39 至 iPhone 17 Pro「阿鵝五號」（未自動啟動 App）；尚待使用者於手機鍵盤切換至交通標誌分頁實機驗收。


## 17. v46 鍵盤向量公路編號編輯器與字體嵌入（2026-12-09）

- 最後更新：2026-12-09T13:35:00+08:00（Asia/Taipei）
- 裝置與工作區：N2 `MacBook-Pro-M2.local`，隔離 worktree `/private/tmp/superdashboard-v46-shields`（分支 `feat/keyboard-vector-route-shields`，基於 `origin/main` `82f8fa5`）；原工作目錄未追蹤檔案均保留未更動。
- 新增功能：
  - 新增 `ios/App/SuperDashboardKeyboard/RouteShieldBuilder.swift`，以官方《道路交通標誌標線號誌設置規則》對應之 Wikimedia Commons 向量路徑（國道梅花形 `G1`、省道藍盾 `G2`、快速公路紅盾藍邊 `G2.1`、市縣道方形 `G3`）即時繪製 512x512 透明底 PNG。
  - 內嵌台灣公路路牌對應之正統美規公路字體 Roadgeek 2014 FHWA Series D（`ios/App/SuperDashboardKeyboard/TrafficSigns/RG2014D.ttf`），透過 `CTFontManagerRegisterFontsForURL` 動態載入，並搭配 `PingFangTC-Semibold` 繪製甲乙丙丁支線字。
  - 更新 `ios/App/SuperDashboardKeyboard/TrafficSignsPanelView.swift`，新增第六個「路牌」分類頁籤，提供國道／省道／快道／市縣切換、0–9 數字鍵盤、甲乙丙丁支線切換、退格／長按清除、即時預覽圖點擊複製與長按放大預覽。
  - 順手清理 `traffic_signs.json` 中殘留的 `-{准}-` 維基語法標記。
- 版本與同步：升版至 `v46`／Build `40`（`www/index.html`、`ios/App/App.xcodeproj/project.pbxproj` 全部 14 組設定），並執行 `npx cap sync ios`（`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 均為 `5fa8d11f6e246a3fc898373f57bf56f83a723b278b386b7d0d8c8564f2bba451`）。
- 驗證與建置：`plutil -lint` 通過；指定 iPhone 17 Pro `00008150-001A6CA23420401C` 執行 `xcodebuild` 成功，`codesign --verify --deep --strict` 通過；實查 `App.app/PlugIns/SuperDashboardKeyboard.appex` 已包含 `RG2014D.ttf`、`traffic_signs.json` 與全部 334 張 `tw_sign_*.png`。
- 安裝與驗收：已透過 `xcrun devicectl device install app` 安裝 v46／Build 40 至 iPhone 17 Pro「阿鵝五號」（未自動啟動 App）；尚待使用者於手機鍵盤切換至交通標誌「路牌」分頁實機驗收。

## 18. v52 / Build 46｜相片庫記憶體優化與 Dynamic Island App Launcher（2026-12-09）

### 已完成
- N2（MacBook-Pro-M2）已確認與 origin/main 同步後開始本次修改；版本升至 v52 / Build 46。
- PhotoVault IndexedDB 升級 v2：新增 photo_media object store，舊版原圖／影片逐筆遷移；photos 主表只保留縮圖與後設資料。
- 相片列表改為 cursor 逐筆讀取；缺少縮圖時逐筆產生 480px JPEG 縮圖；原圖／影片只在開啟單一項目時載入，關閉或切換後釋放。
- 移除完整 Base64 原圖的 localStorage 重複快取；批次分享改為逐筆載入，避免一次將所有原始媒體放入記憶體。
- 修正 Live Photo 匯入器的 liveMovieDataURL 未定義問題，匯出完成後讀取影片資料再交給 WebView。
- Dynamic Island 新增 10 格 App Launcher（兩排五欄），圖示由 參考圖/IMG_5199.PNG 擷取並重新校正；左上角使用系統時間每秒更新至秒，右上角暫放火箭圖示。
- App Launcher 多數外部 App 入口使用 Universal Links，照片使用系統 scheme；阿鵝管家改用 LiveActivityIntent + App Group 路由，避免自訂 URL scheme 確認視窗。
- 新增 StartAppLauncherLiveActivityIntent（LiveActivityIntent）與 Shortcuts 動作「App 快速啟動器」，可供個人自動化呼叫重啟 Live Activity。

### 驗證
- Capacitor iOS 資源已同步，www/index.html 與 ios/App/App/public/index.html 一致。
- iPhone 17 Pro / iOS 26 Simulator：以 40 筆、每筆約 512 KB 的測試媒體驗證 v1→v2 遷移；列表狀態為 40 筆、40 張縮圖、inlineOriginals = 0。
- 完成 10 次檢視器開啟／關閉循環，無崩潰；測試後 App RSS 約 230 MB（包含 WebView 基礎常駐記憶體）。
- 以 5×2 版面預覽檢查十個圖示與標籤，均未裁切；Dynamic Island 展開畫面仍需實機確認，Simulator 未能呈現完整 Dynamic Island 硬體介面。
- Xcode Simulator build 成功；App Shortcut metadata 已包含 StartAppLauncherLiveActivityIntent。ActivityKit 成功建立約 963 bytes 的 Live Activity payload，但 Simulator 只回報 lockscreen target，未提供 systemAperture 展示。

### 待實機確認
- 綠色盾牌圖示暫標為 Defender，但啟動 URL scheme 尚未確認，該格先保持停用。
- 個人自動化需在 iPhone「捷徑」App 手動建立；三次／日相隔 8 小時沒有緩衝，若要降低 Live Activity 中斷機率，四次／日較穩妥。
- 真正 Dynamic Island 展開、各 App Universal Link 是否在該手機直接交給已安裝 App，以及自動化背景重啟，需在實機驗收。


## v54 / Build 48｜超級標板 GPT 助理 MVP（2026-12-13）

- 工作區：隔離 worktree `/private/tmp/super-dashboard-assistant-mvp`，分支 `feat/super-board-assistant-mvp`，基於 `origin/main` `9a1d07f`。原始 `/Users/steveplayer87/Projects/super-dashboard` 的未提交修改及未追蹤資料完整保留，未被覆蓋或納入本次提交。
- UI：首頁 Dashboard 預設顯示「超級標板」GPT 助理；新增聊天、語音輸入入口、預設指令、長期記憶、資料庫管理、對話紀錄；原有虛擬房間與快捷項目／捷徑改為次級入口。資料庫分頁改為載入 Cloudflare Worker 提供的後端 HTML。
- 後端：沿用 `super-dashboard-weather` Worker，新增 D1 binding `DB`；建立 D1 `super-dashboard-assistant`（APAC，ID `f64ac59a-876d-412a-9c62-901ec93a000b`）並成功套用 `0001_superboard_assistant.sql`。Schema 包含 assistant_settings、conversations、messages、memories、assistant_items（reminder／idea）、database_page。
- API：新增 Responses API chat、內建 web search、create_reminder／capture_idea／save_long_term_memory function tools、server-side instructions、memory/history/data endpoints，以及 Realtime transcription client-secret endpoint。瀏覽器透過 WebRTC 直接傳送語音至 OpenAI；永久 API key 留在 Worker Secret。
- Worker 部署：已部署至 `https://super-dashboard-weather.jispig28.workers.dev`；最新部署版本 ID `11e66c67-d3f3-4ef0-a84c-0bbb46998d26`。D1 migration 成功。`GET /api/database/page` 回 200 HTML；未授權的 `/api/assistant/settings` 回 401；既有 `/api/weather` 回 200。
- 版本：Web／Marketing Version 54；所有 Xcode targets Build Number 48。`npx cap sync ios` 成功，`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 一致（最後同步雜湊 `63a52e184484b2200992d7b9d72fadd8bf0f2003889aebe03d9cabb0f4055553`）。
- 驗證：Worker ES module syntax、7 個 inline JavaScript blocks、`plutil -lint`、`git diff --check` 通過。Xcode 指定 iPhone 17 Pro build 成功，v54／Build 48 簽署產物通過 codesign verify；存在專案既有 Swift／資產警告。實機安裝成功：`devicectl` 回報 App installed，bundle ID `com.steveplayer87.superdashboard`，安裝於 iPhone 17 Pro（阿鵝五號）。未啟動 App，尚未做實機畫面驗收。
- 安全／待完成：Cloudflare 已部署但尚未確認 `OPENAI_API_KEY` 與 `DASHBOARD_ACCESS_TOKEN` secrets 已設定；使用者需在安全 Terminal 提示輸入 OpenAI Platform 建立的 API key，並把終端機產生的 Dashboard access token 輸入 App 的「超級標板 → 資料庫」設定。未設定前聊天／語音 API 會拒絕或回報未設定。
- 功能限制：提醒目前可寫入 D1 並回報建立結果，尚未整合排程觸發與 iOS 推播／本機通知。語音辨識使用 `gpt-live-transcribe`；尚待 API key 設定後實際測試即時字幕與麥克風權限。
- 下一步：完成兩個 Wrangler secrets；確認 iPhone 17 Pro v54／Build 48 安裝狀態；再測試聊天、網路搜尋、建立想法、建立提醒、記憶 CRUD、歷史讀取、資料庫網頁更新及即時語音。

## 2026-12-14 語音輸入修正
- 修正 WebRTC 語音停止流程：停止錄音時先送出 `input_audio_buffer.commit`，等待最終 transcription completed 事件，不再直接關閉連線造成尾段文字遺失。
- 即時 transcript 改為累積 delta，完成後寫入聊天輸入框並觸發 input event。
- 加入錄音中紅色呼吸動畫與整理尾段語音時的處理狀態動畫。
- 語音完成後保留文字供使用者編輯，再由既有聊天送出流程傳送。
- 已通過前端 JavaScript `node --check`、`npx cap sync ios`、iOS generic Debug build。
- 尚需在實機驗證：連續重複詞尾段辨識、停止後最終文字事件，以及送出聊天。

## 2026-12-14 v55 / Build 49｜穩定版面回復與原生語音

- 分支：`feat/super-board-assistant-mvp`；本輪沿用隔離 worktree，未碰觸原始工作目錄。
- 排版根因：助理首頁包裝層多出一個 `</div>`，提前關閉 `.content`，使資料庫、相片庫、財務、錢包與更多分頁脫離原本版面容器。已移除多餘閉合標籤；HTML 結構檢查確認六個頁面都重新位於 `.content` 內。
- 原生語音：新增 `SuperShortcutOption.iosSpeechRecognition`（顯示名稱「iOS 語音辨識」）；捷徑開啟 `superdashboard://ios-speech` 後回到助理首頁並自動啟動 Apple Speech Framework `SFSpeechRecognizer`（`zh-TW`），結果即時寫入聊天輸入框。支援按麥克風停止；新增 Speech Recognition 權限說明。此路徑不呼叫 OpenAI Realtime API。
- 3D 房間：新增固定返回主畫面的按鈕；進入房間時明確切換至 room 狀態，返回時恢復 Dashboard 助理頁。
- Markdown：助理訊息與歷史訊息支援標題、粗體、斜體、刪除線、行內程式碼、程式碼區塊、清單、引用、分隔線與 HTTP(S) 連結；先跳脫 HTML，避免把模型回覆當任意 HTML 執行。
- 相片庫核對：目前頁面 UI 仍是 Web PhotoVault；Swift 原生端負責 PHPicker、Photos 資產列舉、原始媒體讀取／刪除、App Group 檔案與原生相機橋接。此分支沒有獨立 SwiftUI 相片庫整頁；本輪保留既有原生橋接與 Web UI，不宣稱已完成整頁原生化。
- 版本：Web／Marketing Version 55；所有 Xcode targets Build 49。`npx cap sync ios` 完成，`www/index.html` 與 Capacitor 載入副本 SHA-256 一致。
- 驗證：7 個 inline JavaScript 區塊 `node --check` 通過；Markdown 渲染／HTML 跳脫測試通過；Info.plist／pbxproj `plutil -lint` 通過；`git diff --check` 通過；六個頁面 DOM 容器歸屬檢查通過。
- 建置／安裝：指定 iPhone 17 Pro「阿鵝五號」Xcode build 成功；v55／Build 49 已安裝，`devicectl device info apps` 確認版本 55／Build 49。尚未在實機完成原生語音收音、捷徑觸發、房間返回及各分頁視覺驗收。
- 下一步：使用者於 iPhone 的「捷徑 → 超級快捷鍵」選擇「iOS 語音辨識」測試權限與聽寫；再檢查返回房間與其他分頁排版。相片庫若要求整頁 SwiftUI 原生化，需另立明確遷移工作，不能把現有原生相片橋接誤稱為整頁 Swift UI。


## 2026-12-14 v59 / Build 51｜主頁、背景語音與 3D 房間導覽

- 版本：Web／Marketing Version 59；所有 Xcode targets Build Number 51。
- 首頁移除「超級標板」大標題，底部 Dashboard 分頁改名「主頁」；頂部品牌標示同步使用「主頁」。
- 3D 房間返回入口移入房間左上角「我的房間箱庭」資訊卡片，透過 iframe postMessage 返回主頁；移除原本覆蓋在 3D 畫面上的獨立返回按鈕。
- 原生 Apple Speech 使用 `zh-TW`，加入台灣繁體詞彙提示；首頁麥克風改呼叫原生語音辨識 Deep Link。Info.plist 啟用 `UIBackgroundModes=audio`，語音辨識期間維持背景音訊工作階段，並保存辨識文字供回到前景後回填。
- iOS 背景收音受系統語音辨識時長／中斷限制；目前完成背景音訊模式與原生辨識接線，仍需實機鎖定螢幕／切換 App 測試，不宣稱可無限時常駐。
- `npx cap sync ios` 成功；Web 資產已同步至 iOS bundle。`node --check`（助理與房間整合腳本）、Swift parser、`plutil -lint`、`git diff --check` 通過。
- 目前分支清理盤點：`feat/super-board-assistant-mvp`、`feat/keyboard-traffic-signs`、`experiment/share-confirm-flow` 均已包含於 `origin/main`；`feat/virtual-room-home` 尚有 5 筆獨有提交，含 v77 房間資產／程式，暫時保留避免誤刪尚未整合的房間內容。
- 建置／安裝：指定 iPhone 17 Pro build 成功，v59／Build 51 已安裝；`devicectl` 確認版本 59／Build 51，簽章驗證通過。背景語音需使用者實機切換 App／鎖定螢幕驗收。


## 2026-12-14 v60｜全分頁膠囊操作鈕尺寸恢復

- 依 Git 歷史將所有分頁共用的「編輯」、「新增卡片」、「取消」與「完成」膠囊按鈕由 104×40 恢復為 84×40 CSS px；錢包三點按鈕維持 52×36。
- 遠端最新版本基底：`origin/main` 的 v59；原始工作目錄有未提交修改及未追蹤建置資料，本次透過隔離工作樹完成，未碰觸那些檔案。
- 驗證：7 個 inline JavaScript 區塊 `node --check` 通過；共用操作鈕尺寸檢查確認為 84×40；`git diff --check` 通過。未做瀏覽器或手機畫面驗收。
- Git：UI 修正提交 `0b43daf03a143c8fa898dbe10880a1e28f65d6c5` 已推送；遠端 `main` SHA 與本機一致。文件狀態補記後仍需再推一次。
- 尚待手機／瀏覽器驗收視覺、文字完整性與編輯列版面穩定；本輪未建置或安裝 iOS App。

## 2026-12-14 v61｜全分頁膠囊操作鈕高度與對齊

- 根據使用者指出的三點膠囊參考，按鈕高統一 36px，文字按鈕寬度按內容伸縮；取消／完成列高度 36px、寬 112px，頂端偏移 2px，與標頭列垂直置中。
- 本輪 7 個 inline JavaScript 區塊 `node --check`、尺寸規則檢查及 `git diff --check` 通過；無瀏覽器／手機畫面驗收，未建置或安裝 iOS。
- Git 與 Pages 發佈狀態：待提交、推送及確認。

## 2026-12-14 v62 / Build 52｜原生獨立相片庫重建

- 基底：`origin/main` 最新主線，隔離工作樹 `/private/tmp/sd-photo-vault-20261214`，分支 `fix/photo-vault-native-rebuild-20261214`；原始工作目錄未修改。
- 架構：新增 SwiftUI 原生 PhotoVault 畫面，以 `UIHostingController` 疊加於 WKWebView 的 `#page-photos` 內容範圍；Web 頂部品牌列與底部 Tab Bar 保留原位，離開相片庫分頁時卸載原生畫面。
- 資料：原生畫面只接收 `SuperPhotoVaultDB` 中使用者匯入的獨立相片庫項目，不列舉或展示 iPhone 系統相簿。空資料庫不再塞入示範照片，顯示獨立空狀態。
- 轉場：網格縮圖與全螢幕照片共用 SwiftUI `matchedGeometryEffect`，開啟／關閉採幾何尺寸與位置轉場；下滑關閉並返回來源縮圖，不設左上叉叉、不加 opacity 淡入淡出。全螢幕支援單純手勢縮放及左右切換，左右切換不再使用舊 WebView 延遲位移／透明度動畫。
- 匯入與 Live Photo：原生匯入完成後由 IndexedDB 更新回推原生網格，不需重新整理；Live Photo 資源查找擴充 `.photo`／`.fullSizePhoto`／`.alternatePhoto` 與 `.pairedVideo`／`.fullSizePairedVideo`，配對影片缺失時仍保留靜態照片，不整筆丟棄。原生檢視器使用 `PHLivePhotoView` 載入配對照片與 MOV。
- 相機：原生畫面保留匯入與相機入口，沿用既有 AVFoundation 原生相機，不改成 HTML capture input。
- 版本：Web／Marketing Version 62；所有 Xcode targets Build 52。`npx cap sync ios` 成功，`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 一致。
- 驗證：8 個 inline JavaScript 區塊 `node --check` 通過；Swift parser、`plutil -lint`、`git diff --check` 通過。iPhone 17 Pro Xcode build 成功；iOS Simulator build 成功。Simulator 以 DEBUG 啟動參數直接進入相片庫，螢幕擷取確認原生相片庫覆蓋內容區、底部 Web Tab Bar 保留；空庫狀態正常顯示。
- 實機狀態：v62／Build 52 已安裝到 iPhone 17 Pro，`devicectl` 確認版本 62／Build 52，codesign 驗證通過；但 iOS SpringBoard 阻止啟動，回報 Developer App 尚未明確信任（Security／profile trust）。需在 iPhone「設定 → 一般 → VPN 與裝置管理」信任對應 Apple Development 開發者後，才能完成真機點擊、縮放轉場、匯入即時更新、Live Photo 播放與相機實測。不可宣稱這些互動已在實機驗收。
- Git：待提交與推送；本輪未碰觸原始工作目錄的任何未提交檔案。


## 2026-12-14 v63 / Build 53｜原生相片庫版面與瀏覽器修正

- 工作區：隔離 worktree `/private/tmp/sd-photo-vault-20261214`，分支 `fix/photo-vault-native-rebuild-20261214`；遠端基底 `f362688`。原始工作目錄未修改。
- 版面：原生網格固定四欄、每格固定正方形尺寸與 1px 間距；進入原生模式時隱藏 Web PhotoVault 子內容，避免原生與舊網頁相片庫重疊。Web 頂部品牌列與底部 Tab Bar 保留。
- 圖層：新增原生浮動球覆蓋按鈕，位置由 Web DOM 座標轉換並可拖曳；點擊轉送原本網頁浮動球事件。切換原生畫面與相機返回時重新同步浮動球及相片庫 frame。
- 瀏覽：全螢幕照片使用原圖比例，兩側以同張照片柔化背景填滿；左右切換改用原生 page-style TabView，支援手指連續拖曳並載入相鄰頁；下滑直接回來源縮圖，移除舊的多餘下移回彈。原況照片在 PHLivePhoto 載入後延遲 0.55 秒播放，避免與展開轉場同時啟動。
- 資訊：日期格式改為 `yyyy年M月d日 星期X`；上滑顯示資訊面板、下滑收起／關閉，不提供獨立資訊 i 按鈕。面板顯示座標反查地標、照片尺寸、檔案大小、媒體類型與可讀取的 EXIF 相機廠牌／型號／鏡頭。
- 篩選與排序：原生篩選包含全部、原況、影片、收藏；新增拍攝時間新舊、檔名及檔案大小排序選單。
- 版本：Web／Marketing Version 63；所有 Xcode targets Build Number 53。`npx cap sync ios` 完成，`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 相同（`d1d3f893d963dea3fd3f556eb4b08f55d899c19687fcd1f955c95003b4ea7973`）。
- 驗證：8 個 inline JavaScript 區塊 `node --check` 通過；Swift parser、`plutil -lint`、`git diff --check` 通過。Simulator build 成功，安裝版本 63／Build 53；以 `--photo-vault-native --photo-stress` 進入相片庫並截圖，畫面可見四欄方格、原生排序／篩選列與原生浮動球。測試資料的縮圖來源沒有形成真實照片素材，截圖仍出現佔位圖示，且畫面有系統「要在超級儀表板中打開嗎？」提示，因此不視為完整視覺驗收。
- 互動驗收限制：目前 Xcode 專案沒有 XCTest UI Testing target；本機 Simulator runtime 可用 `simctl` 安裝、啟動與截圖，但此遠端環境未提供可操作 Simulator 視窗的 GUI／UI 自動化工具。左右滑動、下滑回縮、上滑資訊、Live Photo 實際播放、相機與相機返回尚未完成互動驗收。iPhone 17 Pro 已完成 v63／Build 53 指定裝置建置、codesign verify 與 `devicectl` 安裝；啟動時回報裝置目前鎖定（Locked），需先解鎖 iPhone 才能做實機畫面驗收。
- 下一步：請先解鎖 iPhone 17 Pro，再由 CLI 啟動 v63／Build 53 做實機畫面驗收；建立可操作的 XCUITest 驗收流程，並以含 EXIF／GPS 的真實照片與配對 Live Photo 素材測試。不要把靜態 Simulator 截圖標成互動驗收。


## 2026-12-14 v66 / Build 56 | Photo Vault zoom transition fix

- Worktree: `/private/tmp/super-dashboard-photo-zoom`, branch `fix/photo-vault-zoom-transition-20261214`, based on `origin/main` `88499f8`; original working directory untouched.
- Fix: move `matchedGeometryEffect` from the full-screen TabView container onto the grid thumbnail and full-screen photo itself, so the photo's actual bounds animate. Open/close use a 0.32s `easeInOut`; swipe-dismiss resets drag offset without animation to avoid an extra downward movement. No other Photo Vault behavior changed.
- Version: Web/Marketing Version 66; all Xcode targets Build 56. Capacitor iOS assets synchronized.
- Validation: `git diff --check` passed; iOS Simulator build and install passed; app launch succeeded on the preceding v66 build. Interactive photo transition not yet manually verified in Simulator; physical iPhone 17 Pro reported unavailable by `devicectl`, so no physical install.
- Git: this fix is pushed to the feature branch and `origin/main`; remote SHA verified. Original working-directory changes and untracked files preserved.


## 2026-12-14 v67 / Build 57｜導覽、相片庫影片與廣場修正

- Worktree：/private/tmp/super-dashboard-nav-video，branch fix/dashboard-navigation-video-square-20261214，基於 origin/main acb3d47；原工作目錄未提交變更與未追蹤檔案保持不動。
- 導覽：首頁／虛擬房間共用標題下拉選單，選單提供主頁、虛擬房間、快捷項目與捷徑、廣場、相片庫、財務、更多；其他功能頁標題不觸發選單。移除助理首頁舊入口、房間快捷抽屜及房間內「主頁」按鈕。
- 版面：移除首頁空白 content-header 占位列，收緊頂部內容間距；廣場 iframe 滿版。
- 相片庫：移除原生 PhotoVault 浮動球及 Web 傳遞的浮動座標；PhotoKit 匯入流程本來就會保存 nativeFileName；原生檢視器原先只用 AVPlayerLayer 呈現畫面，沒有播放控制列。改用 AVKit VideoPlayer，提供系統播放／暫停與時間軸；舊紀錄額外以 filename 作為路徑備援。
- 廣場：Worker 預設頁改為全螢幕置中「目前沒有東西」及自繪透視廣場路燈 SVG；標題列／底部分頁使用相同專屬 SVG 圖示。
- 版本：Web／Marketing Version 67；所有 Xcode targets Build 57。
- 驗證：7 個 inline JavaScript 區塊解析成功；Worker ESM 語法檢查通過；Swift parser 通過；Capacitor iOS 同步成功；Xcode Simulator build exit 0，安裝及 launch 命令成功，Info.plist 版本 67／Build 57。既有專案 warnings 仍存在，未新增編譯錯誤。
- Worker：部署成功，Version ID c69268bd-1067-467e-8f26-33c815460b01；公開 GET /api/database/page 已驗證回傳滿版置中 SVG 與「目前沒有東西」，不再回傳舊統計卡片。
- 互動驗收：首次 Simulator 啟動被 iOS「要在超級儀表板中打開嗎？」系統確認視窗阻擋，尚未完成點擊影片與下拉選單的互動驗收；實機未安裝。
- Git：commit 1411ea8 已推送至 fix/dashboard-navigation-video-square-20261214 與 origin/main；遠端 main SHA 已核對一致。

## 2026-12-14 v68｜助理朗讀與連線錯誤處理（進行中）

- 基底：`origin/main` `b97c487`；隔離 worktree `/private/tmp/sd-assistant-voice-call`，分支 `feat/assistant-voice-call`。原始 `~/Projects/super-dashboard` 工作目錄中的 tracked 修改與未追蹤資料均未碰觸。
- 助理聊天：新增每則助理回答的「播放回答」控制；新回答完成後自動以繁體中文（zh-TW）朗讀。可中止目前朗讀；歷史訊息不會自動播放。
- 連線：前端加入 50 秒逾時、網路／非 JSON 錯誤分類；失敗時保留原始輸入並提供重新送出。Worker OpenAI Responses API 加入 45 秒逾時與統一 JSON 錯誤回應，避免上游失敗時只在 WKWebView 顯示模糊的 `Load failed`。
- 版本：Web／Marketing Version 68；Xcode targets Build Number 58。Capacitor public HTML 已與 `www/index.html` 同步。
- 驗證：助理 inline JS `node --check`、Worker ESM `node --check`、`plutil -lint`、`git diff --check` 通過；`npx cap sync ios` 完成且 www／Capacitor HTML 相同；iOS Simulator generic build exit 0（保留既有 Swift warnings）。Worker 已部署，版本 ID `51a7f46c-7ec6-48db-b1ca-54d326a4431b`；commit `55771865644f32314f9644ba6bca8676749344f1` 已推送至 `origin/main` 與 `origin/feat/assistant-voice-call`，遠端 SHA 核對一致。GitHub Pages 部署狀態待公開 URL 驗證。Worker CORS preflight 回 200、無憑證聊天請求回 401，尚未使用有效授權完成搜尋端到端測試。尚未安裝或實機朗讀驗收。
- 未完成：CallKit 原生來電通道、播報結束提示音後自動接續語音輸入、背景任務完成推播仍未實作；網路搜尋尚未以有效授權請求完成端到端驗收。


## 2026-12-14 v69 / Build 59｜助理語音接續對話（進行中）

- 基底：origin/main 5416a05；隔離 worktree /private/tmp/sd-assistant-voice-call，分支 feat/assistant-voice-call。原始 ~/Projects/super-dashboard 工作目錄的未提交修改與未追蹤資料未碰觸。
- 語音流程：聊天回答完成後沿用既有 zh-TW 朗讀；朗讀結束時透過 iOS 原生提示音，接續啟動既有 Apple Speech Framework；辨識到完整語句後自動送出下一輪，形成輪流對話。點擊麥克風可停止連續對話。
- 原生橋接新增 assistant-turn-beep、assistant-start-listening。沿用現有麥克風／語音辨識權限與 zh-TW 辨識器，不另引入套件。
- 版本：Web／Marketing Version 69；Build Number 59。
- 驗證：8 個 inline JS 區塊 `node --check` 通過；Swift parser 通過；`plutil -lint`（pbxproj／Info.plist）通過；`git diff --check` 通過；`npx cap sync ios` 完成且 Web／Capacitor HTML 相同。iOS Simulator build 與 iPhone 17 Pro（UDID 00008150-001A6CA23420401C）實機 build 均 exit 0；v69／Build 59 已安裝，`devicectl` 確認版本 69／Build 59，codesign verify 通過。GitHub Pages workflow `49289011843` 已成功完成 build／deploy，公開 `/www/` 頁面已核對 `APP_VERSION = v69`。依專案流程安裝後未主動啟動 App，語音循環仍待使用者實機操作驗收。
- 限制：本版仍是 App 內語音對話流程，尚未實作 CallKit 原生來電介面、APNs 背景任務推播；不以普通通知假冒 VoIP 來電。CallKit／PushKit 需符合真實 VoIP 來電用途，不能只為取得系統電話 UI 而偽造來電。

## 2026-12-14 v70 動態島十格啟動器修正

- 工作區：隔離 worktree `/private/tmp/sd-dynamic-island-launcher`，分支 `fix/dynamic-island-launcher-layout`，基於 `origin/main` `b40d598`；原始 `~/Projects/super-dashboard` 工作目錄與未提交修改均未觸碰。
- 修正：啟動器改為純圖示兩排五欄，移除每個 App 名稱、鎖定畫面活動標題列與動態島 APP／火箭裝飾；圖示由 36px 放大至 50px，移除重複水平留白，避免右側裁切；圖片資產載入失敗時保留格位並顯示 App fallback 圖示。十個指定圖示資產均確認存在並成功編譯進 Widget Extension Assets.car。
- 秒數：移除依賴 TimelineView 的手動日期格式化，改用 SwiftUI 系統 timer-style Text，以系統原生計時更新；視覺上裁切時分，只顯示秒數。
- 版本：v70／Build 60；更新公告與系統資訊同步。`npx cap sync ios` 成功，`www/index.html` 與 Capacitor public index 完全相同。
- 驗證：Swift parse、`plutil -lint`、`git diff --check` 通過；指定 iPhone 17 Pro `00008150-001A6CA23420401C` Xcode build 成功；`codesign --verify --deep --strict` 成功；Widget Extension `Assets.car` 檢查十個啟動器圖示全數存在；v70／Build 60 已安裝至 iPhone 17 Pro。未自動啟動 App，故秒數實機逐秒顯示與圖示版面仍待使用者開啟動態島驗收。

## 2026-12-14 v71 / Build 61｜動態島啟動器點擊與展開版面（待 Xcode 實機驗收）

- 基底：`origin/main` v70 `d4d0471`，獨立 clone `/private/tmp/sd-launcher-v71`；原始 M2 工作目錄與其未提交內容未觸碰。
- 點擊：Apple Live Activity 的 Link/widgetURL 預設用途是將 URL 傳回所屬 App，因此上一版所有圖示點擊都回到儀表板。改成 `Button(intent:)` + 共用 `LaunchExternalAppIntent: LiveActivityIntent`；該 Intent 同時編入 App 與 Widget Extension，依 Apple 規則由主 App process 執行，再呼叫 `UIApplication.shared.open` 交由 iOS 將目標 URL scheme 路由至其他 App。Widget Extension 以 `WIDGET_EXTENSION` 編譯條件排除 UIApplication 程式碼。Gemini 改用已查證的 `googleapp://robin`；Pikmin 改用 `pikminbloom://`，其餘沿用原本配置的目標 scheme。
- 版面：由 LazyVGrid 改成兩列固定 HStack、每列五個獨立 App Intent 按鈕；圖示 58px，列距 5px；移除上下額外 padding，使用 fixedSize 與 layoutPriority 避免下排被垂直壓縮。秒數改置於展開區右側，避免左側區域佔位。
- 版本：Web／Marketing Version 71；Build Number 61；更新公告已同步。`www/index.html` 手動同步至 `ios/App/App/public/index.html` 並逐位元比對一致。
- 驗證：Swift parser（Intent、Live Activity、SceneDelegate）、`plutil -lint`（pbxproj／Info.plist）、JavaScript inline scripts `node --check`、`git diff --check` 通過。尚未執行 Xcode build／安裝／真機驗收：目前在線 MacBook Air 未安裝完整 Xcode，原本可建置的 MacBook Pro M2 Remote Desktop 裝置離線；此外 MacBook Air npm 11 專案安裝受 `EALLOWSCRIPTS` 政策阻擋，因此 Capacitor public HTML 採手動複製同步，未宣稱 `cap sync` 成功。
- 待辦：M2 上線後先確認 Xcode Debug／Release 均能編譯共享 Intent，再建置安裝至 iPhone 17 Pro；實機驗證十個圖示逐一開啟對應 App、右側與下排無裁切，若任何 scheme 不支援則以實機回報調整。未完成真機驗收前不可宣稱跳轉已修好。

## 2026-12-14 v72 / Build 62｜動態島與助理語音文字保留

- 基底：`origin/main` `a1a27c8659fbc65ac69f833f8d9dace16d6c7c81`（v71）；獨立 clone `/private/tmp/sd-v71-m2`，未修改 `~/Projects/super-dashboard` 原始工作目錄。
- 助理語音：確認原生 Apple Speech 每次辨識回傳的 `bestTranscription` 都是當前辨識工作階段的文字，而 Web callback 直接指定 `sbInput.value = text`，會覆蓋輸入框既有內容。新增每次辨識開始時擷取 `sbInput` 基底文字，辨識中的部分／最終結果均以「基底文字 + 本段辨識文字」更新，避免新辨識片段覆蓋尚未送出的既有文字。連續對話仍維持每句完成後自動送出及助理回覆後再開啟下一輪。
- 動態島：保留 v71 的 LiveActivityIntent 外部 App 啟動方式與固定兩排五欄 58px 圖示版面；本輪沒有再更動其互動程式碼。
- 版本：Web／Marketing Version 72；所有 Xcode targets Build Number 62；更新公告加入 v72 語音文字保留說明。`npx cap sync ios` 成功，`www/index.html` 與 `ios/App/App/public/index.html` 完全一致。
- 驗證：7 個 inline JavaScript 區塊 `node --check` 通過；版本／語音保留靜態斷言通過；`plutil -lint` 與 `git diff --check` 通過。指定 iPhone 17 Pro `00008150-001A6CA23420401C` Xcode build exit 0；既有 Swift／資產警告仍存在。`codesign --verify --deep --strict` 通過；App Info.plist 為 Version 72／Build 62；`devicectl` 安裝成功。
- 尚待實機驗收：本輪依流程未啟動 App。助理語音需實機連續說兩段／兩句，確認第一段已送出的訊息保留、第二段不覆蓋前文；若為非自動送出情境，確認輸入框文字可接續。動態島十個圖示實際跳轉與展開高度／裁切亦仍待使用者實機驗收，不能只憑成功建置宣稱已修好。

## 2026-12-15 v73 / Build 63｜動態島版面與 App 啟動修正

- 工作區：M2 隔離 worktree `/private/tmp/sd-dynamic-island-fix`，分支 `fix/dynamic-island-layout-launch`，基底 `origin/main` `fe5004ecbc2ce3182c01866b4460defad5132c52`。原始 `/Users/steveplayer87/Projects/super-dashboard` 有使用者未提交修改與未追蹤資料，完全未修改；比較圖 `IMG_5208.PNG` 僅讀取。
- 視覺基準：比較圖上方 Dynamic Island 兩排五欄圖示約為 32pt 方形、8pt 列距；原先 58pt 圖示搭配 `maxHeight: .infinity` 與 `fixedSize` 造成 expanded region 可用高度不足，導致垂直擠壓／裁切。v73 改為 32pt 圖示、8pt 水平與垂直間距，移除無限高度伸展，只保留兩列固定高度；維持圖示原始長寬比，不加標籤、不裁切、不放大。
- App 開啟根因：`LaunchExternalAppIntent.perform()` 先以 `MainActor.run` 發起帶 completionHandler 的 `UIApplication.shared.open`，但沒有等待 completion 結果，Intent 即先回傳成功；使用者遇到 iOS 詢問允許開啟後，後續跳轉沒有完成。v73 改用 async `await UIApplication.shared.open(...)` 等待系統完成開啟，若回傳 false 則丟出可讀錯誤；網址驗證失敗也不再靜默回傳成功。Safari 改用標準 HTTPS URL。
- 版本：Web／Marketing Version 73，所有 Xcode targets Build 63；更新公告加入本次兩項修正。`npx cap sync ios` 成功，`www/index.html` 與 `ios/App/App/public/index.html` SHA-256 相同（`fe4262410256dfb455709d468e2f3c176a3340ae5e4d5f70228858afbd961c52`）。
- 驗證：generic iOS Xcode build 成功（exit 0）；`codesign --verify --deep --strict`、`plutil -lint`、`git diff --check` 通過；版本產物確認 73／63。指定裝置 build 因 iPhone 鎖定無法連接開發服務；安裝也因裝置鎖定（CoreDevice error 10003）失敗，未宣稱已安裝。尚未實機驗收 Dynamic Island 高度及各 App 跳轉。
- 下一步：iPhone 解鎖並重新連接後，安裝 v73／Build 63 一次；實機檢查兩排五欄是否與比較圖一致，並逐一點擊確認 App 啟動成功。

## 2026-12-15 v74 / Build 64｜App 啟動器專屬設定、圖示與語音捷徑

- 工作區：隔離 worktree `/private/tmp/sd-dynamic-island-fix`，分支 `fix/dynamic-island-layout-launch`，基底 v73 `78af799a16d7dad797f3178697265b2b1d83eabd`；原始 `/Users/steveplayer87/Projects/super-dashboard` 未提交修改與未追蹤資料未碰觸。
- 啟動器設定：修正「十格 App 啟動器」齒輪原先誤導向通用 `settings` 子頁的錯誤路由；新增獨立 `appLauncherSettingsSubView`，可在 10 個位置各自選擇 App、以上下按鈕調整順序，並避免重複選取。提供 20 個可選項目（原十個 + YouTube、Gmail、Google Drive、Google 日曆、Google 相簿、Apple 地圖、App Store、Google 搜尋、GitHub、Apple 行事曆）。設定以 localStorage 保留 UI 狀態，儲存時透過 `superdashboard` bridge 寫入 App Group `appLauncherItemsV1`，原生 `QuickCopyManager.startAppLauncher()` 讀取後產生 Dynamic Island 內容；無有效設定時保留原十格預設。
- 圖示：齒輪改用與上方通用設定相同的 `icon('settings','header-settings-icon')` Lucide 圖示輸出；Widget 新增替代 App 對應 SF Symbols fallback，避免未有專屬圖片資產時顯示破損／空白圖示。
- 標題列：設定子頁頂端安全區額外間距由 12px 收至 6px；標題字級 15→13px、字重 700→600，列高及下方間距一併縮小。啟動器專屬設定頁採同樣緊湊標題列。
- 語音助理捷徑：原 `StartVoiceAssistantIntent` 只設定 UserDefaults 旗標並依賴 `openAppWhenRun`，App 已在前景時可能只帶回 App、沒有真正觸發語音。改為直接開啟 `superdashboard://voice-assistant`；`SuperShortcutIntent.startVoiceAssistant` 同樣改走該 Deep Link。原生 Deep Link 加入最多 20 次、每次 250ms 的 WebView JS 就緒檢查，確認 `startSuperBoardVoiceAssistant` 存在後才執行，並清除冷啟動備援旗標。
- 版本：Web／Marketing Version 74；所有 Xcode targets Build Number 64；更新公告新增本輪四項修正。`npx cap sync ios` 成功，`www/index.html` 與 `ios/App/App/public/index.html` 同步後需以 SHA-256 核對。
- 驗證：8 個 inline JavaScript blocks `node --check` 通過；4 個 Swift 檔 parser 通過；`plutil -lint`、`git diff --check` 通過；Generic iOS Xcode build exit 0；產物 Info.plist 版本 74／Build 64，codesign verify 通過。既有 Swift deprecated／unused warnings 仍存在。
- 待驗收：尚未在 iPhone 實機操作專屬設定頁、保存／重啟後順序持久性、十個圖示載入與各 App 開啟；語音捷徑需實際從「捷徑」觸發並確認麥克風開始收音及 GPT Realtime 連線。不可把靜態檢查或建置當成實機驗收。
- 實機交付補記：v74／Build 64 已成功指定 iPhone 17 Pro 建置、codesign 驗證並安裝；`devicectl device info apps` 確認 `com.steveplayer87.superdashboard` 為 Version 74／Build 64。安裝後未自動啟動 App；本輪尚未完成 UI／語音實機互動驗收。

## 2026-12-15 v75 / Build 65｜動態島啟動器尺寸與跳轉

- 參考：參考圖/IMG_5199.PNG（圖示約 50pt、欄距 18pt、列距 4pt、底距 14pt）。
- 跳轉：改用 Link → superdashboard://launch?id= → 主 App 前景開啟目標 App（原背景 Intent 開啟方式不可靠）。
- Xcode 裝置 build 通過；版面與十個跳轉待實機驗收。尚未 push。

## 2026-12-15 v76 / Build 66｜啟動器圖示、版面、秒數

- 圖示原裁切偏移，已依 IMG_5199 精準重裁（150px，起點 119,168，步距 204/162）。
- 鎖定畫面／通知中心 160pt（含左上秒數）；展開動態島圖示 46、欄距 14；膠囊左側顯示秒數。
- 裝置 build 通過；待實機驗收。

## 2026-12-15 v77 / Build 67｜啟動器跳轉、設定頁、秒數

- 秒數：timer Text 改為寬框靠右再裁切（原 fixedSize 版本整個不顯示）。
- 跳轉：移除延遲並快速重試；轉跳期間以黑色遮罩蓋住儀表板，進背景時移除。
- 設定頁：列表與選擇清單顯示 App 圖示（www/launcher-icons）；儲存有按鈕回饋並返回「更多」；返回鍵被 topbar 遮住時自動下移。
- 通用 iOS 目標編譯通過；實機尚未安裝（手機離線），待驗收。

## 2026-12-15 v78 / Build 68｜動態島展開時機修正

- 根因：`QuickCopyManager.startAppLauncher()` 每次成功建立 Live Activity 後都呼叫 `expandQuickCopyIsland()`；該函式透過 `IslandPresenter.leaveThenRun` 將 App 送入背景，再送出帶 `AlertConfiguration` 的 Activity 更新，會主動要求系統顯示展開／提醒呈現。原本沒有區分捷徑啟動與 App 其他入口。
- 修正：`startAppLauncher(expandOnStart: Bool = false)` 預設不展開；只有 `StartAppLauncherLiveActivityIntent`（捷徑／個人自動化）明確傳入 `true`。Web bridge 與 Deep Link 等其他啟動入口沿用預設值，只建立常駐活動，不送提醒更新、不主動退到背景。
- 版本：Web／Marketing Version 78；Xcode 所有 targets Build 68；更新公告與系統資訊同步。`npx cap sync ios` 成功，`www/index.html` 與 Capacitor public HTML SHA-256 相同。
- 驗證：Swift parse、`plutil -lint`、`git diff --check`、Capacitor 同步與 www／public HTML SHA-256 比對通過；指定 iPhone 17 Pro build 成功，codesign verify 通過，v78／Build 68 已安裝並由 `devicectl` 核對。未自動啟動 App。

- v78 交付：commit／push／Pages 部署狀態以本次 Git 與 workflow 結果為準。


## 13. v79 雲端建置與 SideStore 部署整合（2026-12-21）

### Git 整合
- 整合工作區：`/private/tmp/sd-cloud-sidestore`，分支 `feat/cloud-sidestore-deploy`，以 `origin/main` v78（基準 `4cde80b`）建立。
- 已納入 `fix/assistant-audio-memory-v79` 的兩筆提交（`41bd708`、`682fcda`），並 cherry-pick `feat/virtual-room-home` 的 Personal Agent 規格 `45f449c`。
- 其他語音、導覽、相片庫與 Dynamic Island 歷史分支的提交已在 `origin/main`，不重複合併。
- 後續完整盤點確認 v76/v77 並非整份舊版：其 YouBike 借還車、林阿姨情境 RPG、狗貓動態、建築碰撞、流水材質、音效與電梯改良有價值，已選擇性移植；主線 SOGO／銀河廣場、鏡頭縮放、返回主頁及主線角色／季節資產保留。舊 v52 快照已確認不再需要，且其中資產均可在現行 `www/room` 找到後，移除舊 archive（詳見第 15 節）。
- M2 與 Air 原始工作目錄的 tracked／untracked 差異已逐項盤點；有效 Safari extension、iCHEF wrapper、Goose 計畫及啟動器路由已移植至整合分支。原始目錄尚待推送後同步；照片、Wrangler 本機設定及其他個人建置資料不納入提交。

### 雲端建置
- 新增 `.github/workflows/ios-cloud-release.yml`：GitHub Actions `xcode-27` runner、Xcode 27.2、`npm ci`、`npx cap sync ios`、unsigned IPA 打包。
- `main` 上的 iOS 變更會自動建置並發布版本 Release；Release 同時附上 `sidestore-source.json`。Feature branch 只建置與上傳 Artifact，不發布正式版本。
- SideStore Source 固定入口：`https://github.com/steveplayer87/super-dashboard/releases/latest/download/sidestore-source.json`。
- Cloud Build run `50732692118`（提交 `12fc21c`）及 `50732898915`（提交 `2edbb4b`）均成功；Xcode 27.2、Capacitor sync、unsigned IPA build、Artifact upload 通過。
- 已下載雲端 Artifact 並驗證 ZIP 完整性；Bundle ID `com.steveplayer87.superdashboard`、版本 `79`、Build `69`，包含 5 個 `.appex` 與 `SuperDashboardWatch.app`。IPA SHA-256：`4945370dc04dd8f0f36b2950eb6ab4492407710d0a88d14a53143303a38dec09`。
- SideStore Source JSON 已補齊 AltSource app-level metadata；需在正式 main Release 後再用 SideStore 實際驗證來源解析與 OTA 更新。

### SideStore 安裝準備與限制
- M2 已安裝並啟動 iLoader；iPhone 17 Pro 已由 M2 偵測。尚未安裝 SideStore，也尚未在手機完成簽名、VPN 授權或 App 安裝。
- 已下載官方 SideStore Nightly `0.7.0-20261027.1507+cd260851`（`SideStore.ipa`）；因 LocalDevVPN 已從 App Store 下架，預計採 Nightly 的 WireGuard／EMProxy 替代流程，需在 iPhone 安裝 WireGuard 並由使用者批准 VPN 設定。
- 本專案有主 App、5 個 App Extension、1 個 Watch App；多處程式碼使用固定 App Group `group.com.steveplayer87.superdashboard`。初次 iLoader／SideStore 登入必須使用目前 Xcode 專案所屬的同一個 Apple Account，避免 Team ID／App Group remap 影響 Widget、Keyboard、Share、Messages、File Provider 與 Watch 功能。
- 免費 Apple Account 的 10 App IDs／7 天限制需納入；本專案的主 App、5 個 Extensions 與 Watch App 可能使用多個 App IDs。SideStore 實際簽名與 Extension 啟動尚未驗證，不可標示為已安裝或已驗收。

### 後續待辦
1. 使用者在 M2 的 iLoader 視窗登入原 Xcode Apple Account，安裝 SideStore Nightly；在 iPhone 安裝 WireGuard、完成 EMProxy 與 Developer Mode 授權。
2. 在 SideStore 加入上述 Source URL，安裝 v79；驗證主 App、Widget、Keyboard、Share、Messages、File Provider、Watch 及資料保留。
3. 原始兩個工作目錄的未提交工作仍須逐項審核；目前已建立乾淨 mainline worktree，不需覆蓋或清理舊工作。


## 14. v79 正式發布與雙機同步（2026-12-21）

- `v79` Tag／Release 指向 `68f937d0990b42e9790a7b2c5cf65f7dd55109c5`；其後狀態文件提交使 `origin/main` 前進至 `8d8fbb505288fe75933f7899a84a98efebfce902`，為本輪 v80 整合起點。
- GitHub Actions main run `50733509324` 完整成功：Xcode 27.2、Capacitor sync、unsigned IPA build、Artifact upload、SideStore Source JSON 產生及 Release 發布全部通過。
- Release：`https://github.com/steveplayer87/super-dashboard/releases/tag/v79`。
- SideStore Source：`https://github.com/steveplayer87/super-dashboard/releases/latest/download/sidestore-source.json`。
- 已下載 Release assets 驗證：Source JSON 可解析；Source 宣告的 IPA size 與實際 `SuperDashboard.ipa` 完全一致（26,910,825 bytes）；IPA ZIP 完整性通過；Bundle ID `com.steveplayer87.superdashboard`、版本 `79`、Build `69`。
- 曾錯誤建立 M2 `~/Projects/super-dashboard-mainline` 與 Air `~/Projects/superdashboard-mainline` 兩個暫存 worktree；它們不是最終工作目錄，待原始目錄同步完成後移除。原始目錄的個人資料與建置產物不會用 `git clean` 清除。
- SideStore 尚未安裝到 iPhone；等待使用者在 M2 的 iLoader 視窗完成 Apple Account 登入及裝置端授權。SideStore Nightly IPA 已下載，WireGuard 方案待手機端設定。


## 15. 2026-12-21 全分支與本機內容盤點／v80 整合

### 分支審核（以整合前 origin/main 8d8fbb5 為基準）
| Remote branch | Ahead / behind | 處理 |
|---|---:|---|
| `origin/feat/assistant-voice-call` | 0 / 18 | 已在 main，無需重複合併 |
| `origin/feat/cloud-sidestore-deploy` | 0 / 0 | 與 main 相同 |
| `origin/fix/assistant-audio-memory-v79` | 0 / 7 | 已在 main |
| `origin/fix/dashboard-navigation-video-square-20261214` | 0 / 22 | 已在 main |
| `origin/fix/photo-vault-native-rebuild-20261214` | 0 / 28 | 已在 main |
| `origin/fix/photo-vault-zoom-transition-20261214` | 0 / 24 | 已在 main |
| `origin/feat/virtual-room-home` | 6 / 110（整合前） | 六筆獨有提交逐項審核；v76／v77 有價值部分移植，其餘重複或舊快照不覆蓋主線；已以 ours merge 將整條分支歷史納入 main，保留目前已審核的整合樹。

- `45f449c` Personal Agent 技術規格與 main 內容雜湊相同；不重複加入。
- `2bf1874` 的 `AI_RECENT.md` 比 main 現有紀錄舊；不採用。
- `4cb226d`／`4d6880c` 的 root `room/`、根目錄／Web 入口及舊 iOS Info.plist／SceneDelegate 是舊快照；其中 Info.plist 還會移除主線語音權限與背景音訊設定，故保留 main。
- Branch 的 `characters.js`、`christmas.js`、`stickers.js`、`textures.js` 是刪減版；保留 main 版本。v77 的 `neighborhood.js` 與 `main.js` 則選擇性採用新互動功能，並恢復 main 已驗證的相機縮放、返回主頁、SOGO／銀河廣場模型與地面高度保護。
- 舊 `archive/virtual-room-source-v52` 已移除；逐項確認其中模型、音訊、服裝及材質在現行 `www/room` 都有對應資產。另移除使用者已刪除且無程式引用的 `super-dashboard.html`、舊圖片及 metro 中間檔。

### 已移植的本機工作
- 虛擬房間：林阿姨情境對話／選擇式 RPG、YouBike 2.0 借還車與 HUD、狗貓動態、建築碰撞、流水材質、環境音效、城市鳥瞰按鈕及電梯方向指示。主線 SOGO／銀河廣場與鏡頭縮放保持不變。
- 啟動器：阿鵝管家已加入十格 App 啟動器的可選 catalog（預設十格順序不變），沿用專案內阿鵝頭像與 `superdashboard://open-goose` 路由；額外 LiveActivityIntent 會造成 Swift compiler assertion，已改用同型別 Link 目的地。
- Safari：iCHEF Solo Extension 1.1.0、DOM simulation／static verification、`GOOSE_BUTLER_2.0_PLAN.md` 及獨立 iOS Safari Web Extension wrapper 已納入整合分支。
- M2 的 `StartAppLauncherLiveActivityIntent` availability 從 iOS 16.2 修正為 iOS 17.0（LiveActivityIntent 的實際最低版本）；QuickCopyLiveActivity 的舊快照、PhotoVault 一次性測試注入、CLI 測試旗標及不一致的 Widget deployment target 未整份採用。

### 驗證與未完成項目
- `node --input-type=module --check`：現行 `www/room/*.js` 通過。
- iCHEF `simulate.js`、`verify.js` 與擴充腳本語法檢查通過；獨立 iOS wrapper Xcode 27.2 無簽名建置通過。
- `npm ci`、`npx cap sync ios` 成功；`www/index.html` 與 Capacitor public copy 已同步 v81。
- 主 App Xcode 27.2 generic iOS 無簽名 build 成功（Debug-iphoneos）；先前額外 App Intent 寫法觸發 Swift compiler assertion，已改為既有 URL scheme，重建 exit 0。
- Headless browser 已能載入房間畫面；城市鳥瞰模式的最後視角仍需真機／一般瀏覽器人工確認，未宣稱完成視覺驗收。
- v80 雲端 Release 已成功（run `50739751337`），IPA／SideStore source 已下載並驗證；v81／Build 71 本機 build 成功，待推送與雲端 Release。v80 時七個遠端分支全部指向同一 SHA `a9b887e`。原始 M2／Air 工作目錄尚待同步，iPhone 尚未安裝 SideStore／App。


## 2026-12-21 SideStore Source iconURL hotfix

- 問題：SideStore 加入 v81 Source 時，解碼器因 `apps[0].iconURL` 缺失而拒絕來源；IPA 本身完整且 metadata 正確。
- 修正：雲端發版 workflow 產生 AltSource app metadata 時加入專案現有 `icon-stealth-black.png` 的 HTTPS `iconURL`。同時將 workflow 自身從 push paths filter 移除，避免僅修改 workflow 時觸發同版本重複 Release；日後 App／Web／iOS 檔案變更仍會觸發。
- v81 現有 IPA 不重建、不重新簽名；需單獨替換 v81 Release 的 `sidestore-source.json`，並用 SideStore 實際加入驗收。
- 狀態：本機修改待驗證與推送。

## 2026-12-21 修正 SideStore／App 圖示指向恐龍

- 根因：iOS 主 App 的 `AppIcon` 與 `AppIcon-DinosaurClassic` 原本已使用恐龍圖；但 SideStore source metadata 的 `iconURL` 指向 `icon-stealth-black.png`（黑底幾何時鐘／圓環圖），造成來源顯示與 App 品牌圖示不一致。
- 修正：將雲端 Release workflow 的 `iconURL` 改為既有 `www/assets/icons/icon-original-dinosaur.png`，並同步修正 v81 Release 的 `sidestore-source.json`；不更動使用者未追蹤檔案、不重建 IPA、不改 App 版本。
- 驗證：`git diff --check` 通過；恐龍圖 URL 回 HTTP 200；v81 Release `sidestore-source.json` 重新下載後確認 `apps[0].iconURL` 指向 `icon-original-dinosaur.png`；`main` 已推送，遠端 SHA 與本機一致（`dde337b6f9cbdf870cb7729cffcce29ec667fde5`）。iOS 主 App asset 原本已是恐龍圖，無需更換原生 AppIcon。
- 下一步：使用者重新整理 SideStore source，確認 v81 顯示恐龍圖；實機尚未重新整理驗收。
