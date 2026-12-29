import './services/supabaseClient.js'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { errorHandler } from './middlewares/errorHandler.js'
import { requestLogger } from './middlewares/requestLogger.js'
import { adminChronicleRouter } from './routes/admin/adminMesaAndCatalog.js'
import { adminReferenceRouter } from './routes/admin/adminCompendiumCatalog.js'
import { authRouter } from './routes/auth.js'
import { catalogRouter } from './routes/catalog.js'
import { contentRouter } from './routes/playerTableAndCatalog.js'
import { courtRouter } from './routes/alliancesWalletsAndWorkshops.js'
import { meRouter } from './routes/me.js'
import { newsRouter } from './routes/noticesFeed.js'
import { notificationsRouter } from './routes/notifications.js'
import { sessionsRouter } from './routes/sessions.js'
import { walletsRouter } from './routes/wallets.js'
import { hydrateCampaignExtras } from './services/campaignBackupsAndSecrets.js'
import { primeDocumentsCache } from './services/campaignDocuments.js'
import { hydrateEntitiesFromDatabase, hydrateSessions } from './services/sessionsAndCatalogStore.js'
import { hydrateCourt } from './services/alliancesWalletsAndAuctionsStore.js'
import { errorPayload } from './services/errors.js'
import { hydrateIdempotencyStore } from './services/idempotencyStore.js'
import { ensureMediaBuckets } from './services/mediaStorage.js'
import { hydrateNotices } from './services/notificationStore.js'
import { hydrateOperations } from './services/operationLog.js'
import { hydrateCreationRollTokens } from './services/creationRollToken.js'
import { hydratePresencialResults } from './services/presencialResults.js'
import { hydrateProfiles } from './services/profileStore.js'
import { hydrateReferenceCatalog } from './services/compendiumCatalogStore.js'
import { hydrateRolls } from './services/sessionRolls.js'
import { hydratePendingRefunds } from './services/shopPurchase.js'
import { hydrateShop } from './services/shopStore.js'
import { hydrateWorkshopRecipes } from './services/workshopRecipes.js'
import { hydrateWorkshopOrders } from './services/workshopOrders.js'
import { hydrateHunterStudies } from './services/hunterStudies.js'
import {
  getSupabaseAdmin,
  isSharedDeploymentEnvironment,
  isSupabasePersistenceEnabled,
  validateStartupEnvironment,
} from './services/supabaseClient.js'

const app = express()
app.set('trust proxy', 1)
const port = Number(process.env.PORT ?? 4000)

const LOCAL_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
] as const

function normalizeOriginEntry(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)) return `http://${trimmed}`
  return `https://${trimmed}`
}

export function resolveCorsOrigins(
  rawCorsOrigin = process.env.CORS_ORIGIN,
  rawPublicAppUrl = process.env.PUBLIC_APP_URL,
  sharedEnv = isSharedDeploymentEnvironment(),
): string[] {
  const seen = new Set<string>()
  const add = (value?: string) => {
    if (!value) return
    for (const part of value.split(',')) {
      const normalized = normalizeOriginEntry(part)
      if (normalized) seen.add(normalized)
    }
  }
  add(rawCorsOrigin)
  add(rawPublicAppUrl)
  if (!sharedEnv) {
    for (const localOrigin of LOCAL_DEV_ORIGINS) seen.add(localOrigin)
  }
  if (seen.size === 0) seen.add('http://localhost:5173')
  return [...seen]
}

const allowedCorsOrigins = resolveCorsOrigins()

app.use(helmet())
app.use(requestLogger)
app.use(
  cors({
    origin: allowedCorsOrigins,
    credentials: true,
  }),
)
app.use(express.json({ limit: '4mb' }))
app.use('/api/v1', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, private')
  res.setHeader('Pragma', 'no-cache')
  next()
})
if (process.env.NODE_ENV !== 'test') {
  app.use(
    '/api/v1',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  )
}
app.use('/api/v1', (req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/auth/public-config') {
    next()
    return
  }
  void ensureReady()
    .then(() => next())
    .catch((err) => {
      console.warn('[api] indisponível durante inicialização:', err instanceof Error ? err.message : err)
      if (res.headersSent) return
      res.status(503).json({
        ok: false,
        ...errorPayload('SERVICE_UNAVAILABLE', 'Dependências temporariamente indisponíveis.', {
          requestId: req.requestId,
        }),
      })
    })
})
app.use('/api/v1/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }), authRouter)

let readyInitialized = false
let readyInFlight: Promise<void> | null = null

const STARTUP_DOCUMENT_IDS = [
  'profiles',
  'character-revisions',
  'sessions',
  'session-actions',
  'court',
  'shop',
  'idempotency-ops',
  'notices',
  'notification-reads',
  'operations',
  'rolls',
  'campaign-board',
  'mesa-secrets',
  'player-filters',
  'campaign-rules',
  'backup-metadata',
  'visual-restore-points',
  'reference-deleted-seeds',
  'workshop-recipes',
  'workshop-orders',
  'hunter-studies',
  'creation-roll-tokens',
  'presencial-results',
  'pending-refunds',
] as const

async function initializeBackend() {
  const envCheck = validateStartupEnvironment()
  for (const warning of envCheck.warnings) {
    console.warn(`[startup] ${warning}`)
  }
  if (!envCheck.ok) {
    throw new Error(envCheck.errors.join(' | '))
  }
  if (process.env.NODE_ENV === 'test') {
    return
  }
  await primeDocumentsCache(STARTUP_DOCUMENT_IDS).catch((err) => {
    console.warn('[startup] falha transitória ao pré-carregar documentos:', err instanceof Error ? err.message : err)
  })
  const hydrationTasks: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
    ['entities', hydrateEntitiesFromDatabase],
    ['referenceCatalog', hydrateReferenceCatalog],
    ['mediaBuckets', ensureMediaBuckets],
    ['profiles', hydrateProfiles],
    ['sessions', hydrateSessions],
    ['court', hydrateCourt],
    ['shop', hydrateShop],
    ['idempotency', hydrateIdempotencyStore],
    ['notices', hydrateNotices],
    ['operations', hydrateOperations],
    ['rolls', hydrateRolls],
    ['campaignExtras', hydrateCampaignExtras],
    ['workshopRecipes', hydrateWorkshopRecipes],
    ['workshopOrders', hydrateWorkshopOrders],
    ['hunterStudies', hydrateHunterStudies],
    ['creationRollTokens', hydrateCreationRollTokens],
    ['presencialResults', hydratePresencialResults],
    ['pendingRefunds', hydratePendingRefunds],
  ]
  const results = await Promise.allSettled(hydrationTasks.map(([, task]) => task()))
  for (let i = 0; i < results.length; i++) {
    const result = results[i]
    if (result.status === 'rejected') {
      const label = hydrationTasks[i][0]
      const reason = result.reason instanceof Error ? result.reason.message : String(result.reason)
      console.warn(`[startup] hidratação parcial (${label}) falhou, mantendo fallback local:`, reason)
    }
  }
}

export async function ensureReady(): Promise<void> {
  if (readyInitialized) return
  if (readyInFlight) return readyInFlight
  readyInFlight = initializeBackend()
    .then(() => {
      readyInitialized = true
    })
    .catch((err) => {
      readyInitialized = false
      console.error('[startup] falha na inicialização:', err instanceof Error ? err.message : err)
      throw err
    })
    .finally(() => {
      readyInFlight = null
    })
  return readyInFlight
}

export const ready = ensureReady()

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'beladona-api' })
})

const READINESS_SCHEMA_PROBES: ReadonlyArray<{
  group: 'storage' | 'catalog' | 'operations'
  table: string
  columns: string
}> = [
  { group: 'storage', table: 'EntidadesCronica', columns: 'id, kind, visibility, payload' },
  { group: 'storage', table: 'DocumentosCampanha', columns: 'id, payload, revision, updated_at' },
  { group: 'catalog', table: 'CatalogoReferencia', columns: 'id, kind, name' },
  { group: 'operations', table: 'AuditoriaOperacoes', columns: 'id' },
  { group: 'operations', table: 'AcoesSessao', columns: 'id' },
  { group: 'operations', table: 'RevisoesPersonagem', columns: 'id' },
]

app.get('/ready', async (req, res) => {
  try {
    await ensureReady()
    const supabase = isSupabasePersistenceEnabled()
    const checks: Record<'storage' | 'catalog' | 'operations', 'ok' | 'local'> = {
      storage: supabase ? 'ok' : 'local',
      catalog: supabase ? 'ok' : 'local',
      operations: supabase ? 'ok' : 'local',
    }
    if (supabase) {
      const admin = getSupabaseAdmin()
      if (!admin) throw new Error('Cliente administrativo do Supabase indisponível.')
      let timer: ReturnType<typeof setTimeout> | undefined
      const probeAll = Promise.all(
        READINESS_SCHEMA_PROBES.map(async (probe) => {
          const result = await admin.from(probe.table).select(probe.columns).limit(1)
          return { probe, error: result.error }
        }),
      )
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Supabase readiness timeout')), 5000)
      })
      try {
        const probeResults = await Promise.race([probeAll, timeoutPromise])
        const failed = probeResults.filter((entry) => Boolean(entry.error))
        if (failed.length > 0) {
          throw new Error(
            `Schema check failed for ${failed.map((f) => f.probe.group).join(', ')}`,
          )
        }
      } finally {
        if (timer) clearTimeout(timer)
      }
    }
    res.json({ ok: true, supabase, checks })
  } catch (err) {
    console.warn('[ready] verificação falhou:', err instanceof Error ? err.message : err)
    res.status(503).json({
      ok: false,
      ...errorPayload('SERVICE_UNAVAILABLE', 'Dependências temporariamente indisponíveis.', {
        requestId: req.requestId,
      }),
    })
  }
})

app.use('/api/v1/catalog', catalogRouter)
app.use('/api/v1/me', meRouter)
app.use('/api/v1/admin/chronicle', adminChronicleRouter)
app.use('/api/v1/admin/reference', adminReferenceRouter)
app.use('/api/v1/content', contentRouter)
app.use('/api/v1/news', newsRouter)
app.use('/api/v1/notifications', notificationsRouter)
app.use('/api/v1/sessions', sessionsRouter)
app.use('/api/v1/wallets', walletsRouter)
app.use('/api/v1/court', courtRouter)

app.use(errorHandler)

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)
/** Em testes e serverless nunca abre porta nem encerra o processo com process.exit(1). */
const standalone =
  process.env.NODE_ENV !== 'test' &&
  !isServerless &&
  (process.env.RUN_STANDALONE === 'true' || !isServerless)

if (standalone) {
  void ready
    .then(() => {
      const server = app.listen(port, '0.0.0.0', () => {
        console.log(`Beladona API listening on ${port}`)
      })
      const shutdown = (signal: string) => {
        console.log(`[shutdown] sinal ${signal} recebido; encerrando servidor HTTP com segurança.`)
        server.close(() => {
          process.exit(0)
        })
        setTimeout(() => process.exit(1), 10_000).unref()
      }
      process.once('SIGTERM', () => shutdown('SIGTERM'))
      process.once('SIGINT', () => shutdown('SIGINT'))
    })
    .catch((err) => {
      console.error('[startup] encerrando por configuração inválida:', err instanceof Error ? err.message : err)
      process.exit(1)
    })
} else {
  // Evita UnhandledPromiseRejection fatal em cold start serverless quando o Supabase oscila.
  ready.catch(() => undefined)
}

export { app }
