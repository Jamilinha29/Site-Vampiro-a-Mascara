import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '..')
  const env = loadEnv(mode, envDir, '')
  const apiTarget = (env.VITE_API_URL || process.env.VITE_API_URL || '').trim() || 'http://localhost:4000'

  return {
    envDir,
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
