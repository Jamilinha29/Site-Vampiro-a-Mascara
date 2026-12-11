import type { SupabaseClient } from '@supabase/supabase-js'

declare const __BELADONA_SUPABASE_URL__: string | undefined
declare const __BELADONA_SUPABASE_ANON_KEY__: string | undefined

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
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const envAnon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  const fromImportMeta = validateSupabaseConfig(envUrl, envAnon)
  if (fromImportMeta) return fromImportMeta

  // Em testes Vitest com vi.stubEnv('VITE_SUPABASE_URL', ''), respeita o stub explícito vazio
  if (import.meta.env.MODE === 'test') return null

  const definedUrl = typeof __BELADONA_SUPABASE_URL__ === 'string' ? __BELADONA_SUPABASE_URL__ : ''
  const definedAnon = typeof __BELADONA_SUPABASE_ANON_KEY__ === 'string' ? __BELADONA_SUPABASE_ANON_KEY__ : ''
  return validateSupabaseConfig(definedUrl, definedAnon)
}

async function fetchPublicConfigFrom(endpoint: string): Promise<SupabasePublicConfig | null> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), 12_000) : null
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      supabaseUrl?: string | null
      supabaseAnonKey?: string | null
    }
    return validateSupabaseConfig(data?.supabaseUrl, data?.supabaseAnonKey)
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function fetchRuntimeSupabaseConfig(): Promise<SupabasePublicConfig | null> {
  if (runtimeConfigCache) return runtimeConfigCache
  if (typeof fetch !== 'function') return null
  if (!runtimeConfigPromise) {
    const base = resolveApiBase()
    const endpoints = base
      ? [`${base}/api/v1/auth/public-config`, '/api/v1/auth/public-config']
      : ['/api/v1/auth/public-config']
    runtimeConfigPromise = (async () => {
      for (const endpoint of endpoints) {
        const validated = await fetchPublicConfigFrom(endpoint)
        if (validated) {
          runtimeConfigCache = validated
          return validated
        }
      }
      return null
    })().finally(() => {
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
