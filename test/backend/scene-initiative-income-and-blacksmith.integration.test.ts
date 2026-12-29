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
import {
  getCharacter,
  grantCharacterCraftDiscount,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests, writeRules } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'

const narratorEmail = 'mestre.etapa4@ci.local'
const p1Email = 'p1.etapa4@ci.local'
const p2Email = 'p2.etapa4@ci.local'

describe('Valdombra 1242 — Etapa 4 Backend: Iniciativa da Cena, Renda de Ofício e Ferreiro -15%', () => {
  let narratorToken: string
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
    narratorToken = signDevToken(narratorEmail, 'Mestre Etapa 4', 'narrator').accessToken
    p1Token = signDevToken(p1Email, 'Jogadora 1', 'player').accessToken
  })

  it('T12: rola iniciativa da cena (PCs + ameaças) respeitando uniform e by_class e persiste ordem ordenada', async () => {
    const duelist = await upsertCharacter(p1Email, {
      name: 'Isolde Duelista',
      species: 'Mortais',
      characterClass: 'Duelista',
      level: 2,
      isPrimary: true,
      hp: { current: 12, max: 12 },
      balanceStats: { destreza: 4, raciocinio: 2, percepcao: 1 },
    })
    const hunter = await upsertCharacter(p2Email, {
      name: 'Corvo Caçador',
      species: 'Mortais',
      characterClass: 'Caçador',
      level: 2,
      isPrimary: true,
      hp: { current: 12, max: 12 },
      balanceStats: { percepcao: 3, raciocinio: 1, destreza: 2 },
    })

    const session = await createScheduledSession({
      title: 'Emboscada na Ponte',
      scheduledAt: '2026-12-20T21:00:00.000Z',
      narratorEmail,
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        { email: p1Email, displayName: 'Jogadora 1', characterId: duelist.id, characterName: duelist.name, joinedAt: '2026-12-20T21:00:00.000Z' },
        { email: p2Email, displayName: 'Jogador 2', characterId: hunter.id, characterName: hunter.name, joinedAt: '2026-12-20T21:00:00.000Z' },
      ],
    })

    const monster = await createEntity({
      kind: 'monster',
      name: 'Lobo Espectral',
      description: 'Predador das brumas.',
      hpMax: 20,
      manaMax: 0,
      creatureStats: { for: 3, des: 3, vig: 2, int: 1, sab: 2, car: 1 },
    })
    await publishEntity(monster.id)
    await addSceneThreat(session.id, monster.id, { email: narratorEmail, role: 'narrator' })

    // Modo por classe (padrão)
    const byClass = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/roll-initiative`)
      .set('Authorization', `Bearer ${narratorToken}`)
      .send({ mode: 'by_class' })
      .expect(200)

    expect(byClass.body.mode).toBe('by_class')
    expect(byClass.body.entries).toHaveLength(3)
    const isoldeEntry = byClass.body.entries.find((e: { label: string }) => e.label === 'Isolde Duelista')
    const corvoEntry = byClass.body.entries.find((e: { label: string }) => e.label === 'Corvo Caçador')
    const wolfEntry = byClass.body.entries.find((e: { label: string }) => e.label === 'Lobo Espectral')
    expect(isoldeEntry).toMatchObject({ formula: '1d20 + Destreza + 2', modifier: 6 })
    expect(corvoEntry).toMatchObject({ formula: '1d20 + Percepção + 2', modifier: 5 })
    expect(wolfEntry).toMatchObject({ formula: '1d20 + Raciocínio', modifier: 2 })

    // Verifica ordenação decrescente
    const totals = byClass.body.entries.map((e: { total: number }) => e.total)
    for (let i = 1; i < totals.length; i++) {
      expect(totals[i - 1]).toBeGreaterThanOrEqual(totals[i])
    }
    const handout = await ensureHandoutForScheduledSession(session.id)
    expect(handout?.initiativeOrder).toEqual(byClass.body.initiativeOrder)

    // Modo regra única (uniform)
    writeRules({ initiativeRule: 'uniform' })
    const uniform = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/roll-initiative`)
      .set('Authorization', `Bearer ${narratorToken}`)
      .send({})
      .expect(200)
    expect(uniform.body.mode).toBe('uniform')
    for (const entry of uniform.body.entries) {
      expect(entry.formula).toBe('1d20 + Raciocínio')
    }
  })

  it('T12: credita Renda de Ofício aos personagens elegíveis com idempotência e ignora fichas legadas sem ofício', async () => {
    const smith = await upsertCharacter(p1Email, {
      name: 'Mestre Ferreiro',
      species: 'Mortais',
      characterClass: 'Artífice',
      level: 2,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      identityPatch: {
        craftFamilies: ['Saúde e Herbalismo'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Saúde e Herbalismo',
            craftKey: 'herbalista',
            craftName: 'Herbalista',
            competenceKey: 'medicina',
            role: 'primary',
          },
        ],
      },
    })
    const legacyNoCraft = await upsertCharacter(p2Email, {
      name: 'Andarilho Legado',
      species: 'Vampiro',
      level: 2,
      isPrimary: true,
      hp: { current: 10, max: 10 },
    })

    const session = await createScheduledSession({
      title: 'Intervalo na Estalagem',
      scheduledAt: '2026-12-20T22:00:00.000Z',
      narratorEmail,
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        { email: p1Email, displayName: 'Jogadora 1', characterId: smith.id, characterName: smith.name, joinedAt: '2026-12-20T22:00:00.000Z' },
        { email: p2Email, displayName: 'Jogador 2', characterId: legacyNoCraft.id, characterName: legacyNoCraft.name, joinedAt: '2026-12-20T22:00:00.000Z' },
      ],
    })

    const opId = 'op-renda-oficio-123456'
    const first = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/grant-craft-income`)
      .set('Authorization', `Bearer ${narratorToken}`)
      .send({ operationId: opId })
      .expect(200)

    expect(first.body.credited).toHaveLength(1)
    expect(first.body.credited[0]).toMatchObject({
      characterId: smith.id,
      family: 'Saúde e Herbalismo',
      coin: 'silver',
    })
    expect(first.body.credited[0].amount).toBeGreaterThanOrEqual(2)
    expect(first.body.credited[0].amount).toBeLessThanOrEqual(4)
    expect(first.body.skipped).toHaveLength(1)
    expect(first.body.skipped[0].characterId).toBe(legacyNoCraft.id)

    const silverAfterFirst = getCourtWallet(p1Email).silver
    expect(silverAfterFirst).toBe(first.body.credited[0].amount)
    expect(getCourtWallet(p2Email)).toMatchObject({ gold: 0, silver: 0, bronze: 0, copper: 0 })
    expect(getCharacter(p1Email, smith.id)?.history?.[0]?.title).toMatch(/Renda de Ofício/i)

    // Replay com mesmo operationId não duplica o crédito
    const replay = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/grant-craft-income`)
      .set('Authorization', `Bearer ${narratorToken}`)
      .send({ operationId: opId })
      .expect(200)
    expect(replay.body.credited[0].amount).toBe(first.body.credited[0].amount)
    expect(getCourtWallet(p1Email).silver).toBe(silverAfterFirst)
  })

  it('T10: Ferreiro da sessão expõe desconto de 15% nos insumos compatíveis com o ofício do personagem sentado', async () => {
    const herbalist = await upsertCharacter(p1Email, {
      name: 'Herbalista da Corte',
      species: 'Mortais',
      characterClass: 'Alquimista',
      level: 2,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      identityPatch: {
        craftFamilies: ['Saúde e Herbalismo'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Saúde e Herbalismo',
            craftKey: 'herbalista',
            craftName: 'Herbalista',
            competenceKey: 'medicina',
            role: 'primary',
          },
        ],
      },
    })
    const session = await createScheduledSession({
      title: 'Feira Noturna',
      scheduledAt: '2026-12-20T22:00:00.000Z',
      narratorEmail,
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        { email: p1Email, displayName: 'Jogadora 1', characterId: herbalist.id, characterName: herbalist.name, joinedAt: '2026-12-20T22:00:00.000Z' },
      ],
    })
    const potion = await createEntity({
      kind: 'consumable',
      shopCategory: 'consumables',
      name: 'Unguento de Ervas',
      description: 'Cura ferimentos leves.',
      rarity: 'comum',
      priceCopper: 20,
    })
    await publishEntity(potion.id)

    // Sem missão de NPC concluída: 0% no Ferreiro
    const ferreiroBefore = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/ferreiro?characterId=${herbalist.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
      .expect(200)
    const itemBefore = ferreiroBefore.body.commerce.find((c: { id: string }) => c.id === potion.id)
    expect(itemBefore).toMatchObject({
      priceCopper: 20,
      discountPercent: 0,
      discountedPriceCopper: 20,
    })

    // Após 1ª missão de NPC (base 5%, afinidade 0): -5% (20 -> 19 bronze)
    await grantCharacterCraftDiscount(p1Email, herbalist.id, {
      family: 'Saúde e Herbalismo',
      npcName: 'Boticária Marta',
      missionTitle: 'Ervas da Encosta',
      basePercent: 5,
    })
    const ferreiroBase = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/ferreiro?characterId=${herbalist.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
      .expect(200)
    const itemBase = ferreiroBase.body.commerce.find((c: { id: string }) => c.id === potion.id)
    expect(itemBase).toMatchObject({
      priceCopper: 20,
      discountPercent: 5,
      discountCraftName: 'Herbalista',
      discountSourceNpcName: 'Boticária Marta',
      discountedPriceCopper: 19,
    })

    // Evolução até o teto de 15% (base 9% + afinidade 3 [+6%] = 15%)
    await grantCharacterCraftDiscount(p1Email, herbalist.id, {
      family: 'Saúde e Herbalismo',
      npcName: 'Boticária Marta',
      missionTitle: 'Antídoto Real',
      basePercent: 9,
      setAffinity: 3,
    })

    const ferreiro = await request(app)
      .get(`/api/v1/court/sessions/${session.id}/ferreiro?characterId=${herbalist.id}`)
      .set('Authorization', `Bearer ${p1Token}`)
      .expect(200)

    const item = ferreiro.body.commerce.find((c: { id: string }) => c.id === potion.id)
    expect(item).toMatchObject({
      priceCopper: 20,
      discountPercent: 15,
      discountCraftName: 'Herbalista',
      discountSourceNpcName: 'Boticária Marta',
      discountedPriceCopper: 17,
    })
  })
})
