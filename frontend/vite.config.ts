import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '..')
  const env = loadEnv(mode, envDir, '')
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = (env[key] || process.env[key] || '').trim()
      if (value) return value
    }
    return ''
  }

  const apiTarget = pick('VITE_API_URL') || 'http://localhost:4000'
  const resolvedUrl = pick('VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL')
  const serviceKey = pick('SUPABASE_SERVICE_ROLE_KEY')
  const candidateAnon = pick(
    'VITE_SUPABASE_ANON_KEY',
    'SUPABASE_ANON_KEY',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  )
  const safeAnon =
    candidateAnon && !candidateAnon.startsWith('sb_secret_') && (!serviceKey || candidateAnon !== serviceKey)
      ? candidateAnon
      : ''

  const define: Record<string, string> = {
    __BELADONA_SUPABASE_URL__: JSON.stringify(resolvedUrl),
    __BELADONA_SUPABASE_ANON_KEY__: JSON.stringify(safeAnon),
  }

  return {
    envDir,
    define,
    plugins: [react(), tailwindcss()],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-supabase',
                test: /node_modules[\\/]@supabase[\\/]/,
              },
              {
                name: 'vendor-query',
                test: /node_modules[\\/]@tanstack[\\/]/,
              },
              {
                name: 'vendor-react',
                test: /node_modules[\\/](?:react-dom[\\/]|react-router|react[\\/])/,
              },
            ],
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
