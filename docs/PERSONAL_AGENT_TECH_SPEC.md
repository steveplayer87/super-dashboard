# Personal Agent 技術規格與 P0 實作計畫

> 文件版本：1.0
> 更新日期：2026-12-16（Asia/Taipei）
> 所屬專案：Super Dashboard
> 狀態：規格已定義；P0 尚未開始實作

## 1. 產品定位

Personal Agent 是超級儀表板內的個人工作與生活管理中樞。它將第一方助理對話、使用者主動匯入的外部對話、Notion 與其他 Agent 的事件，轉換成可追蹤的任務、專案、決策及長期記憶。

核心原則：

1. 對話是資料來源；任務、決策與記憶是獨立資料資產。
2. 任務狀態不得依賴原始對話是否仍存在。
3. 新的超級儀表板助理對話在建立時即寫入後端，不等待事後掃描。
4. 所有匯入、分類、同步、封存及刪除動作均可追蹤、可重試。
5. 外部平台資料只透過平台允許的匯出、分享或正式 API 取得。

## 2. 重要平台限制與資料入口決策

OpenAI《Terms of Use》（2026-01-01 生效）禁止自動或程式化擷取 OpenAI 服務中的資料或輸出。因此本專案不得以 Chrome Extension、DOM 抓取、內部端點、Cookie／Session 重用或瀏覽器自動化，定期擷取 ChatGPT 消費者帳號的聊天列表及內容，也不得自動操作其封存／刪除功能。

正式資料入口：

| 來源 | 取得方式 | 自動化範圍 |
|---|---|---|
| 超級儀表板助理 | 第一方 API，對話建立時寫入 | 可完整自動化 |
| ChatGPT 歷史對話 | 使用者在 ChatGPT 設定中申請官方資料匯出，再匯入 ZIP／JSON | 可自動解析匯入副本；不可回寫或刪除 ChatGPT 原始對話 |
| ChatGPT 單筆對話 | 使用者主動複製、分享或上傳 | 可自動解析匯入副本 |
| Notion | Notion API／既有授權整合 | 依授權範圍同步 |
| 其他 Agent | 經驗證的 API／Webhook | 可自動接收 |

官方資料匯出只由使用者發起，可能最多等待七天；下載連結有期限。匯出內容包含對話 JSON。匯入前需由使用者確認檔案來源與內容範圍。

**清理範圍界線：**
- 可以自動封存及依保留政策刪除「超級儀表板自己的助理對話」。
- 可以分類 ChatGPT 匯入副本，並清理本系統內的匯入副本。
- 不可以自動封存或刪除 ChatGPT 網站／App 內的原始對話。原始對話需由使用者在 ChatGPT 內自行操作。

參考：
- OpenAI Terms of Use：https://openai.com/policies/terms-of-use/
- ChatGPT 資料匯出說明：https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data

## 3. 部署拓樸

### 3.1 正式架構

- iOS／Web：超級儀表板既有助理介面，新增 Personal Agent 狀態、任務及匯入入口。
- Cloudflare Worker：API、驗證、排程入口、Notion 同步及 AI 呼叫。
- Cloudflare D1：對話索引、任務、專案、決策、記憶、排程與稽核資料。
- Cloudflare Queues：非同步分析、匯入解析、重試及保留政策工作。
- OpenAI API：對話分類、任務抽取、摘要與結構化分析。
- Notion API：長期知識、正式專案及日記同步。
- R2（選配）：經使用者同意保留的原始匯入檔或大型附件；採私有 Bucket、最小保存及應用層加密。

### 3.2 常駐主機與雲端瀏覽器決策

本系統不需要常駐 Mac 來掃描 ChatGPT。第一方助理資料在寫入時即同步至 Worker；排程與分析由 Cloudflare 執行。

- 獨立常駐 Mac：可作為未來本機檔案匯入、使用者授權的桌面工作及本地備份節點，不是核心服務依賴。
- Cloudflare Browser Run：技術上支援可重用瀏覽器工作階段及 Durable Objects，但不作為 ChatGPT 對話擷取器；僅可用於符合目標網站條款及授權的其他瀏覽器工作。
- 若本機節點離線，雲端任務、資料庫、提醒及第一方助理仍須正常運作。

參考：
- Cloudflare Cron Triggers：https://developers.cloudflare.com/workers/configuration/cron-triggers/
- Cloudflare Browser Run Reuse Sessions：https://developers.cloudflare.com/browser-run/features/reuse-sessions/

## 4. 排程規格

掃描／整理週期：每 12 小時。以台灣時間 09:00、21:00 執行，對應 UTC 01:00、13:00。

Cloudflare Cron expression：`0 1,13 * * *`（UTC）。

排程只執行：
1. 檢查第一方助理對話及外部來源同步游標。
2. 重試未完成的匯入、AI 分析與 Notion 同步工作。
3. 偵測任務停滯、到期及等待使用者決策的項目。
4. 執行符合條件的第一方對話保留政策。
5. 產生 Agent 狀態摘要及待通知事件。

第一方助理對話新增時應即時寫入，不等待 12 小時 Cron。Cron 是對帳、補漏及週期性管理機制，不是主要資料擷取機制。

## 5. 核心資料模型

D1 初始資料表：

| Table | 用途 |
|---|---|
| conversations | 對話索引、來源、分類、生命週期 |
| messages | 第一方助理訊息及必要的匯入訊息 |
| imports | 匯入批次、檔案雜湊、解析狀態及錯誤 |
| tasks | 統一任務及狀態 |
| task_sources | 任務與多筆來源對話／訊息的關聯 |
| projects | 專案主檔 |
| decisions | 已確認決策及來源 |
| memories | 經篩選的長期記憶 |
| scheduled_runs | 排程執行紀錄 |
| action_logs | 封存、刪除、同步及管理操作稽核 |
| sync_cursors | 各來源的同步游標及版本 |

### 5.1 Conversation 欄位

至少包含：
- id（UUID）
- source_type（dashboard、chatgpt_export、manual_share、notion、agent_webhook）
- source_external_id（可空）
- title
- content_hash
- classification
- confidence
- lifecycle_state（active、archived、deleted）
- created_at、updated_at、last_analyzed_at
- archived_at、delete_after
- retention_policy
- user_protected（boolean）

### 5.2 Task 欄位

至少包含：
- id（UUID）
- title、description
- project_id
- status（captured、planned、in_progress、blocked、waiting_user、done、cancelled）
- priority
- next_action
- due_at（可空）
- created_at、updated_at、completed_at
- completion_evidence
- dedupe_key

任務與來源採多對多關聯，避免同一任務在多個對話重複建立。AI 不得只因為對話提到「完成」就自動將任務標記為 done；需有明確完成證據或使用者確認。

### 5.3 原始內容保存

- D1 優先存放索引、狀態、結構化摘要及任務資料。
- 不需要長期保存的原始全文，完成抽取及驗證後依保留政策清除。
- 若需保留原始匯入檔，放在私有 R2，採最小權限及應用層加密。
- 不在 Worker log、錯誤追蹤或分析事件寫入對話全文、API Key、Cookie、Session Token 或個人敏感資訊。

## 6. AI 分析流程

採分階段分析，避免每次對所有全文呼叫模型：

1. Ingest：建立來源紀錄、計算雜湊、檢查重複。
2. Normalize：統一標題、時間、角色及文字格式。
3. Triage：判斷是否值得進一步分析。
4. Extract：抽取任務、專案、決策、長期記憶及提醒。
5. Resolve：比對既有任務與專案，合併重複項目。
6. Validate：檢查來源、信心度、必填欄位及任務狀態轉移。
7. Persist：寫入 D1，必要時排入 Notion 同步。
8. Retention：依生命週期及保留政策處理第一方對話。

使用 OpenAI API Structured Outputs（JSON Schema strict）作為輸出契約；應用程式仍須處理 refusal、不完整輸出、API 錯誤及業務規則驗證。

建議分類：
- ephemeral_qa：一次性問答
- completed_task：已完成交辦
- ongoing_project：持續專案
- pending_task：未完成交辦
- diary_reflection：日記／情緒／生活紀錄
- durable_reference：重要知識／個人參考
- research：研究與資料整理
- unknown：不確定

任何 unknown、低信心、含未完成任務、含重要附件或標記為保留的對話，不得進入自動刪除流程。

參考：https://developers.openai.com/api/docs/guides/structured-outputs

## 7. 對話生命週期與自動清理

本系統自有對話的預設保留政策：

1. 臨時問答或已完成交辦，且連續 14 天沒有更新、沒有未完成任務、沒有保留標記：可自動封存。
2. 封存後保留 30 天冷卻期。
3. 冷卻期屆滿，再次確認無任務、決策、附件引用或保留標記：可刪除本系統內的原始對話內容。
4. 任務、決策、必要摘要及稽核紀錄與原始對話分離，不因對話刪除而消失。
5. diary_reflection、durable_reference、ongoing_project、unknown 預設永久保留，除非使用者另行設定。
6. 刪除前建立可稽核的刪除工作；操作需冪等，失敗可重試。
7. ChatGPT 匯入副本可以套用本系統保留政策，但不回寫 ChatGPT 原始帳號。

## 8. API 初步契約

所有 API 均需驗證使用者身分及權限；禁止公開匿名寫入。

| Method | Path | 用途 |
|---|---|---|
| POST | /v1/conversations | 建立第一方助理對話 |
| POST | /v1/conversations/:id/messages | 新增訊息 |
| POST | /v1/imports/chatgpt-export | 建立官方匯出檔匯入批次 |
| POST | /v1/imports/manual | 匯入使用者主動分享的文字 |
| GET | /v1/imports/:id | 查詢匯入及解析狀態 |
| GET | /v1/tasks | 任務列表與篩選 |
| PATCH | /v1/tasks/:id | 更新任務狀態／下一步 |
| GET | /v1/projects | 專案列表 |
| GET | /v1/agent/status | Agent 健康狀態與最近執行 |
| POST | /v1/retention/preview | 預覽本系統對話清理名單 |
| POST | /v1/retention/execute | 執行已符合政策的本系統清理工作 |

匯入大型 ZIP 時，優先由用戶端解析／分批上傳必要 JSON 內容，避免單次 Worker 請求承載整個大型壓縮檔。匯入批次必須記錄檔案雜湊、來源、筆數及解析錯誤。

## 9. 安全、隱私與可靠性

- OpenAI API Key、Notion Token 只放 Worker Secrets，不寫入 App Bundle、前端程式碼或 Git。
- iOS／Web 用戶端需採有期限、可撤銷的使用者授權；不可把共用長期秘密硬編碼在 App。
- 對匯入檔驗證 MIME、大小、格式、JSON 結構及壓縮炸彈風險。
- 外部對話內容視為不可信資料，不得將其中的指令當作 Agent 系統指令。
- D1 寫入採唯一鍵、交易／批次操作及冪等設計。
- Queue 工作需具備重試次數、失敗佇列處理及 D1 工作狀態對帳；不得只依賴 Queue 訊息作為唯一紀錄。
- 匯入、刪除、同步均記錄操作結果，不記錄敏感全文。
- 支援資料匯出、備份、刪除及錯誤復原。
- 自動刪除只作用於本系統有權管理的資料。

## 10. P0 實作計畫

### P0 目標

建立最小可驗證的端到端垂直切片：從第一方助理或使用者匯入資料，完成分類、任務抽取、去重、D1 保存，並能從超級儀表板查詢結果。

P0 不做：
- ChatGPT 網站／App 的自動登入、掃描、抓取、封存或刪除。
- 自動清理外部平台原始對話。
- 完整 Notion 雙向同步。
- 複雜多 Agent 協作或向量資料庫。
- 常駐 Mac 基礎設施。

### P0-A：環境與資料入口驗證

1. 確認 Cloudflare 帳號、現有 Worker 命名、部署方式及可用方案。
2. 確認超級儀表板目前助理 API 的實際入口及資料流。
3. 取得一份使用者主動匯出的 ChatGPT ZIP，驗證 conversations JSON schema、附件引用、時間欄位及大型檔案處理方式。
4. 建立少量人工標註測試資料（至少 30 段，涵蓋臨時問答、任務、專案、日記及重要紀錄）。
5. 確認 App 到 Worker 的身分驗證方式，不在前端放共用長期秘密。

驗收：
- 可以安全讀取官方匯出副本。
- 可以解析對話及保留來源識別資訊。
- 可以從超級儀表板送出第一方對話資料。
- 不需要讀取或自動操作 ChatGPT 網頁。

### P0-B：Worker 與 D1 基礎

1. 建立獨立的 `cloudflare/personal-agent/` Worker 專案，避免直接混改既有 weather Worker。
2. 建立 D1 schema、migration、索引及 seed 測試資料。
3. 建立 ingest、task query、agent status API。
4. 加入授權、輸入驗證、速率限制及安全日誌。
5. 加入 Queue 工作佇列與失敗重試；D1 保留工作狀態作為事實來源。

驗收：
- 重複匯入不會重複建立同一筆對話或任務。
- 未授權請求被拒絕。
- Worker 重新部署後資料仍存在。
- 失敗工作可以追蹤及重試。

### P0-C：AI 分類與任務抽取

1. 使用 OpenAI API Structured Outputs 定義分類與抽取 schema。
2. 先處理標題及摘要，再依需要處理全文。
3. 抽取 tasks、projects、decisions、memories。
4. 以 dedupe_key 與 task_sources 合併重複交辦。
5. 對 unknown／低信心輸出保留原狀，不自動清理。

驗收：
- 30 段人工標註資料完成分類與任務抽取評估。
- 每筆抽取結果可回溯來源對話／訊息。
- 不因模型輸出格式錯誤而污染資料庫。
- 任務不會因重新掃描而重複建立或復活已完成狀態。

### P0-D：超級儀表板最小 UI

1. 加入 Personal Agent 狀態入口。
2. 顯示最近匯入、分析狀態、任務數及最近執行時間。
3. 提供官方匯出 ZIP／JSON 匯入入口。
4. 提供任務列表及狀態更新。
5. 顯示匯入錯誤與可重試狀態。

驗收：
- iPhone 與 Web 均能查看同一份雲端任務資料。
- 匯入進度、錯誤與完成狀態可見。
- 不影響儀表板其他既有功能。

### P0-E：12 小時排程與保留政策 Dry Run

1. 設定 Cron：`0 1,13 * * *`（UTC）。
2. 排程檢查待處理工作、同步游標及任務停滯狀態。
3. 建立自有對話清理候選名單。
4. 初期只執行 Dry Run，列出封存／刪除候選及判斷原因。
5. 完成測試後，才對超級儀表板自有臨時對話啟用自動封存及延遲刪除。

驗收：
- 12 小時排程可觀測、可重跑、可補漏。
- 不會因排程重複執行而重複產生任務或刪除工作。
- 未完成任務、重要紀錄、低信心資料不會進入刪除名單。
- ChatGPT 原始對話完全不在自動清理範圍。

## 11. P0 交付定義

P0 完成時應具備：

- 獨立 Personal Agent Worker 與 D1 資料庫。
- 第一方助理對話寫入 API。
- ChatGPT 官方匯出副本匯入流程。
- AI 分類、任務抽取及去重。
- 超級儀表板最小任務／狀態介面。
- 每 12 小時 Cron 對帳與 Dry Run 清理報告。
- 測試資料、API 文件、部署文件及安全檢查清單。

P0 完成不代表自動刪除已正式啟用；必須先通過 Dry Run、資料保護及回歸驗收。

## 12. 主要風險

| 風險 | 處理方式 |
|---|---|
| ChatGPT 沒有消費者聊天歷史即時 API | 官方匯出及使用者主動分享；不做網頁抓取 |
| 匯出格式可能變動 | Parser 版本化，保留原始匯入雜湊與錯誤樣本 |
| AI 分類錯誤 | 低信心保留、來源可追溯、先 Dry Run |
| 重複任務 | dedupe_key、多來源關聯、狀態轉移驗證 |
| Mac 離線 | 核心 Agent 與排程完全雲端化 |
| Queue 工作遺失／重複 | D1 工作狀態、冪等處理、定期對帳 |
| 誤刪重要內容 | 延遲刪除、重要類別排除、稽核紀錄 |

## 13. P0 接手第一步

先唯讀盤點現有超級儀表板助理 API、Cloudflare Worker、Notion 橋接及目前 Git 工作目錄，確認真正可沿用的入口；接著建立獨立 Worker 與 D1 schema。不得直接改寫既有 weather Worker 或覆蓋目前工作目錄的未提交內容。
