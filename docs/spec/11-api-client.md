# Spec 11 — API Client

規範 Browser 如何呼叫 candor-core。契約細節以 [candor-core spec 31](https://github.com/DaydreamLab/candor-core/blob/main/docs/spec/31-client-integration.md) 為準；本檔只固定本 repo 的實作落點。

## 實作落點

| 職責 | 檔案 |
|------|------|
| Base URL、`$fetch`、Bearer、SSE | `app/composables/useCandorApi.ts` |
| DTO、`CandorApiError`、`TOKEN_STORAGE_KEY` | `app/utils/candor-api.ts` |
| 建單／列表封裝 | `app/composables/useFirstOrderApi.ts` |
| Agent v2（`/api/v2`，非 streaming） | `app/composables/useAgentV2Api.ts`、`app/utils/agent-v2.ts` |
| Session | `app/stores/auth.ts` |

環境：`runtimeConfig.public.apiBase` ← `NUXT_PUBLIC_API_BASE`（預設 `http://localhost:8080/api/v1`）。Agent v2 base 由 `apiBase` 將 `/api/v1` 換成 `/api/v2`。功能開關：`runtimeConfig.public.agentV2Enabled` ← `NUXT_PUBLIC_AGENT_V2_ENABLED=1`（預設關；開啟後 `/chat/v2` 可用，關閉時該路由 404）。可選串流：`runtimeConfig.public.agentV2Streaming` ← `NUXT_PUBLIC_AGENT_V2_STREAMING=1`（預設關；開啟後嘗試 `POST …/messages/stream`，非 SSE／404 回退 sync）。

Agent v2 `actions[]` → FE：`agentV2ActionsToReplyActions` 只投影已知 key（`ask_vitals`／`ask_report`／`ask_goal`／`ask_goals`／`choose_option`／`confirm_report_date`／`offer_recommend`）成既有 `reply_actions` 供 `TurnActions`／`AskVitalsCard` 繪製；未知 key 忽略。`ask_report` **保留** core `payload`（含空 `{}`），不得擅自丟棄欄位。**Report 步驟（Irice 23:30）**：問句回合只出 `choose_option`（`kind`／`gap_code`＝`lab_report`，五枚 zh chips）— **無** `ask_report`、**不**畫 bubble 上傳鈕；FE **不**在缺 `ask_report` 時自造上傳。`within_6m`／`within_1y`／`1_to_3y` 答後下一則為單獨 `{ key:'ask_report', label:'上傳健檢報告', payload:{} }` → 只畫上傳鈕；`none`／`over_3y` → `lab_followup`（`upload_report`／`go_checkup`／`continue`＋`checkup.type=offer_checkup`）。`confirm_report_date` 點擊走 `POST …/actions`（只寫 v2 meta）。上傳走 `POST /health-reports`（LY2）。**Session-bound report（對齊 core #237／spec 35）**：上傳完成後，本對話的 `POST …/messages`（含 stream）可選帶 `report_id`（本人 `health_reports.id`）；core 寫入 `meta.report_id` 並發 `report_bound`。FE 以對話為鍵保存綁定，上傳後**該對話後續訊息持續帶** `report_id`；新對話／reset **不得**沿用 `journey.reportId` 或會員最新報告。**CTA 作答**：goals／sex／vitals／`lab_report`／任意 `choose_option` 或 `ask_*` 皆走既有 `POST /api/v2/.../messages`，body `{ content, cta_answer: { action_key, gap_code, value } }`（綁定後可加 `report_id`）；**不**再呼叫 `POST /profile/answers`（v1 `/chat` 仍用 profile/answers）；**不**把 lab_report chip 當純文字送出。自由文字 `{ text }`（綁定後可加 `report_id`）。回傳為一般 v2 turn（下一則單一 CTA）。**不**呼叫 `POST /conversation/{id}/goals`、**不**假寫 v1 conversation。

## Token

- Storage 鍵：`candor.guest.token`（常數 `TOKEN_STORAGE_KEY`）。
- guest 與 member 共用同一 user JWT 管道；註冊可原地升級同一 `user_id`。
- 只寫 `localStorage`；禁止 query／hash／log。
- `POST /auth/refresh` 在過期前換票（core 簽新 JWT，舊票仍有效至自身 `exp`，無 refresh-token 家族）；401 時停止重試，但**不可**只因 refresh 401 就清掉仍被 `/users/me` 接受的會員 token。整頁載入後 `ensureSession` 必須單飛；`issuedAt` 因 `skipHydrate` 為空時不得強制 refresh。

## 隱私權政策（公開）

- 端點：`GET /legal/privacy-policy`（`auth: false`），方法 `useCandorApi().getPrivacyPolicy()`。
- 成功 `data`：`{ title, body, version, updated_at }`；`body` 為繁中 Markdown。
- Cookie 同意鍵：`candor.privacy.consent.version`（`PRIVACY_CONSENT_VERSION_KEY`）＝使用者已同意的 `data.version`；版本變更須重新提示。

## 錯誤 envelope

成功：`{ "status": "success", "data": … }`。失敗：

```json
{
  "status": "failed",
  "error_message": "…",
  "error_code": "…",
  "error_data": null
}
```

依 `error_code`／HTTP 處理（見 spec 31）。常見：

| HTTP | 例 | Client 行為 |
|------|-----|-------------|
| 401 | 認證失敗 | 清 token 或導向登入 |
| 409 | `composition_changed` | 展示新組成，要求重新確認後再建單；不得沉默重送舊 hash |
| 409 | `already_member` | 註冊流程提示 |
| 422 | 驗證／`claim_blocked` | 標示欄位；ClaimGuard 命中不得改寫建議來源文案 |
| 429 | 限流 | 尊重 `Retry-After` |

`CandorApiError` 攜帶 `statusCode`、`error_code`、`error_data`。

## SSE

- 路徑：`POST /conversation/{id}/messages/stream`（本 FE 回聲 follow-up 只走 stream；非 stream `POST …/messages` 同契約欄位，見 candor-core draft #134）。
- Body：`{ "content": "…", "intent": "…" }`（`intent` 與 `content` 同層；`buildStreamRequestBody`／`useCandorApi.streamMessage`）。`POST /profile/answers` 成功後的回聲 follow-up 帶 `intent: "after_answer"`（例：`{ "content": "無", "intent": "after_answer" }`），供 core 跳過問卷推斷；未知 intent core 白名單會忽略。使用者自行打字、`path_switch`、goals、報告上傳確認句不帶；判讀 CTA 仍用既有 `intent: "interpret"`。
- `claim_guard=blocked`：顯示安全提示原文，清空已串流 delta。
- 不得為 SSE 另建 BFF 代理（除非日後 core ADR 明確允許）。

## 下單與付款

- 建單帶建議回傳的 package 識別與 `composition_hash`（欄位以 OpenAPI 為準）。
- **整瓶加購（bottle_addon）**（OpenAPI `schemas.yaml`／ADR 0035／0036）：
  - `POST /recommendations` → `addons[]`＝`RecommendationBottleAddon`（`sellable_item_id`／`sellable_item_code`／`sellable_item_name`／`bottle_price`／`qty`／`reason`）。
  - `GET /checkout/preview?addon_codes=`（mode=ai）→ 金額在 **`ai.*`**：`ai.price`（方案）、`ai.bottle_addons[]`（`BottleAddonSnapshot`：`sellable_item_code`／`sellable_item_name`／`qty`／`bottle_price`／`amount`）、`ai.addon_subtotal`、`ai.amount_total`（＝price＋addon_subtotal；運費見頂層 `shipping.fee`）。前端不自算、不讀不存在的頂層 `package_subtotal`。
  - 建單 `lines`：`kind=package` ＋ `kind=bottle_addon`（`sellable_item_code`＋可選 `qty=1`）。
  - 訂單詳情：`package_amount`／`addon_amount`／`amount_total`／`bottle_addons[]`；畫面拆方案與加購；退款僅整筆。
- Sandbox：跟隨 `payment.redirect_url` 整頁導轉；callback 只打 core。
- **不得**實作或呼叫 `POST /payments/{provider}/callback`。

## 專家方案（spec 33 — core #143）

- 完成 CTA：usable `reply_actions.offer_recommend`（`mode=view_recommendations`）；首按 `POST /conversations/{id}/completion-choice` body `{}` → `recordCompletionChoice()`。B／C 必填問完後 core 可每輪回完成 CTA——FE 只投影**各則自己的** RA（不合併／去重／因舊訊息未答而隱藏）。core #186：歷史 `interaction.round_status=historical` 時保留 CTA 狀態；作答 `POST /profile/answers`／`…/path`／`…/goals` 可帶 `source_message_id`；`409 stale_cta` 重拉 `GET …/messages`。
- 結帳預覽：`GET /checkout/preview?conversation_id&mode=ai|expert&package_plan_code?` → `getCheckoutPreview()`。
  - `mode=ai`：方案組成以回傳 `ai`（含 `items[]`＝`RecommendationPackageItem`）為準；**不得**再沿用 `POST /recommendations`。缺 `conversation_id`（用戶端）或 preview **422** `invalid_request` → 同一錯誤態（回對話）。切換 `package_plan_code` 重打 preview。
  - `mode=expert`：上架 `expert_plans`、`preselect_expert_plan_code`（僅一筆上架時）；關掉下架提示後的重新載入 `skipPreselect`（規則 31；使用者自行重整仍可依 core 單筆預選）。每筆可帶選填 `package_plan_name_zh`／`package_plan_name_en`（可 null；legacy 缺欄時卡片不顯示「含保健品方案」列）；英文標題優先 `name_en`→`name_zh`，內含方案名優先 `package_plan_name_en`→`package_plan_name_zh`→`package_plan_code`。上架兩筆以上時不自動預選（維持現況）。
  - `payment_methods[].status=coming_soon` → i18n `checkout.payment.coming_soon`；運費用 `shipping.fee`／`shipping.free`。
  - `block.code`：`expert_case_exists`／`no_expert_plans`；`checkout_locked`＋`checkout_lock_reason`。
  - **422** `questionnaire_incomplete`（core #145 `92e7bbc`；`mode=expert` preview 與 expert_plan 建單）：`error_data.missing_fields`＋`error_data.conversation_id` → 錯誤態（文案 `checkout.questionnaireIncomplete`）；「回到對話」優先用 `error_data.conversation_id`（否則 journey）；`missing_fields` **只存不顯示**（Irice 定案）；不接 `POST /order/{id}/expert-case/retry`。
  - **409** `conversation_already_ordered`（core #146；僅「對話已有已付款專家方案單」，含已付但建案失敗；`mode=expert` preview 與 expert_plan 建單）：`error_data` 容錯讀 `conversation_id`／`order_id`／`order_no`／`expert_case_id`（案件未建時可不帶）→ 錯誤態（`checkout.conversationAlreadyOrdered`）；有 `order_id` → CTA `/app/orders/{order_id}`（`checkout.conversationAlreadyOrderedCtaOrder`）；無 `order_id` 才回對話（優先 `error_data.conversation_id`，否則 journey；`checkout.conversationAlreadyOrderedCtaChat`）。
  - **未付款／pending／failed／expired 舊單**（core #146；Irice 06:00）：`mode=expert` preview **200** 帶 `existing_order: { order_id, order_no, expert_plan_code?, payment_status? } | null`（無則 `null`；`mode=ai` 固定 `null`）。有 `order_id` → 結帳 gate（`checkout.existingOrderRepay`）CTA 導 `/app/orders/{order_id}` 用訂單頁「重新付款」（`canRepayOrder` 含 `pending`）；缺 `order_id` 但有 `expert_plan_code` → 留在結帳並鎖定方案。同單 `POST /orders` → **201** 一般付款導轉亦可。`expert_plan_reuse_mismatch` **已退役**（legacy 409 若仍出現則 fallback 同 repay gate）。`conversation_case_exists`／retry **先不做**。
  - **409** `conversation_order_closed`（Irice 06:27；對話訂單已取消／退款，不可再開新單）：`error_data` 容錯讀 `conversation_id`／`order_id`／`order_no`／`reason` → 錯誤態（`checkout.conversationOrderClosed`）；CTA「開新對話」（`checkout.conversationOrderClosedCta`）→ `journey.clearSession()`＋導 `/chat`（同 `ChatPanel.resetConversation` 核心，無 confirm）。
- 建單：按「確認付款」才 `POST /orders`（expert：`kind=expert_plan`＋`expert_plan_code`）；不下草稿。下架 → `422` `expert_plan_inactive`。
- 定稿只讀：畫面在 `/app/expert-cases/{conversation_id}`；`GET /conversation/{id}/expert-review` → `getExpertReview()`，有 `order_id` 時另 `GET /order/{id}/finalized-plan` → `getFinalizedPlan()`。入口：訂單詳情「查看定稿方案」（帶該案 `conversation_id`）；健康頁不列專家案件、**無**頁首單獨 CTA。
- 報告列表：`GET /health-reports?limit=5&offset=` → `listHealthReports({ limit, offset })`；回應 `reports`＋`total`；健康頁每頁 5 份。
- 退款申請：`POST /order/{id}/refund-request` → `createRefundRequest()`；閘門以 `refund_blocked_reason` 為準（`not_yet_reviewed`／`picking_started`／`already_shipped`／`refund_rejected`／`refund_request_exists`）；專家單開始理貨前（shipment null）且定稿後才可申請。

## 通知 inbox（member）

- `GET /notifications` → `listNotifications()`；`data.notifications[]`（`id`、`type`／`event`、`title`、`body`、`created_at`、`read_at`、`deep_link`）。
- `GET /notifications/unread-count` → `getNotificationsUnreadCount()`；`data.unread_count`（FE badge 封頂 99+）。
- `POST /notifications/{id}/read` → `markNotificationRead(id)`；點列才呼叫，進列表不自動已讀。
- Guest／非 member：`403` `member_required`；頁面走 AuthGate，不把 inbox 當 guest API。

## OpenAPI 消費

現階段手寫 composables 對齊 [openapi-public.yaml](https://github.com/DaydreamLab/candor-core/blob/main/docs/api/openapi-public.yaml)。變更 API 時：core 文件優先 → 再改本 client。Codegen 列 roadmap Backlog。

## 相關

- 畫面：[10-screens.md](10-screens.md)
- 架構：[../01-architecture.md](../01-architecture.md)
- 進度：[../03-progress.md](../03-progress.md)
