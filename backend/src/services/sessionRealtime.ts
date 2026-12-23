import type { Response } from 'express'

export type SessionRealtimeEventType =
  | 'connected'
  | 'turn_update'
  | 'economy_update'
  | 'vitals_update'
  | 'condition_update'
  | 'roll_update'
  | 'action_update'
  | 'journal_update'
  | 'treasury_update'
  | 'mentor_update'
  | 'shop_update'
  | 'undo_update'
  | 'rest_update'
  | 'seat_update'
  | 'workshop_update'
  | 'study_update'

type Subscriber = {
  res: Response
  heartbeat: ReturnType<typeof setInterval>
  serverlessClose?: ReturnType<typeof setTimeout>
}

const channels = new Map<string, Set<Subscriber>>()

export function subscribeSessionEvents(sessionId: string, res: Response): () => void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders()
  }

  let set = channels.get(sessionId)
  if (!set) {
    set = new Set()
    channels.set(sessionId, set)
  }

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n')
    } catch {
      cleanup()
    }
  }, 25_000)
  if (typeof heartbeat.unref === 'function') heartbeat.unref()

  const sub: Subscriber = { res, heartbeat }
  set.add(sub)

  try {
    res.write(
      `event: connected\ndata: ${JSON.stringify({ sessionId, at: new Date().toISOString() })}\n\n`,
    )
  } catch {
    // ignore closed socket
  }

  const cleanup = () => {
    clearInterval(heartbeat)
    if (sub.serverlessClose) clearTimeout(sub.serverlessClose)
    const bucket = channels.get(sessionId)
    if (bucket) {
      bucket.delete(sub)
      if (bucket.size === 0) channels.delete(sessionId)
    }
  }

  // Em funções serverless (ex.: Vercel maxDuration = 30s), fecha graciosamente aos 22s
  // para evitar HTTP 504 enquanto o cliente reconecta automaticamente.
  if (process.env.VERCEL === '1') {
    sub.serverlessClose = setTimeout(() => {
      try {
        res.write(`event: reconnect\ndata: ${JSON.stringify({ reason: 'serverless_window' })}\n\n`)
      } catch {
        // ignore closed socket
      }
      cleanup()
      try {
        res.end()
      } catch {
        // ignore closed socket
      }
    }, 22_000)
    if (typeof sub.serverlessClose.unref === 'function') sub.serverlessClose.unref()
  }

  return cleanup
}

export function publishSessionEvent(
  sessionId: string | null | undefined,
  type: SessionRealtimeEventType,
  meta?: Record<string, unknown>,
) {
  if (!sessionId) return
  const bucket = channels.get(sessionId)
  if (!bucket || bucket.size === 0) return
  const payload = JSON.stringify({
    type,
    sessionId,
    at: new Date().toISOString(),
    ...(meta ?? {}),
  })
  const frame = `event: ${type}\ndata: ${payload}\n\n`
  for (const sub of [...bucket]) {
    try {
      sub.res.write(frame)
    } catch {
      clearInterval(sub.heartbeat)
      if (sub.serverlessClose) clearTimeout(sub.serverlessClose)
      bucket.delete(sub)
    }
  }
  if (bucket.size === 0) channels.delete(sessionId)
}

export function publishGlobalShopEvent(meta?: Record<string, unknown>) {
  for (const sessionId of channels.keys()) {
    publishSessionEvent(sessionId, 'shop_update', meta)
  }
}

export function activeRealtimeSubscriberCount(sessionId?: string): number {
  if (sessionId) return channels.get(sessionId)?.size ?? 0
  let total = 0
  for (const bucket of channels.values()) total += bucket.size
  return total
}
