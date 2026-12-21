# iCHEF Solo Safari Web Extension

針對 iCHEF 桌位內用點餐頁，將新顧客表單的人數設定為一人，並略過分享代碼畫面。

## 流程

1. 只在 `shop.ichefpos.com/store/{店家}/instore/ordering` 執行。
2. 在文件載入最早期記錄 QR Code 原始網址的 `tableName` 或 `sessionUuid`，避免 SPA 改寫網址後遺失入口資訊。
3. 若是 `tableName` 桌位入口且頁面顯示新訂單按鈕，才建立新 Session。
4. 略過分享代碼畫面；不會點擊「加入朋友的訂單」。
5. 在建立顧客表單中選取「1 人」，確認選取狀態後才按「開始點餐」。
6. 進入菜單頁後停止；不選餐、不加入購物車、不送出訂單、不付款。

## 安全界線

- 不呼叫 iCHEF API、不讀取或重放 GraphQL mutation。只透過頁面上已呈現的按鈕操作。
- 若找不到「人數」欄位、無法確認「1 人」選取狀態，或找不到「開始點餐」按鈕，就停止，不猜測、不送出。
- 若使用者明確點擊「加入朋友的訂單」，當前頁面立即停用自動化。
- 直接開啟任何帶 `sessionUuid` 的分享連結，與掃碼後的 Session 網址在前端可能無法完全區分；請勿把朋友分享的 Session 連結當成桌位 QR Code 使用。

## 驗證

執行 `node --check ichef-solo.js` 及 `node tests/verify.js`。這些是語法與靜態安全檢查，不等同於實店端到端驗證。
