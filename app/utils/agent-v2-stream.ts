/**
 * Optional Agent v2 SSE client (LY6／LC7).
 * Default sync path stays; streaming is opt-in and falls back on 404／non-SSE.
 * Fake／mock tests never hit a real model.
 *
 * Core SSE shape (spec 35):
 * - event: reply_delta   data: {"text":"…"}
 * - event: turn_completed data: same as POST …/messages `data`
 * - event: done          data: {"ok":true}
 * Legacy／v1-like aliases (`delta`／`replace`／`done` with full turn) still work.
 */

import {
  normalizeAgentV2Actions,
  normalizeAgentV2Missing,
  type AgentV2TurnResult
} from './agent-v2'

export function isAgentV2StreamingFlag(value: unknown): boolean {
  return value === true || value === '1' || value === 1
}

export interface AgentV2StreamHandlers {
  onDelta?: (chunk: string) => void
  onReplace?: (text: string) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** True when payload looks like a sync turn (has reply／conversation_id／actions). */
export function isAgentV2TurnPayload(raw: unknown): boolean {
  if (!isRecord(raw)) {
    return false
  }
  if ('reply' in raw || 'actions' in raw || 'missing' in raw || 'state' in raw) {
    return true
  }
  // conversation_id alone is not enough — turn_started also has it.
  return typeof raw.reply === 'object' || typeof raw.text === 'string'
}

function parseTurnFromDone(raw: unknown, conversationId: string): AgentV2TurnResult {
  if (!raw || typeof raw !== 'object') {
    return {
      conversation_id: conversationId,
      state: '',
      missing: [],
      reply: { text: '' },
      actions: []
    }
  }
  const replyRaw = (raw as { reply?: unknown }).reply
  const replyText = replyRaw && typeof replyRaw === 'object'
    ? String((replyRaw as { text?: unknown }).text ?? '').trim()
    : typeof replyRaw === 'string'
      ? replyRaw.trim()
      : String((raw as { text?: unknown }).text ?? '').trim()
  const id = String(
    (raw as { conversation_id?: unknown }).conversation_id ?? conversationId
  ).trim() || conversationId
  return {
    conversation_id: id,
    state: String((raw as { state?: unknown }).state ?? ''),
    missing: normalizeAgentV2Missing((raw as { missing?: unknown }).missing),
    reply: { text: replyText },
    actions: normalizeAgentV2Actions((raw as { actions?: unknown }).actions)
  }
}

function textFromDeltaPayload(payload: unknown): string {
  if (payload && typeof payload === 'object') {
    return String((payload as { text?: unknown }).text ?? '')
  }
  return String(payload ?? '')
}

/**
 * Consume an SSE body for agent v2.
 * Resolves as soon as a terminal turn is known — do **not** wait for the
 * TCP／stream close (keep-alive proxies can leave the body open forever and
 * would otherwise leave ChatPanel stuck on「正在整理回覆」).
 * Returns null when the response is not SSE or yields no usable turn
 * (caller should fall back to sync POST …/messages).
 */
export async function consumeAgentV2Sse(
  res: Response,
  conversationId: string,
  handlers: AgentV2StreamHandlers = {}
): Promise<AgentV2TurnResult | null> {
  const ct = res.headers.get('content-type') || ''
  if (!res.ok || !ct.includes('text/event-stream') || !res.body) {
    return null
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  let turn: AgentV2TurnResult | null = null

  const finish = async (result: AgentV2TurnResult | null) => {
    try {
      await reader.cancel()
    } catch {
      // Stream may already be closed.
    }
    return result
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() || ''

    for (const part of parts) {
      const lines = part.split('\n')
      let eventName = 'message'
      let dataLine = ''
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          dataLine += line.slice(5).trim()
        }
      }
      if (!dataLine) {
        continue
      }
      let payload: unknown = dataLine
      try {
        payload = JSON.parse(dataLine)
      } catch {
        // plain text delta
      }

      // Core: reply_delta；legacy／v1-like: delta
      if (eventName === 'delta' || eventName === 'reply_delta') {
        const chunk = textFromDeltaPayload(payload)
        if (chunk) {
          full += chunk
          handlers.onDelta?.(chunk)
        }
        continue
      }

      if (eventName === 'replace' || eventName === 'message') {
        const text = textFromDeltaPayload(payload)
        if (text) {
          full = text
          handlers.onReplace?.(text)
        }
        continue
      }

      // Core: turn_completed carries the sync turn payload.
      if (eventName === 'turn_completed') {
        turn = parseTurnFromDone(payload, conversationId)
        if (!turn.reply.text && full) {
          turn = { ...turn, reply: { text: full } }
        }
        return await finish(turn)
      }

      if (eventName === 'done') {
        // Core sends done:{"ok":true} after turn_completed — not a turn body.
        // Legacy sends done with the full turn JSON.
        if (isAgentV2TurnPayload(payload)) {
          turn = parseTurnFromDone(payload, conversationId)
          if (!turn.reply.text && full) {
            turn = { ...turn, reply: { text: full } }
          }
          return await finish(turn)
        }
        if (full) {
          return await finish({
            conversation_id: conversationId,
            state: '',
            missing: [],
            reply: { text: full },
            actions: []
          })
        }
        if (turn) {
          return await finish(turn)
        }
        // Terminal ack with no turn／deltas → let caller sync-fall back.
        return await finish(null)
      }
    }
  }

  if (turn) {
    return turn
  }
  if (full) {
    return {
      conversation_id: conversationId,
      state: '',
      missing: [],
      reply: { text: full },
      actions: []
    }
  }
  return null
}
