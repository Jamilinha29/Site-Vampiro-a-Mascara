import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../stores/authStore'
import { adminQueryKeys, playerQueryKeys } from '../lib/queryKeys'

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''

export type SessionRealtimeStatus = 'idle' | 'connected' | 'reconnecting'

/**
 * R19: Sincronização em tempo real (SSE) entre Mesa do Narrador (T12) e Mesa do Jogador (T11).
 * - Mantém header Authorization (nunca expõe token em querystring)
 * - Deduplica eventos repetidos por ID/timestamp e ressincroniza estado completo ao reconectar
 * - Expõe status para exibir alerta "Reconectando…" na UI durante quedas ou rollover de 22s (Vercel)
 */
export function useSessionRealtime(sessionId: string | undefined, enabled: boolean): {
  status: SessionRealtimeStatus
  reconnectCount: number
} {
  const qc = useQueryClient()
  const token = useAuthStore((s) => s.session?.accessToken)
  const [state, setState] = useState<{ status: SessionRealtimeStatus; reconnectCount: number }>({
    status: 'idle',
    reconnectCount: 0,
  })

  useEffect(() => {
    if (!enabled || !sessionId || !token) return
    if (typeof window === 'undefined' || typeof fetch !== 'function') return
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return

    let disposed = false
    let controller = new AbortController()
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let everConnected = false
    let lastEventSignature = ''
    let lastEventAtMs = 0

    const invalidateForEvent = (eventType: string) => {
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(sessionId) })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
      if (
        eventType === 'full_resync' ||
        eventType === 'condition_update' ||
        eventType === 'turn_update' ||
        eventType === 'undo_update' ||
        eventType === 'rest_update'
      ) {
        void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', sessionId] })
        void qc.invalidateQueries({ queryKey: ['admin-undo-stack', sessionId] })
      }
      if (
        eventType === 'full_resync' ||
        eventType === 'vitals_update' ||
        eventType === 'mentor_update' ||
        eventType === 'treasury_update' ||
        eventType === 'undo_update' ||
        eventType === 'rest_update' ||
        eventType === 'seat_update'
      ) {
        void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
        void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
        void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
        void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
        void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      }
      if (eventType === 'full_resync' || eventType === 'shop_update') {
        void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
        void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
        void qc.invalidateQueries({ queryKey: ['content-shop'] })
      }
      if (eventType === 'full_resync' || eventType === 'workshop_update') {
        void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
        void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
        void qc.invalidateQueries({ queryKey: ['admin-workshop-orders', sessionId] })
        void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
        void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
        void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      }
      if (eventType === 'full_resync' || eventType === 'study_update') {
        void qc.invalidateQueries({ queryKey: ['character-studies'] })
        void qc.invalidateQueries({ queryKey: ['admin-hunter-studies', sessionId] })
        void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      }
    }

    const connect = async () => {
      if (disposed) return
      controller = new AbortController()
      try {
        const res = await fetch(
          `${API_BASE}/api/v1/content/sessions/${encodeURIComponent(sessionId)}/events`,
          {
            method: 'GET',
            headers: {
              Accept: 'text/event-stream',
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          },
        )
        if (!res.ok || !res.body) throw new Error('SSE unavailable')
        if (!disposed) {
          if (everConnected) {
            // Reconexão bem-sucedida: força resync fresco para recuperar eventos perdidos durante a janela
            invalidateForEvent('full_resync')
          }
          everConnected = true
          setState((prev) => ({ status: 'connected', reconnectCount: prev.reconnectCount }))
        }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (!disposed) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const frames = buffer.split('\n\n')
          buffer = frames.pop() ?? ''
          for (const frame of frames) {
            const lines = frame.split('\n')
            const eventLine = lines.find((l) => l.startsWith('event:'))
            const idLine = lines.find((l) => l.startsWith('id:'))
            const dataLine = lines.find((l) => l.startsWith('data:'))
            const eventType = eventLine ? eventLine.slice(6).trim() : 'message'
            const eventId = idLine ? idLine.slice(3).trim() : ''
            const rawData = dataLine ? dataLine.slice(5).trim() : ''
            const sig = `${eventType}::${eventId || rawData}`
            const now = Date.now()
            if (sig === lastEventSignature && now - lastEventAtMs < 350) {
              continue
            }
            lastEventSignature = sig
            lastEventAtMs = now

            if (eventType === 'reconnect') {
              invalidateForEvent('full_resync')
              void qc.invalidateQueries({ queryKey: ['compendium'] })
              void qc.invalidateQueries({ queryKey: ['reference-catalog'] })
              void qc.invalidateQueries({ queryKey: ['content-archive'] })
              void qc.invalidateQueries({ queryKey: ['content-bestiary'] })
              void qc.invalidateQueries({ queryKey: ['character-grimoire'] })
            } else if (eventType && eventType !== 'connected') {
              invalidateForEvent(eventType)
            }
          }
        }
      } catch {
        // Fallback gracioso: entra em estado de reconexão enquanto o polling mantém consistência
      }
      if (!disposed) {
        setState((prev) => ({
          status: 'reconnecting',
          reconnectCount: prev.reconnectCount + 1,
        }))
        retryTimer = setTimeout(() => {
          void connect()
        }, 3500)
      }
    }

    void connect()

    return () => {
      disposed = true
      controller.abort()
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [enabled, sessionId, token, qc])

  if (!enabled || !sessionId || !token) {
    return { status: 'idle', reconnectCount: 0 }
  }
  return state
}
