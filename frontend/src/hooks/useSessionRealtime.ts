import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../stores/authStore'
import { adminQueryKeys, playerQueryKeys } from '../lib/queryKeys'

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''

/**
 * Sincronização em tempo real (SSE) entre a Mesa do Narrador (T12) e a Mesa do Jogador (T11).
 * Usa fetch() com header Authorization para não expor token em querystring, com reconexão
 * automática e fallback seguro ao polling do React Query.
 */
export function useSessionRealtime(sessionId: string | undefined, enabled: boolean) {
  const qc = useQueryClient()
  const token = useAuthStore((s) => s.session?.accessToken)

  useEffect(() => {
    if (!enabled || !sessionId || !token) return
    if (typeof window === 'undefined' || typeof fetch !== 'function') return
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return

    let disposed = false
    let controller = new AbortController()
    let retryTimer: ReturnType<typeof setTimeout> | null = null

    const invalidateForEvent = (eventType: string) => {
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.mesaHandout(sessionId) })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
      if (
        eventType === 'condition_update' ||
        eventType === 'turn_update' ||
        eventType === 'undo_update' ||
        eventType === 'rest_update'
      ) {
        void qc.invalidateQueries({ queryKey: ['admin-seated-conditions', sessionId] })
        void qc.invalidateQueries({ queryKey: ['admin-undo-stack', sessionId] })
      }
      if (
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
      if (eventType === 'shop_update') {
        void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
        void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
        void qc.invalidateQueries({ queryKey: ['content-shop'] })
      }
      if (eventType === 'workshop_update') {
        void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
        void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
        void qc.invalidateQueries({ queryKey: ['admin-workshop-orders', sessionId] })
        void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
        void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
        void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      }
      if (eventType === 'study_update') {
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
            const eventLine = frame
              .split('\n')
              .find((l) => l.startsWith('event:'))
            const eventType = eventLine ? eventLine.slice(6).trim() : 'message'
            if (eventType === 'reconnect') {
              void qc.invalidateQueries({ queryKey: ['compendium'] })
              void qc.invalidateQueries({ queryKey: ['reference-catalog'] })
              void qc.invalidateQueries({ queryKey: ['content-archive'] })
              void qc.invalidateQueries({ queryKey: ['content-bestiary'] })
              void qc.invalidateQueries({ queryKey: ['character-grimoire'] })
              void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
              void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
              void qc.invalidateQueries({ queryKey: ['character-studies'] })
            } else if (eventType && eventType !== 'connected') {
              invalidateForEvent(eventType)
            }
          }
        }
      } catch {
        // Fallback gracioso: reconecta em 5s enquanto polling mantém dados sincronizados
      }
      if (!disposed) {
        retryTimer = setTimeout(() => {
          void connect()
        }, 5000)
      }
    }

    void connect()

    return () => {
      disposed = true
      controller.abort()
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [enabled, sessionId, token, qc])
}
