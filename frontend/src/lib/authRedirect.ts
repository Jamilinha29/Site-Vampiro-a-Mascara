const PENDING_REDIRECT_KEY = 'beladona-auth-next'
const PENDING_FLOW_KEY = 'beladona-auth-flow'
const PENDING_REMEMBER_KEY = 'beladona-auth-remember'

export type PendingAuthFlow = 'player' | 'adm'

export function isSafeInternalPath(path: unknown): path is string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/auth/')
}

export function resolvePostAuthDestination(
  role: 'player' | 'narrator' | 'admin' | string,
  requested?: unknown,
): string {
  const isStaff = role === 'narrator' || role === 'admin'
  const fallback = isStaff ? '/admin' : '/user'
  if (!isSafeInternalPath(requested)) return fallback
  if (isStaff) {
    return requested.startsWith('/admin') || requested.startsWith('/ajuda') ? requested : fallback
  }
  return requested.startsWith('/user') || requested.startsWith('/ajuda') ? requested : fallback
}

export function savePendingAuthRedirect(requested?: unknown) {
  if (typeof window === 'undefined') return
  try {
    if (isSafeInternalPath(requested)) {
      window.sessionStorage.setItem(PENDING_REDIRECT_KEY, requested)
    } else {
      window.sessionStorage.removeItem(PENDING_REDIRECT_KEY)
    }
  } catch {
    // ignora restrições de sessionStorage
  }
}

export function consumePendingAuthRedirect(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const val = window.sessionStorage.getItem(PENDING_REDIRECT_KEY)
    window.sessionStorage.removeItem(PENDING_REDIRECT_KEY)
    return isSafeInternalPath(val) ? val : null
  } catch {
    return null
  }
}

export function savePendingAuthFlow(flow: PendingAuthFlow) {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(PENDING_FLOW_KEY, flow)
  } catch {
    // ignora restrições de sessionStorage
  }
}

export function consumePendingAuthFlow(): PendingAuthFlow {
  if (typeof window === 'undefined') return 'player'
  try {
    const val = window.sessionStorage.getItem(PENDING_FLOW_KEY)
    window.sessionStorage.removeItem(PENDING_FLOW_KEY)
    return val === 'adm' ? 'adm' : 'player'
  } catch {
    return 'player'
  }
}

export function savePendingAuthRemember(remember: boolean) {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(PENDING_REMEMBER_KEY, remember ? '1' : '0')
  } catch {
    // ignora restrições de sessionStorage
  }
}

export function consumePendingAuthRemember(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const val = window.sessionStorage.getItem(PENDING_REMEMBER_KEY)
    window.sessionStorage.removeItem(PENDING_REMEMBER_KEY)
    return val !== '0'
  } catch {
    return true
  }
}
