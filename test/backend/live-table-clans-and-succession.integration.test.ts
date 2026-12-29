import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import {
  addSceneNpc,
  addSceneThreat,
  createEntity,
  createScheduledSession,
  ensureHandoutForScheduledSession,
  listSessionActions,
  publishEntity,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { readRules, resetRulesForTests, writeRules } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import { buildCombatTurnOrder, formatInitiativeDisplay } from '../../backend/src/services/rpgRulesEngine.js'

const P1_EMAIL = 'phase5b.p1@ci.local'
const P2_EMAIL = 'phase5b.p2@ci.local'
const P3_EMAIL = 'phase5b.p3@ci.local'
const NARRATOR_EMAIL = 'phase5b.narrator@ci.local'
const ADMIN_EMAIL = 'phase5b.admin@ci.local'

describe('Fase 5B — Mesa ao Vivo, NPCs, Agenda, Iniciativa, Condições, Arma de Clã, Reservas e Sucessão (Seções 13–15)', () => {
  let p1Token: string
  let p2Token: string
  let p3Token: string
  let narratorToken: string
  let adminToken: string

  beforeEach(async () => {
    setRemoteDocumentBackendForTests(null)
    resetDocumentRevisionsForTests()
    resetIdempotencyStoreForTests()
    resetOperationsForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetShopForTests()
    resetReferenceCatalogForTests()
    resetRulesForTests()
    await ensureProfile(NARRATOR_EMAIL, 'Narrador 5B', 'narrator')
    await ensureProfile(ADMIN_EMAIL, 'Admin 5B', 'admin')
    p1Token = `Bearer ${signDevToken(P1_EMAIL, 'Jogador 1', 'player').accessToken}`
    p2Token = `Bearer ${signDevToken(P2_EMAIL, 'Jogador 2', 'player').accessToken}`
    p3Token = `Bearer ${signDevToken(P3_EMAIL, 'Jogador 3', 'player').accessToken}`
    narratorToken = `Bearer ${signDevToken(NARRATOR_EMAIL, 'Narrador 5B', 'narrator').accessToken}`
    adminToken = `Bearer ${signDevToken(ADMIN_EMAIL, 'Admin 5B', 'admin').accessToken}`
  })

  async function openMesaWithSeatedChars(chars: Array<{ email: string; displayName: string; id: string; name: string }>) {
    const sess = await createScheduledSession({
      title: 'Sessão 5B',
      chronicleName: 'Crônica 5B',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: NARRATOR_EMAIL,
      listing: 'public',
    })
    await updateScheduledSession(sess.id, {
      status: 'open',
      startedAt: new Date().toISOString(),
      lastOpenedAt: new Date().toISOString(),
      presence: chars.map((c) => ({ email: c.email, displayName: c.displayName, confirmedAt: new Date().toISOString() })),
      seats: chars.map((c) => ({
        email: c.email,
        displayName: c.displayName,
        characterId: c.id,
        characterName: c.name,
        joinedAt: new Date().toISOString(),
        mode: 'player' as const,
      })),
    })
    return sess
  }

  it('13.1 (M01) NPCs sociais vs doador de missão, Teatro da mente (rascunho/privado/publicado) e conclusão idempotente', async () => {
    const c1 = await upsertCharacter(P1_EMAIL, {
      name: 'Aldric',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 14, max: 14 },
    })
    const c2 = await upsertCharacter(P2_EMAIL, {
      name: 'Selene',
      species: 'Vampiro',
      clan: 'Toreador',
      characterClass: 'Feiticeiro',
      level: 1,
      hp: { current: 12, max: 12 },
    })
    const sess = await openMesaWithSeatedChars([
      { email: P1_EMAIL, displayName: 'Jogador 1', id: c1.id, name: c1.name },
      { email: P2_EMAIL, displayName: 'Jogador 2', id: c2.id, name: c2.name },
    ])

    const npcSocial = await createEntity({
      kind: 'npc',
      name: 'Frei Gaspar',
      description: 'Cronista do claustro.',
      roleText: 'Informante',
    })
    const npcQuest = await createEntity({
      kind: 'npc',
      name: 'Capitã Isolde',
      description: 'Guardiã do portão norte.',
      roleText: 'Doador de missão',
    })
    await publishEntity(npcSocial.id)
    await publishEntity(npcQuest.id)

    await addSceneNpc(sess.id, npcSocial.id, { email: NARRATOR_EMAIL, role: 'narrator' })
    await addSceneNpc(sess.id, npcQuest.id, { email: NARRATOR_EMAIL, role: 'narrator' })
    const handoutAfterNpcs = await ensureHandoutForScheduledSession(sess.id)
    const socialSceneId = handoutAfterNpcs!.sceneNpcs[0]!.id
    const questSceneId = handoutAfterNpcs!.sceneNpcs[1]!.id

    // Mudar atitude do NPC social para hostil NÃO o coloca em combate nem ameaças
    await request(app)
      .patch(`/api/v1/admin/chronicle/scheduled-sessions/${sess.id}/scene-npcs/${socialSceneId}`)
      .set('Authorization', narratorToken)
      .send({ attitude: 'hostil', privateNotes: 'SEGREDO_INTERNO_DO_FREI' })
      .expect(200)

    // Teatro da mente: salva rascunho + notas privadas SEM publicar, depois publica
    await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/theater`)
      .set('Authorization', narratorToken)
      .send({
        draftText: 'Névoa espessa envolve a ponte de pedra.',
        privateNotes: 'SEGREDO_TEATRO_EMBOSCADA',
        publish: false,
      })
      .expect(200)

    const briefBeforePublish = await request(app)
      .get(`/api/v1/content/sessions/${sess.id}/live-state`)
      .set('Authorization', p1Token)
      .expect(200)
    expect(briefBeforePublish.body.liveBrief.theaterPublishedText).toBeUndefined()
    expect(JSON.stringify(briefBeforePublish.body)).not.toContain('SEGREDO_TEATRO_EMBOSCADA')
    expect(JSON.stringify(briefBeforePublish.body)).not.toContain('SEGREDO_INTERNO_DO_FREI')

    await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/theater`)
      .set('Authorization', narratorToken)
      .send({ publish: true })
      .expect(200)

    // Oferecer missão pelo NPC doador
    const offerRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/npc-missions`)
      .set('Authorization', narratorToken)
      .send({
        npcId: questSceneId,
        title: 'Recuperar o selo da torre',
        description: 'Tragam o selo intacto antes do amanhecer.',
        rewardXp: 25,
        rewardBronze: 15,
      })
      .expect(201)
    const missionId = offerRes.body.mission.id as string

    // Jogador 1 aceita, Jogador 2 recusa
    await request(app)
      .post(`/api/v1/me/sessions/${sess.id}/npc-missions/${missionId}/respond`)
      .set('Authorization', p1Token)
      .send({ decision: 'accept', characterId: c1.id })
      .expect(200)
    await request(app)
      .post(`/api/v1/me/sessions/${sess.id}/npc-missions/${missionId}/respond`)
      .set('Authorization', p2Token)
      .send({ decision: 'decline', characterId: c2.id })
      .expect(200)

    // Narrador conclui a missão duas vezes -> apenas quem aceitou recebe recompensa uma única vez
    const done1 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/npc-missions/${missionId}/complete`)
      .set('Authorization', narratorToken)
      .send({})
      .expect(200)
    expect(done1.body.awardedCharacterIds).toEqual([c1.id])
    expect(done1.body.replayed).toBe(false)

    const done2 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/npc-missions/${missionId}/complete`)
      .set('Authorization', narratorToken)
      .send({})
      .expect(200)
    expect(done2.body.awardedCharacterIds).toEqual([])
    expect(done2.body.replayed).toBe(true)

    expect(getCharacter(P1_EMAIL, c1.id)?.xp?.total).toBe(25)
    expect(getCharacter(P1_EMAIL, c1.id)?.wallet?.bronze).toBe(15)
    expect(getCharacter(P2_EMAIL, c2.id)?.xp?.total ?? 0).toBe(0)

    // Jogador vê apenas descrição publicada, sem segredos, e NPC social continua fora de ameaças
    const liveAfter = await request(app)
      .get(`/api/v1/content/sessions/${sess.id}/live-state`)
      .set('Authorization', p1Token)
      .expect(200)
    expect(liveAfter.body.liveBrief.theaterPublishedText).toBe('Névoa espessa envolve a ponte de pedra.')
    expect(liveAfter.body.threats).toHaveLength(0)
    expect(JSON.stringify(liveAfter.body)).not.toContain('SEGREDO_TEATRO_EMBOSCADA')
    expect(JSON.stringify(liveAfter.body)).not.toContain('SEGREDO_INTERNO_DO_FREI')
  })

  it('13.2 (M02) Agendar próxima sessão com fuso, validação de data futura, conflito e idempotência sem fechar sessão aberta', async () => {
    const c1 = await upsertCharacter(P1_EMAIL, {
      name: 'Bram',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 12, max: 12 },
    })
    const openSess = await openMesaWithSeatedChars([
      { email: P1_EMAIL, displayName: 'Jogador 1', id: c1.id, name: c1.name },
    ])

    // Rejeita data passada quando validateFutureAndConflict=true
    const pastIso = new Date(Date.now() - 86_400_000).toISOString()
    await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorToken)
      .send({
        title: 'Sessão Passada',
        chronicleName: 'Crônica 5B',
        scheduledAt: pastIso,
        timeZone: 'America/Sao_Paulo',
        validateFutureAndConflict: true,
      })
      .expect(400)

    // Confirma mesma operação duas vezes com operationId -> cria apenas UMA sessão futura
    const futureIso = new Date(Date.now() + 7 * 86_400_000).toISOString()
    const opId = 'op-next-session-m02'
    const res1 = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorToken)
      .send({
        title: 'Sessão 2 · Valdombra',
        chronicleName: 'Crônica 5B',
        scheduledAt: futureIso,
        timeZone: 'America/Sao_Paulo',
        listing: 'public',
        operationId: opId,
        validateFutureAndConflict: true,
      })
      .expect(201)

    const res2 = await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorToken)
      .send({
        title: 'Sessão 2 · Valdombra',
        chronicleName: 'Crônica 5B',
        scheduledAt: futureIso,
        timeZone: 'America/Sao_Paulo',
        listing: 'public',
        operationId: opId,
        validateFutureAndConflict: true,
      })
      .expect(201)

    expect(res2.body.id).toBe(res1.body.id)
    expect(res1.body.timeZone).toBe('America/Sao_Paulo')

    // Conflito no mesmo horário com outro operationId -> 409
    await request(app)
      .post('/api/v1/admin/chronicle/scheduled-sessions')
      .set('Authorization', narratorToken)
      .send({
        title: 'Sessão Conflitante',
        chronicleName: 'Crônica 5B',
        scheduledAt: futureIso,
        timeZone: 'America/Sao_Paulo',
        operationId: 'op-next-session-conflict',
        validateFutureAndConflict: true,
      })
      .expect(409)

    // Sessão aberta continua aberta
    const listRes = await request(app)
      .get('/api/v1/content/scheduled-sessions')
      .set('Authorization', p1Token)
      .expect(200)
    const stillOpen = listRes.body.find((s: { id: string }) => s.id === openSess.id)
    expect(stillOpen.status).toBe('open')
    const nextFound = listRes.body.find((s: { id: string }) => s.id === res1.body.id)
    expect(nextFound.timeZone).toBe('America/Sao_Paulo')
  })

  it('13.3 (M03) Iniciativa separada (jogador vs adversários), alternância 1:1 / 2:1 / geral e Crônica com actorName sem undefined', async () => {
    // Exemplo oficial da Seção 13.3: d20=11, Raciocínio=2, bônus classe=1 => Iniciativa 14
    const displaySample = formatInitiativeDisplay({
      roll: 11,
      attributeLabel: 'Raciocínio',
      attributeValue: 2,
      classBonus: 1,
    })
    expect(displaySample.badge).toBe('Iniciativa 14')
    expect(displaySample.preview).toBe('1d20 + 2 (Raciocínio) + 1 (classe)')
    expect(displaySample.breakdown).toBe('11 + 2 + 1 = 14')

    const c1 = await upsertCharacter(P1_EMAIL, {
      name: 'J1 Cavaleiro',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 14, max: 14 },
      balanceStats: { raciocinio: 2, destreza: 2 },
    })
    const c2 = await upsertCharacter(P2_EMAIL, {
      name: 'J2 Ladino',
      species: 'Humano',
      characterClass: 'Ladino',
      level: 1,
      hp: { current: 12, max: 12 },
      balanceStats: { raciocinio: 2, destreza: 3 },
    })
    const c3 = await upsertCharacter(P3_EMAIL, {
      name: 'J3 Clérigo',
      species: 'Humano',
      characterClass: 'Clérigo',
      level: 1,
      hp: { current: 12, max: 12 },
      balanceStats: { raciocinio: 1, destreza: 1 },
    })
    const sess = await openMesaWithSeatedChars([
      { email: P1_EMAIL, displayName: 'Jogador 1', id: c1.id, name: c1.name },
      { email: P2_EMAIL, displayName: 'Jogador 2', id: c2.id, name: c2.name },
      { email: P3_EMAIL, displayName: 'Jogador 3', id: c3.id, name: c3.name },
    ])

    const m1 = await createEntity({ kind: 'monster', name: 'M1 Carniçal', description: 'Fera', hpMax: 30, manaMax: 0 })
    const m2 = await createEntity({ kind: 'monster', name: 'M2 Espectro', description: 'Sombra', hpMax: 25, manaMax: 0 })
    const npcSocial = await createEntity({ kind: 'npc', name: 'Mercador Calmo', description: 'Somente conversa' })
    await publishEntity(m1.id)
    await publishEntity(m2.id)
    await publishEntity(npcSocial.id)

    await addSceneThreat(sess.id, m1.id, { email: NARRATOR_EMAIL, role: 'narrator' })
    await addSceneThreat(sess.id, m2.id, { email: NARRATOR_EMAIL, role: 'narrator' })
    await addSceneNpc(sess.id, npcSocial.id, { email: NARRATOR_EMAIL, role: 'narrator' })
    const handout = await ensureHandoutForScheduledSession(sess.id)
    const threatIds = handout!.sceneThreats.map((t) => t.id)

    // Cada jogador rola sua própria iniciativa
    const r1 = await request(app)
      .post(`/api/v1/me/sessions/${sess.id}/combat-initiative`)
      .set('Authorization', p1Token)
      .send({ characterId: c1.id, fixedRoll: 18 })
      .expect(200)
    const r2 = await request(app)
      .post(`/api/v1/me/sessions/${sess.id}/combat-initiative`)
      .set('Authorization', p2Token)
      .send({ characterId: c2.id, fixedRoll: 14 })
      .expect(200)
    const r3 = await request(app)
      .post(`/api/v1/me/sessions/${sess.id}/combat-initiative`)
      .set('Authorization', p3Token)
      .send({ characterId: c3.id, fixedRoll: 8 })
      .expect(200)

    const p1Total = r1.body.entry.total
    const p2Total = r2.body.entry.total
    const p3Total = r3.body.entry.total

    // Narrador rola APENAS adversários (não sobrescreve jogadores e exclui NPC social)
    const enemyRoll = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/roll-enemies-initiative`)
      .set('Authorization', narratorToken)
      .send({
        turnOrderMode: 'alternate_1_1',
        fixedRolls: { [threatIds[0]!]: 19, [threatIds[1]!]: 5 },
      })
      .expect(200)

    // Jogadores preservam exatamente suas rolagens originais
    const j1Entry = enemyRoll.body.entries.find((e: { id: string }) => e.id === c1.id)
    const j2Entry = enemyRoll.body.entries.find((e: { id: string }) => e.id === c2.id)
    const j3Entry = enemyRoll.body.entries.find((e: { id: string }) => e.id === c3.id)
    expect(j1Entry.total).toBe(p1Total)
    expect(j2Entry.total).toBe(p2Total)
    expect(j3Entry.total).toBe(p3Total)
    expect(enemyRoll.body.entries.some((e: { label: string }) => e.label === 'Mercador Calmo')).toBe(false)

    // Modo 1 para 1 => J1, M1, J2, M2, J3 (ou ordenado por iniciativa dentro de cada lado)
    const sides11 = enemyRoll.body.entries.map((e: { side: string }) => e.side)
    expect(sides11).toEqual(['player', 'enemy', 'player', 'enemy', 'player'])

    // Troca para 2 para 1 SEM re-rolar dados
    const mode21 = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/combat-turn-mode`)
      .set('Authorization', narratorToken)
      .send({ turnOrderMode: 'alternate_2_1' })
      .expect(200)
    const sides21 = mode21.body.initiativeRound.entries.map((e: { side: string }) => e.side)
    expect(sides21).toEqual(['player', 'player', 'enemy', 'player', 'enemy'])
    expect(mode21.body.initiativeRound.entries.find((e: { id: string }) => e.id === c1.id).total).toBe(p1Total)

    // Com apenas 1 jogador em 2 para 1, nunca duplica ação do único jogador
    const singlePlayerOrder = buildCombatTurnOrder({
      mode: 'alternate_2_1',
      participants: [j1Entry, enemyRoll.body.entries.find((e: { side: string }) => e.side === 'enemy')],
    })
    expect(singlePlayerOrder).toHaveLength(2)
    expect(singlePlayerOrder.map((p) => p.side)).toEqual(['player', 'enemy'])

    // Crônica devolve actorName populado (sem undefined e sem e-mail)
    const actions = listSessionActions(sess.id)
    expect(actions.length).toBeGreaterThan(0)
    for (const act of actions) {
      expect(act.actorName).toBeTruthy()
      expect(act.actorName).not.toContain('@')
      expect(act.actorName).not.toBe('undefined')
    }
  })

  it('13 & 13.4 (M04) Condições em cena rejeita Item quebrado / Hostil / npc_morto em PC, e narrador ajusta Virtudes/Humanidade/Antecedentes com histórico', async () => {
    const mortal = await upsertCharacter(P1_EMAIL, {
      name: 'Mortal Teste',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 14, max: 14 },
      balanceStats: { consciencia: 1, autocontrole: 1, coragem: 2, humanidade: 7, recursos: 1 },
    })
    const sess = await openMesaWithSeatedChars([
      { email: P1_EMAIL, displayName: 'Jogador 1', id: mortal.id, name: mortal.name },
    ])

    // Rejeita Item quebrado, Hostil, npc_morto e Torpor em personagem mortal
    for (const bad of [
      { conditionKey: 'item_quebrado', name: 'Item quebrado' },
      { conditionKey: 'hostil', name: 'Hostil' },
      { conditionKey: 'npc_morto', name: 'Morto (NPC)' },
      { conditionKey: 'torpor', name: 'Torpor' },
    ]) {
      const res = await request(app)
        .post(`/api/v1/admin/chronicle/sessions/${sess.id}/conditions`)
        .set('Authorization', narratorToken)
        .send({ targetType: 'character', targetId: mortal.id, ...bad })
      expect(res.status).toBe(400)
    }

    // Aceita Envenenado em PC com dano recorrente
    await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/conditions`)
      .set('Authorization', narratorToken)
      .send({
        targetType: 'character',
        targetId: mortal.id,
        conditionKey: 'envenenado',
        name: 'Envenenado',
        recurringDamage: 2,
        durationRounds: 2,
      })
      .expect(201)

    // Narrador ajusta Virtudes, Humanidade e Antecedentes com motivo obrigatório
    const adj = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${sess.id}/character-stats`)
      .set('Authorization', narratorToken)
      .send({
        characterId: mortal.id,
        changes: { coragem: 3, humanidade: 6, recursos: 2 },
        reason: 'Provação na catedral em chamas',
      })
      .expect(200)
    expect(adj.body.changes).toHaveLength(3)
    const updated = getCharacter(P1_EMAIL, mortal.id)!
    expect(updated.balanceStats?.coragem).toBe(3)
    expect(updated.balanceStats?.humanidade).toBe(6)
    expect(updated.balanceStats?.recursos).toBe(2)
    expect(updated.history?.some((h) => h.detail?.includes('Provação na catedral'))).toBe(true)
  })

  it('13.8 entrega armas padrão de ordens e facções mesmo sem entidades no catálogo', async () => {
    const defaultLinks = readRules().clanWeaponLinks
    expect(defaultLinks.filter((link) => link.builtIn)).toHaveLength(36)

    const orderResponse = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', p1Token)
      .send({
        name: 'Inquisidor da Aurora',
        species: 'Humano',
        characterClass: 'Cavaleiro',
        level: 1,
        hp: { current: 12, max: 12 },
        identityPatch: { hunterOrderKey: 'inquisidores', hunterOrderName: 'Inquisidores' },
      })
    expect(orderResponse.status, JSON.stringify(orderResponse.body)).toBe(201)
    const orderCharacter = orderResponse.body
    expect(orderCharacter.inventory.some((item: { name: string }) =>
      item.name === 'Estrela da Manhã dos Inquisidores',
    )).toBe(true)
    expect(
      orderCharacter.inventory.find((item: { name: string }) =>
        item.name === 'Estrela da Manhã dos Inquisidores',
      ),
    ).toMatchObject({ equipped: false })

    const vampireCharacter = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', p1Token)
      .send({
        name: 'Brujah da Guarda',
        species: 'Vampiro',
        clan: 'Brujah',
        characterClass: 'Cavaleiro',
        level: 1,
        hp: { current: 12, max: 12 },
        blood: { current: 10, max: 10 },
      })
      .expect(201)
    expect(vampireCharacter.body.inventory.some((item: { name: string }) =>
      item.name === 'Gládio da Guarda de Valedorn',
    )).toBe(true)

    const factionCharacter = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', p2Token)
      .send({
        name: 'Guardião Belmont',
        species: 'Humano',
        clan: 'Clã Belmont',
        characterClass: 'Cavaleiro',
        level: 1,
        hp: { current: 12, max: 12 },
      })
      .expect(201)
    expect(factionCharacter.body.inventory.some((item: { name: string }) =>
      item.name === 'Besta de Patrulha das Marchas',
    )).toBe(true)

    const legacy = await upsertCharacter(P3_EMAIL, {
      name: 'Belmont legado',
      species: 'Humano',
      clan: 'Clã Belmont',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 12, max: 12 },
    })
    const preview = await request(app)
      .get('/api/v1/admin/chronicle/clan-weapons/legacy-preview')
      .set('Authorization', adminToken)
      .expect(200)
    expect(
      preview.body.candidates.find((candidate: { characterId: string }) => candidate.characterId === legacy.id),
    ).toMatchObject({ weaponName: 'Besta de Patrulha das Marchas', alreadyGranted: false })
    await request(app)
      .post('/api/v1/admin/chronicle/clan-weapons/legacy-grant')
      .set('Authorization', adminToken)
      .send({ characterIds: [legacy.id] })
      .expect(200)
    expect(getCharacter(P3_EMAIL, legacy.id)?.inventory?.some((item) =>
      item.name === 'Besta de Patrulha das Marchas',
    )).toBe(true)
  })

  it('13.8 (M10), 14 & 15 permite personalização de armas, Glamour debita Mana, 40 Bronze na criação normal e 27 Bronze na substituição pós-morte', async () => {

    // Mestra configura vínculo ativo para Brujah
    const axe = await createEntity({
      kind: 'equipment',
      name: 'Machadinha de Arremesso de Skjoldheim',
      description: 'Arma leve de arremesso.',
      shopCategory: 'gear',
      rarity: 'comum',
      handsText: '1 mão',
      stockTotal: 5,
    })
    await publishEntity(axe.id)
    writeRules({
      version: 2,
      maxLevel: 10,
      subclassLevel: 5,
      clanWeaponLinks: [
        {
          clanKey: 'brujah',
          clanName: 'Brujah',
          weaponEntityId: axe.id,
          weaponName: axe.name,
          active: true,
          handsText: '1 mão',
        },
      ],
    })

    // 1. Cria Vampiro Brujah normal -> recebe 40 Bronze + 1 cópia não equipada da arma do clã + Vontade = Coragem
    const brujahRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', p1Token)
      .send({
        name: 'Viktor Brujah',
        species: 'Vampiro',
        clan: 'Brujah',
        characterClass: 'Cavaleiro',
        level: 1,
        hp: { current: 12, max: 12 },
        blood: { current: 10, max: 10 },
        balanceStats: { forca: 2, destreza: 2, vigor: 2 },
      })
      .expect(201)

    expect(brujahRes.body.wallet.bronze).toBe(40)
    expect(brujahRes.body.walletLedger).toHaveLength(1)
    const clanWeaponCopy = brujahRes.body.inventory.find((i: { sourceEntityId?: string }) => i.sourceEntityId === axe.id)
    expect(clanWeaponCopy).toBeTruthy()
    expect(clanWeaponCopy.equipped).toBe(false)
    expect(brujahRes.body.clanWeaponGrantedKey).toBe('clan-weapon:brujah')

    // 2. Cria Caitiff sem clã -> recebe 40 Bronze, mas NÃO recebe arma arbitrária de clã
    const caitiffRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', p1Token)
      .send({
        name: 'Sem Clã',
        species: 'Vampiro',
        characterClass: 'Ladino',
        level: 1,
        hp: { current: 10, max: 10 },
        blood: { current: 10, max: 10 },
        identityPatch: { lineageCondition: 'Caitiff' },
        balanceStats: { forca: 2, destreza: 2, vigor: 2 },
      })
      .expect(201)
    expect(caitiffRes.body.wallet.bronze).toBe(40)
    expect(caitiffRes.body.inventory.some((i: { sourceEntityId?: string }) => i.sourceEntityId === axe.id)).toBe(false)

    // 3. Seção 14: Feérico com Glamour debita Mana (NUNCA dreamEssence) e Vampiro sem Mana não converte Mana em Sangue
    const fey = await upsertCharacter(P2_EMAIL, {
      name: 'Lyra Feérica',
      species: 'Feérico',
      characterClass: 'Feiticeiro',
      level: 1,
      hp: { current: 12, max: 12 },
      mana: { current: 10, max: 10 },
      dreamEssence: { current: 6, max: 6 },
      createdSkills: [
        {
          id: 'sk-glamour',
          name: 'Véu Feérico',
          description: 'Ilusão breve',
          manaCost: 3,
          origin: 'player',
        },
      ],
    })
    const sess = await openMesaWithSeatedChars([
      { email: P2_EMAIL, displayName: 'Jogador 2', id: fey.id, name: fey.name },
    ])
    const castFey = await request(app)
      .post(`/api/v1/me/characters/${fey.id}/session-action`)
      .set('Authorization', p2Token)
      .send({ kind: 'skill', sessionId: sess.id, skillId: 'sk-glamour' })
      .expect(200)
    expect(castFey.body.character.mana.current).toBe(7)
    expect(castFey.body.character.dreamEssence.current).toBe(6)

    // 4. Seção 15: Falecido com 27 Bronze -> substituto pós-morte NÃO recebe 40 Bronze e herda exatamente 27 Bronze (idempotente)
    const doomed = await upsertCharacter(P3_EMAIL, {
      name: 'Herói Caído',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 0, max: 14 },
      wallet: { gold: 0, silver: 0, bronze: 0, bloodCoins: 0, sealedContracts: 0, faeFavors: 0 },
    })
    await creditCoins(P3_EMAIL, 'copper', 27, 'Saldo em bolso', { characterId: doomed.id })
    const deathSess = await openMesaWithSeatedChars([
      { email: P3_EMAIL, displayName: 'Jogador 3', id: doomed.id, name: doomed.name },
    ])

    const replacementRes = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', p3Token)
      .send({
        name: 'Sucessor Leal',
        species: 'Humano',
        characterClass: 'Cavaleiro',
        level: 1,
        hp: { current: 14, max: 14 },
        balanceStats: { forca: 2, destreza: 2, vigor: 2 },
        replacingSessionId: deathSess.id,
        replacingCharacterId: doomed.id,
      })
      .expect(201)
    // Substituto pós-morte inicia com 0 Bronze (sem os 40 iniciais)
    expect(replacementRes.body.wallet.bronze).toBe(0)
    expect(replacementRes.body.will.max).toBeGreaterThanOrEqual(1)

    const deathChoice1 = await request(app)
      .post(`/api/v1/me/sessions/${deathSess.id}/death-choice`)
      .set('Authorization', p3Token)
      .send({ mode: 'replace', nextCharacterId: replacementRes.body.id })
      .expect(200)
    expect(deathChoice1.body.replacementCharacter.wallet.bronze).toBe(27)
    expect(getCourtWallet(P3_EMAIL, replacementRes.body.id).copper).toBe(27)
    expect(getCharacter(P3_EMAIL, doomed.id)?.deceased).toBe(true)
    expect(getCharacter(P3_EMAIL, doomed.id)?.successorCharacterId).toBe(replacementRes.body.id)

    // Repetir a mesma confirmação mantém exatamente 27 Bronze (idempotente)
    const deathChoice2 = await request(app)
      .post(`/api/v1/me/sessions/${deathSess.id}/death-choice`)
      .set('Authorization', p3Token)
      .send({ mode: 'replace', nextCharacterId: replacementRes.body.id })
      .expect(200)
    expect(deathChoice2.body.replacementCharacter.wallet.bronze).toBe(27)

    // Falecido não pode entrar em uma nova sessão
    await request(app)
      .post(`/api/v1/me/sessions/${deathSess.id}/join`)
      .set('Authorization', p3Token)
      .send({ characterId: doomed.id, accessCode: deathSess.accessCode })
      .expect(409)

    // Prévia de armas legadas de clã para admin
    const legacyPreview = await request(app)
      .get('/api/v1/admin/chronicle/clan-weapons/legacy-preview')
      .set('Authorization', adminToken)
      .expect(200)
    expect(legacyPreview.body.activeLinksCount).toBe(36)
    const viktorPreview = legacyPreview.body.candidates.find((c: { characterId: string }) => c.characterId === brujahRes.body.id)
    expect(viktorPreview.alreadyGranted).toBe(true)
  })
})
