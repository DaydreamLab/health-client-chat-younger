import { describe, expect, it } from 'vitest'
import { consumeAgentV2Sse, isAgentV2StreamingFlag } from '../../app/utils/agent-v2-stream'

function sseResponse(chunks: string[], ok = true): Response {
  const body = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder()
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    }
  })
  return new Response(body, {
    status: ok ? 200 : 404,
    headers: { 'content-type': 'text/event-stream' }
  })
}

/** Core-shaped SSE that never closes the body (keep-alive hang). */
function openCoreSseResponse(): Response {
  const body = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder()
      controller.enqueue(encoder.encode('event: turn_started\ndata: {"conversation_id":"conv-1"}\n\n'))
      controller.enqueue(encoder.encode('event: reply_delta\ndata: {"text":"維生素D"}\n\n'))
      controller.enqueue(encoder.encode(
        'event: turn_completed\ndata: {"conversation_id":"conv-1","state":"cta_offered","missing":[],"reply":{"text":"維生素D建議約每日 800–2000 IU。"},"actions":[]}\n\n'
      ))
      controller.enqueue(encoder.encode('event: done\ndata: {"ok":true}\n\n'))
      // Intentionally leave the stream open — mirrors a keep-alive proxy that
      // never ends the SSE body after the terminal event.
    }
  })
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8' }
  })
}

describe('agent-v2 stream helpers', () => {
  it('is opt-in only', () => {
    expect(isAgentV2StreamingFlag(undefined)).toBe(false)
    expect(isAgentV2StreamingFlag(false)).toBe(false)
    expect(isAgentV2StreamingFlag('1')).toBe(true)
  })

  it('returns null for non-SSE responses so callers can fall back', async () => {
    const res = new Response(JSON.stringify({ status: 'success' }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
    expect(await consumeAgentV2Sse(res, 'conv-1')).toBeNull()
  })

  it('parses delta + done into a turn result', async () => {
    const deltas: string[] = []
    const res = sseResponse([
      'event: delta\ndata: {"text":"你好"}\n\n',
      'event: delta\ndata: {"text":"世界"}\n\n',
      'event: done\ndata: {"conversation_id":"conv-1","state":"cta_offered","missing":[],"reply":{"text":"你好世界"},"actions":[{"key":"offer_recommend","label":"取得專屬保健品方案"}]}\n\n'
    ])
    const turn = await consumeAgentV2Sse(res, 'conv-1', {
      onDelta: chunk => deltas.push(chunk)
    })
    expect(deltas).toEqual(['你好', '世界'])
    expect(turn).toMatchObject({
      conversation_id: 'conv-1',
      state: 'cta_offered',
      reply: { text: '你好世界' },
      actions: [{ key: 'offer_recommend', label: '取得專屬保健品方案' }]
    })
  })

  it('parses core reply_delta + turn_completed and does not hang on an open stream', async () => {
    const deltas: string[] = []
    const turn = await Promise.race([
      consumeAgentV2Sse(openCoreSseResponse(), 'conv-1', {
        onDelta: chunk => deltas.push(chunk)
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('consumeAgentV2Sse hung after terminal SSE event')), 500)
      })
    ])
    expect(deltas).toEqual(['維生素D'])
    expect(turn).toMatchObject({
      conversation_id: 'conv-1',
      state: 'cta_offered',
      reply: { text: '維生素D建議約每日 800–2000 IU。' }
    })
  })

  it('returns null for done:{ok:true} without turn payload so callers can sync-fall back', async () => {
    const res = sseResponse([
      'event: done\ndata: {"ok":true}\n\n'
    ])
    expect(await consumeAgentV2Sse(res, 'conv-1')).toBeNull()
  })
})
