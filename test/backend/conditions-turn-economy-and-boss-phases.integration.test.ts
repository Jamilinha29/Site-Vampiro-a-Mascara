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
import { resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import { getCharacter, resetProfilesForTests, upsertCharacter } from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import {
  computeEncounterXp,
  shouldAlertPhase2,
  sumConditionRollModifiers,
} from '../../backend/src/services/rpgRulesEngine.js'

const gmEmail = 'mestre.func1@ci.local'
const p1Email = 'p1.func1@ci.local'
const p2Email = 'p2.func1@ci.local'

describe('Funcionalidades Avançadas — Etapa 1: Condições, Economia de Turno, Boss 2 Fases e Fechamento de Encontro', () => {
  let gmToken: string
  let p1Token: string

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
    gmToken = signDevToken(gmEmail, 'Narrador F1', 'narrator').accessToken
    p1Token = signDevToken(p1Email, 'Jogadora F1', 'player').accessToken
  })

  async function setupLiveSessionWithTwoPlayers() {
    const c1 = await upsertCharacter(p1Email, {
      name: 'Aldric Cavaleiro',
      species: 'Mortais',
      characterClass: 'Cavaleiro',
      level: 1,
      isPrimary: true,
      hp: { current: 20, max: 20 },
      balanceStats: { vigor: 3, destreza: 2, raciocinio: 2, inteligencia: 2 },
    })
    const c2 = await upsertCharacter(p2Email, {
      name: 'Lyra Barda',
      species: 'Mortais',
      characterClass: 'Bardo',
      level: 1,
      isPrimary: true,
      hp: { current: 16, max: 16 },
      balanceStats: { vigor: 2, destreza: 3, raciocinio: 3, inteligencia: 3 },
    })
    const session = await createScheduledSession({
      title: 'Cerco de Morvain',
      chronicleName: 'Valdombra 1242',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      presence: [
        { email: p1Email, displayName: 'Jogadora F1', confirmedAt: new Date().toISOString() },
        { email: p2Email, displayName: 'Jogador F2', confirmedAt: new Date().toISOString() },
      ],
      seats: [
        { email: p1Email, displayName: 'Jogadora F1', characterId: c1.id, characterName: c1.name, joinedAt: new Date().toISOString() },
        { email: p2Email, displayName: 'Jogador F2', characterId: c2.id, characterName: c2.name, joinedAt: new Date().toISOString() },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)
    return { session, c1, c2 }
  }

  it('1.1 & 1.2: motor de condições oculta hidden_gm do jogador, aplica tick/dano inteiro e expira em 0; economia de turno reseta na virada de rodada', async () => {
    const { session, c1 } = await setupLiveSessionWithTwoPlayers()

    // Aplica condição pública Sangrando (2 rodadas, início do turno, dano recorrente 2, mod -1)
    const pubRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/conditions`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        targetType: 'character',
        targetId: c1.id,
        conditionKey: 'sangrando',
        durationRounds: 2,
        visibility: 'public',
        tickTrigger: 'start_of_turn',
        rollModifier: -1,
        recurringDamage: 2,
      })
    expect(pubRes.status).toBe(201)
    expect(pubRes.body.effect.durationRounds).toBe(2)
    expect(pubRes.body.effect.tickTrigger).toBe('start_of_turn')
    expect(pubRes.body.effect.rollModifier).toBe(-1)

    // Aplica condição secreta hidden_gm no mesmo personagem
    const hidRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/conditions`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        targetType: 'character',
        targetId: c1.id,
        conditionKey: 'envenenado',
        name: 'Veneno Oculto',
        durationRounds: 3,
        visibility: 'hidden_gm',
        tickTrigger: 'end_of_turn',
        rollModifier: -2,
      })
    expect(hidRes.status).toBe(201)

    // Jogador NÃO vê condição hidden_gm no live-state nem no /me/profile
    const liveRes = await request(app)
      .get(`/api/v1/content/sessions/${session.id}/live-state`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(liveRes.status).toBe(200)
    expect(liveRes.body.myEffects).toHaveLength(1)
    expect(liveRes.body.myEffects[0].conditionKey).toBe('sangrando')
    expect(sumConditionRollModifiers(liveRes.body.myEffects)).toBe(-1)

    const profRes = await request(app)
      .get('/api/v1/me/profile')
      .set('Authorization', `Bearer ${p1Token}`)
    expect(profRes.status).toBe(200)
    const p1Char = profRes.body.characters.find((c: { id: string }) => c.id === c1.id)
    expect(p1Char.effects).toHaveLength(1)
    expect(p1Char.effects[0].conditionKey).toBe('sangrando')

    // Economia de turno: jogador marca suas próprias ações, mas é bloqueado ao tentar alterar outro ator
    const ecoSelf = await request(app)
      .patch(`/api/v1/content/sessions/${session.id}/turn-economy`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ actorLabel: c1.name, acao: true, movimento: true })
    expect(ecoSelf.status).toBe(200)
    expect(ecoSelf.body.slot).toEqual({ acao: true, reacao: false, movimento: true })

    const ecoOther = await request(app)
      .patch(`/api/v1/content/sessions/${session.id}/turn-economy`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ actorLabel: 'Lyra Barda', acao: true })
    expect(ecoOther.status).toBe(403)

    // Turno entra em Aldric -> Sangrando dispara no start_of_turn (2 -> 1 e HP 20 -> 18)
    const tick1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/advance-turn`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ activeTurnIndex: 0, enteringActorLabel: c1.name })
    expect(tick1.status).toBe(200)
    const after1 = getCharacter(p1Email, c1.id)
    expect(after1?.hp.current).toBe(18)
    expect(Number.isInteger(after1?.hp.current)).toBe(true)
    expect(after1?.effects?.find((e) => e.conditionKey === 'sangrando')?.remainingTurns).toBe(1)

    // Segundo start_of_turn em Aldric -> Sangrando chega a 0 e é removido automaticamente (HP 18 -> 16)
    const tick2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/advance-turn`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ activeTurnIndex: 0, enteringActorLabel: c1.name })
    expect(tick2.status).toBe(200)
    const after2 = getCharacter(p1Email, c1.id)
    expect(after2?.hp.current).toBe(16)
    expect(after2?.effects?.find((e) => e.conditionKey === 'sangrando')).toBeUndefined()

    // Virada de rodada reseta economia de turno de todos os participantes
    const nextRound = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/advance-turn`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ advanceRound: true })
    expect(nextRound.status).toBe(200)
    expect(nextRound.body.round).toBe(2)
    expect(nextRound.body.handout.turnEconomy).toEqual({})
  })

  it('1.3 & 1.4: Boss de 2 Fases ativa Fase 2 preservando iniciativa e Encerrar Encontro divide XP inteiro com multiplicador e distribui Ganhos', async () => {
    const { session, c1, c2 } = await setupLiveSessionWithTwoPlayers()

    const boss = await createEntity({
      kind: 'monster',
      name: 'Senhor das Cinzas',
      description: 'Colosso ancestral com duas fases.',
      visibility: 'published',
      threatLevel: 'letal',
      hpMax: 40,
      manaMax: 20,
      phasesCount: 2,
      phase2Name: 'Senhor das Cinzas · Forma Incandescente',
      phase2Abilities: ['Onda de Brasas', 'Aura Abrasadora'],
      phase2Resistances: 'Imune a Fogo · Redução física 2',
      baseXp: 135,
      lootTable: ['Núcleo de Brasa', 'Coroa Queimada'],
      ownerEmail: gmEmail,
    })
    await publishEntity(boss.id)
    const added = await addSceneThreat(session.id, boss.id, { email: gmEmail, role: 'narrator' })
    expect(added.ok).toBe(true)
    const threatId = added.ok ? added.handout.sceneThreats[0]!.id : ''

    // Rola iniciativa da cena para fixar ordem
    const initRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/roll-initiative`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ mode: 'by_class' })
    expect(initRes.status).toBe(200)
    const initialOrder = [...initRes.body.initiativeOrder]
    const bossIndexBefore = initialOrder.indexOf('Senhor das Cinzas')
    expect(bossIndexBefore).toBeGreaterThanOrEqual(0)

    // Reduz HP para 20 (50%) -> dispara alerta de Fase 2
    const dmgRes = await request(app)
      .patch(`/api/v1/admin/chronicle/scheduled-sessions/${session.id}/scene-threats/${threatId}`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ hpDelta: -20 })
    expect(dmgRes.status).toBe(200)
    const damagedThreat = dmgRes.body.sceneThreats.find((t: { id: string }) => t.id === threatId)
    expect(damagedThreat.hpCurrent).toBe(20)
    expect(shouldAlertPhase2(damagedThreat)).toBe(true)

    // Ativa Fase 2 e valida que a fila de iniciativa e o turno ativo permanecem intactos
    const p2Res = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/threats/${threatId}/phase-2`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({})
    expect(p2Res.status).toBe(200)
    expect(p2Res.body.threat.activePhase).toBe(2)
    expect(p2Res.body.threat.phase2Abilities).toContain('Onda de Brasas')
    expect(p2Res.body.handout.initiativeOrder).toEqual(initialOrder)
    expect(p2Res.body.handout.initiativeOrder.indexOf('Senhor das Cinzas')).toBe(bossIndexBefore)

    // Derrota boss na Fase 2
    await request(app)
      .patch(`/api/v1/admin/chronicle/scheduled-sessions/${session.id}/scene-threats/${threatId}`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ hpDelta: -40 })

    // Encerra encontro com multiplicador Boss (+50%) entre 2 jogadores
    // 135 * 150 / 100 = 202.5 -> Math.floor = 202 XP total -> Math.floor(202 / 2) = 101 XP por jogador (estritamente inteiro)
    const check = computeEncounterXp({
      threats: [{ baseXp: 135 }],
      multiplierKey: 'boss',
      playerCount: 2,
    })
    expect(check.xpTotal).toBe(202)
    expect(check.xpPerPlayer).toBe(101)
    expect(Number.isInteger(check.xpTotal)).toBe(true)
    expect(Number.isInteger(check.xpPerPlayer)).toBe(true)

    const invalidClose = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/close-encounter`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        threatIds: [threatId],
        multiplierKey: 'boss',
        playerCharacterIds: [c1.id, c2.id],
        lootAssignments: [{ label: 'Núcleo de Brasa', target: 'party_treasury' }],
        clearDefeatedThreats: true,
      })
    expect(invalidClose.status).toBe(400)
    expect(getCharacter(p1Email, c1.id)?.level).toBe(1)
    expect(getCharacter(p2Email, c2.id)?.level).toBe(1)

    const closeRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/close-encounter`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        threatIds: [threatId],
        multiplierKey: 'boss',
        playerCharacterIds: [c1.id, c2.id],
        lootAssignments: [
          { label: 'Núcleo de Brasa', target: c2.id },
          { label: 'Coroa Queimada', target: c1.id },
        ],
        clearDefeatedThreats: true,
      })
    expect(closeRes.status).toBe(200)
    expect(closeRes.body.xp.xpTotal).toBe(202)
    expect(closeRes.body.xp.xpPerPlayer).toBe(101)
    expect(closeRes.body.handout.sceneThreats).toHaveLength(0)
    expect(closeRes.body.handout.partyTreasury.items.some((i: { label: string }) => i.label === 'Núcleo de Brasa')).toBe(false)

    const updatedC1 = getCharacter(p1Email, c1.id)
    const updatedC2 = getCharacter(p2Email, c2.id)
    // Nível 1 -> 101 XP provoca subida automática de nível acumulativa!
    expect(updatedC1!.level).toBeGreaterThan(1)
    expect(updatedC2!.level).toBeGreaterThan(1)
    expect(updatedC1!.inventory.some((item) => item.name === 'Coroa Queimada')).toBe(true)
    expect(updatedC2!.inventory.some((item) => item.name === 'Núcleo de Brasa')).toBe(true)
  })
})
