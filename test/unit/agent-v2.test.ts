import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AGENT_V2_ASK_GOAL_KEY,
  AGENT_V2_ASK_GOALS_KEY,
  AGENT_V2_ASK_REPORT_KEY,
  AGENT_V2_ASK_VITALS_KEY,
  AGENT_V2_BOUND_REPORT_STORAGE_KEY,
  AGENT_V2_CHOOSE_OPTION_KEY,
  AGENT_V2_CONFIRM_REPORT_DATE_KEY,
  AGENT_V2_EXPLAIN_HIGHLIGHTS_KEY,
  AGENT_V2_OFFER_EXPERT_BOOKING_KEY,
  AGENT_V2_OFFER_RECOMMEND_KEY,
  AGENT_V2_PROPOSE_EXPERT_BOOKING_KEY,
  AGENT_V2_RECOMMENDATIONS_PATH,
  AGENT_V2_REQUIREMENTS,
  AGENT_V2_SHOW_CITATIONS_KEY,
  agentV2ActionsToReplyActions,
  agentV2ApiBase,
  agentV2RequirementDone,
  boundReportIdForConversation,
  buildAgentV2CtaMessageBody,
  buildAgentV2CtaSubmitBody,
  buildAgentV2ProfileChoiceCtaBody,
  buildAgentV2TextMessageBody,
  clearBoundReportForConversation,
  extractAgentV2Citations,
  hydrateAgentV2Messages,
  isAgentV2EnabledFlag,
  isAgentV2ProfileCtaChooseOption,
  isConfirmReportDateAction,
  isOfferRecommendAction,
  normalizeAgentV2Actions,
  normalizeAgentV2Missing,
  parseAgentV2BoundReportMap,
  pickReadyHealthReportId,
  resolveAgentV2ProfileCtaGapCode,
  setBoundReportForConversation
} from '../../app/utils/agent-v2'
import {
  isAgentV2StreamingFlag,
  isAgentV2TurnPayload
} from '../../app/utils/agent-v2-stream'

describe('agent-v2 helpers', () => {
  it('parses the feature flag as opt-in (default off)', () => {
    expect(isAgentV2EnabledFlag(undefined)).toBe(false)
    expect(isAgentV2EnabledFlag(false)).toBe(false)
    expect(isAgentV2EnabledFlag('0')).toBe(false)
    expect(isAgentV2EnabledFlag('')).toBe(false)
    expect(isAgentV2EnabledFlag(true)).toBe(true)
    expect(isAgentV2EnabledFlag('1')).toBe(true)
    expect(isAgentV2EnabledFlag(1)).toBe(true)
  })

  it('derives /api/v2 from the v1 apiBase', () => {
    expect(agentV2ApiBase('http://localhost:8080/api/v1')).toBe(
      'http://localhost:8080/api/v2'
    )
    expect(agentV2ApiBase('https://api.example.com/api/v1/')).toBe(
      'https://api.example.com/api/v2'
    )
    expect(agentV2ApiBase('https://api.example.com/api/v3')).toBe(
      'https://api.example.com/api/v2'
    )
  })

  it('normalizes missing requirements and action buttons from backend only', () => {
    expect(normalizeAgentV2Missing(['goals', 'profile', 'nope', 'goals']))
      .toEqual(['goals', 'profile'])
    expect(normalizeAgentV2Missing(null)).toEqual([])
    expect(normalizeAgentV2Actions([
      { key: 'offer_recommend', label: '取得專屬保健品方案' },
      { key: ' ', label: 'x' },
      { key: 'ask_more', label: '再聊聊' },
      {
        key: 'ask_vitals',
        label: '基本身體資料',
        payload: { fields: ['age', 'height'] }
      },
      null
    ])).toEqual([
      { key: 'offer_recommend', label: '取得專屬保健品方案' },
      { key: 'ask_more', label: '再聊聊' },
      {
        key: 'ask_vitals',
        label: '基本身體資料',
        payload: { fields: ['age', 'height'] }
      }
    ])
  })

  it('tracks three-requirement progress from missing only', () => {
    expect(AGENT_V2_REQUIREMENTS).toEqual(['profile', 'report', 'goals'])
    expect(agentV2RequirementDone('profile', ['report', 'goals'])).toBe(true)
    expect(agentV2RequirementDone('report', ['report', 'goals'])).toBe(false)
    expect(agentV2RequirementDone('goals', [])).toBe(true)
  })

  it('routes offer_recommend to the existing recommendations page', () => {
    expect(AGENT_V2_OFFER_RECOMMEND_KEY).toBe('offer_recommend')
    expect(AGENT_V2_RECOMMENDATIONS_PATH).toBe('/app/recommendations')
    expect(isOfferRecommendAction({ key: 'offer_recommend' })).toBe(true)
    expect(isOfferRecommendAction({ key: 'other' })).toBe(false)
    expect(isConfirmReportDateAction({ key: AGENT_V2_CONFIRM_REPORT_DATE_KEY })).toBe(true)
  })

  it('maps offer_recommend actions into reply_actions for ChatPanel／TurnActions', () => {
    expect(agentV2ActionsToReplyActions([])).toBeNull()
    expect(agentV2ActionsToReplyActions([{ key: 'ask_more', label: '再聊聊' }])).toBeNull()
    expect(agentV2ActionsToReplyActions([
      { key: 'offer_recommend', label: '取得專屬保健品方案' }
    ])).toEqual({
      schema_version: '0.1',
      source: 'semantic_judgment',
      adaptor: 'llm',
      degraded: false,
      error: null,
      actions: [{
        type: 'offer_recommend',
        payload: {
          mode: 'view_recommendations',
          label: '取得專屬保健品方案',
          path: '/app/recommendations'
        }
      }]
    })
  })

  it('projects ask_vitals／ask_report／ask_goal／choose_option／confirm_report_date', () => {
    const projected = agentV2ActionsToReplyActions([
      { key: AGENT_V2_ASK_VITALS_KEY, label: '身體資料', payload: { fields: ['age'] } },
      { key: AGENT_V2_ASK_REPORT_KEY, label: '上傳報告' },
      { key: AGENT_V2_ASK_GOAL_KEY, label: '選擇目標' },
      {
        key: AGENT_V2_CHOOSE_OPTION_KEY,
        label: '性別',
        payload: {
          kind: 'sex',
          gaps: ['sex'],
          gap_code: 'sex',
          mode: 'single',
          options: [
            { code: 'female', label: '女性' },
            { code: 'male', label: '男性' }
          ]
        }
      },
      { key: AGENT_V2_CONFIRM_REPORT_DATE_KEY, label: '確認報告日期無誤' }
    ])
    expect(projected).not.toBeNull()
    const types = projected!.actions.map(action => action.type)
    expect(types).toEqual([
      'ask_vitals',
      'ask_report',
      'ask_goal',
      'choose_option',
      'choose_option'
    ])
    expect(projected!.actions[0]!.payload).toMatchObject({
      fields: ['age'],
      action_key: AGENT_V2_ASK_VITALS_KEY
    })
    expect(projected!.actions[3]!.payload).toMatchObject({
      kind: 'sex',
      gaps: ['sex'],
      gap_code: 'sex',
      action_key: AGENT_V2_CHOOSE_OPTION_KEY
    })
    expect(projected!.actions[4]!.payload).toMatchObject({
      kind: 'free',
      mode: 'single',
      options: [{
        code: AGENT_V2_CONFIRM_REPORT_DATE_KEY,
        label: '確認報告日期無誤'
      }]
    })
  })

  it('builds CTA send-message bodies with content + cta_answer', () => {
    expect(buildAgentV2CtaMessageBody('睡眠、減重', {
      action_key: 'ask_goals',
      gap_code: 'goals',
      value: ['sleep', 'weight_loss']
    })).toEqual({
      content: '睡眠、減重',
      cta_answer: {
        action_key: 'ask_goals',
        gap_code: 'goals',
        value: ['sleep', 'weight_loss']
      }
    })
    expect(buildAgentV2CtaMessageBody('生理男', {
      action_key: 'choose_option',
      gap_code: 'sex',
      value: 'male'
    })).toEqual({
      content: '生理男',
      cta_answer: {
        action_key: 'choose_option',
        gap_code: 'sex',
        value: 'male'
      }
    })
    expect(buildAgentV2CtaMessageBody('36', {
      action_key: 'ask_vitals',
      gap_code: 'age',
      value: 36
    })).toEqual({
      content: '36',
      cta_answer: {
        action_key: 'ask_vitals',
        gap_code: 'age',
        value: 36
      }
    })
  })

  it('adds optional report_id only when a conversation-scoped bind is provided', () => {
    expect(buildAgentV2TextMessageBody('我的報告已上傳')).toEqual({
      text: '我的報告已上傳'
    })
    expect(buildAgentV2TextMessageBody('我的報告已上傳', {
      reportId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    })).toEqual({
      text: '我的報告已上傳',
      report_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    })
    expect(buildAgentV2TextMessageBody('hello', { reportId: '  ' })).toEqual({
      text: 'hello'
    })
    expect(buildAgentV2CtaMessageBody('睡眠', {
      action_key: 'ask_goals',
      gap_code: 'goals',
      value: ['sleep']
    }, { reportId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' })).toEqual({
      content: '睡眠',
      cta_answer: {
        action_key: 'ask_goals',
        gap_code: 'goals',
        value: ['sleep']
      },
      report_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    })
  })

  it('keeps bound report_id keyed by conversation (no cross-talk)', () => {
    expect(AGENT_V2_BOUND_REPORT_STORAGE_KEY).toBe('candor.agent.v2.boundReportByConversation')
    expect(parseAgentV2BoundReportMap(null)).toEqual({})
    expect(parseAgentV2BoundReportMap('{bad')).toEqual({})
    const map = setBoundReportForConversation(
      {},
      'v2cccccccc-cccc-cccc-cccc-cccccccccccc',
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    )
    expect(boundReportIdForConversation(
      map,
      'v2cccccccc-cccc-cccc-cccc-cccccccccccc'
    )).toBe('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')
    expect(boundReportIdForConversation(map, 'other-conversation')).toBeNull()
    expect(boundReportIdForConversation(
      clearBoundReportForConversation(map, 'v2cccccccc-cccc-cccc-cccc-cccccccccccc'),
      'v2cccccccc-cccc-cccc-cccc-cccccccccccc'
    )).toBeNull()
  })

  it('resolves profile CTA gap_code from gap_code／gaps／kind (not kind===profile)', () => {
    expect(resolveAgentV2ProfileCtaGapCode({
      kind: 'sex',
      gaps: ['sex'],
      gap_code: 'sex'
    })).toBe('sex')
    expect(resolveAgentV2ProfileCtaGapCode({
      kind: 'sex',
      gaps: ['sex']
    })).toBe('sex')
    expect(resolveAgentV2ProfileCtaGapCode({ kind: 'sex' })).toBe('sex')
    expect(resolveAgentV2ProfileCtaGapCode({ kind: 'profile' })).toBe('sex')
    expect(resolveAgentV2ProfileCtaGapCode({
      kind: 'free',
      gap_code: 'sex'
    })).toBe('sex')
    expect(isAgentV2ProfileCtaChooseOption({
      kind: 'sex',
      gaps: ['sex'],
      gap_code: 'sex'
    })).toBe(true)
    expect(isAgentV2ProfileCtaChooseOption({
      kind: 'consultation_goals',
      gap_code: 'goals'
    })).toBe(false)
    expect(isAgentV2ProfileCtaChooseOption({ kind: 'free' })).toBe(false)
  })

  it('contract: lab_report chips alone; ask_report empty payload projects upload', () => {
    // Question turn: choose_option only (no ask_report → no bubble upload).
    const labReportPayload = {
      kind: 'lab_report',
      mode: 'single',
      confirm: false,
      gap_code: 'lab_report',
      answer_type: 'enum',
      source: 'questionnaire',
      exclusive_codes: [] as string[],
      selected: [] as string[],
      options: [
        { code: 'within_6m', label: '半年內' },
        { code: 'within_1y', label: '一年內' },
        { code: '1_to_3y', label: '三年內' },
        { code: 'over_3y', label: '三年以上' },
        { code: 'none', label: '無' }
      ],
      action_key: 'choose_option'
    }

    const questionTurn = agentV2ActionsToReplyActions([
      {
        key: AGENT_V2_CHOOSE_OPTION_KEY,
        label: '是否有血檢或健檢報告？',
        payload: labReportPayload
      }
    ])
    expect(questionTurn).not.toBeNull()
    expect(questionTurn!.actions).toEqual([
      { type: 'choose_option', payload: labReportPayload }
    ])
    expect(questionTurn!.actions.some(action => action.type === 'ask_report')).toBe(false)

    expect(isAgentV2ProfileCtaChooseOption(labReportPayload)).toBe(true)
    expect(resolveAgentV2ProfileCtaGapCode(labReportPayload)).toBe('lab_report')

    expect(buildAgentV2CtaSubmitBody({
      key: AGENT_V2_CHOOSE_OPTION_KEY,
      label: '是否有血檢或健檢報告？',
      payload: labReportPayload
    }, { content: '半年內', value: 'within_6m' })).toEqual({
      content: '半年內',
      cta_answer: {
        action_key: 'choose_option',
        gap_code: 'lab_report',
        value: 'within_6m'
      }
    })

    expect(buildAgentV2ProfileChoiceCtaBody({
      actionKey: AGENT_V2_CHOOSE_OPTION_KEY,
      payload: labReportPayload,
      option: { code: 'none', label: '無' }
    })).toEqual({
      content: '無',
      cta_answer: {
        action_key: 'choose_option',
        gap_code: 'lab_report',
        value: 'none'
      }
    })

    // After within_*：ask_report alone with empty payload still paints upload.
    const uploadTurn = agentV2ActionsToReplyActions([
      {
        key: AGENT_V2_ASK_REPORT_KEY,
        label: '上傳健檢報告',
        payload: {}
      }
    ])
    expect(uploadTurn!.actions).toEqual([
      { type: 'ask_report', payload: {} }
    ])
  })

  it('contract: real-shape CTA payloads submit cta_answer with gap_code／action_key／value', () => {
    type ExpectedCta = {
      content: string
      cta_answer: {
        action_key: string
        gap_code: string
        value: unknown
      }
    }
    const cases: Array<{
      action: Parameters<typeof buildAgentV2CtaSubmitBody>[0]
      answer: Parameters<typeof buildAgentV2CtaSubmitBody>[1]
      expected: ExpectedCta
    }> = [
      {
        action: {
          key: AGENT_V2_CHOOSE_OPTION_KEY,
          label: '生理性別',
          payload: {
            kind: 'sex',
            gaps: ['sex'],
            gap_code: 'sex',
            action_key: 'choose_option',
            mode: 'single',
            options: [
              { code: 'male', label: '生理男' },
              { code: 'female', label: '生理女' }
            ]
          }
        },
        answer: { content: '生理男', value: 'male' },
        expected: {
          content: '生理男',
          cta_answer: {
            action_key: 'choose_option',
            gap_code: 'sex',
            value: 'male'
          }
        }
      },
      {
        action: {
          key: AGENT_V2_CHOOSE_OPTION_KEY,
          label: '生理性別',
          payload: {
            kind: 'sex',
            gaps: ['sex'],
            // older core: no gap_code
            action_key: 'choose_option',
            mode: 'single',
            options: [{ code: 'female', label: '生理女' }]
          }
        },
        answer: { content: '生理女', value: 'female' },
        expected: {
          content: '生理女',
          cta_answer: {
            action_key: 'choose_option',
            gap_code: 'sex',
            value: 'female'
          }
        }
      },
      {
        action: {
          key: AGENT_V2_ASK_GOALS_KEY,
          label: '選擇健康目標',
          payload: {
            kind: 'consultation_goals',
            gaps: ['goals'],
            gap_code: 'goals',
            action_key: 'ask_goals',
            min: 1,
            options: [
              { code: 'sleep', label: '睡眠' },
              { code: 'weight_loss', label: '減重' }
            ]
          }
        },
        answer: { content: '睡眠、減重', value: ['sleep', 'weight_loss'] },
        expected: {
          content: '睡眠、減重',
          cta_answer: {
            action_key: 'ask_goals',
            gap_code: 'goals',
            value: ['sleep', 'weight_loss']
          }
        }
      },
      {
        action: {
          key: AGENT_V2_ASK_VITALS_KEY,
          label: '基本身體資料',
          payload: {
            fields: ['age'],
            gaps: ['age'],
            gap_code: 'age',
            action_key: 'ask_vitals'
          }
        },
        answer: { content: '36', value: 36 },
        expected: {
          content: '36',
          cta_answer: {
            action_key: 'ask_vitals',
            gap_code: 'age',
            value: 36
          }
        }
      },
      {
        action: {
          key: AGENT_V2_ASK_VITALS_KEY,
          label: '基本身體資料',
          payload: {
            fields: ['height'],
            gaps: ['height'],
            gap_code: 'height',
            action_key: 'ask_vitals'
          }
        },
        answer: { content: '170', value: 170 },
        expected: {
          content: '170',
          cta_answer: {
            action_key: 'ask_vitals',
            gap_code: 'height',
            value: 170
          }
        }
      },
      {
        action: {
          key: AGENT_V2_ASK_VITALS_KEY,
          label: '基本身體資料',
          payload: {
            fields: ['weight'],
            gaps: ['weight'],
            gap_code: 'weight',
            action_key: 'ask_vitals'
          }
        },
        answer: { content: '65', value: 65 },
        expected: {
          content: '65',
          cta_answer: {
            action_key: 'ask_vitals',
            gap_code: 'weight',
            value: 65
          }
        }
      }
    ]

    for (const row of cases) {
      expect(buildAgentV2CtaSubmitBody(row.action, row.answer)).toEqual(row.expected)
    }

    // Chip path helper matches submit body for real sex shape.
    expect(buildAgentV2ProfileChoiceCtaBody({
      actionKey: AGENT_V2_CHOOSE_OPTION_KEY,
      payload: {
        kind: 'sex',
        gaps: ['sex'],
        gap_code: 'sex',
        action_key: 'choose_option'
      },
      option: { code: 'male', label: '生理男' }
    })).toEqual({
      content: '生理男',
      cta_answer: {
        action_key: 'choose_option',
        gap_code: 'sex',
        value: 'male'
      }
    })
  })

  it('defaults ask_vitals fields when payload omits them', () => {
    const projected = agentV2ActionsToReplyActions([
      { key: AGENT_V2_ASK_VITALS_KEY, label: '身體資料' }
    ])
    expect(projected!.actions[0]!.payload).toMatchObject({
      fields: ['age', 'height', 'weight']
    })
  })

  it('picks a ready health report id for the shared ReportDataDock', () => {
    expect(pickReadyHealthReportId('bound-1', [
      { id: 'other', status: 'ready' }
    ])).toBe('bound-1')
    expect(pickReadyHealthReportId(null, [
      { id: 'proc', status: 'processing' },
      { id: 'ready-1', status: 'ready' }
    ])).toBe('ready-1')
    expect(pickReadyHealthReportId('', [
      { id: 'nr', status: 'needs_review' }
    ])).toBe('nr')
    expect(pickReadyHealthReportId(null, [
      { id: 'fail', status: 'failed' }
    ])).toBeNull()
  })

  it('hydrates greeting／history actions onto the last assistant (LY5)', () => {
    const withOwn = hydrateAgentV2Messages([
      {
        id: 'g1',
        role: 'assistant',
        text: '你好',
        actions: [{ key: AGENT_V2_OFFER_RECOMMEND_KEY, label: '取得專屬保健品方案' }]
      }
    ])
    expect(withOwn[0]!.replyActions?.actions[0]?.type).toBe('offer_recommend')

    const viaFallback = hydrateAgentV2Messages(
      [
        { id: 'u1', role: 'user', text: 'hi' },
        { id: 'a1', role: 'assistant', text: '歡迎' }
      ],
      [{ key: AGENT_V2_ASK_REPORT_KEY, label: '上傳健康報告' }]
    )
    expect(viaFallback[0]!.replyActions).toBeNull()
    expect(viaFallback[0]!.citations).toEqual([])
    expect(viaFallback[1]!.replyActions?.actions[0]?.type).toBe('ask_report')

    const preferOwn = hydrateAgentV2Messages(
      [{
        id: 'a1',
        role: 'assistant',
        text: '已有',
        actions: [{ key: AGENT_V2_ASK_GOAL_KEY, label: '目標' }]
      }],
      [{ key: AGENT_V2_OFFER_RECOMMEND_KEY, label: '方案' }]
    )
    expect(preferOwn[0]!.replyActions?.actions[0]?.type).toBe('ask_goal')

    // Irice 17:04 GET hydrate: no fallback → top-level pending ignored.
    const getHydrate = hydrateAgentV2Messages(
      [{ id: 'a1', role: 'assistant', text: '歡迎' }],
      null
    )
    expect(getHydrate[0]!.replyActions).toBeNull()

    const withCitations = hydrateAgentV2Messages([
      {
        id: 'a1',
        role: 'assistant',
        text: '引用',
        actions: [{
          key: AGENT_V2_SHOW_CITATIONS_KEY,
          label: '參考',
          payload: { hits: [{ excerpt: '一段引用' }] }
        }]
      }
    ])
    expect(withCitations[0]!.citations).toEqual([{ excerpt: '一段引用' }])
  })

  it('aliases ask_goals and projects expert／citations (LY6)', () => {
    expect(AGENT_V2_ASK_GOALS_KEY).toBe('ask_goals')
    expect(AGENT_V2_EXPLAIN_HIGHLIGHTS_KEY).toBe('explain_highlights')
    // ask_goals (core GreetingComposer) → consultation_goals choose_option (v1 TurnActions).
    const goals = agentV2ActionsToReplyActions([
      {
        key: AGENT_V2_ASK_GOALS_KEY,
        label: '選擇健康目標',
        payload: {
          kind: 'consultation_goals',
          min: 1,
          options: [
            { code: 'sleep', label: '睡眠' },
            { code: 'weight_loss', label: '減重' },
            { code: 'immune_boost', label: '免疫提升' },
            { code: 'cognitive_function', label: '認知功能' },
            { code: 'gastrointestinal', label: '腸胃道' }
          ]
        }
      }
    ])
    expect(goals?.actions[0]?.type).toBe('choose_option')
    expect(goals?.actions[0]?.payload).toMatchObject({
      kind: 'consultation_goals',
      mode: 'multi',
      confirm: true,
      min: 1,
      gap_code: 'goals',
      action_key: AGENT_V2_ASK_GOALS_KEY,
      options: [
        { code: 'sleep', label: '睡眠' },
        { code: 'weight_loss', label: '減重' },
        { code: 'immune_boost', label: '免疫提升' },
        { code: 'cognitive_function', label: '認知功能' },
        { code: 'gastrointestinal', label: '腸胃道' }
      ]
    })
    // Bare ask_goals (no options) still projects multi＋confirm consultation_goals.
    const bareGoals = agentV2ActionsToReplyActions([
      { key: AGENT_V2_ASK_GOALS_KEY, label: '選擇健康目標' }
    ])
    expect(bareGoals?.actions[0]?.type).toBe('choose_option')
    expect(bareGoals?.actions[0]?.payload).toMatchObject({
      kind: 'consultation_goals',
      mode: 'multi',
      confirm: true,
      gap_code: 'goals',
      action_key: AGENT_V2_ASK_GOALS_KEY
    })
    expect(
      (bareGoals?.actions[0]?.payload as { options?: { code: string }[] })?.options?.length
    ).toBeGreaterThanOrEqual(2)

    const expert = agentV2ActionsToReplyActions([
      { key: AGENT_V2_OFFER_EXPERT_BOOKING_KEY, label: '預約專家' },
      { key: AGENT_V2_PROPOSE_EXPERT_BOOKING_KEY, label: '專家諮詢' }
    ])
    expect(expert?.actions.map(a => a.type)).toEqual([
      'offer_expert_booking',
      'offer_expert_booking'
    ])
    expect(expert?.actions[0]?.payload).toMatchObject({ mode: 'book_expert' })

    expect(agentV2ActionsToReplyActions([
      { key: AGENT_V2_SHOW_CITATIONS_KEY, label: '引用', payload: { hits: [] } }
    ])).toBeNull()
    expect(extractAgentV2Citations([
      {
        key: AGENT_V2_SHOW_CITATIONS_KEY,
        label: '引用',
        payload: {
          hits: [
            { excerpt: '維生素 D 與骨密度', source_url: 'https://example.com/d', score: 0.9 },
            { excerpt: ' ' },
            { excerpt: '第二則' }
          ]
        }
      }
    ])).toEqual([
      { excerpt: '維生素 D 與骨密度', source_url: 'https://example.com/d', score: 0.9 },
      { excerpt: '第二則' }
    ])
  })

  it('parses the streaming feature flag as opt-in (default off)', () => {
    expect(isAgentV2StreamingFlag(undefined)).toBe(false)
    expect(isAgentV2StreamingFlag('0')).toBe(false)
    expect(isAgentV2StreamingFlag('1')).toBe(true)
    expect(isAgentV2StreamingFlag(true)).toBe(true)
  })

  it('detects sync turn payloads vs done:{ok:true} acks', () => {
    expect(isAgentV2TurnPayload({ ok: true })).toBe(false)
    expect(isAgentV2TurnPayload({ conversation_id: 'c1' })).toBe(false)
    expect(isAgentV2TurnPayload({
      conversation_id: 'c1',
      reply: { text: '你好' },
      actions: []
    })).toBe(true)
  })
})

describe('agent-v2 isolation wiring', () => {
  const nuxtConfig = readFileSync(resolve('nuxt.config.ts'), 'utf8')
  const middleware = readFileSync(resolve('app/middleware/agent-v2.ts'), 'utf8')
  const page = readFileSync(resolve('app/pages/chat/v2.vue'), 'utf8')
  const chatPanel = readFileSync(resolve('app/components/ChatPanel.vue'), 'utf8')
  const appIndex = readFileSync(resolve('app/pages/app/index.vue'), 'utf8')
  const chat = readFileSync(resolve('app/pages/chat/index.vue'), 'utf8')
  const chatAi = readFileSync(resolve('app/pages/chat-ai.vue'), 'utf8')
  const memberNav = readFileSync(resolve('app/composables/useMemberNavExtension.ts'), 'utf8')

  it('exposes runtimeConfig.public.agentV2Enabled from NUXT_PUBLIC_AGENT_V2_ENABLED=1', () => {
    expect(nuxtConfig).toMatch(
      /agentV2Enabled:\s*process\.env\.NUXT_PUBLIC_AGENT_V2_ENABLED\s*===\s*'1'/
    )
    expect(nuxtConfig).toMatch(/'\/chat\/v2'/)
    expect(nuxtConfig).toMatch(/'\/en\/chat\/v2'/)
    expect(nuxtConfig).not.toMatch(/'\/app\/v2'/)
  })

  it('gates /chat/v2 with agent-v2 middleware and reuses ChatPanel mode=v2', () => {
    expect(middleware).toMatch(/isAgentV2EnabledFlag/)
    expect(middleware).toMatch(/statusCode:\s*404/)
    expect(page).toMatch(/middleware:\s*\[['"]chat-layout['"],\s*['"]agent-v2['"]\]/)
    expect(page).toMatch(/mode=["']v2["']/)
    expect(page).toMatch(/ChatPanel/)
    expect(chatPanel).toMatch(/mode\?:\s*['"]v2['"]/)
    expect(chatPanel).toMatch(/useAgentV2Api/)
  })

  it('does not add v2 entry points to existing member home or chat pages', () => {
    expect(appIndex).not.toMatch(/agent-v2|\/chat\/v2|\/app\/v2|AgentV2|mode=["']v2["']/)
    expect(chat).not.toMatch(/agent-v2|\/chat\/v2|\/app\/v2|AgentV2|mode=["']v2["']/)
    expect(chatAi).not.toMatch(/agent-v2|\/chat\/v2|\/app\/v2|AgentV2|mode=["']v2["']/)
    expect(memberNav).not.toMatch(/agent-v2|\/chat\/v2|\/app\/v2|AgentV2/)
  })

  it('removed custom agent-v2 UI components and /app/v2 page', () => {
    expect(() => readFileSync(resolve('app/pages/app/v2.vue'), 'utf8')).toThrow()
    expect(() => readFileSync(resolve('app/components/agent-v2/AgentV2Panel.vue'), 'utf8')).toThrow()
  })

  it('keeps ReportDataDock mounted for mode=v2 (same open binding as /chat)', () => {
    expect(chatPanel).toMatch(/<ReportDataDock[\s\S]*?:open="reportDockVisible"/)
    expect(chatPanel).not.toMatch(/:open="!isAgentV2\s*&&\s*reportDockVisible"/)
    expect(chatPanel).toMatch(/restoreAgentV2ReportDock/)
    expect(chatPanel).toMatch(/pickReadyHealthReportId/)
  })

  it('projects expanded v2 actions and guards v1 conversation writes', () => {
    expect(chatPanel).toMatch(/applyReplyActionsInteraction/)
    expect(chatPanel).toMatch(/postAgentV2ActionKey/)
    expect(chatPanel).toMatch(/AGENT_V2_CONFIRM_REPORT_DATE_KEY/)
    expect(chatPanel).toMatch(/submitAgentV2CtaAnswer/)
  })

  it('sends v2 CTA answers as messages with cta_answer (no profile/answers)', () => {
    expect(chatPanel).toMatch(/submitAgentV2CtaAnswer/)
    expect(chatPanel).toMatch(/ctaAnswer/)
    expect(chatPanel).toMatch(/cta_answer/)
    expect(chatPanel).not.toMatch(/submitAgentV2ProfileAnswer/)
    expect(chatPanel).not.toMatch(/refreshAgentV2AfterProfileWrite/)
    // Goals confirm path must not call setConversationGoals / ensureConversation / profile answers.
    const goalsWriteIdx = chatPanel.indexOf('if (isAgentV2.value) {\n    const host = [...agentV2Messages.value]')
    expect(goalsWriteIdx).toBeGreaterThan(0)
    const confirmIdx = chatPanel.indexOf('async function confirmMultiSelection()')
    expect(confirmIdx).toBeGreaterThan(0)
    const slice = chatPanel.slice(confirmIdx, confirmIdx + 2000)
    expect(slice).toContain('submitAgentV2CtaAnswer')
    expect(slice).not.toContain('submitProfileAnswer')
    expect(slice).not.toContain('setConversationGoals')
    expect(slice).not.toContain('ensureConversation')
    // Single-choice sex path uses gap_code／cta body helper (not kind==='profile').
    expect(chatPanel).toMatch(/isAgentV2ProfileCtaChooseOption/)
    expect(chatPanel).toMatch(/buildAgentV2ProfileChoiceCtaBody/)
    expect(chatPanel).toMatch(/Single-select profile chips[\s\S]*submitAgentV2CtaAnswer/)
    expect(chatPanel).not.toMatch(
      /Single-select profile chips[\s\S]*kind === ['"]profile['"]/
    )
    // Vitals v2 path uses cta_answer, not submitProfileAnswer.
    const vitalsIdx = chatPanel.indexOf('async function onVitalsSubmit')
    const vitalsSlice = chatPanel.slice(vitalsIdx, vitalsIdx + 1800)
    expect(vitalsSlice).toContain('submitAgentV2CtaAnswer')
    expect(vitalsSlice).toContain('AGENT_V2_ASK_VITALS_KEY')
    // First submitProfileAnswer in onVitalsSubmit must be the v1 branch only.
    const v2ReturnIdx = vitalsSlice.indexOf('return\n  }\n\n  const remaining')
    expect(v2ReturnIdx).toBeGreaterThan(0)
    expect(vitalsSlice.slice(0, v2ReturnIdx)).not.toContain('submitProfileAnswer')
    const api = readFileSync(resolve('app/composables/useAgentV2Api.ts'), 'utf8')
    expect(api).toMatch(/buildAgentV2CtaMessageBody/)
    expect(api).toMatch(/ctaAnswer/)
  })

  it('hydrates greeting／actions on create／GET and wires retry CTA (LY5)', () => {
    expect(chatPanel).toMatch(/applyAgentV2Bundle/)
    expect(chatPanel).toMatch(/hydrateAgentV2Messages/)
    expect(chatPanel).toMatch(/failedAgentV2Retry/)
    expect(chatPanel).toMatch(/retryFailedAgentV2/)
    expect(chatPanel).toMatch(/pushAgentV2FailedBubble/)
    // Irice 17:04: GET = per-message only; create may use bundle actions fallback.
    expect(chatPanel).toMatch(/useBundleActionsFallback:\s*true/)
    expect(chatPanel).toMatch(/GET hydrate: per-message actions only/)
    const api = readFileSync(resolve('app/composables/useAgentV2Api.ts'), 'utf8')
    expect(api).toMatch(/createConversation\(\): Promise<AgentV2ConversationBundle>/)
    expect(api).toMatch(/normalizeBundle/)
  })

  it('wires optional streaming, explain_highlights dock, and citations (LY6)', () => {
    expect(nuxtConfig).toMatch(
      /agentV2Streaming:\s*process\.env\.NUXT_PUBLIC_AGENT_V2_STREAMING\s*===\s*'1'/
    )
    expect(chatPanel).toMatch(/sendMessageMaybeStream/)
    expect(chatPanel).toMatch(/AGENT_V2_EXPLAIN_HIGHLIGHTS_KEY/)
    expect(chatPanel).toMatch(/extractAgentV2Citations/)
    expect(chatPanel).toMatch(/agent-v2-citations/)
    const api = readFileSync(resolve('app/composables/useAgentV2Api.ts'), 'utf8')
    expect(api).toMatch(/sendMessageMaybeStream/)
    expect(api).toMatch(/messages\/stream/)
  })

  it('enables member upload on mode=v2 without v1 conversation bind', () => {
    const offerBlock = chatPanel.match(
      /const canOfferUpload = computed\(\(\) =>\n(?:.*\n){1,6}\)/
    )?.[0] ?? ''
    expect(offerBlock).toContain('canOfferUpload')
    expect(offerBlock).not.toContain('isAgentV2')
    expect(chatPanel).toMatch(/bindAgentV2Report/)
    expect(chatPanel).toMatch(/v2: upload via v1 HealthReport API only/)
    expect(chatPanel).toMatch(
      /async function bindAndInterpret[\s\S]*?if \(isAgentV2\.value\) \{[\s\S]*?await bindAgentV2Report/
    )
  })

  it('binds report_id on v2 messages after upload and clears it for a fresh conversation', () => {
    expect(chatPanel).toMatch(/bindAgentV2ReportIdToConversation/)
    expect(chatPanel).toMatch(/clearAgentV2BoundReportForConversation/)
    expect(chatPanel).toMatch(/agentV2BoundReportId/)
    expect(chatPanel).toMatch(/AGENT_V2_BOUND_REPORT_STORAGE_KEY/)
    const bindIdx = chatPanel.indexOf('async function bindAgentV2Report')
    expect(bindIdx).toBeGreaterThan(0)
    const bindSlice = chatPanel.slice(bindIdx, bindIdx + 1800)
    expect(bindSlice).toContain('bindAgentV2ReportIdToConversation')
    expect(bindSlice).toMatch(/sendAgentV2Text\(ack,\s*\{\s*reportId\s*\}\)/)
    const sendIdx = chatPanel.indexOf('async function sendAgentV2Text')
    const sendSlice = chatPanel.slice(sendIdx, sendIdx + 2200)
    expect(sendSlice).toContain('reportId')
    expect(sendSlice).toMatch(/ctaAnswer:\s*opts\.ctaAnswer,\s*reportId/)
    const resetIdx = chatPanel.indexOf('async function resetAgentV2Conversation')
    const resetSlice = chatPanel.slice(resetIdx, resetIdx + 1600)
    expect(resetSlice).toContain('clearAgentV2BoundReportForConversation')
    expect(resetSlice).toContain('agentV2SendGeneration')
    expect(chatPanel).toMatch(/let agentV2SendGeneration = 0/)
    const api = readFileSync(resolve('app/composables/useAgentV2Api.ts'), 'utf8')
    expect(api).toMatch(/buildAgentV2TextMessageBody/)
    expect(api).toMatch(/reportId:\s*opts\.reportId/)
  })

  it('leaves the default /chat page on the v1 ChatPanel path (no mode=v2)', () => {
    expect(chat).toMatch(/<ChatPanel\s*\/>/)
    expect(chat).not.toMatch(/mode=["']v2["']/)
    // v1 mount still goes through ensureConversation + restoreReportSession
    expect(chatPanel).toMatch(/await ensureConversation\(\)/)
    expect(chatPanel).toMatch(/await restoreReportSession\(\)/)
    expect(chatPanel).toMatch(/if \(isAgentV2\.value\) \{[\s\S]*?await bootAgentV2\(\)/)
  })
})
