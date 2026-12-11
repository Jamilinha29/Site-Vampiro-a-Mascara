import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Request, Response } from 'express'

export const config = {
  api: {
    bodyParser: false,
  },
}

type BackendModule = typeof import('../backend/dist/index.js')

let backendPromise: Promise<BackendModule> | null = null

function getBackend(): Promise<BackendModule> {
  process.env.VERCEL = process.env.VERCEL ?? '1'
  backendPromise ??= import('../backend/dist/index.js').catch((err) => {
    backendPromise = null
    throw err
  })
  return backendPromise
}

function dispatchExpress(
  app: BackendModule['app'],
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      res.off('finish', onDone)
      res.off('close', onDone)
      res.off('error', onError)
    }
    const onDone = () => {
      cleanup()
      resolve()
    }
    const onError = (err: unknown) => {
      cleanup()
      reject(err)
    }
    if (res.writableEnded) {
      resolve()
      return
    }
    res.once('finish', onDone)
    res.once('close', onDone)
    res.once('error', onError)
    app(req as unknown as Request, res as unknown as Response)
  })
}

/** Vercel serverless: mesma instância Express da API local recebendo req/res Node diretamente. */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const { app, ensureReady } = await getBackend()
    const path = (req.url ?? '').split('?')[0]
    if (path === '/health') {
      void ensureReady().catch(() => undefined)
    } else if (path !== '/ready' && path !== '/api/v1/auth/public-config') {
      await ensureReady()
    }
    await dispatchExpress(app, req, res)
  } catch (err) {
    console.error('[api] handler failed:', err instanceof Error ? err.message : err)
    if (typeof res?.statusCode === 'number' && !res.headersSent) {
      res.statusCode = 503
      res.setHeader?.('content-type', 'application/json')
      res.end?.(
        JSON.stringify({
          ok: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Serviço temporariamente indisponível.',
          },
        }),
      )
      return
    }
    throw err
  }
}
