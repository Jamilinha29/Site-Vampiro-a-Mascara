import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { resetCampaignExtrasForTests } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import {
  addSceneThreat,
  createEntity,
  createScheduledSession,
  ensureHandoutForScheduledSession,
  publishEntity,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import { getCharacter, resetProfilesForTests, upsertCharacter } from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import {
  activeRealtimeSubscriberCount,
  publishSessionEvent,
  subscribeSessionEvents,
} from '../../backend/src/services/sessionRealtime.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'

const adminEmail = 'admin.func4@ci.local'
const gmEmail = 'mestre.func4@ci.local'
const pEmail = 'jogadora.func4@ci.local'

describe('Funcionalidades Avançadas — Etapa 4 Backend: Undo na Mesa, Tempo Real SSE e Pontos de Restauração Visuais', () => {
  let adminToken: string
  let gmToken: string

  beforeEach(() => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetCampaignExtrasForTests()
    resetIdempotencyStoreForTests()
    resetOperationsForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetShopForTests()
    resetReferenceCatalogForTests()
    resetRulesForTests()
    adminToken = signDevToken(adminEmail, 'Admin F4', 'admin').accessToken
    gmToken = signDevToken(gmEmail, 'Narrador F4', 'narrator').accessToken
  })

  it('4.2: Undo na mesa reverte dano em ameaça, condição aplicada, XP concedido e moedas creditadas', async () => {
    const hero = await upsertCharacter(pEmail, {
      name: 'Rowan Cavaleiro',
      species: 'Mortais',
      level: 1,
      isPrimary: true,
      hp: { current: 18, max: 18 },
      xp: { current: 0, toNext: 50 },
    })

    const session = await createScheduledSession({
      title: 'Torre de Sombra',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        { email: pEmail, displayName: 'Jogadora F4', characterId: hero.id, characterName: hero.name, joinedAt: new Date().toISOString() },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)

    const foe = await createEntity({
      kind: 'monster',
      name: 'Gárgula de Ferro',
      description: 'Guardiã da torre.',
      visibility: 'published',
      hpMax: 30,
      manaMax: 0,
      ownerEmail: gmEmail,
    })
    await publishEntity(foe.id)
    const added = await addSceneThreat(session.id, foe.id, { email: gmEmail, role: 'narrator' })
    const threatId = added.ok ? added.handout.sceneThreats[0]!.id : ''

    // 1. Aplica dano (-10 HP -> 20)
    await request(app)
      .patch(`/api/v1/admin/chronicle/scheduled-sessions/${session.id}/scene-threats/${threatId}`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ hpDelta: -10 })
      .expect(200)

    // 2. Aplica condição Sangrando
    await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/conditions`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ targetType: 'character', targetId: hero.id, conditionKey: 'sangrando', durationRounds: 2 })
      .expect(201)

    // 3. Concede +60 XP (sobe de nível 1 -> 2)
    await request(app)
      .post('/api/v1/admin/chronicle/award-xp')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ sessionId: session.id, participantDisplayName: 'Jogadora F4', amount: 60 })
      .expect(200)
    expect(getCharacter(pEmail, hero.id)?.level).toBe(2)

    // 4. Concede +10 Ouro
    await request(app)
      .post('/api/v1/court/admin/grant-coins')
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ sessionId: session.id, participantDisplayName: 'Jogadora F4', coin: 'gold', amount: 10 })
      .expect(200)
    expect(getCourtWallet(pEmail).gold).toBe(10)

    // Undo #1 -> reverte +10 Ouro
    const u1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/undo`)
      .set('Authorization', `Bearer ${gmToken}`)
      .expect(200)
    expect(u1.body.undone.kind).toBe('coin_grant')
    expect(getCourtWallet(pEmail).gold).toBe(0)

    // Undo #2 -> reverte +60 XP e nível 2 -> 1
    const u2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/undo`)
      .set('Authorization', `Bearer ${gmToken}`)
      .expect(200)
    expect(u2.body.undone.kind).toBe('xp_grant')
    expect(getCharacter(pEmail, hero.id)?.level).toBe(1)
    expect(getCharacter(pEmail, hero.id)?.xp.current).toBe(0)

    // Undo #3 -> remove condição Sangrando
    const u3 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/undo`)
      .set('Authorization', `Bearer ${gmToken}`)
      .expect(200)
    expect(u3.body.undone.kind).toBe('condition_apply')
    expect(getCharacter(pEmail, hero.id)?.effects ?? []).toHaveLength(0)

    // Undo #4 -> restaura HP da ameaça 20 -> 30
    const u4 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/undo`)
      .set('Authorization', `Bearer ${gmToken}`)
      .expect(200)
    expect(u4.body.undone.kind).toBe('threat_delta')
    expect(u4.body.handout.sceneThreats[0].hpCurrent).toBe(30)
  })

  it('4.1 & 4.4: Pontos de Restauração Visuais salvam/restauram no servidor sem expor JSON bruto e SSE publica eventos ao vivo', async () => {
    const hero = await upsertCharacter(pEmail, {
      name: 'Valeria Guardiã',
      species: 'Mortais',
      level: 2,
      isPrimary: true,
      hp: { current: 20, max: 20 },
    })

    // Cria ponto de restauração visual
    const created = await request(app)
      .post('/api/v1/admin/chronicle/restore-points')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Antes do Cerco de Morvain' })
      .expect(201)
    expect(created.body.name).toBe('Antes do Cerco de Morvain')
    expect(created.body.snapshot).toBeUndefined()

    // Lista pontos de restauração (apenas resumo visual, sem snapshot JSON)
    const listRes = await request(app)
      .get('/api/v1/admin/chronicle/restore-points')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(listRes.body).toHaveLength(1)
    expect(listRes.body[0].snapshot).toBeUndefined()

    // Altera HP da ficha e depois restaura o ponto visual
    await upsertCharacter(pEmail, { ...getCharacter(pEmail, hero.id)!, hp: { current: 3, max: 20 } })
    expect(getCharacter(pEmail, hero.id)?.hp.current).toBe(3)

    const restored = await request(app)
      .post(`/api/v1/admin/chronicle/restore-points/${created.body.id}/restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
    expect(restored.body.name).toBe('Antes do Cerco de Morvain')
    expect(getCharacter(pEmail, hero.id)?.hp.current).toBe(20)

    // Broker SSE em tempo real entrega frames e limpa inscrição corretamente
    const writes: string[] = []
    const fakeRes = {
      setHeader: () => undefined,
      flushHeaders: () => undefined,
      write: (chunk: string) => {
        writes.push(chunk)
        return true
      },
    }
    const unsub = subscribeSessionEvents('sess-sse-1', fakeRes as never)
    expect(activeRealtimeSubscriberCount('sess-sse-1')).toBe(1)
    publishSessionEvent('sess-sse-1', 'turn_update', { round: 2 })
    expect(writes.some((w) => w.includes('event: turn_update') && w.includes('"round":2'))).toBe(true)
    unsub()
    expect(activeRealtimeSubscriberCount('sess-sse-1')).toBe(0)
  })
})
