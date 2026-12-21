# iCHEF 內用點餐流程逆向紀錄

研究日期：2026-11-25

## 來源

使用者提供的實際掃碼網址：`/store/f4_ywis7/instore/ordering?sessionUuid=…`。從該頁 HTML 取得正式版 bundle，版本為 `2.382.0`（HTML 的 S3 路徑及 startup bundle 均指向此版）。

本次檢視的前端模組：

- `RootApp.Bm2Et0YO.js`
- `InstoreOrderingMenuPage.BDL_jO6R.js`
- `InstoreOrderingLayout.DNjCtLi1.js`
- `InstoreOrderingOrderFormLayout.l3qTdUh8.js`
- `common-InstoreOrdering.NJhxHy72.js`

## 已確認的頁面邏輯

- 內用點餐正式路徑是 `/store/:storePublicId/instore/ordering`，不是外帶外送的 `/store/:storePublicId/ordering`。
- 桌位 QR Code 流程可能先帶 `tableName`，之後由 SPA 建立 Session 並將網址改成 `sessionUuid`。因此必須在 `document_start` 記錄初始 query，不能只看頁面穩定後的網址。
- 新訂單入口的 test id：`welcomeWithTableQrcodeDrawerStatusContent-createNewSessionWithTableName`。
- 加入朋友訂單入口的 test id：`welcomeWithTableQrcodeDrawerStatusContent-joinSessionByCode`。擴充功能不會點擊它；使用者點擊時會停止自動化。
- 建立 Session 後的分享畫面「下一步」test id：`shareCreatedSessionDrawerStatusContent-nextStepButton`。
- 顧客表單在 Session 沒有本機顧客資料時可出現。表單透過 `createDiner` 建立顧客；只有當 Session 的 `peopleCount === null` 時才顯示人數欄位。
- 人數元件 `PeopleCountField` 的預設選項為 `1, 2, 3, 4`；繁體中文顯示格式來自 `{{count}} 人`，欄位標籤為「人數」。
- `general.send` 在 `zh-Hant-TW` 翻譯為「開始點餐」。
- 表單提交時會建立顧客，並在填入人數時呼叫 `updateSessionPeopleCount`。這份擴充功能只操作 UI，不直接呼叫這些 API。
- 菜單頁 test id：`instoreMenuPage`。

## 重要限制

帶 `sessionUuid` 的桌位掃碼網址與朋友分享的 Session 網址，在頁面上可能有相同形式。擴充功能會阻止使用者在本頁明確選擇「加入朋友的訂單」後繼續自動化，但無法僅靠 URL 證明任意 `sessionUuid` 一定來自桌位 QR Code。

本次沒有在使用者提供的真實 Session 上按下「開始點餐」，避免替使用者新增顧客或改變實際桌位訂單。實店端到端驗證仍需由使用者在可測試的桌位 Session 上確認。
