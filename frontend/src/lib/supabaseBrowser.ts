import type { SupabaseClient } from '@supabase/supabase-js'

type SupabasePublicConfig = { url: string; anonKey: string }

let client: SupabaseClient | null = null
let loadingPromise: Promise<SupabaseClient | null> | null = null
let runtimeConfigCache: SupabasePublicConfig | null = null
let runtimeConfigPromise: Promise<SupabasePublicConfig | null> | null = null

function resolveApiBase(): string {
  const raw = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')
  if (!raw) return ''
  if (import.meta.env.PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw)) {
    return ''
  }
  return raw
}

function isPlaceholderValue(value: string) {
  const lower = value.toLowerCase()
  return (
    lower.includes('your_project') ||
    lower.includes('your-publishable') ||
    lower.includes('placeholder') ||
    lower === 'changeme'
  )
}

function validateSupabaseConfig(
  rawUrl: string | null | undefined,
  rawAnonKey: string | null | undefined,
): SupabasePublicConfig | null {
  const url = (rawUrl ?? '').trim()
  const anonKey = (rawAnonKey ?? '').trim()
  if (!url || !anonKey) return null
  if (isPlaceholderValue(url) || isPlaceholderValue(anonKey)) {
    console.warn('[auth] VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY contém valor de exemplo.')
    return null
  }
  if (!/^https?:\/\//i.test(url)) {
    console.error('[auth] VITE_SUPABASE_URL inválida.')
    return null
  }
  if (anonKey.startsWith('sb_secret_')) {
    console.error('[auth] VITE_SUPABASE_ANON_KEY inválida: chave secreta detectada no navegador.')
    return null
  }
  return { url, anonKey }
}

function readBrowserSupabaseConfig(): SupabasePublicConfig | null {
  return validateSupabaseConfig(
    import.meta.env.VITE_SUPABASE_URL as string | undefined,
    import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  )
}

async function fetchRuntimeSupabaseConfig(): Promise<SupabasePublicConfig | null> {
  if (runtimeConfigCache) return runtimeConfigCache
  if (typeof fetch !== 'function') return null
  if (!runtimeConfigPromise) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), 6000) : null
    runtimeConfigPromise = fetch(`${resolveApiBase()}/api/v1/auth/public-config`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null
        const data = (await res.json()) as {
          supabaseUrl?: string | null
          supabaseAnonKey?: string | null
        }
        const validated = validateSupabaseConfig(data?.supabaseUrl, data?.supabaseAnonKey)
        if (validated) runtimeConfigCache = validated
        return validated
      })
      .catch(() => null)
      .finally(() => {
        if (timer) clearTimeout(timer)
        runtimeConfigPromise = null
      })
  }
  return runtimeConfigPromise
}

/** Retorna o cliente já carregado em memória (sem embutir @supabase/supabase-js no chunk inicial). */
export function getSupabaseBrowser(): SupabaseClient | null {
  return client
}

/** Carrega @supabase/supabase-js sob demanda apenas nos fluxos OAuth/recuperação. */
export async function loadSupabaseBrowser(): Promise<SupabaseClient | null> {
  const existing = getSupabaseBrowser()
  if (existing) return existing
  const config = readBrowserSupabaseConfig() ?? (await fetchRuntimeSupabaseConfig())
  if (!config) return null
  if (!loadingPromise) {
    loadingPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        client = createClient(config.url, config.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
            flowType: 'pkce',
          },
        })
        return client
      })
      .catch((err) => {
        loadingPromise = null
        console.error('[auth] falha ao carregar SDK do Supabase:', err)
        return null
      })
  }
  return loadingPromise
}

export function isSupabaseBrowserConfigured(): boolean {
  return Boolean(getSupabaseBrowser() || readBrowserSupabaseConfig() || runtimeConfigCache)
}

export function resetSupabaseBrowserForTests(): void {
  client = null
  loadingPromise = null
  runtimeConfigCache = null
  runtimeConfigPromise = null
}
