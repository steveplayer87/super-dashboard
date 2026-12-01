# AI_STATUS — Super Dashboard

> 最後更新：2026-12-01 12:25（Asia/Taipei；本次文件整併）
> 本文件是接手時的狀態快照，不是永久不變的事實。每次開工先重新核對 Git、工作目錄及實際功能。

## 1. 專案目標

Super Dashboard 是個人使用的 iOS／Web 儀表板，整合首頁、資料庫、相片庫、財務、錢包、更多功能與獨立 Mini App。目標是讓常用工具與個人資料在同一個入口中運作，同時保持各模組的資料與 UI 邊界。

- Repository：`https://github.com/steveplayer87/super-dashboard.git`
- GitHub Pages：`https://steveplayer87.github.io/super-dashboard/`
- 本機專案：`/Users/youhitoshiyasu/Projects/superdashboard`
- 主要平台：iOS App／Capacitor、Web、GitHub Pages。

## 2. 狀態快照與 Git 現況

### 遠端基準（本次整併前查核）

- 遠端 `origin/main`：`5c13271f58165c998a7c643e9d4ee538cedc3eaf`（2026-11-30）。
- 最近遠端提交包含：
  - `5c13271`：要求開工前讀取完整專案守則。
  - `1c9bdd0`：將協作規則一般化。
  - `43f93f6`：修正輕應用沉浸畫面與阿鵝舊版視覺。
  - `564609c`：整合現場List並改版輕應用滑動入口。
  - `08c4994`：加入阿鵝管家版本切換。
  - `d51b99f`：加入可設定的首頁照片展示元件。
  - `3c99fbe`：改善首頁展示元件版面。
- 上述代表程式碼已進入遠端 main；除非有對應測試或實際操作證據，不能一概標示為已驗收。

### 本機原始工作目錄（查核時）

- 分支：`main`。
- HEAD：`ea17580a4b9a89eea52da1cd8281781a9bdbb363`。
- 初次查核時，原始工作目錄相較當時遠端 `origin/main` 落後 7 個 commits。之後守則整併系列已分批推送至遠端；原始工作目錄仍未合併這些提交，接手時必須重新計算落後數。
- 工作目錄有使用者未提交變更；**不得直接 pull、reset、checkout 覆蓋或清理**。

已確認的本機未提交工作：
- `GOOSE_BUTLER_2.0_PLAN.md` 有新增既有功能盤點及狀態描述。
- `super-dashboard.html` 與另一份舊掃描參考 HTML 顯示為刪除；其中 `super-dashboard.html` 的刪除符合使用者先前要求，不得擅自還原。
- 多個舊圖檔／交通卡素材顯示為刪除。
- `safari-extension/ichef-solo/manifest.json` 已修改；另有 README、逆向分析文件、程式與 tests 未追蹤。
- 以上不是本次守則整併的內容，禁止納入文件整併 commit，也不得順手清理。

本次文件變更以獨立 worktree 從遠端基準建立，避免碰觸上述原始工作目錄。守則整併系列已推送至 `origin/main`（commit `9e6d2e3`、`398a077`，均已核對遠端 SHA）；原始工作目錄仍需另行安全同步，不得假設它已自動更新。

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
- 詳細規劃見 `GOOSE_BUTLER_2.0_PLAN.md`。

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
3. 把阿鵝 2.0 最近提出的需求補入 `GOOSE_BUTLER_2.0_PLAN.md`，明確定義大換羽／掉毛期、羽色觀察、月度體重、提醒、GIF 詳情與 AR 研究範圍。
4. 從 P0-A 開始：盤點現有儲存 schema、資料來源與媒體引用，再建立新頁面容器；先不刪舊資料。
5. 每一批完成後更新本文件，逐項記錄測試、建置、安裝、推送、部署及使用者驗收狀態。

## 8. 本次文件整併的範圍

- 本次只整理 AI 守則與交接文件，不修改 App 程式碼、不建置、不安裝、不部署。
- 三份獨立規則檔已刪除；通用規則位於父目錄 `Projects/AGENTS.md`，本專案技術例外位於本專案 `AGENTS.md`。
- 本文件中的 Git 狀態是整併前查核快照；接手時必須重新執行 `git fetch`、`git status` 與 `git rev-parse`。
