import { useEffect, useState } from 'react'
import { refreshAccessToken } from '../services/api'
import { isSessionExpired, useAuthStore } from '../stores/authStore'

export function useValidatedSession() {
  const session = useAuthStore((s) => s.session)
  const clearSession = useAuthStore((s) => s.clearSession)
  const [attemptedToken, setAttemptedToken] = useState<string | null>(null)

  const expired = Boolean(session && isSessionExpired(session))
  const tokenKey = session?.accessToken ?? null
  const refreshing = Boolean(expired && session?.refreshToken && tokenKey && attemptedToken !== tokenKey)

  useEffect(() => {
    if (!session || !expired || !tokenKey) return
    if (!session.refreshToken) {
      clearSession()
      return
    }
    if (attemptedToken === tokenKey) return
    let active = true
    void refreshAccessToken()
      .then((res) => {
        if (!active) return
        if (res.unauthorized) clearSession()
      })
      .finally(() => {
        if (active) setAttemptedToken(tokenKey)
      })
    return () => {
      active = false
    }
  }, [session, expired, tokenKey, attemptedToken, clearSession])

  return { session, expired, refreshing }
}
