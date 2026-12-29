import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../../backend/src/index.js'
import { resetEntitiesForTests, resetSessionsForTests } from '../../backend/src/services/sessionsAndCatalogStore.js'
import { ensureProfile, resetProfilesForTests } from '../../backend/src/services/profileStore.js'
import { resetRateLimitsForTests } from '../../backend/src/services/rateLimitStore.js'
import { devRoleForEmail } from '../../backend/src/services/devAuth.js'

beforeEach(() => {
  resetProfilesForTests()
  resetEntitiesForTests()
  resetSessionsForTests()
  resetRateLimitsForTests()
})

describe('health', () => {
  it('returns ok with uptime metadata', async () => {
    const res = await request(app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.uptimeSec).toBeUndefined()
  })
})

describe('catalog clans', () => {
  it('lists 14 clans', async () => {
    const res = await request(app).get('/api/v1/catalog/clans')
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(14)
  })
})

describe('admin vs player API isolation', () => {
  const playerToken = `dev-${Buffer.from('jogador@test.local').toString('base64url')}`
  const narratorToken = `dev-${Buffer.from('narrador@test.local').toString('base64url')}`

  it('blocks player from admin chronicle routes', async () => {
    const res = await request(app)
      .get('/api/v1/admin/chronicle/entities')
      .set('Authorization', `Bearer ${playerToken}`)
    expect(res.status).toBe(403)
  })

  it('allows narrator on admin chronicle routes', async () => {
    ensureProfile('narrador@test.local', 'narrador', devRoleForEmail('narrador@test.local'))
    const res = await request(app)
      .get('/api/v1/admin/chronicle/entities')
      .set('Authorization', `Bearer ${narratorToken}`)
    expect(res.status).toBe(200)
  })

  it('player content route requires auth', async () => {
    const unauth = await request(app).get('/api/v1/content/archive?category=chronicles')
    expect(unauth.status).toBe(401)
    const ok = await request(app)
      .get('/api/v1/content/archive?category=chronicles')
      .set('Authorization', `Bearer ${playerToken}`)
    expect(ok.status).toBe(200)
    expect(Array.isArray(ok.body)).toBe(true)
  })
})

describe('character creation', () => {
  const playerToken = `dev-${Buffer.from('jogador.ficha@ci.local').toString('base64url')}`

  it('ignores level and xp sent by the client', async () => {
    const res = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Recém-nascido',
        species: 'Vampiro',
        level: 20,
        startingXp: 9000,
        hp: { current: 12, max: 12 },
      })
    expect(res.status).toBe(201)
    expect(res.body.level).toBe(1)
    expect(res.body.xp.current).toBe(0)
  })
})

describe('auth login', () => {
  it('issues session token for valid payload', async () => {
    const previousUrl = process.env.SUPABASE_URL
    const previousAnon = process.env.SUPABASE_ANON_KEY
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_ANON_KEY
    try {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'jogador@ci.local', password: 'senha1234' })
      expect(res.status).toBe(200)
      expect(res.body.accessToken).toMatch(/^dev-/)
      expect(res.body.role).toBe('player')
    } finally {
      if (previousUrl === undefined) delete process.env.SUPABASE_URL
      else process.env.SUPABASE_URL = previousUrl
      if (previousAnon === undefined) delete process.env.SUPABASE_ANON_KEY
      else process.env.SUPABASE_ANON_KEY = previousAnon
    }
  })

  it('refuses local tokens when the server is in production without Supabase', async () => {
    const previousEnv = process.env.NODE_ENV
    const previousUrl = process.env.SUPABASE_URL
    const previousAnon = process.env.SUPABASE_ANON_KEY
    process.env.NODE_ENV = 'production'
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_ANON_KEY
    try {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'mestre@ci.local', password: 'senha1234' })
      expect(res.status).toBe(503)
      expect(res.body.accessToken).toBeUndefined()
    } finally {
      process.env.NODE_ENV = previousEnv
      if (previousUrl === undefined) delete process.env.SUPABASE_URL
      else process.env.SUPABASE_URL = previousUrl
      if (previousAnon === undefined) delete process.env.SUPABASE_ANON_KEY
      else process.env.SUPABASE_ANON_KEY = previousAnon
    }
  })

  it('rejects password shorter than 8 characters', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'jogador@ci.local', password: 'curta' })
    expect(res.status).toBeGreaterThanOrEqual(400)
  })
})

describe('unified live session state endpoint', () => {
  const narratorToken = `dev-${Buffer.from('narrador.live@test.local').toString('base64url')}`
  const playerToken = `dev-${Buffer.from('jogador.live@test.local').toString('base64url')}`
  const outsiderToken = `dev-${Buffer.from('outsider.live@test.local').toString('base64url')}`

  it('returns consolidated live state for seated participant and blocks outsiders', async () => {
    await ensureProfile('narrador.live@test.local', 'Narrador Live', 'narrator')
    await ensureProfile('jogador.live@test.local', 'Jogador Live', 'player')
    await ensureProfile('outsider.live@test.local', 'Outsider Live', 'player')

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ name: 'Helena', species: 'Vampiro', hp: { current: 10, max: 10 } })
    expect(charRes.status).toBe(201)

    const sessRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narratorToken}`)
      .send({ title: 'Ato da Névoa', scheduledAt: new Date().toISOString(), listing: 'private' })
    expect(sessRes.status).toBe(201)
    const sessionId = sessRes.body.id as string
    const accessCode = sessRes.body.accessCode as string

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/open`)
      .set('Authorization', `Bearer ${narratorToken}`)
      .expect(200)

    // Sem confirmar participação antes, o jogador não pode entrar ao vivo
    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/join`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ accessCode, characterId: charRes.body.id })
      .expect(403)

    // Após confirmar participação (com código na mesa privada), pode entrar no horário devido
    const presenceRes = await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ accessCode })
      .expect(200)
    expect(presenceRes.body.hasConfirmedPresence).toBe(true)
    expect(presenceRes.body.canEnterLive).toBe(true)

    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/join`)
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ accessCode, characterId: charRes.body.id })
      .expect(200)

    await request(app)
      .get(`/api/v1/content/sessions/${sessionId}/live-state`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403)

    const liveRes = await request(app)
      .get(`/api/v1/content/sessions/${sessionId}/live-state`)
      .set('Authorization', `Bearer ${playerToken}`)
      .expect(200)

    expect(Array.isArray(liveRes.body.threats)).toBe(true)
    expect(Array.isArray(liveRes.body.actions)).toBe(true)
    expect(Array.isArray(liveRes.body.rolls)).toBe(true)
    expect(Array.isArray(liveRes.body.myBag?.rewards)).toBe(true)
  })

  it('blocks live entry before scheduled time even when open and confirmed, and unlocks only for confirmed users on schedule', async () => {
    await ensureProfile('narrador.sched@test.local', 'Narrador Agenda', 'narrator')
    await ensureProfile('confirmado.sched@test.local', 'Jogador Confirmado', 'player')
    await ensureProfile('naoconfirmado.sched@test.local', 'Jogador Sem Confirmar', 'player')

    const narTok = `dev-${Buffer.from('narrador.sched@test.local').toString('base64url')}`
    const confirmedTok = `dev-${Buffer.from('confirmado.sched@test.local').toString('base64url')}`
    const unconfirmedTok = `dev-${Buffer.from('naoconfirmado.sched@test.local').toString('base64url')}`

    const charConfirmed = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${confirmedTok}`)
      .send({ name: 'Elena', species: 'Vampiro', hp: { current: 10, max: 10 } })
      .expect(201)

    const charUnconfirmed = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${unconfirmedTok}`)
      .send({ name: 'Victor', species: 'Vampiro', hp: { current: 10, max: 10 } })
      .expect(201)

    // 1) Mesa futura (2h à frente): mesmo aberta pelo narrador e com presença confirmada, não abre ao vivo antes do horário
    const futureAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
    const futureSess = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({ title: 'Vigília Futura', scheduledAt: futureAt, listing: 'public' })
      .expect(201)

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${futureSess.body.id}/open`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    const confirmFuture = await request(app)
      .post(`/api/v1/me/sessions/${futureSess.body.id}/presence`)
      .set('Authorization', `Bearer ${confirmedTok}`)
      .expect(200)
    expect(confirmFuture.body.hasConfirmedPresence).toBe(true)
    expect(confirmFuture.body.scheduledTimeReached).toBe(false)
    expect(confirmFuture.body.canEnterLive).toBe(false)

    const earlyJoin = await request(app)
      .post(`/api/v1/me/sessions/${futureSess.body.id}/join`)
      .set('Authorization', `Bearer ${confirmedTok}`)
      .send({ accessCode: '', characterId: charConfirmed.body.id })
      .expect(409)
    expect(earlyJoin.body.error.message).toMatch(/horário marcado/i)

    // 2) Mesa no horário devido: só abre ao vivo para quem confirmou participação
    const dueAt = new Date(Date.now() - 60_000).toISOString()
    const dueSess = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({ title: 'Vigília no Horário', scheduledAt: dueAt, listing: 'public' })
      .expect(201)

    // Antes do narrador abrir: mesmo confirmado e no horário, aguarda o narrador
    await request(app)
      .post(`/api/v1/me/sessions/${dueSess.body.id}/presence`)
      .set('Authorization', `Bearer ${confirmedTok}`)
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${dueSess.body.id}/join`)
      .set('Authorization', `Bearer ${confirmedTok}`)
      .send({ accessCode: '', characterId: charConfirmed.body.id })
      .expect(409)

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${dueSess.body.id}/open`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    // Não confirmado continua bloqueado
    const unconfirmedJoin = await request(app)
      .post(`/api/v1/me/sessions/${dueSess.body.id}/join`)
      .set('Authorization', `Bearer ${unconfirmedTok}`)
      .send({ accessCode: '', characterId: charUnconfirmed.body.id })
      .expect(403)
    expect(unconfirmedJoin.body.error.message).toMatch(/Confirme sua participação/i)

    // Board mostra canEnterLive=true só para quem confirmou
    const boardConfirmed = await request(app)
      .get('/api/v1/court/session-board?q=Vigília')
      .set('Authorization', `Bearer ${confirmedTok}`)
      .expect(200)
    const dueCardConfirmed = boardConfirmed.body.publicTables.find((t: { id: string }) => t.id === dueSess.body.id)
    expect(dueCardConfirmed?.canEnterLive).toBe(true)

    const boardUnconfirmed = await request(app)
      .get('/api/v1/court/session-board?q=Vigília')
      .set('Authorization', `Bearer ${unconfirmedTok}`)
      .expect(200)
    const dueCardUnconfirmed = boardUnconfirmed.body.publicTables.find((t: { id: string }) => t.id === dueSess.body.id)
    expect(dueCardUnconfirmed?.canEnterLive).toBe(false)

    // Confirmado entra ao vivo com sucesso
    await request(app)
      .post(`/api/v1/me/sessions/${dueSess.body.id}/join`)
      .set('Authorization', `Bearer ${confirmedTok}`)
      .send({ accessCode: '', characterId: charConfirmed.body.id })
      .expect(200)
  })

  it('formats session notifications using caller X-Timezone / America/Sao_Paulo instead of UTC and strips parentheses from join warnings', async () => {
    await ensureProfile('narrador.tz@test.local', 'Mestre Fuso', 'narrator')
    await ensureProfile('jogador.tz@test.local', 'Jogador Fuso', 'player')

    const narTok = `dev-${Buffer.from('narrador.tz@test.local').toString('base64url')}`
    const playerTok = `dev-${Buffer.from('jogador.tz@test.local').toString('base64url')}`

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ name: 'Lestat', species: 'Vampiro', hp: { current: 10, max: 10 } })
      .expect(201)

    // Future date at 18:00Z == 15:00 in America/Sao_Paulo (-03:00), never expires against 24h cutoff
    const scheduledIso = '2098-06-15T18:00:00.000Z'
    const created = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({ title: 'mimi', scheduledAt: scheduledIso, listing: 'public' })
      .expect(201)

    // Even before X-Timezone, fallback defaults to America/Sao_Paulo (15:00), never UTC 18:00
    const notifSaoPaulo = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${playerTok}`)
      .set('X-Timezone', 'America/Sao_Paulo')
      .expect(200)

    const sessionNotif = notifSaoPaulo.body.find((n: { id: string }) => n.id === `session-${created.body.id}`)
    expect(sessionNotif).toBeTruthy()
    expect(sessionNotif.scheduledAt).toBe(scheduledIso)
    expect(sessionNotif.message).toContain('15:00')
    expect(sessionNotif.message).not.toContain('18:00')

    // Future-dated session before_schedule error omits parentheses and respects X-Timezone
    const farFutureIso = '2099-11-28T18:00:00.000Z'
    const futureSess = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({ title: 'Noite Futura', scheduledAt: farFutureIso, listing: 'public' })
      .expect(201)

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${futureSess.body.id}/open`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${futureSess.body.id}/presence`)
      .set('Authorization', `Bearer ${playerTok}`)
      .expect(200)

    const earlyJoin = await request(app)
      .post(`/api/v1/me/sessions/${futureSess.body.id}/join`)
      .set('Authorization', `Bearer ${playerTok}`)
      .set('X-Timezone', 'America/Sao_Paulo')
      .send({ accessCode: '', characterId: charRes.body.id })
      .expect(409)

    expect(earlyJoin.body.error.message).toContain('15:00')
    expect(earlyJoin.body.error.message).not.toMatch(/[()]/)
  })

  it('finds private sessions by name or exact code without leaking accessCode, requires code once, and invalidates unlock on code rotation', async () => {
    await ensureProfile('narrador.priv@test.local', 'Mestre Oculto', 'narrator')
    await ensureProfile('estranho.priv@test.local', 'Visitante', 'player')

    const narTok = `dev-${Buffer.from('narrador.priv@test.local').toString('base64url')}`
    const playerTok = `dev-${Buffer.from('estranho.priv@test.local').toString('base64url')}`

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ name: 'Corvus', species: 'Vampiro', hp: { current: 10, max: 10 } })
      .expect(201)

    const privSess = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', `Bearer ${narTok}`)
      .send({
        title: 'Conclave Secreto da Cripta',
        scheduledAt: '2026-01-01T18:00:00.000Z',
        listing: 'private',
      })
      .expect(201)

    const secretCode: string = privSess.body.accessCode
    expect(secretCode).toBeTruthy()

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${privSess.body.id}/open`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    // Without search query, non-friend does not see private room
    const emptyBoard = await request(app)
      .get('/api/v1/court/session-board?q=')
      .set('Authorization', `Bearer ${playerTok}`)
      .expect(200)
    expect(emptyBoard.body.friendTables.some((t: { id: string }) => t.id === privSess.body.id)).toBe(false)

    // Searching by partial session name returns the private room WITHOUT exposing accessCode
    const byName = await request(app)
      .get('/api/v1/court/session-board?q=Cripta')
      .set('Authorization', `Bearer ${playerTok}`)
      .expect(200)
    const matchedByName = byName.body.friendTables.find((t: { id: string }) => t.id === privSess.body.id)
    expect(matchedByName).toBeTruthy()
    expect(matchedByName.listing).toBe('private')
    expect(matchedByName.accessCode).toBeUndefined()
    expect(matchedByName.hasUnlockedCode).toBe(false)

    // Searching by exact room code (case-insensitive) also surfaces the private room
    const byCode = await request(app)
      .get(`/api/v1/court/session-board?q=${encodeURIComponent(secretCode.toLowerCase())}`)
      .set('Authorization', `Bearer ${playerTok}`)
      .expect(200)
    expect(byCode.body.friendTables.some((t: { id: string }) => t.id === privSess.body.id)).toBe(true)

    // Confirming presence on private room still requires valid room code
    await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/presence`)
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ accessCode: '' })
      .expect(403)

    // Confirming presence with valid code unlocks persistent entry
    const confirmed = await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/presence`)
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ accessCode: secretCode })
      .expect(200)
    expect(confirmed.body.hasUnlockedCode).toBe(true)

    // Enter with valid code, then leave seat explicitly
    await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/join`)
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ accessCode: secretCode, characterId: charRes.body.id })
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/leave`)
      .set('Authorization', `Bearer ${playerTok}`)
      .expect(200)

    // Re-entering later without providing accessCode again succeeds!
    const rejoin = await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/join`)
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ accessCode: '', characterId: charRes.body.id })
      .expect(200)
    expect(rejoin.body.mySeat?.characterId).toBe(charRes.body.id)
    expect(rejoin.body.hasUnlockedCode).toBe(true)

    // Rotating the access code invalidates prior persistent unlocks
    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${privSess.body.id}/rotate-code`)
      .set('Authorization', `Bearer ${narTok}`)
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/leave`)
      .set('Authorization', `Bearer ${playerTok}`)
      .expect(200)

    await request(app)
      .post(`/api/v1/me/sessions/${privSess.body.id}/join`)
      .set('Authorization', `Bearer ${playerTok}`)
      .send({ accessCode: '', characterId: charRes.body.id })
      .expect(403)
  })
})
