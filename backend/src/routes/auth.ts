import { Router } from 'express'
import { z } from 'zod'
import { errorPayload } from '../services/errors.js'
import {
  RECOVERY_PUBLIC_MESSAGE,
  confirmPasswordRecovery,
  getRecoveryCapabilities,
  requestPasswordRecovery,
} from '../services/passwordRecovery.js'
import {
  CURRENT_TERMS_VERSION,
  ensureProfile,
  isDisplayNameTaken,
  recordRegistrationConsent,
  syncProfilesIfStale,
} from '../services/profileStore.js'
import { checkSharedRateLimit, resetSharedRateLimit } from '../services/rateLimitStore.js'
import {
  allowDevAuth,
  createSupabaseAuthClient,
  devLogin,
  isSupabaseAuthConfigured,
  loginWithSupabase,
  registerWithSupabase,
  resolveUserFromAuthHeader,
  signOutSupabaseToken,
} from '../services/supabaseAuth.js'

export const authRouter = Router()

const TRIVIAL_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'admin123',
  'abcdef12',
  'beladona1',
])

const strongPasswordSchema = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres.')
  .max(72, 'A senha deve ter no máximo 72 caracteres.')
  .refine((v) => /[A-Za-zÀ-ÿ]/.test(v) && /\d/.test(v), {
    message: 'Use pelo menos uma letra e um número na senha.',
  })
  .refine((v) => !/^(.)\1+$/.test(v) && !TRIVIAL_PASSWORDS.has(v.trim().toLowerCase()), {
    message: 'Escolha uma senha menos previsível.',
  })

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
})

const registerSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  email: z.string().email(),
  password: strongPasswordSchema,
  preferredClanId: z.union([z.string().uuid(), z.null(), z.literal('')]).optional(),
  termsAccepted: z.literal(true),
  marketingOptIn: z.boolean().optional(),
})

function isPlaceholderEnvValue(value: string) {
  const lower = value.toLowerCase()
  return (
    lower.includes('your_project') ||
    lower.includes('your-publishable') ||
    lower.includes('placeholder') ||
    lower === 'changeme'
  )
}

export function resolvePublicSupabaseConfig(): { supabaseUrl: string; supabaseAnonKey: string } | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim()
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim()
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!url || !anonKey) return null
  if (isPlaceholderEnvValue(url) || isPlaceholderEnvValue(anonKey)) return null
  if (!/^https?:\/\//i.test(url)) return null
  if (anonKey.startsWith('sb_secret_') || (serviceKey && anonKey === serviceKey)) return null
  return { supabaseUrl: url, supabaseAnonKey: anonKey }
}

authRouter.get('/public-config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  const config = resolvePublicSupabaseConfig()
  res.json(config ?? { supabaseUrl: null, supabaseAnonKey: null })
})

authRouter.get('/recovery-status', (_req, res) => {
  res.json(getRecoveryCapabilities())
})

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body)
    const emailKey = body.email.trim().toLowerCase()
    const ipRl = await checkSharedRateLimit(`login-ip:${req.ip}`, 15 * 60_000, 40)
    const acctRl = await checkSharedRateLimit(`login-acct:${emailKey}`, 15 * 60_000, 15)
    if (!ipRl.allowed || !acctRl.allowed) {
      res.setHeader('Retry-After', String(Math.max(ipRl.retryAfterSec, acctRl.retryAfterSec)))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    if (!allowDevAuth() && !isSupabaseAuthConfigured()) {
      res.status(503).json(
        errorPayload('SERVICE_UNAVAILABLE', 'Autenticação não configurada neste servidor.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    if (isSupabaseAuthConfigured()) {
      const result = await loginWithSupabase(body.email, body.password)
      if (!result.ok) {
        res.status(401).json(errorPayload('UNAUTHORIZED', result.message, { requestId: req.requestId }))
        return
      }
      await resetSharedRateLimit(`login-acct:${emailKey}`)
      res.json(result.session)
      return
    }
    const session = devLogin(body.email, body.email.split('@')[0] ?? 'Cainita')
    const ensured = await ensureProfile(session.email, session.displayName)
    await resetSharedRateLimit(`login-acct:${emailKey}`)
    res.json({ ...session, displayName: ensured.displayName || session.displayName })
  } catch (e) {
    next(e)
  }
})

authRouter.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body)
    const ipRl = await checkSharedRateLimit(`register-ip:${req.ip}`, 15 * 60_000, 20)
    if (!ipRl.allowed) {
      res.setHeader('Retry-After', String(ipRl.retryAfterSec))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    if (!allowDevAuth() && !isSupabaseAuthConfigured()) {
      res.status(503).json(
        errorPayload('SERVICE_UNAVAILABLE', 'Autenticação não configurada neste servidor.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    await syncProfilesIfStale({ fresh: true }).catch(() => undefined)
    const cleanDisplayName = body.displayName.trim().replace(/\s+/g, ' ')
    if (isDisplayNameTaken(cleanDisplayName, body.email)) {
      res.status(409).json(
        errorPayload(
          'CONFLICT',
          `Já existe uma conta cadastrada com o nome "${cleanDisplayName}". Escolha outro nome (por exemplo, "${cleanDisplayName}1").`,
          { requestId: req.requestId },
        ),
      )
      return
    }
    const consentPayload = {
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: CURRENT_TERMS_VERSION,
      marketingOptIn: Boolean(body.marketingOptIn),
    }
    if (isSupabaseAuthConfigured()) {
      const result = await registerWithSupabase(body.email, body.password, cleanDisplayName)
      if (!result.ok) {
        if (result.pendingConfirmation) {
          await ensureProfile(body.email, cleanDisplayName, 'player')
          await recordRegistrationConsent(body.email, consentPayload).catch(() => undefined)
        }
        const status = result.pendingConfirmation ? 202 : 400
        res.status(status).json(
          errorPayload(result.pendingConfirmation ? 'PENDING_CONFIRMATION' : 'VALIDATION_ERROR', result.message, {
            requestId: req.requestId,
          }),
        )
        return
      }
      await recordRegistrationConsent(result.session.email, consentPayload).catch(() => undefined)
      res.status(201).json(result.session)
      return
    }
    const session = devLogin(body.email, cleanDisplayName)
    const ensured = await ensureProfile(session.email, cleanDisplayName)
    await recordRegistrationConsent(session.email, consentPayload)
    res.status(201).json({ ...session, displayName: ensured.displayName || session.displayName })
  } catch (e) {
    next(e)
  }
})

authRouter.post('/recover', async (req, res, next) => {
  try {
    const body = z.object({ email: z.string().email() }).parse(req.body)
    const emailKey = body.email.trim().toLowerCase()
    const [rlPair, rlIp, rlEmail] = await Promise.all([
      checkSharedRateLimit(`recover:${req.ip}:${emailKey}`, 10 * 60_000, 6),
      checkSharedRateLimit(`recover-ip:${req.ip}`, 10 * 60_000, 15),
      checkSharedRateLimit(`recover-email:${emailKey}`, 10 * 60_000, 6),
    ])
    if (!rlPair.allowed || !rlIp.allowed || !rlEmail.allowed) {
      const retry = Math.max(rlPair.retryAfterSec, rlIp.retryAfterSec, rlEmail.retryAfterSec)
      res.setHeader('Retry-After', String(retry))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    await requestPasswordRecovery(body.email)
    res.json({ message: RECOVERY_PUBLIC_MESSAGE })
  } catch (e) {
    next(e)
  }
})

authRouter.post('/recover/confirm', async (req, res, next) => {
  try {
    const rl = await checkSharedRateLimit(`recover-confirm:${req.ip}`, 10 * 60_000, 10)
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z
      .object({
        token: z.string().min(10).optional(),
        tokenHash: z.string().min(10).optional(),
        password: strongPasswordSchema,
      })
      .refine((v) => Boolean(v.token || v.tokenHash), {
        message: 'Token de recuperação obrigatório.',
      })
      .parse(req.body)
    const result = await confirmPasswordRecovery(
      body.tokenHash || body.token!,
      body.password,
      body.tokenHash ? { type: 'token_hash' } : { type: 'token' },
    )
    if (!result.ok) {
      res.status(400).json(errorPayload('RECOVERY_INVALID', result.message, { requestId: req.requestId }))
      return
    }
    res.json({ message: 'Selo novo gravado. Entre com ele.' })
  } catch (e) {
    next(e)
  }
})

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const ipRl = await checkSharedRateLimit(`refresh-ip:${req.ip}`, 15 * 60_000, 80)
    if (!ipRl.allowed) {
      res.setHeader('Retry-After', String(ipRl.retryAfterSec))
      res.status(429).json(
        errorPayload('RATE_LIMITED', 'Muitas tentativas seguidas. Espere alguns minutos.', {
          requestId: req.requestId,
        }),
      )
      return
    }
    const body = z.object({ refreshToken: z.string().min(10) }).parse(req.body)
    const sb = createSupabaseAuthClient()
    if (!sb) {
      res.status(401).json(errorPayload('UNAUTHORIZED', 'Sessão encerrada. Entre de novo.', { requestId: req.requestId }))
      return
    }
    const { data, error } = await sb.auth.refreshSession({ refresh_token: body.refreshToken })
    if (error || !data.session) {
      res.status(401).json(errorPayload('UNAUTHORIZED', 'Sessão encerrada. Entre de novo.', { requestId: req.requestId }))
      return
    }
    res.json({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at ?? undefined,
    })
  } catch (e) {
    next(e)
  }
})

authRouter.post('/logout', async (req, res, next) => {
  try {
    const body = z
      .object({
        scope: z.enum(['local', 'global']).optional(),
      })
      .parse(req.body ?? {})
    const authHeader = req.headers.authorization
    const user = await resolveUserFromAuthHeader(authHeader).catch(() => null)
    if (authHeader?.startsWith('Bearer ')) {
      await signOutSupabaseToken(authHeader, {
        scope: body.scope ?? 'local',
        email: user?.email,
      })
    }
    res.json({ ok: true })
  } catch (e) {
    next(e)
  }
})
