import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '..')
  const env = loadEnv(mode, envDir, '')
  const apiTarget = (env.VITE_API_URL || process.env.VITE_API_URL || '').trim() || 'http://localhost:4000'
  const viteSupabaseUrl = (env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim()
  const viteSupabaseAnon = (env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim()
  const fallbackUrl = (env.SUPABASE_URL || process.env.SUPABASE_URL || '').trim()
  const fallbackAnon = (env.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim()
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  const safeFallbackAnon =
    fallbackAnon && !fallbackAnon.startsWith('sb_secret_') && (!serviceKey || fallbackAnon !== serviceKey)
      ? fallbackAnon
      : ''

  const define: Record<string, string> = {}
  if (!viteSupabaseUrl && fallbackUrl) {
    define['import.meta.env.VITE_SUPABASE_URL'] = JSON.stringify(fallbackUrl)
  }
  if (!viteSupabaseAnon && safeFallbackAnon) {
    define['import.meta.env.VITE_SUPABASE_ANON_KEY'] = JSON.stringify(safeFallbackAnon)
  }

  return {
    envDir,
    define,
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/@supabase/')) return 'vendor-supabase'
            if (id.includes('node_modules/@tanstack/')) return 'vendor-query'
            if (
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/react-router') ||
              id.includes('node_modules/react/')
            ) {
              return 'vendor-react'
            }
            return undefined
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
