import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

function loadLocalEnv() {
  if (process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV !== 'true') {
    return
  }
  const path = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../.env'),
    resolve(process.cwd(), '../../.env'),
  ].find((file) => existsSync(file))
  if (!path) return
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

loadLocalEnv()

let client: SupabaseClient | null | undefined

export function resetSupabaseClientForTests() {
  client = undefined
}

export function isSharedDeploymentEnvironment() {
  return Boolean(
    process.env.NODE_ENV === 'production' ||
      process.env.VERCEL === '1' ||
      process.env.VERCEL_ENV,
  )
}

export function validateStartupEnvironment(): { ok: boolean; warnings: string[]; errors: string[] } {
  const warnings: string[] = []
  const errors: string[] = []
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? ''
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim() ?? ''
  const url = process.env.SUPABASE_URL?.trim() ?? ''

  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('VITE_') || !v) continue
    if (v.startsWith('sb_secret_') || (serviceKey && v === serviceKey)) {
      errors.push(`Variável pública ${k} contém chave privilegiada (sb_secret_). Remova imediatamente.`)
    }
  }

  if (anonKey.startsWith('sb_secret_')) {
    errors.push('SUPABASE_ANON_KEY contém chave secreta (sb_secret_). Use a chave pública/anon.')
  }
  if (serviceKey.startsWith('sb_publishable_')) {
    warnings.push('SUPABASE_SERVICE_ROLE_KEY está configurada com chave pública (sb_publishable_).')
  }

  if (isSharedDeploymentEnvironment()) {
    if (!url || !anonKey) {
      errors.push('SUPABASE_URL e SUPABASE_ANON_KEY são obrigatórias em ambiente publicado.')
    }
    if (!serviceKey) {
      warnings.push('SUPABASE_SERVICE_ROLE_KEY não definida em ambiente publicado; persistência durável ficará indisponível.')
    }
  }

  for (const w of warnings) console.warn(`[env] ${w}`)
  for (const e of errors) console.error(`[env] ${e}`)

  return { ok: errors.length === 0, warnings, errors }
}

const SUPABASE_FETCH_TIMEOUT_MS = 12_000
const TRANSIENT_HTTP_STATUS = new Set([502, 503, 504, 520, 521, 522, 523, 524])
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    if (typeof t.unref === 'function') t.unref()
  })
}

function isPreResponseSocketError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === 'AbortError') return false
  const cause = (err as { cause?: { code?: unknown; message?: unknown } }).cause
  const code = typeof cause?.code === 'string' ? cause.code : ''
  const msg = `${err.message} ${typeof cause?.message === 'string' ? cause.message : ''}`
  return (
    /UND_ERR_SOCKET|UND_ERR_CONNECT_TIMEOUT|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(code) ||
    /fetch failed|socket hang up|ECONNRESET|ECONNREFUSED|ETIMEDOUT|network/i.test(msg)
  )
}

export async function resilientSupabaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const isIdempotent = IDEMPOTENT_METHODS.has(method)
  const disableRetry = process.env.NODE_ENV === 'test' && process.env.BELADONA_TEST_USE_ENV !== 'true'
  const maxRetries = disableRetry ? 0 : isIdempotent ? 2 : 1
  const backoffs = [250, 600]

  let lastError: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController()
    const callerSignal = init?.signal
    const onCallerAbort = () => controller.abort(callerSignal?.reason)
    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort(callerSignal.reason)
      } else {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true })
      }
    }
    const timeout = setTimeout(() => {
      controller.abort(new Error(`Supabase request timeout after ${SUPABASE_FETCH_TIMEOUT_MS}ms`))
    }, SUPABASE_FETCH_TIMEOUT_MS)
    if (typeof timeout.unref === 'function') timeout.unref()

    try {
      const response = await fetch(input, { ...init, signal: controller.signal })
      if (isIdempotent && TRANSIENT_HTTP_STATUS.has(response.status) && attempt < maxRetries) {
        try {
          await response.body?.cancel()
        } catch {
          // ignore stream cancel errors
        }
        await sleep(backoffs[attempt] ?? 600)
        continue
      }
      return response
    } catch (err) {
      lastError = err
      if (callerSignal?.aborted) throw err
      const canRetry =
        attempt < maxRetries &&
        (isIdempotent ? isPreResponseSocketError(err) || (err instanceof Error && err.name === 'AbortError') : isPreResponseSocketError(err))
      if (!canRetry) throw err
      await sleep(backoffs[attempt] ?? 600)
    } finally {
      clearTimeout(timeout)
      if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Falha na conexão com o Supabase.')
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (client !== undefined) return client
  const url = process.env.SUPABASE_URL?.trim()
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    (!isSharedDeploymentEnvironment() && process.env.NODE_ENV !== 'test'
      ? process.env.SUPABASE_ANON_KEY?.trim()
      : undefined)
  if (!url || !key) {
    client = null
    return client
  }
  if (key.startsWith('sb_publishable_')) {
    console.warn(
      '[supabase] SUPABASE_SERVICE_ROLE_KEY está com a chave pública. Use a secret/service_role key.',
    )
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: resilientSupabaseFetch },
  })
  return client
}

export function isSupabasePersistenceEnabled() {
  return getSupabaseAdmin() !== null
}
