import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { queryClient } from '../lib/queryClient'
import { getSupabaseBrowser } from '../lib/supabaseBrowser'
import { useCharacterWizardStore } from './characterWizardStore'

const STORAGE_KEY = 'beladona-auth'

export type AuthSession = {
  accessToken: string
  refreshToken?: string
  expiresAt?: number
  userId: string
  email: string
  displayName: string
  role: 'player' | 'narrator' | 'admin'
}

export function sessionExpiresAtMs(expiresAt?: number): number | null {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) return null
  return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt
}

export function isSessionExpired(
  session: Pick<AuthSession, 'expiresAt'> | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!session) return true
  const expMs = sessionExpiresAtMs(session.expiresAt)
  return expMs !== null && expMs <= nowMs
}

function getStorageMode(): 'local' | 'session' {
  if (typeof window === 'undefined') return 'local'
  if (window.sessionStorage.getItem(STORAGE_KEY) && !window.localStorage.getItem(STORAGE_KEY)) {
    return 'session'
  }
  return 'local'
}

const smartAuthStorage: StateStorage = {
  getItem: (name) => {
    if (typeof window === 'undefined') return null
    return window.localStorage.getItem(name) ?? window.sessionStorage.getItem(name)
  },
  setItem: (name, value) => {
    if (typeof window === 'undefined') return
    try {
      const parsed = JSON.parse(value) as { state?: { session?: unknown; rememberSession?: boolean } }
      if (!parsed?.state?.session) {
        window.localStorage.removeItem(name)
        window.sessionStorage.removeItem(name)
        return
      }
      const remember = parsed?.state?.rememberSession ?? true
      if (remember) {
        window.localStorage.setItem(name, value)
        window.sessionStorage.removeItem(name)
      } else {
        window.sessionStorage.setItem(name, value)
        window.localStorage.removeItem(name)
      }
    } catch {
      window.localStorage.setItem(name, value)
    }
  },
  removeItem: (name) => {
    if (typeof window === 'undefined') return
    window.localStorage.removeItem(name)
    window.sessionStorage.removeItem(name)
  },
}

type AuthState = {
  session: AuthSession | null
  rememberSession: boolean
  setSession: (session: AuthSession | null, remember?: boolean) => void
  updateSession: (patch: Partial<AuthSession>) => void
  clearSession: () => void
  logout: () => void
}

function clearAuthSideEffects() {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(STORAGE_KEY)
    window.sessionStorage.removeItem(STORAGE_KEY)
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const k = window.localStorage.key(i)
      if (k && k.startsWith('beladona-character-wizard')) {
        window.localStorage.removeItem(k)
      }
    }
    for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = window.sessionStorage.key(i)
      if (k && (k.startsWith('session-dead:') || k.startsWith('beladona-character-wizard'))) {
        window.sessionStorage.removeItem(k)
      }
    }
  }
  useCharacterWizardStore.getState().reset()
  queryClient.clear()
  const sb = getSupabaseBrowser()
  if (sb) {
    void sb.auth.signOut().catch(() => {})
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      session: null,
      rememberSession: getStorageMode() === 'local',
      setSession: (session, remember) => {
        if (!session) {
          clearAuthSideEffects()
          set({ session: null })
          return
        }
        const prevEmail = get().session?.email?.trim().toLowerCase()
        const nextEmail = session.email.trim().toLowerCase()
        if (prevEmail && prevEmail !== nextEmail) {
          useCharacterWizardStore.getState().reset()
          queryClient.clear()
        }
        set((state) => ({
          session,
          rememberSession: remember ?? state.rememberSession,
        }))
      },
      updateSession: (patch) => {
        const cur = get().session
        if (!cur) return
        const roleChanged = patch.role !== undefined && patch.role !== cur.role
        const emailChanged =
          patch.email !== undefined && patch.email.trim().toLowerCase() !== cur.email.trim().toLowerCase()
        if (roleChanged || emailChanged) queryClient.clear()
        set({ session: { ...cur, ...patch } })
      },
      clearSession: () => {
        clearAuthSideEffects()
        set({ session: null })
      },
      logout: () => {
        const token = get().session?.accessToken
        if (
          token &&
          typeof window !== 'undefined' &&
          typeof fetch === 'function' &&
          import.meta.env.MODE !== 'test'
        ) {
          const rawBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')
          const base =
            rawBase && !(import.meta.env.PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawBase))
              ? rawBase
              : ''
          void Promise.resolve()
            .then(() =>
              fetch(`${base}/api/v1/auth/logout`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ scope: 'local' }),
              }),
            )
            .catch(() => {})
        }
        clearAuthSideEffects()
        set({ session: null })
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => smartAuthStorage),
      partialize: (state) => ({
        session: state.session,
        rememberSession: state.rememberSession,
      }),
    },
  ),
)

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return
    if (event.newValue == null) {
      window.sessionStorage.removeItem(STORAGE_KEY)
      useAuthStore.setState({ session: null })
      useCharacterWizardStore.getState().reset()
      queryClient.clear()
      return
    }
    const prevEmail = useAuthStore.getState().session?.email?.trim().toLowerCase() ?? null
    void Promise.resolve(useAuthStore.persist.rehydrate()).then(() => {
      const nextEmail = useAuthStore.getState().session?.email?.trim().toLowerCase() ?? null
      if (prevEmail && nextEmail && prevEmail !== nextEmail) {
        useCharacterWizardStore.getState().reset()
        queryClient.clear()
      }
    })
  })
}
