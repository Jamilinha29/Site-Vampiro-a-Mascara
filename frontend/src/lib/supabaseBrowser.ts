import type { SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null
let loadingPromise: Promise<SupabaseClient | null> | null = null

function isPlaceholderValue(value: string) {
  const lower = value.toLowerCase()
  return (
    lower.includes('your_project') ||
    lower.includes('your-publishable') ||
    lower.includes('placeholder') ||
    lower === 'changeme'
  )
}

function readBrowserSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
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

/** Retorna o cliente já carregado em memória (sem embutir @supabase/supabase-js no chunk inicial). */
export function getSupabaseBrowser(): SupabaseClient | null {
  return client
}

/** Carrega @supabase/supabase-js sob demanda apenas nos fluxos OAuth/recuperação. */
export async function loadSupabaseBrowser(): Promise<SupabaseClient | null> {
  const existing = getSupabaseBrowser()
  if (existing) return existing
  const config = readBrowserSupabaseConfig()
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
  return Boolean(getSupabaseBrowser() || readBrowserSupabaseConfig())
}
