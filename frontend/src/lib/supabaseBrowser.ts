import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

function isPlaceholderValue(value: string) {
  const lower = value.toLowerCase()
  return (
    lower.includes('your_project') ||
    lower.includes('your-publishable') ||
    lower.includes('placeholder') ||
    lower === 'changeme'
  )
}

export function getSupabaseBrowser(): SupabaseClient | null {
  if (client) return client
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
  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  })
  return client
}

export function isSupabaseBrowserConfigured(): boolean {
  return Boolean(getSupabaseBrowser())
}
