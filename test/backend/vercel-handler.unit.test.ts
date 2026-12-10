import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../backend/dist/index.js', async () => {
  return await import('../../backend/src/index.js')
})

describe('Vercel serverless entrypoint (api/index.ts)', () => {
  const savedEnv = { ...process.env }
  let server: http.Server
  let baseUrl = ''
  let handlerConfig: { api?: { bodyParser?: boolean } } | undefined

  beforeAll(async () => {
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_ANON_KEY
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.SUPABASE_SECRET_KEY
    const mod = await import('../../api/index.js')
    handlerConfig = mod.config
    server = http.createServer((req, res) => {
      void mod.default(req, res)
    })
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw new Error('Expected TCP address')
    baseUrl = `http://127.0.0.1:${addr.port}`
  }, 15_000)

  afterAll(async () => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key]
    }
    Object.assign(process.env, savedEnv)
    await new Promise<void>((resolve, reject) => {
      server?.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('disables Vercel pre-parsing so Express handles 4mb JSON bodies cleanly', () => {
    expect(handlerConfig?.api?.bodyParser).toBe(false)
  })

  it('returns 503 safely on /ready when startup fails and recovers once env is present', async () => {
    const health = await fetch(`${baseUrl}/health`)
    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({ ok: true, service: 'beladona-api' })

    const failedReady = await fetch(`${baseUrl}/ready`)
    expect(failedReady.status).toBe(503)
    const failedBody = (await failedReady.json()) as { ok?: boolean; error?: { code?: string } }
    expect(failedBody.ok).toBe(false)
    expect(failedBody.error?.code).toBe('SERVICE_UNAVAILABLE')

    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'anon-ci-key'

    const recoveredReady = await fetch(`${baseUrl}/ready`)
    expect(recoveredReady.status).toBe(200)
    expect(await recoveredReady.json()).toMatchObject({ ok: true })
  }, 15_000)

  it('dispatches /api/v1/* GET and malformed POST JSON directly through Express', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'anon-ci-key'

    const clans = await fetch(`${baseUrl}/api/v1/catalog/clans`)
    expect(clans.status).toBe(200)
    const body = (await clans.json()) as unknown[]
    expect(body).toHaveLength(14)

    const malformed = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    })
    expect(malformed.status).toBe(400)
    const errBody = (await malformed.json()) as { error?: { code?: string } }
    expect(errBody.error?.code).toBe('INVALID_JSON')
  })
})
