import { expect, test } from '@nuxt/test-utils/playwright'
import { e2eArtifactPath } from './helpers/artifacts-dir'
import { mockCandorAuth } from './mock-candor-auth'
import { mockAgentV2Api } from './mock-agent-v2'

const REPORT_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

test.beforeEach(async ({ page }) => {
  await mockCandorAuth(page, { asMember: true })
  await page.addInitScript(() => {
    localStorage.removeItem('candor.agent.v2.conversationId')
  })
})

test('agent v2 ready state shows offer_recommend from actions on /chat/v2', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'ready')
  await page.setViewportSize({ width: 390, height: 844 })
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('agent-v2-page')).toBeVisible()
  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })

  // LY5: greeting + actions hydrate on create (no need to send first).
  const offer = page.getByTestId('chat-view-recommend')
  await expect(offer).toBeVisible({ timeout: 15_000 })
  await expect(offer).toHaveText('取得專屬保健品方案')
  await expect(page.getByTestId('chat-last-reply')).toContainText('三要件')

  const input = page.getByTestId('chat-input')
  await expect(input).toBeEnabled({ timeout: 15_000 })
  await input.fill('我想取得方案')
  await page.getByTestId('chat-send').click()
  await expect(page.getByTestId('chat-view-recommend')).toBeVisible({ timeout: 15_000 })

  await page.screenshot({
    path: e2eArtifactPath('agent-v2-ready-390.png'),
    fullPage: true
  })

  await page.getByTestId('chat-view-recommend').click()
  await expect(page).toHaveURL(/\/app\/recommendations/, { timeout: 15_000 })
  await expect(page).toHaveURL(/agent_v2_conversation_id=/, { timeout: 5_000 })
  await expect(page).toHaveURL(/flow=standard/)
})

test('agent v2 reload restores greeting actions from GET hydrate', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'ready')
  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-view-recommend')).toBeVisible({ timeout: 15_000 })

  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('agent-v2-page')).toBeVisible()
  await expect(page.getByTestId('chat-view-recommend')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-last-reply')).toContainText('三要件')
})

test('agent v2 failed message shows retry CTA and recovers', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'fail_once')
  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-input')).toBeEnabled({ timeout: 15_000 })

  await page.getByTestId('chat-input').fill('這次會失敗一次')
  await page.getByTestId('chat-send').click()

  const retry = page.getByTestId('chat-report-retry')
  await expect(retry).toBeVisible({ timeout: 15_000 })
  await expect(retry).toHaveText('再試一次')
  await retry.click()

  await expect(page.getByTestId('chat-transcript')).toContainText('已收到', {
    timeout: 15_000
  })
  await expect(page.getByTestId('chat-view-recommend')).toBeVisible({ timeout: 15_000 })
})

/**
 * Beta run31: dismiss「重新開始」confirm, then send another message whose
 * POST …/messages 200 arrives after a delay — reply must render and
 *「正在整理回覆」must clear. Conversation id must stay the same (not reset).
 */
test('agent v2 dismiss reset confirm then delayed reply still clears thinking', async ({
  page,
  goto
}) => {
  test.setTimeout(60_000)
  await mockAgentV2Api(page, 'ready')
  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-input')).toBeEnabled({ timeout: 15_000 })

  await page.getByTestId('chat-input').fill('第一則正常訊息')
  await page.getByTestId('chat-send').click()
  await expect(page.getByTestId('chat-transcript')).toContainText('已收到', {
    timeout: 15_000
  })
  await expect(page.getByTestId('chat-thinking')).toHaveCount(0)

  const conversationIdBefore = await page.evaluate(() =>
    localStorage.getItem('candor.agent.v2.conversationId')
  )
  expect(conversationIdBefore).toBeTruthy()

  page.once('dialog', async (dialog) => {
    expect(dialog.type()).toBe('confirm')
    await dialog.dismiss()
  })
  await page.getByTestId('chat-reset').click()

  // Dismiss leaves the same conversation; transcript still has the first turn.
  await expect(page.getByTestId('chat-transcript')).toContainText('第一則正常訊息')
  const conversationIdAfterDismiss = await page.evaluate(() =>
    localStorage.getItem('candor.agent.v2.conversationId')
  )
  expect(conversationIdAfterDismiss).toBe(conversationIdBefore)

  // Second POST …/messages: 200 with reply after a delay (run31 ~15s shape).
  let delayedPosts = 0
  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback()
      return
    }
    delayedPosts += 1
    await new Promise(resolve => setTimeout(resolve, 1500))
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'success',
        data: {
          conversation_id: conversationIdBefore,
          state: 'cta_offered',
          missing: [],
          reply: { text: '維生素D建議攝取量依個人狀況而定，一般成人約每日 800–2000 IU。' },
          actions: [{ key: 'offer_recommend', label: '取得專屬保健品方案' }]
        }
      })
    })
  })

  await page.getByTestId('chat-input').fill('維生素D建議攝取多少？')
  await page.getByTestId('chat-send').click()
  await expect(page.getByTestId('chat-thinking')).toBeVisible({ timeout: 5_000 })

  await expect(page.getByTestId('chat-last-reply')).toContainText('維生素D建議攝取量', {
    timeout: 15_000
  })
  await expect(page.getByTestId('chat-thinking')).toHaveCount(0)
  await expect(page.getByTestId('chat-view-recommend')).toBeVisible()
  expect(delayedPosts).toBeGreaterThanOrEqual(1)

  const conversationIdFinal = await page.evaluate(() =>
    localStorage.getItem('candor.agent.v2.conversationId')
  )
  expect(conversationIdFinal).toBe(conversationIdBefore)
})

test('agent v2 shows citations and expert booking from actions (LY6)', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'citations')
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('agent-v2-citations')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('agent-v2-citation')).toContainText('維生素 D')
  await expect(page.getByTestId('chat-expert-booking')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-view-recommend')).toBeVisible()
})

test('agent v2 dock explainHighlights POSTs explain_highlights action (LY6)', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'citations')

  await page.route('**/api/v1/health-reports**', async (route) => {
    const request = route.request()
    if (request.method() !== 'GET') {
      await route.fallback()
      return
    }
    const path = new URL(request.url()).pathname.replace(/\/$/, '')
    const ok = (data: unknown) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'success', data })
    })
    if (path.endsWith('/health-reports')) {
      await ok({
        reports: [{
          id: REPORT_ID,
          status: 'ready',
          created_at: '2026-01-01T00:00:00Z',
          page_count: 1
        }],
        total: 1
      })
      return
    }
    if (path.endsWith(`/health-reports/${REPORT_ID}`)) {
      await ok({
        id: REPORT_ID,
        status: 'ready',
        page_count: 1,
        extraction_confidence: 0.9,
        results: [{
          id: 'result-v2-explain-1',
          raw_name: 'Vitamin D3',
          name_zh: '維生素 D3',
          value_numeric: 31.8,
          unit: 'ng/mL',
          ref_low: 50,
          ref_high: 80,
          range_status: 'low'
        }]
      })
      return
    }
    await route.fallback()
  })

  let explainPosted = false
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !req.url().includes('/api/v2/conversations/')) {
      return
    }
    if (!req.url().includes('/actions')) {
      return
    }
    try {
      const body = req.postDataJSON() as { key?: string }
      if (body?.key === 'explain_highlights') {
        explainPosted = true
      }
    } catch {
      // ignore
    }
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-report-interpret')).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('chat-report-interpret').click()
  await expect(page.getByTestId('chat-transcript')).toContainText('報告重點說明', {
    timeout: 15_000
  })
  expect(explainPosted).toBe(true)
})

test('agent v2 shows ReportDataDock with explainHighlights when a report exists', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'ready')

  // Prefer GET /health-reports list → GET /{id} (v1 read APIs). Register after
  // mockCandorAuth so these handlers win (Playwright LIFO).
  await page.route('**/api/v1/health-reports**', async (route) => {
    const request = route.request()
    if (request.method() !== 'GET') {
      await route.fallback()
      return
    }
    const path = new URL(request.url()).pathname.replace(/\/$/, '')
    const ok = (data: unknown) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'success', data })
    })

    if (path.endsWith('/health-reports')) {
      await ok({
        reports: [{
          id: REPORT_ID,
          status: 'ready',
          created_at: '2026-01-01T00:00:00Z',
          page_count: 1
        }],
        total: 1
      })
      return
    }

    if (path.endsWith(`/health-reports/${REPORT_ID}`)) {
      await ok({
        id: REPORT_ID,
        status: 'ready',
        page_count: 1,
        extraction_confidence: 0.9,
        results: [{
          id: 'result-v2-dock-1',
          raw_name: 'Vitamin D3',
          name_zh: '維生素 D3',
          value_numeric: 31.8,
          unit: 'ng/mL',
          ref_low: 50,
          ref_high: 80,
          range_status: 'low'
        }]
      })
      return
    }

    await route.fallback()
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('agent-v2-page')).toBeVisible()
  await expect(page.getByTestId('chat-report-dock')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-report-interpret')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-report-interpret')).toHaveText('請助理說明重點')
  await expect(page.getByTestId('chat-report-interpret')).toBeEnabled()

  await page.screenshot({
    path: e2eArtifactPath('agent-v2-report-dock-390.png'),
    fullPage: true
  })
})

test('agent v2 gathering state has no offer_recommend until backend sends it', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'gathering')
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })

  await page.getByTestId('chat-input').fill('先聊聊')
  await page.getByTestId('chat-send').click()
  await expect(page.getByTestId('chat-transcript')).toContainText('先聊聊')
  await expect(page.getByTestId('chat-view-recommend')).toHaveCount(0)
})

test('agent v2 projects ask_vitals／ask_report／confirm_report_date from actions', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'collecting_actions')
  await page.setViewportSize({ width: 390, height: 844 })
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('chat-input').fill('開始補資料')
  await page.getByTestId('chat-send').click()

  // AskVitals card (age picker) from ask_vitals action.
  await expect(page.getByTestId('chat-vitals-age-picker')).toBeVisible({ timeout: 15_000 })
  // ask_report paints upload CTA (disabled until LY2 enables canOfferUpload for v2).
  await expect(page.getByTestId('chat-message-upload')).toBeVisible({ timeout: 15_000 })
  // confirm_report_date chip → POST /actions only.
  const confirmDate = page.getByTestId('chat-quiz-option-confirm_report_date')
  await expect(confirmDate).toBeVisible({ timeout: 15_000 })
  await confirmDate.click()
  await expect(page.getByTestId('chat-transcript')).toContainText('報告日期已記下', {
    timeout: 15_000
  })
  await expect(page.getByTestId('chat-view-recommend')).toHaveCount(0)

  await page.screenshot({
    path: e2eArtifactPath('agent-v2-collecting-actions-390.png'),
    fullPage: true
  })
})

test('agent v2 ask_goals shows zh labels, multi-select, and confirm', async ({ page, goto }) => {
  await mockAgentV2Api(page, 'goals')
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })
  // Greeting ask_goals: Chinese labels (not raw codes), confirm present.
  const sleep = page.getByTestId('chat-quiz-option-sleep')
  const weight = page.getByTestId('chat-quiz-option-weight_loss')
  await expect(sleep).toBeVisible({ timeout: 15_000 })
  await expect(sleep).toHaveText('睡眠')
  await expect(weight).toHaveText('減重')
  await expect(page.getByTestId('chat-quiz-option-immune_boost')).toHaveText('免疫提升')
  await expect(page.getByTestId('chat-quiz-option-cognitive_function')).toHaveText('認知功能')
  await expect(page.getByTestId('chat-quiz-option-gastrointestinal')).toHaveText('腸胃道')
  await expect(page.getByTestId('chat-quiz-confirm')).toBeVisible()

  // Multi-select: chips toggle until confirm; no submit on chip tap alone.
  await sleep.click()
  await expect(sleep).toHaveClass(/is-selected/)
  await weight.click()
  await expect(weight).toHaveClass(/is-selected/)
  await expect(sleep).toHaveClass(/is-selected/)
  await expect(page.getByTestId('chat-quiz-confirm')).toBeEnabled()
})

test('agent v2 CTA answers POST messages with cta_answer (never /profile/answers)', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'goals')

  let sawProfileAnswers = false
  let sawV1Conversation = false
  const messageBodies: Array<Record<string, unknown>> = []

  await page.route('**/api/v1/conversation**', async (route) => {
    sawV1Conversation = true
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'failed',
        error_message: 'v2 must not call v1 conversation',
        error_code: 'forbidden'
      })
    })
  })

  await page.route('**/api/v1/profile/answers', async (route) => {
    if (route.request().method() === 'POST') {
      sawProfileAnswers = true
    }
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'failed',
        error_message: 'v2 must not call profile/answers',
        error_code: 'forbidden'
      })
    })
  })

  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST') {
      messageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    }
    await route.fallback()
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })

  // Goals: zh labels → confirm → user bubble + cta_answer message.
  await expect(page.getByTestId('chat-quiz-option-sleep')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-sleep')).toHaveText('睡眠')
  await page.getByTestId('chat-quiz-option-sleep').click()
  await page.getByTestId('chat-quiz-option-weight_loss').click()
  await page.getByTestId('chat-quiz-confirm').click()

  await expect.poll(() => messageBodies.length).toBe(1)
  expect(messageBodies[0]).toEqual({
    content: '睡眠、減重',
    cta_answer: {
      action_key: 'ask_goals',
      gap_code: 'goals',
      value: ['sleep', 'weight_loss']
    }
  })
  await expect(page.getByTestId('chat-transcript')).toContainText('睡眠、減重', {
    timeout: 15_000
  })
  // Next CTA: sex with zh labels; prior goals CTA grey-retained (only one active).
  await expect(page.getByTestId('chat-quiz-option-male')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-male')).toHaveText('生理男')
  await expect(page.getByTestId('chat-quiz-option-female')).toHaveText('生理女')
  await expect(page.getByTestId('chat-quiz-option-male')).toBeEnabled()
  await expect(page.getByTestId('chat-quiz-option-sleep')).toBeDisabled()
  await expect(page.getByTestId('chat-quiz-confirm')).toBeDisabled()

  // Sex pick → second cta_answer message.
  await page.getByTestId('chat-quiz-option-male').click()
  await expect.poll(() => messageBodies.length).toBe(2)
  expect(messageBodies[1]).toEqual({
    content: '生理男',
    cta_answer: {
      action_key: 'choose_option',
      gap_code: 'sex',
      value: 'male'
    }
  })
  await expect(page.getByTestId('chat-transcript')).toContainText('生理男', {
    timeout: 15_000
  })

  // Vitals age → third cta_answer message.
  const ageCard = page.getByTestId('chat-last-reply').getByTestId('chat-vitals-card')
  await expect(ageCard).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('chat-last-reply').getByTestId('chat-vitals-confirm').click()
  await expect.poll(() => messageBodies.length).toBe(3)
  const vitalsBody = messageBodies[2]!
  expect(vitalsBody.content).toMatch(/^\d+$/)
  expect(vitalsBody.cta_answer).toMatchObject({
    action_key: 'ask_vitals',
    gap_code: 'age'
  })
  expect(typeof (vitalsBody.cta_answer as { value: unknown }).value).toBe('number')
  await expect(page.getByTestId('chat-transcript')).toContainText(String(vitalsBody.content), {
    timeout: 15_000
  })
  // Next vitals CTA (height) is the active current card on the latest reply.
  const heightCard = page.getByTestId('chat-last-reply').getByTestId('chat-vitals-card')
  await expect(heightCard).toBeVisible({ timeout: 15_000 })
  await expect(heightCard).toHaveAttribute('data-vitals-field', 'height')
  await expect(heightCard).toHaveClass(/is-current/)

  expect(sawProfileAnswers).toBe(false)
  expect(sawV1Conversation).toBe(false)
})

test('agent v2 report question shows chips only (no upload)', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'report')
  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })

  const last = page.getByTestId('chat-last-reply')
  await expect(last).toContainText('是否有血檢或健檢報告？', { timeout: 15_000 })
  await expect(last.getByTestId('chat-quiz-option-within_6m')).toHaveText('半年內')
  await expect(last.getByTestId('chat-quiz-option-within_1y')).toHaveText('一年內')
  await expect(last.getByTestId('chat-quiz-option-1_to_3y')).toHaveText('三年內')
  await expect(last.getByTestId('chat-quiz-option-over_3y')).toHaveText('三年以上')
  await expect(last.getByTestId('chat-quiz-option-none')).toHaveText('無')
  await expect(last.getByTestId('chat-message-upload')).toHaveCount(0)
  await expect(page.getByTestId('chat-quiz-confirm')).toHaveCount(0)

  // Hydrate keeps zh labels; still no upload without ask_report.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('agent-v2-page')).toBeVisible()
  const afterReload = page.getByTestId('chat-last-reply')
  await expect(afterReload).toContainText('是否有血檢或健檢報告？', { timeout: 15_000 })
  await expect(afterReload.getByTestId('chat-quiz-option-within_6m')).toHaveText('半年內')
  await expect(afterReload.getByTestId('chat-message-upload')).toHaveCount(0)
})

test('agent v2 report within_6m shows ask_report upload alone', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'report')
  const messageBodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST') {
      messageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    }
    await route.fallback()
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  const last = page.getByTestId('chat-last-reply')
  await expect(last.getByTestId('chat-quiz-option-within_6m')).toBeVisible({ timeout: 15_000 })
  await expect(last.getByTestId('chat-message-upload')).toHaveCount(0)

  await last.getByTestId('chat-quiz-option-within_6m').click()
  await expect.poll(() => messageBodies.length).toBe(1)
  expect(messageBodies[0]).toEqual({
    content: '半年內',
    cta_answer: {
      action_key: 'choose_option',
      gap_code: 'lab_report',
      value: 'within_6m'
    }
  })

  const next = page.getByTestId('chat-last-reply')
  await expect(next).toContainText('請上傳您的報告', { timeout: 15_000 })
  await expect(next.getByTestId('chat-message-upload')).toBeVisible()
  await expect(next.getByTestId('chat-quiz-option-within_6m')).toHaveCount(0)
  await expect(next.getByTestId('chat-quiz-option-none')).toHaveCount(0)
  await expect(next.getByTestId('chat-quiz-option-upload_report')).toHaveCount(0)
})

test('agent v2 ask_report upload shows even when member has historical ready report', async ({
  page,
  goto
}) => {
  // Member history restores ReportDataDock (journey.hasAnalysis=true) but this
  // conversation is unbound — core still sends ask_report and the bubble CTA
  // must paint.
  const historicalReportId = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
  await mockAgentV2Api(page, 'report')

  await page.addInitScript((reportId) => {
    localStorage.setItem('candor.unpaid.journey', JSON.stringify({
      conversationId: null,
      reportId,
      hasAnalysis: true,
      reportDockOpen: false,
      reportDockCollapsed: true,
      reportInterpretSent: true,
      reportAskActive: false,
      conversationPath: null,
      messages: []
    }))
    localStorage.removeItem('candor.agent.v2.boundReportByConversation')
  }, historicalReportId)

  await page.route('**/api/v1/health-reports**', async (route) => {
    const request = route.request()
    if (request.method() !== 'GET') {
      await route.fallback()
      return
    }
    const path = new URL(request.url()).pathname.replace(/\/$/, '')
    const ok = (data: unknown) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'success', data })
    })
    if (path.endsWith('/health-reports')) {
      await ok({
        reports: [{
          id: historicalReportId,
          status: 'ready',
          created_at: '2026-01-01T00:00:00Z',
          page_count: 1
        }],
        total: 1
      })
      return
    }
    if (path.endsWith(`/health-reports/${historicalReportId}`)) {
      await ok({
        id: historicalReportId,
        status: 'ready',
        page_count: 1,
        extraction_confidence: 0.9,
        results: []
      })
      return
    }
    await route.fallback()
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-report-dock')).toBeVisible({ timeout: 15_000 })

  const last = page.getByTestId('chat-last-reply')
  await expect(last.getByTestId('chat-quiz-option-within_6m')).toBeVisible({ timeout: 15_000 })
  await last.getByTestId('chat-quiz-option-within_6m').click()

  const next = page.getByTestId('chat-last-reply')
  await expect(next).toContainText('請上傳您的報告', { timeout: 15_000 })
  await expect(next.getByTestId('chat-message-upload')).toBeVisible({ timeout: 15_000 })
})

test('agent v2 report none sends cta_answer then LabFollowup (no re-ask)', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'report')

  let sawProfileAnswers = false
  const messageBodies: Array<Record<string, unknown>> = []

  await page.route('**/api/v1/profile/answers', async (route) => {
    if (route.request().method() === 'POST') {
      sawProfileAnswers = true
    }
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'failed',
        error_message: 'v2 must not call profile/answers',
        error_code: 'forbidden'
      })
    })
  })

  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST') {
      messageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    }
    await route.fallback()
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  const last = page.getByTestId('chat-last-reply')
  await expect(last.getByTestId('chat-quiz-option-none')).toBeVisible({ timeout: 15_000 })
  await expect(last.getByTestId('chat-message-upload')).toHaveCount(0)

  await last.getByTestId('chat-quiz-option-none').click()
  await expect.poll(() => messageBodies.length).toBe(1)
  expect(messageBodies[0]).toEqual({
    content: '無',
    cta_answer: {
      action_key: 'choose_option',
      gap_code: 'lab_report',
      value: 'none'
    }
  })
  await expect(page.getByTestId('chat-transcript')).toContainText('無', { timeout: 15_000 })

  const next = page.getByTestId('chat-last-reply')
  await expect(next).toContainText('如果去做一次檢查，之後可以更清楚各項指標。', {
    timeout: 15_000
  })
  await expect(next.getByTestId('chat-quiz-option-none')).toHaveCount(0)
  await expect(next.getByTestId('chat-quiz-option-within_6m')).toHaveCount(0)
  await expect(next.getByTestId('chat-message-upload')).toHaveCount(0)
  await expect(next.getByTestId('chat-quiz-option-upload_report')).toHaveText('上傳近期報告')
  await expect(next.getByTestId('chat-quiz-option-go_checkup')).toHaveText('去做檢查')
  await expect(next.getByTestId('chat-quiz-option-continue')).toHaveText('繼續健康諮詢')

  expect(sawProfileAnswers).toBe(false)
})

test('agent v2 hydrate keeps zh CTA labels; multi-select confirm still works', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'goals')

  let sawProfileAnswers = false
  const messageBodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v1/profile/answers', async (route) => {
    if (route.request().method() === 'POST') {
      sawProfileAnswers = true
    }
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'failed',
        error_message: 'v2 must not call profile/answers',
        error_code: 'forbidden'
      })
    })
  })
  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST') {
      messageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    }
    await route.fallback()
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-quiz-option-sleep')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-sleep')).toHaveText('睡眠')
  await expect(page.getByTestId('chat-quiz-confirm')).toBeVisible()

  // Refresh while still on goals: zh labels + multi-select + confirm still work.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('agent-v2-page')).toBeVisible()
  await expect(page.getByTestId('chat-quiz-option-sleep')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-sleep')).toHaveText('睡眠')
  await expect(page.getByTestId('chat-quiz-option-weight_loss')).toHaveText('減重')
  await expect(page.getByTestId('chat-quiz-option-immune_boost')).toHaveText('免疫提升')
  await expect(page.getByTestId('chat-quiz-confirm')).toBeVisible()
  await page.getByTestId('chat-quiz-option-sleep').click()
  await page.getByTestId('chat-quiz-option-weight_loss').click()
  await expect(page.getByTestId('chat-quiz-option-sleep')).toHaveClass(/is-selected/)
  await expect(page.getByTestId('chat-quiz-option-weight_loss')).toHaveClass(/is-selected/)
  await page.getByTestId('chat-quiz-confirm').click()

  await expect(page.getByTestId('chat-quiz-option-male')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-male')).toHaveText('生理男')
  await expect(page.getByTestId('chat-quiz-option-sleep')).toBeDisabled()

  // GET hydrate after answer: next CTA still zh (not codes).
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('agent-v2-page')).toBeVisible()
  await expect(page.getByTestId('chat-quiz-option-male')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-male')).toHaveText('生理男')
  await expect(page.getByTestId('chat-quiz-option-female')).toHaveText('生理女')
  await expect(page.getByTestId('chat-transcript')).toContainText('睡眠、減重')
  await expect(page.getByTestId('chat-quiz-option-male')).toBeEnabled()

  // After hydrate, sex pick still posts cta_answer (not profile/answers).
  await page.getByTestId('chat-quiz-option-female').click()
  await expect.poll(() => messageBodies.length).toBe(2)
  expect(messageBodies[1]).toEqual({
    content: '生理女',
    cta_answer: {
      action_key: 'choose_option',
      gap_code: 'sex',
      value: 'female'
    }
  })
  expect(sawProfileAnswers).toBe(false)
})

test('agent v2 sex CTA (kind:sex) answers with cta_answer, never plain text', async ({
  page,
  goto
}) => {
  // Real core shape: kind:"sex" + gaps + gap_code (not kind:"profile").
  await mockAgentV2Api(page, 'sex')

  const messageBodies: Array<Record<string, unknown>> = []
  let sawProfileAnswers = false

  await page.route('**/api/v1/profile/answers', async (route) => {
    if (route.request().method() === 'POST') {
      sawProfileAnswers = true
    }
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'failed',
        error_message: 'v2 must not call profile/answers',
        error_code: 'forbidden'
      })
    })
  })

  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST') {
      messageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    }
    await route.fallback()
  })

  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-quiz-option-male')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-quiz-option-male')).toHaveText('生理男')
  await expect(page.getByTestId('chat-quiz-option-female')).toHaveText('生理女')

  await page.getByTestId('chat-quiz-option-male').click()
  await expect.poll(() => messageBodies.length).toBe(1)
  expect(messageBodies[0]).toEqual({
    content: '生理男',
    cta_answer: {
      action_key: 'choose_option',
      gap_code: 'sex',
      value: 'male'
    }
  })
  // Must not fall through to plain-text { text } / { content } without cta_answer.
  expect(messageBodies[0]).not.toHaveProperty('text')
  await expect(page.getByTestId('chat-transcript')).toContainText('生理男', {
    timeout: 15_000
  })
  // Next CTA advances (profile written via cta_answer) — vitals age card.
  await expect(
    page.getByTestId('chat-last-reply').getByTestId('chat-vitals-card')
  ).toBeVisible({ timeout: 15_000 })
  expect(sawProfileAnswers).toBe(false)
})

test('agent v2 member upload uses v1 health-reports then refreshes v2 (no v1 conversation)', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'collecting_actions')

  const uploadedReportId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  let sawV1Conversation = false
  let sawHealthReportPost = false
  let v2MessageAfterUpload = false

  await page.route('**/api/v1/conversation**', async (route) => {
    sawV1Conversation = true
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'failed',
        error_message: 'v2 must not call v1 conversation',
        error_code: 'forbidden'
      })
    })
  })

  await page.route('**/api/v1/health-reports**', async (route) => {
    const request = route.request()
    const method = request.method()
    const path = new URL(request.url()).pathname.replace(/\/$/, '')
    const ok = (data: unknown, status = 200) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'success', data })
    })

    if (method === 'POST' && path.endsWith('/health-reports')) {
      sawHealthReportPost = true
      await ok({
        id: uploadedReportId,
        status: 'ready',
        page_count: 1
      }, 201)
      return
    }

    if (method === 'GET' && path.endsWith(`/health-reports/${uploadedReportId}`)) {
      await ok({
        id: uploadedReportId,
        status: 'ready',
        page_count: 1,
        results: [{
          id: 'result-upload-1',
          raw_name: 'Vitamin D3',
          name_zh: '維生素 D3',
          value_numeric: 31.8,
          unit: 'ng/mL',
          ref_low: 50,
          ref_high: 80,
          range_status: 'low'
        }]
      })
      return
    }

    if (method === 'GET' && path.endsWith('/health-reports')) {
      await ok({ reports: [], total: 0 })
      return
    }

    await route.fallback()
  })

  // After upload, v2 sendMessage should fire with report_id (bindAgentV2Report ack).
  const postUploadMessageBodies: Array<Record<string, unknown>> = []
  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST' && sawHealthReportPost) {
      v2MessageAfterUpload = true
      try {
        postUploadMessageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
      } catch {
        // ignore malformed body
      }
    }
    await route.fallback()
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await goto('/chat/v2', { waitUntil: 'hydration' })

  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('chat-input').fill('我要上傳')
  await page.getByTestId('chat-send').click()

  const uploadBtn = page.getByTestId('chat-message-upload')
  await expect(uploadBtn).toBeVisible({ timeout: 15_000 })
  await expect(uploadBtn).toBeEnabled()

  // Attach menu → PDF path (member).
  await uploadBtn.click()
  await expect(page.getByTestId('chat-attach-pdf')).toBeVisible({ timeout: 5_000 })
  await page.getByTestId('chat-attach-pdf').click()

  // Feed a fake PDF file into the hidden input (opened by pickPdf).
  await page.getByTestId('chat-upload-input').setInputFiles({
    name: 'report.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 fake')
  })

  await expect(page.getByTestId('chat-report-dock')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('chat-report-interpret')).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => sawHealthReportPost).toBe(true)
  await expect.poll(() => v2MessageAfterUpload).toBe(true)
  expect(sawV1Conversation).toBe(false)
  await expect.poll(() => postUploadMessageBodies.length).toBeGreaterThan(0)
  expect(postUploadMessageBodies[0]).toMatchObject({
    report_id: uploadedReportId
  })
})

test('agent v2 fresh conversation does not send stale report_id without upload', async ({
  page,
  goto
}) => {
  await mockAgentV2Api(page, 'gathering')

  const staleReportId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  const messageBodies: Array<Record<string, unknown>> = []

  await page.addInitScript((reportId) => {
    localStorage.setItem('candor.unpaid.journey', JSON.stringify({
      conversationId: null,
      reportId,
      hasAnalysis: true,
      reportDockOpen: false,
      reportDockCollapsed: false,
      reportInterpretSent: false,
      reportAskActive: false,
      conversationPath: null,
      messages: []
    }))
    // Stale bind from a previous conversation must not leak into a new one.
    localStorage.setItem(
      'candor.agent.v2.boundReportByConversation',
      JSON.stringify({ 'old-v2-conversation': reportId })
    )
  }, staleReportId)

  await page.route('**/api/v2/conversations/*/messages', async (route) => {
    if (route.request().method() === 'POST') {
      try {
        messageBodies.push(route.request().postDataJSON() as Record<string, unknown>)
      } catch {
        // ignore
      }
    }
    await route.fallback()
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await goto('/chat/v2', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 15_000 })

  await page.getByTestId('chat-input').fill('你好')
  await page.getByTestId('chat-send').click()

  await expect.poll(() => messageBodies.length).toBeGreaterThan(0)
  for (const body of messageBodies) {
    expect(body).not.toHaveProperty('report_id')
  }
})

test('existing home and chat surfaces have no agent v2 entry', async ({ page, goto }) => {
  await mockAgentV2Api(page, 'ready')
  await goto('/', { waitUntil: 'hydration' })
  await expect(page.getByTestId('agent-v2-page')).toHaveCount(0)
  await expect(page.locator('a[href*="/chat/v2"]')).toHaveCount(0)
  await expect(page.locator('a[href*="/app/v2"]')).toHaveCount(0)

  await goto('/chat', { waitUntil: 'hydration' })
  await expect(page.getByTestId('chat-transcript')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('a[href*="/chat/v2"]')).toHaveCount(0)
  await expect(page.locator('a[href*="/app/v2"]')).toHaveCount(0)
  await expect(page.getByTestId('agent-v2-page')).toHaveCount(0)
})
