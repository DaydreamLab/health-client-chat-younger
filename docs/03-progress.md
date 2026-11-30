# 03 — 開發進度

對應 [02-roadmap.md](02-roadmap.md)。完成時改 `[ ]` → `[x]`；接線切片用狀態欄。

**里程碑總覽**：M0–M5 完成（Younger 主路徑已接；同步訊息與 lab-services 畫面仍 Backlog）。Admin 不在本 repo。細項見下方勾選與功能表。

**同步規則**：本檔與 [candor-core docs/04-integration-progress.md](https://github.com/DaydreamLab/candor-core/blob/main/docs/04-integration-progress.md) 的 Younger 區必須一致。功能表的**接線**欄變更時，須與本檔下方 API 切片及 candor-core `04` 一起改；**畫面**欄只改本 repo。

## 狀態定義

### 接線

| 狀態 | 意涵 |
|------|------|
| `Mock` | 仍用前端假資料／本地 store，未打 core |
| `接線中` | 已開始改 `$fetch`／型別，尚未整段可驗收 |
| `已接` | 該切片對真 API 可走通，識別子為 core 詞 |
| `不做` | 明確不在範圍；不得改為其他狀態 |
| `不需` | 純前端、不打 core |

### 畫面

| 狀態 | 意涵 |
|------|------|
| `無` | 沒有路由／入口 |
| `殼` | 有頁但是示範資料、demo 徽章或只做導向 |
| `可用` | 正式旅程可操作 |

## M0 — 文件

- [x] AGENTS.md
- [x] docs/00–03、spec/10–11
- [x] README 文件索引

## M1 — Mock UI

- [x] Nuxt 4 + Nuxt UI + i18n + Pinia
- [x] 首頁／登入／chat／會員區殼
- [x] Pages 預覽與單元／煙霧測試骨架

## M2 — Auth、報告、對話直連

- [x] Auth 主路徑 `已接`（含去識別化）
- [x] 報告上傳／輪詢／retry `已接`
- [x] 氣泡回合動作、兩個目標釐清完成前不結束問答、`lab_report` 確認一年內／半年內並等 agent 回覆後才開上傳鈕；答「無」／超過一年則下一則建議去檢查並附 `individual_tests_url` 外連（見 [spec 10](spec/10-screens.md)）
- [x] Profile 問卷 `已接`
- [x] SSE 對話（建立／綁定／目標／價格帶）`已接`

## M3 — 建議、價格帶、訂單

- [x] 建議／價格帶／建單／常用收件 `已接`
- [x] 訂單列表／詳情／出貨時間線 `已接`
- [x] 重新付款、取消：畫面 `可用`、接線 `已接`

## M4 — 續約與收尾

- [x] 訂單反查對話 `已接`
- [x] 續約列表／續約對話
- [x] 報告結果唯讀展示、去識別化（會員前台不校正）

## M5 — 拆 mock BFF 與舊識別子

- [x] 無禁止識別子（`plan`／`supplementPlan`／`basicCare`／`fullTune`／`supplementItem` 等）
- [x] 正式旅程不依賴 `server/api/*` mock

## 功能（使用者可見）

接線欄由下方 API 切片彙總，不另立第二套接線真相。不把 FigJam 預約／採檢／三方案拉回現行主路徑。里程碑欄：`完成`＝該項已達驗收；`M3`／`M4`／`Backlog`＝仍掛該階段。

| 功能 | 路由／入口 | 畫面 | 接線 | 里程碑 |
|------|------------|------|------|--------|
| 逛站首頁 | `/` | 可用 | 不需 | 完成 |
| 隱私權政策／Cookie 同意 | `/privacy`；footer；首訪橫幅 | 可用 | 已接 | Beta |
| 關於坦見／服務條款 | `/about`、`/terms`；footer 關於欄三項可點 | 可用（靜態 placeholder） | 不做 API（第一波） | Beta |
| 登入／註冊／身份／常用收件 | `/login`、結帳收件、`/app/me` | 可用 | 已接 | 完成 |
| 個人資料（顯示名稱／密碼／常用收件） | `/app/me` | 可用 | 已接 | 完成 |
| 去識別化 | `/app` 隱私區 | 可用 | 已接 | 完成 |
| 我的健康（profile 卡＋報告列表） | `/app` | 可用 | 已接 | 完成 |
| 穿戴裝置 | `/app/wearables` | 範例畫面（假資料；v2 滿寬列表／詳情、預覽橫幅、裝置卡掃描路徑、授權過期 coral、工程用預覽收合；圖表軸距／單位已修） | 不做 API | Beta 展示 |
| 報告上傳／輪詢／重試 | `/chat`（上傳需 member） | 可用 | 已接 | 完成 |
| 報告結果唯讀 | `/chat` 報告 dock | 可用 | 已接 | 完成 |
| Profile 問卷 | `/chat` | 可用 | 已接 | 完成 |
| 對話（建立／綁定／目標／價格帶／SSE） | `/chat` | 可用 | 已接 | 完成 |
| AI 諮詢（標準建議與結帳） | `/chat-ai` → `/app/recommendations?flow=standard` | 可用 | 已接 | 完成 |
| Agent v2 對話（隔離；feature flag） | `/chat/v2`（`NUXT_PUBLIC_AGENT_V2_ENABLED=1`；預設關；重用 `ChatPanel`／`TurnActions`／`AskVitals`／dock；無既有頁入口） | 殼（mock／e2e；LY1–LY6） | 接線中（core LC1+／#237；FE：`useAgentV2Api`；member 上傳走 v1 health-reports、不 bind v1 conversation；上傳後同對話 `POST …/messages` 帶 `report_id`（session-bound；新對話不沿用）；CTA 作答走 `…/messages`＋`cta_answer`（不打 `/profile/answers`）；LY5 hydrate／retry；LY6 可選 SSE／i18n／expert＋citations） | Beta |
| 同步訊息（非 SSE） | — | 無 | Mock | Backlog |
| 建議／價格帶／建單（品項顯示 `image_url`） | `/app/recommendations`（AI／專家二選）／定稿唯讀 `/app/expert-cases/{conversation_id}`（入口：訂單「查看定稿方案」；健康頁不列案件、無頁首 CTA） | 可用 | 已接 | 完成 |
| 血檢主檔列表 | — | 無 | 接線中 | Backlog |
| 訂單列表／詳情／出貨時間線（明細顯示 `image_url`） | `/app/orders`、`/app/orders/[id]` | 可用 | 已接 | 完成 |
| 預約專家（對話 CTA → 表單／付款／訂單狀態） | CTA `offer_expert_booking`；`/expert-booking`、`/expert-booking/confirm`；`/app/orders/paid`｜`pay-failed`；訂單詳情區塊 | 可用 | 接線中（core API 尚未合併；FE 集中於 `useExpertBookingApi`） | M2 |
| 訂單反查對話 | 訂單詳情 modal | 可用 | 已接 | 完成 |
| 重新付款 | `/app/orders/[id]` | 可用 | 已接 | 完成 |
| 取消訂單 | `/app/orders/[id]` | 可用 | 已接 | 完成 |
| 續約列表／續約對話 | `/app/renewals` | 殼（即將上線） | 已接（頁面暫不呼叫） | M4 |
| 通知中心 | `/app/notifications`；rail「通知」（續約→通知→個人資料）＋未讀 coral badge（99+） | 可用 | 已接（core #90 member inbox） | Beta |
| 舊 handoff 殼 | `/app/handoff` | 殼（導向 `/chat`） | 不做 | 不做 |

## 接線切片（對齊 core 04）

### Auth

| 能力 | 端點（`/api/v1`） | 狀態 |
|------|-------------------|------|
| 訪客簽發 | `POST /auth/guest` | 已接 |
| 註冊（含 guest 原地升級） | `POST /auth/register` | 已接 |
| 登入 | `POST /auth/login` | 已接 |
| 換票 | `POST /auth/refresh` | 已接 |
| 目前身份 | `GET /users/me` | 已接 |
| 個人資料／常用收件 | `PATCH /users/me` | 已接 |
| 去識別化 | `DELETE /users/me/data` | 已接 |

### 健康報告

| 能力 | 端點 | 狀態 |
|------|------|------|
| 上傳 | `POST /health-reports`（僅 member） | 已接 |
| 列表 | `GET /health-reports`（`limit`／`offset`／`total`；健康頁每頁 5） | 已接 |
| 輪詢詳情 | `GET /health-reports/{id}` | 已接 |
| 重試擷取 | `POST /health-reports/{id}/retry` | 已接 |
| 擁有者校正 | `PATCH /health-reports/{id}/results/{result_id}` | 不做（會員唯讀；校正走後台） |

### Profile 問卷

| 能力 | 端點 | 狀態 |
|------|------|------|
| 摘要讀取 | `GET /profile` | 已接 |
| 下一題 | `GET /profile/questions/next` | 已接（API 保留）；B／C **不再主動拉**，出題改信 RA／answers `next_question`（依賴 core #139） |
| 作答 | `POST /profile/answers` | 已接 |

### 對話

| 能力 | 端點 | 狀態 |
|------|------|------|
| 建立 | `POST /conversations` | 已接 |
| 綁定報告 | `PATCH /conversation/{id}` | 已接 |
| 解除報告 | `DELETE /conversation/{id}/report` | 已接 |
| 設定目標 | `POST /conversation/{id}/goals` | 已接 |
| 確認價格帶 | `POST /conversation/{id}/package-plan/confirm` | 已接 |
| 同步訊息 | `POST /conversation/{id}/messages` | Mock |
| SSE 串流 | `POST /conversation/{id}/messages/stream` | 已接 |
| `reply_actions` v0.1 CTA（SSE `done`／訊息欄） | 契約定稿；FE 已接；**legacy meta 不當 fallback**（intentional `none`／degraded＝無 CTA）；path 契約下完成 CTA 信 usable `offer_recommend`（goals／報告／optional／舊 bank gap **不挡**；**不**在 none 時 FE 強掛）；`ask_vitals` 數字卡；`offer_full_test` 外連完整檢測（對齊 `offer_checkup` `payload.url`）；**不**把舊訊息未答題搬到最新一則（每則只顯示自己的 RA；B／C 每輪完成 CTA 忠實投影） | 接線中 |
| 對話路徑契約 A／B／C | 進站三選、上傳升 C、C 取消退 B、A 回合引導、B／C 出題信 RA；path 由 SSE／GET messages 覆寫（null→當 A 不回寫）；見 [docs/spec/12-path-contract.md](spec/12-path-contract.md)；**依賴 core #139** | 接線中 |
| 對話 history hydrate | `GET /conversation/{id}/messages` → 每則 `reply_actions` 映 CTA（與 SSE 同路徑）；`data.path` 覆寫本機（key 缺席不蓋）；缺欄／none 不回退 legacy upload／recommend | 接線中 |

### 建議與價格帶

| 能力 | 端點 | 狀態 |
|------|------|------|
| 產生建議 | `POST /recommendations` | 已接 |
| 上架價格帶 | `GET /package-plans` | 已接 |
| 血檢主檔列表 | `GET /lab-services` | 接線中（client 有方法，畫面未呼叫） |

### 訂單與付款

| 能力 | 端點 | 狀態 |
|------|------|------|
| 建單（`lines[]`） | `POST /orders` | 已接 |
| 列表 | `GET /orders` | 已接 |
| 詳情 | `GET /order/{id}` | 已接（含 `refunded`、`invoice_number` 只讀） |
| 重新付款 | `POST /order/{id}/payment` | 已接 |
| 取消 | `POST /order/{id}/cancel` | 已接 |
| 反查對話 | `GET /order/{id}/message` | 已接 |
| 可用付款方式 | `GET /client-config` → `payment_methods` | 已接 |
| Provider webhook | `POST /payments/{provider}/callback` | 不做 |

### 預約專家（對齊 candor-core PR #155 head `27901b4`；draft 尚未合併）

| 能力 | 端點 | 狀態 |
|------|------|------|
| 商品資訊 | `GET /expert-booking-product`（`code`／`name_zh`／`name_en`／`description`／`description_en`／`price`） | 接線中（404 `expert_booking_unavailable` →「目前暫停預約」，不退回假價格；英文介面用 `description_en`，空則中文說明） |
| 附件上傳 | `POST /expert-booking-attachments`（multipart `file` → key／filename／content_type／size_bytes） | 接線中 |
| 建立預約＋待付款訂單 | `POST /orders`（`kind=expert_booking`＋`expert_booking_code`＋`expert_booking`：必填 contact_*／preferred_slots；選填 contact_line／requirement_note／attachments） | 接線中 |
| 訂單詳情附加區塊 | `GET /order/{id}` → `expert_booking`（`awaiting_schedule`｜`product_picks`｜`confirmed_starts_at`／`ends_at`） | 接線中 |
| 重新付款 | `POST /order/{id}/payment`（OpenAPI `ordersCreatePayment`） | 接線中（與 OpenAPI 一致；沿用既有） |
| 對話 CTA | `offer_expert_booking` payload `{ mode:'book_expert', label, path }`（預設 `/expert-booking`） | 接線中（FE 已投影；出不出由 core 決策判讀） |

### 法務（公開）

| 能力 | 端點 | 狀態 |
|------|------|------|
| 隱私權政策 | `GET /legal/privacy-policy` | 已接（對齊 candor-core draft PR #87；core `04` 待該 PR 合併後雙寫） |
| 關於坦見 | —（靜態 `/about`） | 不做（第一波 placeholder；不接 `legal_documents`） |
| 服務條款 | —（靜態 `/terms`） | 不做（第一波 placeholder；不接 `legal_documents`） |

### 續約

| 能力 | 端點 | 狀態 |
|------|------|------|
| 待續約列表 | `GET /renewals/due` | 已接 |
| 續約對話 | `POST /conversations`（`renewal_of_order_id`） | 已接 |

### 通知（member inbox）

| 能力 | 端點 | 狀態 |
|------|------|------|
| 列表（newest first；不自動已讀） | `GET /notifications` | 已接（對齊 candor-core #90） |
| 未讀數（rail badge） | `GET /notifications/unread-count` | 已接 |
| 單列標已讀（idempotent） | `POST /notifications/{id}/read` | 已接 |

### 命名改接

| 檢查項 | 狀態 |
|--------|------|
| 無 `AuthUser` 當識別子（實體用 `user`） | 已接 |
| 無 `plan`／`supplementPlan`／`basicCare`／`fullTune`（→ `package_plan`） | 已接 |
| 無 `supplementItem`（→ `sellable_item`） | 已接 |

### 技術債

| 項目 | 狀態 |
|------|------|
| `server/api/*` mock BFF 退役 | 已完成（M5；目錄已刪） |

### 已知／調查備註

| 項目 | 結論 |
|------|------|
| 重新整理後語言跳回中文 | **全站行為／未重現為 bug**：`prefix_except_default` + `detectBrowserLanguage.redirectOn: 'root'`。實測 `/en/app/wearables/...`、`/en`、`/en/app` 重新整理後 `html[lang]=en` 且文案維持英文；`LocaleSwitch` 寫入 `i18n_redirected=en` 後 refresh 亦維持。非穿戴頁獨有，故不改 i18n。 |
| 英文 document title 有時仍為「坦見」 | **已修**：`app.vue` 的 `useHead`／`useSeoMeta` 改為函式／響應式；觸發為中文進站後切英文（app 不 remount、title 字串不更新）。直接開已 prerender 的 `/en` HTML 本來就是 Candor。 |
| `/en/app/**/_payload.json` 404 | **已修（方案 1）**：根因是 `routeRules` 對 `/app/**`、`/en/app/**` 設 `prerender:false`，crawlLinks 仍寫出 `index.html`（含 `data-src`→`_payload.json`）但 payload 被 skip。拿掉該 `prerender:false`，讓 HTML 與 payload 一併產生。**不可**用 `prerender.ignore` 排除 `/app`（GH Pages 無靜態 HTML 會真 404）。未改 `payloadExtraction`。 |
| 手機 7 天圖頭尾標籤溢出 | **已修**：`layoutHealthTrendValueLabels` 夾在 chart width 內，頭尾 xShift 往內偏。 |

---

**最後更新**：2026-10-24（隱私權政策頁／版本綁定 Cookie 同意；對齊 core PR #87）
