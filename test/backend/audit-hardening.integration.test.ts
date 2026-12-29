import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, ensureReady } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetRateLimitsForTests } from '../../backend/src/services/rateLimitStore.js'
import { creditCoins } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { createScheduledSession, updateScheduledSession } from '../../backend/src/services/sessionsAndCatalogStore.js'
import { getCharacter, publicPlayerId, upsertCharacter } from '../../backend/src/services/profileStore.js'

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
        balanceStats: { forca: 3, destreza: 2, vigor: 1 },
      })
    expect(createRes.status).toBe(201)
    expect(createRes.body.vitals?.locked).toBe(true)
    expect(createRes.body.balanceStats?.forca).toBe(3)
    const charId = createRes.body.id as string
    const initialInventory = getCharacter(PLAYER_EMAIL, charId)?.inventory ?? []

    // Player cannot overwrite/forge inventory via PATCH /me/characters/:id (Etapa 15)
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
    expect(forgeAttempt.status).toBe(403)
    expect(getCharacter(PLAYER_EMAIL, charId)?.inventory).toEqual(initialInventory)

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
    expect(repairAttempt.status).toBe(403)
    const charAfterAttempt = getCharacter(PLAYER_EMAIL, charId)!
    expect(charAfterAttempt.inventory).toHaveLength(1)
    expect(charAfterAttempt.inventory[0].status).toBe('broken')
    expect(charAfterAttempt.inventory[0].durability?.current).toBe(1)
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

  it('F-01..F-04/F-06/F-09/F-10/F-11: closes session scraping, vital dice exploit, infinite heal, approved-sheet locks, scoped downloads, API boundaries and LGPD export/deletion', async () => {
    // F-11: API always responds with Cache-Control: no-store, private
    const newsRes = await request(app).get('/api/v1/news').set('Authorization', playerAuth)
    expect(newsRes.headers['cache-control']).toContain('no-store')

    // F-02: reject forged vital die like D99999
    const forgedDie = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerAuth)
      .send({
        name: 'Forjador',
        species: 'Vampiro',
        hp: { current: 10, max: 10 },
        vitals: { hpDie: 'D99999', manaDie: 'D10' },
      })
    expect(forgedDie.status).toBe(400)

    // F-01: unassociated private session cannot be scraped with <4 chars and never exposes seatedNames
    const privSess = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorAuth)
      .send({
        title: 'Conclave Secreto de Praga',
        chronicleName: 'Crônica Praga',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
        listing: 'private',
      })
    expect(privSess.status).toBe(201)
    const outsiderAuth = authHeader('estranho@hardening.test', 'Estranho')
    const shortQuery = await request(app)
      .get('/api/v1/court/session-board?q=Co')
      .set('Authorization', outsiderAuth)
    expect(shortQuery.status).toBe(200)
    const shortSessions = [
      ...(shortQuery.body.publicTables ?? []),
      ...(shortQuery.body.friendTables ?? []),
    ]
    expect(shortSessions.some((s: { id: string }) => s.id === privSess.body.id)).toBe(false)

    const validQuery = await request(app)
      .get('/api/v1/court/session-board?q=Praga')
      .set('Authorization', outsiderAuth)
    expect(validQuery.status).toBe(200)
    const validSessions = [
      ...(validQuery.body.publicTables ?? []),
      ...(validQuery.body.friendTables ?? []),
    ]
    const foundPriv = validSessions.find((s: { id: string }) => s.id === privSess.body.id)
    expect(foundPriv).toBeDefined()
    expect(foundPriv.seatedNames).toEqual([])

    // F-03: usable item without charges that heals moves to cooldown after use (no infinite heal)
    const healerChar = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerAuth)
      .send({ name: 'Curandeiro', species: 'Mortal', characterClass: 'Ocultista', hp: { current: 3, max: 10 } })
    expect(healerChar.status).toBe(201)
    const hc = getCharacter(PLAYER_EMAIL, healerChar.body.id)!
    await upsertCharacter(PLAYER_EMAIL, {
      ...hc,
      approval: 'approved',
      inventory: [
        {
          id: 'amulet-heal-1',
          name: 'Amuleto de Sangue',
          category: 'trinket',
          rarity: 'raro',
          weightKg: 0.2,
          status: 'ok',
          statsLabel: 'Recupera +4 HP ao usar',
        },
      ],
    })
    const outSessionUse = await request(app)
      .post(`/api/v1/me/characters/${hc.id}/items/amulet-heal-1/action`)
      .set('Authorization', playerAuth)
      .send({ action: 'use' })
    expect(outSessionUse.status).toBe(403)

    const healSession = await createScheduledSession({
      title: 'Santuário Aberto',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: ADMIN_EMAIL,
      listing: 'public',
    })
    await updateScheduledSession(healSession.id, {
      status: 'open',
      seats: [
        { email: PLAYER_EMAIL, displayName: 'Jogador', characterId: hc.id, characterName: hc.name, joinedAt: new Date().toISOString() },
      ],
    })

    const firstUse = await request(app)
      .post(`/api/v1/me/characters/${hc.id}/items/amulet-heal-1/action`)
      .set('Authorization', playerAuth)
      .send({ action: 'use' })
    expect(firstUse.status).toBe(200)
    expect(firstUse.body.hp.current).toBe(7)
    expect(firstUse.body.inventory[0].status).toBe('cooldown')

    const secondUse = await request(app)
      .post(`/api/v1/me/characters/${hc.id}/items/amulet-heal-1/action`)
      .set('Authorization', playerAuth)
      .send({ action: 'use' })
    expect(secondUse.status).toBe(400)

    // F-04b: approved sheet blocks player balanceStats mutation
    const balanceCheat = await request(app)
      .patch(`/api/v1/me/characters/${hc.id}`)
      .set('Authorization', playerAuth)
      .send({ balanceStats: { combat: 10 } })
    expect(balanceCheat.status).toBe(403)

    // F-04a: approved sheet blocks linking grimoire from archive
    const grim = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', adminAuth)
      .send({
        kind: 'archive',
        archiveCategory: 'rituals',
        classification: 'grimoire',
        name: 'Grimório Proibido Teste',
        description: 'Ritual de teste',
      })
    expect(grim.status).toBe(201)
    await request(app)
      .post(`/api/v1/admin/chronicle/entities/${grim.body.id}/publish`)
      .set('Authorization', adminAuth)
      .expect(200)
    const linkApproved = await request(app)
      .post(`/api/v1/me/characters/${hc.id}/link-archive`)
      .set('Authorization', playerAuth)
      .send({ entityId: grim.body.id })
    expect(linkApproved.status).toBe(403)

    // F-06: explicitly narrator-scoped sheets download is hidden from unrelated players
    const scopedSheet = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', narratorAuth)
      .send({
        kind: 'download',
        downloadCategory: 'sheets',
        sheetType: 'Vampiro',
        name: 'Ficha Exclusiva Narrador',
        fileName: 'exclusiva.pdf',
        fileUrl: 'https://cdn.example.org/exclusiva.pdf',
        narratorScope: NARRATOR_EMAIL,
      })
    expect(scopedSheet.status).toBe(201)
    await request(app)
      .post(`/api/v1/admin/chronicle/entities/${scopedSheet.body.id}/publish`)
      .set('Authorization', narratorAuth)
      .expect(200)
    const outsiderDownloads = await request(app)
      .get('/api/v1/content/downloads?category=sheets')
      .set('Authorization', outsiderAuth)
    expect(outsiderDownloads.status).toBe(200)
    expect(outsiderDownloads.body.files.some((f: { id: string }) => f.id === scopedSheet.body.id)).toBe(false)

    // F-09: narrator blocked from global broadcast, /board, sync-from-database, non-shop auction & invalid scheduledAt; draft shop-stock returns 404
    const narratorBroadcast = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', narratorAuth)
      .send({ title: 'Spam', message: 'Bloqueado' })
    expect(narratorBroadcast.status).toBe(403)

    const narratorBoard = await request(app).get('/api/v1/admin/chronicle/board').set('Authorization', narratorAuth)
    expect(narratorBoard.status).toBe(403)

    const narratorSync = await request(app)
      .post('/api/v1/admin/chronicle/entities/sync-from-database')
      .set('Authorization', narratorAuth)
    expect(narratorSync.status).toBe(403)

    const badSchedule = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorAuth)
      .send({ title: 'Data Quebrada', scheduledAt: 'data-invalida' })
    expect(badSchedule.status).toBe(400)

    const badAuction = await request(app)
      .post(`/api/v1/court/admin/sessions/${privSess.body.id}/auctions`)
      .set('Authorization', narratorAuth)
      .send({ entityId: grim.body.id, requiredLevel: 1, minutes: 10 })
    expect(badAuction.status).toBe(400)

    const draftItem = await request(app)
      .post('/api/v1/admin/chronicle/entities')
      .set('Authorization', adminAuth)
      .send({ kind: 'equipment', shopCategory: 'gear', name: 'Item Rascunho Secreto' })
    expect(draftItem.status).toBe(201)
    const draftStock = await request(app)
      .get(`/api/v1/wallets/shop-stock/${draftItem.body.id}`)
      .set('Authorization', playerAuth)
    expect(draftStock.status).toBe(404)

    // F-10: narrator character-reviews redacts raw email and supports publicId route param
    const reviewsRes = await request(app)
      .get('/api/v1/admin/chronicle/character-reviews')
      .set('Authorization', narratorAuth)
    expect(reviewsRes.status).toBe(200)
    for (const row of reviewsRes.body as Array<{ email?: string; playerId?: string }>) {
      expect(row.email).toBeUndefined()
      expect(row.playerId).toBeTruthy()
    }
    const reviewByPubId = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${publicPlayerId(PLAYER_EMAIL)}/${hc.id}/review`)
      .set('Authorization', adminAuth)
      .send({ status: 'approved', note: 'OK via publicId' })
    expect(reviewByPubId.status).toBe(200)

    // Auth password strength + server logout + LGPD export & deletion
    const weakReg = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Fraco',
      email: 'fraco@hardening.test',
      password: 'password',
      termsAccepted: true,
    })
    expect(weakReg.status).toBe(400)

    const lgpdEmail = 'titular.lgpd@hardening.test'
    const lgpdReg = await request(app).post('/api/v1/auth/register').send({
      displayName: 'Titular LGPD',
      email: lgpdEmail,
      password: 'SenhaForte2026',
      termsAccepted: true,
      marketingOptIn: false,
    })
    expect(lgpdReg.status).toBe(201)
    const lgpdToken = `Bearer ${lgpdReg.body.accessToken as string}`

    const expRes = await request(app).get('/api/v1/me/export').set('Authorization', lgpdToken)
    expect(expRes.status).toBe(200)
    expect(expRes.body.schemaVersion).toBe('lgpd-export-v1')
    expect(expRes.body.account.email).toBe(lgpdEmail)
    expect(expRes.body.account.termsVersion).toBe('2026-12-11')
    expect(expRes.body.profile.preferences.visibility).toBe('private')

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', lgpdToken)
      .send({ scope: 'local' })
    expect(logoutRes.status).toBe(200)
    expect(logoutRes.body.ok).toBe(true)

    const delRes = await request(app)
      .delete('/api/v1/me/account')
      .set('Authorization', lgpdToken)
      .send({ confirm: 'excluir-minha-conta' })
    expect(delRes.status).toBe(200)
    expect(delRes.body.ok).toBe(true)

    // Migration 20261211120000 exists with CHECK, REVOKE, indexes and append-only audit trigger
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261211120000_hardening_constraints_rls_audit.sql',
    )
    const sql = fs.readFileSync(sqlPath, 'utf8')
    expect(sql).toMatch(/revoke all on all tables in schema public from anon, authenticated/i)
    expect(sql).toMatch(/beladona_guard_audit_immutability/i)
    expect(sql).toMatch(/set search_path = ''/i)
  })
})
