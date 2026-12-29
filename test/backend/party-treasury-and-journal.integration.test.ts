import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { resetCampaignExtrasForTests } from '../../backend/src/services/campaignBackupsAndSecrets.js'
import {
  createEntity,
  createScheduledSession,
  ensureHandoutForScheduledSession,
  publishEntity,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateSessionPartyTreasury,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, listCourtLedger, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import { getCharacter, resetProfilesForTests, upsertCharacter } from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'

const gmEmail = 'mestre.func3@ci.local'
const p1Email = 'p1.func3@ci.local'
const p2Email = 'p2.func3@ci.local'

describe('Funcionalidades Avançadas — Etapa 3: Mentores, Névoa de Informação, Diário do Grupo e Tesouro do Grupo', () => {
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
    gmToken = signDevToken(gmEmail, 'Narrador F3', 'narrator').accessToken
    p1Token = signDevToken(p1Email, 'Jogadora F3', 'player').accessToken
  })

  async function setupLiveTable() {
    const c1 = await upsertCharacter(p1Email, {
      name: 'Elena Ferreira',
      species: 'Mortais',
      level: 3,
      isPrimary: true,
      hp: { current: 16, max: 16 },
      identity: {
        patrons: [],
        craftKey: 'ferreiro',
        craftName: 'Ferreiro',
        craftFamilies: ['Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro',
            competenceKey: 'oficios',
            role: 'primary',
            specialtyLevel: 0,
            knowledgePoints: 0,
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
      inventory: [
        {
          id: 'item-p1',
          name: 'Chave da Cripta',
          category: 'trinket',
          rarity: 'incomum',
          weightKg: 0.1,
          quantity: 1,
        },
      ],
    })
    const c2 = await upsertCharacter(p2Email, {
      name: 'Marcus Guardião',
      species: 'Mortais',
      level: 3,
      isPrimary: true,
      hp: { current: 18, max: 18 },
    })
    const session = await createScheduledSession({
      title: 'Criptas de Morvain',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      presence: [
        { email: p1Email, displayName: 'Jogadora F3', confirmedAt: new Date().toISOString() },
        { email: p2Email, displayName: 'Jogador F3', confirmedAt: new Date().toISOString() },
      ],
      seats: [
        { email: p1Email, displayName: 'Jogadora F3', characterId: c1.id, characterName: c1.name, joinedAt: new Date().toISOString() },
        { email: p2Email, displayName: 'Jogador F3', characterId: c2.id, characterName: c2.name, joinedAt: new Date().toISOString() },
      ],
    })
    await ensureHandoutForScheduledSession(session.id)
    return { session, c1, c2 }
  }

  it('3.1 & 3.2: Névoa de Informação oculta campos sensíveis na API do jogador até o narrador destrancar e salva no Diário do Grupo', async () => {
    const { session, c1 } = await setupLiveTable()

    const npc = await createEntity({
      kind: 'npc',
      name: 'Mestre Borin',
      description: 'Ferreiro veterano de Valdombra.',
      visibility: 'published',
      isCraftMentor: true,
      mentorSpecialties: ['Ferreiro'],
      secretNote: 'Esconde um tratado proibido sob a bigorna.',
      hiddenAffiliation: 'Ordem da Brasa Silenciosa',
      narratorNotes: 'Só confia no grupo após a missão da mina.',
      ownerEmail: gmEmail,
    })
    await publishEntity(npc.id)

    const monster = await createEntity({
      kind: 'monster',
      name: 'Cão das Catacumbas',
      description: 'Predador de ossos.',
      visibility: 'published',
      bestiaryTier: 'known',
      signs: 'Marcas de garras incandescentes nas pedras.',
      weaknesses: 'Vulnerável a Prata e Água Benta.',
      resistances: 'Resistente a perfuração comum.',
      phasesCount: 2,
      phase2Abilities: ['Uivo Necrótico'],
      ownerEmail: gmEmail,
    })
    await publishEntity(monster.id)

    // ANTES de destrancar: jogador NÃO recebe nenhum campo sensível na API!
    const npcsBefore = await request(app)
      .get(`/api/v1/content/npcs?sessionId=${session.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(npcsBefore.status).toBe(200)
    const npcViewBefore = npcsBefore.body.find((n: { id: string }) => n.id === npc.id)
    expect(npcViewBefore).toBeDefined()
    expect(npcViewBefore.secretNote).toBeUndefined()
    expect(npcViewBefore.hiddenAffiliation).toBeUndefined()
    expect(npcViewBefore.narratorNotes).toBeUndefined()

    const bestiaryBefore = await request(app)
      .get(`/api/v1/content/bestiary?tier=known&sessionId=${session.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(bestiaryBefore.status).toBe(200)
    const monViewBefore = bestiaryBefore.body.find((m: { id: string }) => m.id === monster.id)
    expect(monViewBefore).toBeDefined()
    expect(monViewBefore.signs).toBeUndefined()
    expect(monViewBefore.weaknesses).toBeUndefined()
    expect(monViewBefore.resistances).toBeUndefined()
    expect(monViewBefore.phase2Abilities).toBeUndefined()

    // Narrador destranca Segredo do NPC e Fraquezas do Monstro
    const revNpc = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/reveal-field`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ entityId: npc.id, fieldKey: 'secretNote', reveal: true })
    expect(revNpc.status).toBe(200)

    const revMon = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/reveal-field`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ entityId: monster.id, fieldKey: 'weaknesses', reveal: true })
    expect(revMon.status).toBe(200)

    // Narrador adiciona Pista no Diário do Grupo
    const addClue = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/journal`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ category: 'pistas', title: 'Selo Quebrado', content: 'Encontrado próximo ao portão norte.' })
    expect(addClue.status).toBe(201)

    // APÓS destrancar: jogador vê APENAS os campos destrancados e o Diário do Grupo tem as entradas!
    const npcsAfter = await request(app)
      .get(`/api/v1/content/npcs?sessionId=${session.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    const npcViewAfter = npcsAfter.body.find((n: { id: string }) => n.id === npc.id)
    expect(npcViewAfter.secretNote).toBe('Esconde um tratado proibido sob a bigorna.')
    expect(npcViewAfter.hiddenAffiliation).toBeUndefined()

    const bestiaryAfter = await request(app)
      .get(`/api/v1/content/bestiary?tier=known&sessionId=${session.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
    const monViewAfter = bestiaryAfter.body.find((m: { id: string }) => m.id === monster.id)
    expect(monViewAfter.weaknesses).toBe('Vulnerável a Prata e Água Benta.')
    expect(monViewAfter.phase2Abilities).toBeUndefined()

    const liveState = await request(app)
      .get(`/api/v1/content/sessions/${session.id}/live-state`)
      .set('Authorization', `Bearer ${p1Token}`)
    expect(liveState.status).toBe(200)
    expect(liveState.body.liveBrief.groupJournal).toHaveLength(3)

    // Treino com Mentor com custo opcional em Prata
    await creditCoins(p1Email, 'silver', 10, 'Saldo inicial')
    const trainRes = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/mentor-training`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        characterId: c1.id,
        craftKey: 'ferreiro',
        mentorNpcId: npc.id,
        mentorName: npc.name,
        action: 'unlock_recipe',
        recipeKey: 'tempera_aco_negro',
        recipeName: 'Têmpera de Aço Negro',
        costCoin: 'silver',
        costAmount: 4,
      })
    expect(trainRes.status).toBe(200)
    expect(getCourtWallet(p1Email).silver).toBe(6)
    expect(trainRes.body.specialization.unlockedRecipes).toContain('tempera_aco_negro')
  })

  it('3.3: Tesouro do Grupo e transferências entre personagens preservam soma total de moedas, gravam walletLedger e bloqueiam saldo negativo', async () => {
    const { session, c1, c2 } = await setupLiveTable()

    await creditCoins(p1Email, 'gold', 10, 'Saque inicial P1')
    await creditCoins(p2Email, 'gold', 5, 'Saque inicial P2')
    const sumBefore = getCourtWallet(p1Email).gold + getCourtWallet(p2Email).gold
    expect(sumBefore).toBe(15)

    // Transferência entre jogadores (P1 -> P2: 4 ouro)
    const p2p = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        direction: 'player_to_player',
        fromCharacterId: c1.id,
        toCharacterId: c2.id,
        coin: 'gold',
        amount: 4,
      })
    expect(p2p.status).toBe(200)
    expect(getCourtWallet(p1Email).gold).toBe(6)
    expect(getCourtWallet(p2Email).gold).toBe(9)
    expect(getCourtWallet(p1Email).gold + getCourtWallet(p2Email).gold).toBe(sumBefore)
    expect(listCourtLedger(p1Email).some((l) => l.label.includes('Marcus Guardião'))).toBe(true)
    expect(listCourtLedger(p2Email).some((l) => l.label.includes('Elena Ferreira'))).toBe(true)

    // Bloqueia tentativa de saldo negativo (P1 só tem 6 ouro, tenta enviar 10)
    const negRes = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        direction: 'player_to_player',
        fromCharacterId: c1.id,
        toCharacterId: c2.id,
        coin: 'gold',
        amount: 10,
      })
    expect(negRes.status).toBe(400)
    expect(getCourtWallet(p1Email).gold).toBe(6)

    // O narrador não pode fabricar moedas ou depositar itens arbitrários no Tesouro.
    const adj = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/adjust`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        currencyDeltas: { gold: 5, bloodCoins: 3, sealedContracts: 1 },
        addItem: { label: 'Mapa do Subsolo', quantity: 1 },
      })
    expect(adj.status).toBe(400)
    expect(adj.body.treasury).toBeUndefined()

    const legacyItem = {
      id: 'legacy-key',
      label: 'Chave da Cripta',
      quantity: 1,
      category: 'trinket' as const,
      rarity: 'incomum' as const,
      source: 'Cofre anterior',
      addedAt: new Date().toISOString(),
    }
    await updateSessionPartyTreasury(session.id, (current) => ({ ...current, items: [legacyItem] }))

    // Novos depósitos são recusados; o jogador ainda pode retirar os itens legados.
    const toVault = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        direction: 'player_to_treasury',
        fromCharacterId: c1.id,
        itemId: 'item-p1',
      })
    expect(toVault.status).toBe(400)
    expect(getCharacter(p1Email, c1.id)?.inventory.find((i) => i.id === 'item-p1')).toBeDefined()

    const fromVault = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        direction: 'treasury_to_player',
        toCharacterId: c2.id,
        itemId: legacyItem.id,
      })
    expect(fromVault.status).toBe(200)
    expect(getCharacter(p2Email, c2.id)?.inventory.some((i) => i.name === 'Chave da Cripta')).toBe(true)
  })
})
