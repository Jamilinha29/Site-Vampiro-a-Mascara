import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, ensureReady } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetRateLimitsForTests } from '../../backend/src/services/rateLimitStore.js'
import { creditCoins } from '../../backend/src/services/courtStore.js'
import { getCharacter, upsertCharacter } from '../../backend/src/services/profileStore.js'

const ADMIN_EMAIL = 'admin@hardening.test'
const NARRATOR_EMAIL = 'narrador@hardening.test'
const PLAYER_EMAIL = 'jogador@hardening.test'

function authHeader(email: string, name: string) {
  return `Bearer ${signDevToken(email, name).accessToken}`
}

describe('audit security & domain hardening regressions', () => {
  const adminAuth = authHeader(ADMIN_EMAIL, 'Admin')
  const narratorAuth = authHeader(NARRATOR_EMAIL, 'Narrador')
  const playerAuth = authHeader(PLAYER_EMAIL, 'Jogador')

  beforeEach(async () => {
    await ensureReady()
    resetRateLimitsForTests()
  })

  it('requires authentication on /api/v1/news', async () => {
    const anon = await request(app).get('/api/v1/news')
    expect(anon.status).toBe(401)

    const authed = await request(app).get('/api/v1/news').set('Authorization', playerAuth)
    expect(authed.status).toBe(200)
    expect(Array.isArray(authed.body)).toBe(true)
  })

  it('restricts global reference catalog mutations and achievement creation/deletion to admin only', async () => {
    const narratorRead = await request(app)
      .get('/api/v1/admin/reference/faith')
      .set('Authorization', narratorAuth)
    expect(narratorRead.status).toBe(200)

    const narratorCreateRef = await request(app)
      .post('/api/v1/admin/reference/faith')
      .set('Authorization', narratorAuth)
      .send({ name: 'Ordem Bloqueada' })
    expect(narratorCreateRef.status).toBe(403)

    const narratorCreateAch = await request(app)
      .post('/api/v1/court/admin/achievements')
      .set('Authorization', narratorAuth)
      .send({ title: 'Conquista Bloqueada', description: 'Teste', howToEarn: 'Completar teste' })
    expect(narratorCreateAch.status).toBe(403)

    const adminCreateAch = await request(app)
      .post('/api/v1/court/admin/achievements')
      .set('Authorization', adminAuth)
      .send({ title: 'Conquista Admin', description: 'Permitida para admin', howToEarn: 'Completar desafio de admin' })
    expect(adminCreateAch.status).toBe(201)

    const narratorDeleteAch = await request(app)
      .delete(`/api/v1/court/admin/achievements/${adminCreateAch.body.id}`)
      .set('Authorization', narratorAuth)
    expect(narratorDeleteAch.status).toBe(403)

    const adminDeleteAch = await request(app)
      .delete(`/api/v1/court/admin/achievements/${adminCreateAch.body.id}`)
      .set('Authorization', adminAuth)
    expect(adminDeleteAch.status).toBe(204)
  })

  it('blocks auction self-rebid instant-win exploit when no rival withdrew', async () => {
    const itemRes = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', narratorAuth)
      .send({
        kind: 'equipment',
        name: 'Adaga de Prata do Leilão',
        description: 'Teste de leilão',
        priceSilver: 5,
        stockTotal: 3,
      })
    expect(itemRes.status).toBe(201)
    await request(app)
      .post(`/api/v1/admin/chronicle/entities/${itemRes.body.id}/publish`)
      .set('Authorization', narratorAuth)

    const sessionRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorAuth)
      .send({
        title: 'Mesa do Leilão',
        chronicleName: 'Crônica Leilão',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        listing: 'public',
      })
    expect(sessionRes.status).toBe(201)
    const sessionId = sessionRes.body.id as string
    const accessCode = sessionRes.body.accessCode as string

    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/open`)
      .set('Authorization', narratorAuth)

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerAuth)
      .send({
        name: 'Licitante',
        species: 'Vampiro',
        clan: 'Ventrue',
        level: 2,
        hp: { current: 10, max: 10 },
      })
    expect(charRes.status).toBe(201)

    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', playerAuth)
      .send({ accessCode })
    const joinRes = await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/join`)
      .set('Authorization', playerAuth)
      .send({ characterId: charRes.body.id, accessCode })
    expect(joinRes.status).toBe(200)

    await creditCoins(PLAYER_EMAIL, 'gold', 50, 'Teste de leilão')

    const auctionRes = await request(app)
      .post(`/api/v1/court/admin/sessions/${sessionId}/auctions`)
      .set('Authorization', narratorAuth)
      .send({ entityId: itemRes.body.id, requiredLevel: 1, minutes: 30 })
    expect(auctionRes.status).toBe(201)
    const auctionId = auctionRes.body.id as string

    const bid1 = await request(app)
      .post(`/api/v1/court/auctions/${auctionId}/bid`)
      .set('Authorization', playerAuth)
      .send({ amount: 2, coin: 'gold' })
    expect(bid1.status).toBe(200)
    expect(bid1.body.status).toBe('open')

    // Self-rebid higher: must NOT mark a rival withdrawal or auto-award the auction
    const bid2 = await request(app)
      .post(`/api/v1/court/auctions/${auctionId}/bid`)
      .set('Authorization', playerAuth)
      .send({ amount: 5, coin: 'gold' })
    expect(bid2.status).toBe(200)
    expect(bid2.body.status).toBe('open')
    expect(bid2.body.winnerEmail ?? null).toBeNull()
  })

  it('prevents confirmSessionPresence bypass after accessCode rotation', async () => {
    const sessionRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorAuth)
      .send({
        title: 'Mesa Privada Rotação',
        chronicleName: 'Crônica Rotação',
        scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
        listing: 'private',
      })
    expect(sessionRes.status).toBe(201)
    const sessionId = sessionRes.body.id as string
    const oldCode = sessionRes.body.accessCode as string

    const p1 = await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', playerAuth)
      .send({ accessCode: oldCode })
    expect(p1.status).toBe(200)

    const rot = await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/rotate-code`)
      .set('Authorization', narratorAuth)
    expect(rot.status).toBe(200)
    const newCode = rot.body.accessCode as string
    expect(newCode).not.toBe(oldCode)

    // Re-confirming presence with the rotated-out old code must fail with 403
    const pOld = await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', playerAuth)
      .send({ accessCode: oldCode })
    expect(pOld.status).toBe(403)

    const pNew = await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', playerAuth)
      .send({ accessCode: newCode })
    expect(pNew.status).toBe(200)
  })

  it('locks vitals, bounds balanceStats, deduplicates inventory and blocks self-repair on character patch', async () => {
    const outOfBounds = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerAuth)
      .send({
        name: 'Invalido',
        species: 'Vampiro',
        hp: { current: 10, max: 10 },
        balanceStats: { combat: 999, social: -50 },
      })
    expect(outOfBounds.status).toBe(400)

    const createRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerAuth)
      .send({
        name: 'Aurelius',
        species: 'Vampiro',
        clan: 'Tremere',
        characterClass: 'Ocultista',
        hp: { current: 8, max: 8 },
        vitals: { locked: false, hpDie: 'D10', manaDie: 'D10' },
        balanceStats: { combat: 8, social: 4, mental: 7 },
      })
    expect(createRes.status).toBe(201)
    expect(createRes.body.vitals?.locked).toBe(true)
    expect(createRes.body.balanceStats?.combat).toBe(8)
    const charId = createRes.body.id as string

    // Player cannot forge unowned items via PATCH /me/characters/:id
    const forgeAttempt = await request(app)
      .patch(`/api/v1/me/characters/${charId}`)
      .set('Authorization', playerAuth)
      .send({
        inventory: [
          {
            id: 'forged-item-99',
            name: 'Espada Forjada',
            category: 'weapon',
            rarity: 'ancestral',
            weightKg: 1,
            status: 'ok',
          },
        ],
      })
    expect(forgeAttempt.status).toBe(200)
    expect(forgeAttempt.body.inventory).toHaveLength(0)

    // Legitimately seed a broken owned item on the server
    const existingChar = getCharacter(PLAYER_EMAIL, charId)!
    await upsertCharacter(PLAYER_EMAIL, {
      ...existingChar,
      inventory: [
        {
          id: 'item-sword-1',
          name: 'Espada Quebrada',
          category: 'weapon',
          rarity: 'raro',
          weightKg: 2,
          status: 'broken',
          durability: { current: 1, max: 5 },
        },
      ],
    })

    // Attempt to duplicate the item, self-repair status broken -> ok, and raise durability 1 -> 5
    const repairAttempt = await request(app)
      .patch(`/api/v1/me/characters/${charId}`)
      .set('Authorization', playerAuth)
      .send({
        inventory: [
          {
            id: 'item-sword-1',
            name: 'Espada Quebrada',
            category: 'weapon',
            rarity: 'raro',
            weightKg: 2,
            status: 'ok',
            durability: { current: 5, max: 5 },
          },
          {
            id: 'item-sword-1',
            name: 'Espada Duplicada',
            category: 'weapon',
            rarity: 'raro',
            weightKg: 2,
            status: 'ok',
            durability: { current: 5, max: 5 },
          },
        ],
      })
    expect(repairAttempt.status).toBe(200)
    expect(repairAttempt.body.inventory).toHaveLength(1)
    expect(repairAttempt.body.inventory[0].status).toBe('broken')
    expect(repairAttempt.body.inventory[0].durability?.current).toBe(1)
  })

  it('blocks non-manager players from recording system/round_end session actions', async () => {
    const sessionRes = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorAuth)
      .send({
        title: 'Mesa Ações',
        chronicleName: 'Crônica Ações',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        listing: 'public',
      })
    const sessionId = sessionRes.body.id as string
    const accessCode = sessionRes.body.accessCode as string
    await request(app)
      .post(`/api/v1/admin/chronicle/scheduled-sessions/${sessionId}/open`)
      .set('Authorization', narratorAuth)

    const charRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerAuth)
      .send({ name: 'Sentinela', species: 'Mortal', hp: { current: 8, max: 8 } })
    expect(charRes.status).toBe(201)

    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/presence`)
      .set('Authorization', playerAuth)
      .send({ accessCode })
    await request(app)
      .post(`/api/v1/me/sessions/${sessionId}/join`)
      .set('Authorization', playerAuth)
      .send({ characterId: charRes.body.id, accessCode })

    const sysAction = await request(app)
      .post(`/api/v1/content/sessions/${sessionId}/actions`)
      .set('Authorization', playerAuth)
      .send({ kind: 'system', summary: 'Tentativa forjada' })
    expect(sysAction.status).toBe(403)

    const roundEndAction = await request(app)
      .post(`/api/v1/content/sessions/${sessionId}/actions`)
      .set('Authorization', playerAuth)
      .send({ kind: 'round_end', summary: 'Fim de rodada forjado' })
    expect(roundEndAction.status).toBe(403)

    const normalAction = await request(app)
      .post(`/api/v1/content/sessions/${sessionId}/actions`)
      .set('Authorization', playerAuth)
      .send({ kind: 'declaration', summary: 'Observo o pátio em silêncio.' })
    expect(normalAction.status).toBe(201)
  })
})
