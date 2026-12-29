import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import { referenceRowToEntityCandidate } from '../../backend/src/services/catalogSync.js'
import {
  closeMesaEncounter,
  createEntity,
  createScheduledSession,
  ensureHandoutForScheduledSession,
  listPublishedForArchive,
  listPublishedForBestiary,
  listPublishedForShop,
  publishEntity,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { entityFromDbRow } from '../../backend/src/services/catalogEntitiesDb.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  applyCharacterXp,
  getCharacter,
  getProfile,
  performInventoryItemAction,
  resetProfilesForTests,
  spendCharacterPendingReward,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests, upsertReference } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import { initialVirtuesForClass, validateAptitudeSpecialties } from '../../backend/src/services/characterCreationRules.js'
import { migrateCharacterSheet } from '../../backend/src/services/characterMigration.js'
import { evaluateSubclassesForCharacter } from '../../backend/src/services/subclassCatalog.js'
import {
  computeEncounterXp,
  computeQuotedTotalPriceParts,
  isGrimoireEntryAllowedForCharacter,
  parseOfferPriceText,
} from '../../backend/src/services/rpgRulesEngine.js'

const PLAYER_EMAIL = 'phase5a.player@ci.local'
const NARRATOR_EMAIL = 'phase5a.narrator@ci.local'

describe('Fase 5A — Bestiário, Grimório, XP, Mercado/Posse, Aptidões/Subclasses e Criação (Seções 8–12)', () => {
  let playerToken: string
  let narratorToken: string

  beforeEach(() => {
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
    playerToken = `Bearer ${signDevToken(PLAYER_EMAIL, 'Jogador 5A', 'player').accessToken}`
    narratorToken = `Bearer ${signDevToken(NARRATOR_EMAIL, 'Narrador 5A', 'narrator').accessToken}`
  })

  it('8.1 Bestiário: monstros não viram relíquias, mantêm Classificado, preservam 6 perigos e Fase 2', async () => {
    const levels = [
      ['Baixo', 'comum', 'Baixo'],
      ['Médio', 'perigoso', 'Médio'],
      ['Alto', 'letal', 'Alto'],
      ['Extremo', 'letal', 'Extremo'],
      ['Lendário', 'cataclismico', 'Lendário'],
      ['Calamidade', 'cataclismico', 'Calamidade'],
    ] as const

    for (const [rawDanger, expectedInternal, expectedLabel] of levels) {
      const candidate = referenceRowToEntityCandidate('monster_type', {
        name: `Criatura ${rawDanger}`,
        description: 'Ameaça sintética',
        metadata: {
          danger: rawDanger,
          hp: '120',
          publishToPlayers: 'Sim',
          phases: '2',
          phase2Posture: 'Fúria Final',
          phase2TriggerText: 'Ao chegar a 0 HP',
          phase2Abilities: 'Grito Abissal; Golpe Duplo',
          phase2Resistances: 'Imune a veneno',
          phase2HpBonus: '30',
        },
      })
      expect(candidate).toBeTruthy()
      expect(candidate!.archiveCategory).toBeUndefined()
      expect(candidate!.classification).toBe('monster')
      expect(candidate!.bestiaryTier).toBe('classified')
      expect(candidate!.threatLevel).toBe(expectedInternal)
      expect(candidate!.threatLevelLabel).toBe(expectedLabel)
      expect(candidate!.phase2Name).toBe('Fúria Final')
      expect(candidate!.phase2TriggerText).toBe('Ao chegar a 0 HP')
      expect(candidate!.phase2Abilities).toEqual(['Grito Abissal', 'Golpe Duplo'])
      expect(candidate!.phase2Resistances).toBe('Imune a veneno')
      expect(candidate!.phase2HpBonus).toBe(30)
    }

    // Reparo de registro legado lido do banco onde monstro tinha archive_category = 'relics'
    const repaired = entityFromDbRow({
      id: 'm-legacy-1',
      kind: 'monster',
      name: 'Aberração Antiga',
      description: 'Legado',
      visibility: 'published',
      archive_category: 'relics',
      classification: 'relic',
      payload: { kind: 'monster', threatLevelLabel: 'Lendário', threatLevel: 'cataclismico' },
    })
    expect(repaired?.kind).toBe('monster')
    expect(repaired?.classification).toBe('monster')
    expect(repaired?.archiveCategory).toBeUndefined()
    expect(repaired?.bestiaryTier).toBe('classified')

    // Publicar monstro nunca o inclui em Relíquias
    const createdMonster = await createEntity({
      kind: 'monster',
      name: 'Hidra Sintética',
      description: 'Bestiário teste',
      visibility: 'draft',
      bestiaryTier: 'classified',
      threatLevel: 'cataclismico',
      threatLevelLabel: 'Calamidade',
      hpMax: 200,
    })
    await publishEntity(createdMonster.id)
    expect(listPublishedForArchive('relics').some((e) => e.id === createdMonster.id)).toBe(false)
    expect(listPublishedForBestiary('classified', NARRATOR_EMAIL, undefined, 'narrator').some((e) => e.id === createdMonster.id)).toBe(true)
    expect(listPublishedForBestiary('known', PLAYER_EMAIL, undefined, 'player').some((e) => e.id === createdMonster.id)).toBe(false)
  })

  it('8.2 Grimório: respeita Classificação independente de preço e retorna { accessible, entries } filtrado', async () => {
    const grimCandidate = referenceRowToEntityCandidate('grimoire', {
      name: 'Rito do Véu Rubro',
      description: 'Ritual vampírico',
      metadata: {
        classification: 'Grimório',
        price: '10 Prata',
        suggestedClass: 'Necromante',
        especie: 'Vampiro',
        publishToPlayers: 'Sim',
      },
    })
    const relicCandidate = referenceRowToEntityCandidate('grimoire', {
      name: 'Cálice de Sangue Antigo',
      description: 'Relíquia',
      metadata: { classification: 'Relíquia', price: '5 Ouro', publishToPlayers: 'Sim' },
    })
    const amuletCandidate = referenceRowToEntityCandidate('grimoire', {
      name: 'Amuleto da Vigília',
      description: 'Amuleto',
      metadata: { classification: 'Amuleto', price: '3 Prata', publishToPlayers: 'Sim' },
    })

    expect(grimCandidate).toMatchObject({ kind: 'archive', archiveCategory: 'rituals', classification: 'grimoire' })
    expect(relicCandidate).toMatchObject({ kind: 'archive', archiveCategory: 'relics', classification: 'relic' })
    expect(amuletCandidate).toMatchObject({ kind: 'archive', archiveCategory: 'chronicles', classification: 'amulet' })

    // Rejeita entradas não-grimório e respeita suggestedClass/especie/religiao
    const knightRes = isGrimoireEntryAllowedForCharacter(
      { name: 'Rito Sombrio', kind: 'grimoire', metadata: { suggestedClass: 'Necromante', religiao: 'Trevas' } },
      { species: 'Mortal', characterClass: 'Cavaleiro', religion: 'Luz', level: 5 },
    )
    expect(knightRes.visible).toBe(false)

    await createEntity({ ...grimCandidate!, visibility: 'published' })
    await createEntity({ ...relicCandidate!, visibility: 'published' })

    const vampire = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Vlad Necromante',
      species: 'Vampiro',
      clan: 'Cappadocian',
      characterClass: 'Necromante',
      level: 5,
      isPrimary: true,
      hp: { current: 20, max: 20 },
    })
    const mortalKnight = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Sir Aldric',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 5,
      isPrimary: false,
      hp: { current: 20, max: 20 },
    })

    const vampRes = await request(app)
      .get(`/api/v1/me/characters/${vampire.id}/grimoire`)
      .set('Authorization', playerToken)
      .expect(200)
    expect(vampRes.body.accessible).toBe(true)
    expect(vampRes.body.entries.map((e: { name: string }) => e.name)).toContain('Rito do Véu Rubro')
    expect(vampRes.body.entries.map((e: { name: string }) => e.name)).not.toContain('Cálice de Sangue Antigo')

    const knightApiRes = await request(app)
      .get(`/api/v1/me/characters/${mortalKnight.id}/grimoire`)
      .set('Authorization', playerToken)
      .expect(200)
    expect(knightApiRes.body).toEqual({ accessible: false, entries: [] })
  })

  it('8.3 & 8.4 Encontro e XP: Horda grande (+35%), XP total vs progresso e trava de Fase 2 no fechamento', async () => {
    const hordaGrande = computeEncounterXp({
      threats: Array.from({ length: 10 }, () => ({ baseXp: 20 })),
      multiplierKey: 'horda_grande',
      playerCount: 6,
    })
    expect(hordaGrande).toMatchObject({ xpBase: 200, bonusPercent: 35, xpTotal: 270, xpPerPlayer: 45 })

    expect(computeEncounterXp({ threats: [{ baseXp: 70 }], multiplierKey: 'padrao', playerCount: 6 }).xpPerPlayer).toBe(11)
    expect(computeEncounterXp({ threats: [{ baseXp: 70 }], multiplierKey: 'padrao', playerCount: 0 }).xpPerPlayer).toBe(0)
    expect(computeEncounterXp({ threats: [{ baseXp: 3 }], multiplierKey: 'padrao', playerCount: 6 }).xpPerPlayer).toBe(0)

    // XP total separado do progresso no nível
    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Novato XP',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      xp: { current: 0, toNext: 50 },
    })
    const leveled = await applyCharacterXp(PLAYER_EMAIL, ch.id, 60)
    expect(leveled?.level).toBe(2)
    expect(leveled?.xp).toEqual({ current: 10, toNext: 75, total: 60 })
    expect(getProfile(PLAYER_EMAIL)?.accountMetrics.totalXp).toBe(60)

    // Chefe 2 fases com 0 HP na fase 1 não pode ser liquidado antes da Fase 2
    const session = await createScheduledSession(
      {
        title: 'Sessão Fase 2',
        scheduledAt: new Date(Date.now() - 10_000).toISOString(),
        narratorEmail: NARRATOR_EMAIL,
        chronicleName: 'Beladona',
      },
      { email: NARRATOR_EMAIL, displayName: 'Narrador', role: 'narrator' },
    )
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email: PLAYER_EMAIL,
          displayName: 'Jogador 5A',
          characterId: ch.id,
          characterName: ch.name,
          joinedAt: new Date().toISOString(),
        },
      ],
    })
    const handout = await ensureHandoutForScheduledSession(session.id)
    handout!.sceneThreats = [
      {
        id: 'boss-inst-1',
        entityId: 'boss-ent-1',
        name: 'Lorde Duplo',
        hpCurrent: 0,
        hpMax: 80,
        baseXp: 100,
        hasPhase2: true,
        activePhase: 1,
      },
    ]

    await expect(
      closeMesaEncounter(
        session.id,
        { email: NARRATOR_EMAIL, displayName: 'Narrador', role: 'narrator' },
        { threatIds: ['boss-inst-1'], multiplierKey: 'horda_grande' },
      ),
    ).rejects.toThrow(/Fase 2/i)
  })

  it('9 & 9.1 Mercado: Anti-Veneno não vira consumível, alimentos sem duplicata, Moedas de Sangue Sob consulta, cotação unificada e posse real', async () => {
    const antiArmor = referenceRowToEntityCandidate('equipment_type', {
      name: 'Manto Anti-Veneno',
      description: 'Protege contra toxinas',
      metadata: { category: 'Anti-Veneno', type: 'Armadura leve', price: '10 Prata', publishToPlayers: 'Sim' },
    })
    expect(antiArmor).toMatchObject({ kind: 'equipment', shopCategory: 'gear' })

    const foodEnt = await createEntity({
      kind: 'consumable',
      shopCategory: 'food',
      consumableKind: 'food',
      name: 'Pão de Centeio',
      description: 'Alimento',
      visibility: 'published',
      priceCopper: 5,
    })
    expect(listPublishedForShop('food').some((e) => e.id === foodEnt.id)).toBe(true)
    expect(listPublishedForShop('consumables').some((e) => e.id === foodEnt.id)).toBe(false)

    // Preços não monetários não viram Bronze
    const bloodPrice = parseOfferPriceText('5 Moedas de Sangue')
    expect(bloodPrice).toMatchObject({ consultationOnly: true, currencyKind: 'blood_coins' })
    expect(bloodPrice.priceCopper).toBeUndefined()

    const altPrice = parseOfferPriceText('2 Ouro ou 50 Prata')
    expect(altPrice).toMatchObject({ consultationOnly: true, currencyKind: 'alternative' })
    expect(altPrice.priceGold).toBeUndefined()
    expect(altPrice.priceSilver).toBeUndefined()

    const contractPrice = parseOfferPriceText('1 Contrato Selado')
    expect(contractPrice).toMatchObject({ consultationOnly: true, currencyKind: 'contract' })
    expect(contractPrice.priceCopper).toBeUndefined()

    // Cotação unificada: 2x 3 Prata com -15% = floor(6 * 0.85) = 5 Prata
    const quote = computeQuotedTotalPriceParts([{ coin: 'silver', amount: 3 }], 2, 15)
    expect(quote.finalParts).toEqual([{ coin: 'silver', amount: 5 }])

    // Fluxo completo: comprar Poção (15 -> 14), verificar ownedByYou = 1, consumir -> ownedByYou = 0, accountPurchasedTotal = 1, estoque = 14
    const potion = await createEntity({
      kind: 'consumable',
      shopCategory: 'consumables',
      consumableKind: 'daily',
      name: 'Poção Menor de Vida',
      description: 'Restaura 4 HP',
      visibility: 'published',
      priceSilver: 3,
      healHp: 4,
      stockTotal: 15,
    })
    const bloodOffer = await createEntity({
      kind: 'equipment',
      shopCategory: 'gear',
      name: 'Adaga de Pacto',
      description: 'Negociada por Moedas de Sangue',
      visibility: 'published',
      priceText: '3 Moedas de Sangue',
      consultationOnly: true,
      stockTotal: 2,
    })

    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Alquimista 5A',
      species: 'Mortal',
      characterClass: 'Alquimista',
      level: 2,
      isPrimary: true,
      hp: { current: 1, max: 10 },
      identity: {
        faith: null,
        house: null,
        nature: null,
        demeanor: null,
        concept: null,
        residence: null,
        patrons: [],
        craftFamilies: ['Saúde e Herbalismo'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Saúde e Herbalismo',
            craftKey: 'boticario',
            craftName: 'Boticário',
            competenceKey: 'medicina',
            role: 'primary',
            specialtyLevel: 1,
            knowledgePoints: 0,
          },
        ],
        craftDiscountGrants: [
          {
            id: 'grant-5a-herbs',
            family: 'Saúde e Herbalismo',
            npcName: 'Boticária Helga',
            missionTitle: 'Colheita Noturna',
            basePercent: 8,
            npcAffinity: 3,
            missionsCompleted: 3,
            grantedAt: '2026-12-20T20:00:00.000Z',
          },
        ],
        editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
      },
    })
    const session = await createScheduledSession(
      {
        title: 'Mesa Mercado 5A',
        scheduledAt: new Date(Date.now() - 10_000).toISOString(),
        narratorEmail: NARRATOR_EMAIL,
        chronicleName: 'Beladona',
      },
      { email: NARRATOR_EMAIL, displayName: 'Narrador', role: 'narrator' },
    )
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email: PLAYER_EMAIL,
          displayName: 'Jogador 5A',
          characterId: ch.id,
          characterName: ch.name,
          joinedAt: new Date().toISOString(),
        },
      ],
    })
    await creditCoins(PLAYER_EMAIL, 'silver', 20, 'Saldo inicial teste', { characterId: ch.id })

    // Bloqueio de oferta Sob consulta
    await request(app)
      .post('/api/v1/wallets/shop/buy')
      .set('Authorization', playerToken)
      .send({ entityId: bloodOffer.id, characterId: ch.id, sessionId: session.id, quantity: 1 })
      .expect(400)

    // Cotação via shop-stock para qty=2 deve retornar 5 Prata (igual ao servidor)
    const stockQuote = await request(app)
      .get(`/api/v1/wallets/shop-stock/${potion.id}?characterId=${ch.id}&sessionId=${session.id}&quantity=2`)
      .set('Authorization', playerToken)
      .expect(200)
    expect(stockQuote.body.quotedTotalSilver).toBe(5)
    expect(stockQuote.body.ownedByYou).toBe(0)

    // Comprar 1 poção -> estoque 14, ownedByYou 1
    const bought = await request(app)
      .post('/api/v1/wallets/shop/buy')
      .set('Authorization', playerToken)
      .send({ entityId: potion.id, characterId: ch.id, sessionId: session.id, quantity: 1 })
      .expect(200)
    expect(bought.body.remaining).toBe(14)
    expect(bought.body.ownedByYou).toBe(1)

    const invItem = getCharacter(PLAYER_EMAIL, ch.id)!.inventory![0]!
    await performInventoryItemAction({
      email: PLAYER_EMAIL,
      characterId: ch.id,
      itemId: invItem.id,
      action: 'consume',
      sessionId: session.id,
    })

    // Após consumir -> ownedByYou 0, accountPurchasedTotal 1, estoque continua 14
    const afterConsume = await request(app)
      .get(`/api/v1/wallets/shop-stock/${potion.id}?characterId=${ch.id}&sessionId=${session.id}`)
      .set('Authorization', playerToken)
      .expect(200)
    expect(afterConsume.body.ownedByYou).toBe(0)
    expect(afterConsume.body.accountPurchasedTotal).toBe(1)
    expect(afterConsume.body.remaining).toBe(14)
  })

  it('10, 10.1, 11 e 12: aliases de aptidão, requisitos de subclasse, migração 7->6 sem bônus racial presumido, Hidra bloqueada e Ladrão=Ladino', async () => {
    // 10: aliases centralizados em validateAptitudeSpecialties
    expect(() =>
      validateAptitudeSpecialties({
        specialties: { erudicao: ['História Feudal'], armas_brancas: ['Espadas Longas'] },
        balanceStats: { academicos: 2, armasBrancas: 3 },
        enforceMinDots: 1,
      }),
    ).not.toThrow()

    // 10.1: Subclasse exige atributo E aptidão + escolha única bloqueia troca
    await upsertReference({
      kind: 'subclass',
      itemKey: 'bastiao_muralha',
      name: 'Bastião da Muralha',
      className: 'Cavaleiro',
      metadata: { requirements: 'Vigor 3 e Esquiva 2', unlockLevel: '5', religion: 'Qualquer' },
    })
    await upsertReference({
      kind: 'subclass',
      itemKey: 'cacador_gigantes',
      name: 'Caçador de Gigantes',
      className: 'Berserker',
      metadata: { requirements: 'Força 3', unlockLevel: '5', religion: 'Qualquer' },
    })

    const evalLow = await evaluateSubclassesForCharacter({
      className: 'Cavaleiro',
      attributes: { vigor: 3, esquiva: 1 },
      level: 5,
    })
    expect(evalLow[0]?.eligible).toBe(false)
    expect(evalLow[0]?.missingRequirements.join(' ')).toMatch(/Esquiva 2/i)

    const evalOk = await evaluateSubclassesForCharacter({
      className: 'Cavaleiro',
      attributes: { vigor: 3, esquiva: 2 },
      level: 5,
    })
    expect(evalOk[0]?.eligible).toBe(true)

    const knight = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Cavaleiro Nv5',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 5,
      isPrimary: true,
      hp: { current: 20, max: 20 },
      balanceStats: { vigor: 3, esquiva: 2 },
      pendingRewards: { aptitudePoints: 0, attributePoints: 0, pendingPrimarySubclass: true, pendingSecondarySubclass: false },
    })
    const chosen = await spendCharacterPendingReward(PLAYER_EMAIL, knight.id, {
      kind: 'primary_subclass',
      subclass: 'Bastião da Muralha',
    })
    expect(chosen.subclass).toBe('Bastião da Muralha')
    await expect(
      spendCharacterPendingReward(PLAYER_EMAIL, knight.id, {
        kind: 'primary_subclass',
        subclass: 'Caçador de Gigantes',
      }),
    ).rejects.toThrow(/já foi escolhida/i)

    // 11: Migração — nível 1 criado com 7 aptidões (sem evolução) cai para 6 (mesmo Humano/Elfo); preserva 7 com estudo aplicado
    const trimmed = migrateCharacterSheet({
      id: 'mig-lv1-excess',
      name: 'Humano Inflado',
      species: 'Humano',
      level: 1,
      hp: { current: 10, max: 10 },
      balanceStats: { armasBrancas: 4, esquiva: 3 },
      statsAuditVersion: 1,
    })
    expect((trimmed.balanceStats?.armasBrancas ?? 0) + (trimmed.balanceStats?.esquiva ?? 0)).toBe(6)
    expect(trimmed.balanceStats?.armasBrancas).toBe(3)
    expect(migrateCharacterSheet(trimmed).balanceStats).toEqual(trimmed.balanceStats)

    const preserved = migrateCharacterSheet({
      id: 'mig-lv1-study',
      name: 'Caçador Estudioso',
      species: 'Humano',
      level: 1,
      hp: { current: 10, max: 10 },
      balanceStats: { investigacao: 4, sobrevivencia: 3 },
      studyGrants: [
        {
          id: 'sg-1',
          grantKey: 'k-1',
          studyId: 'st-1',
          milestoneId: 'm-1',
          orderKey: 'ordem_teste',
          targetLabel: 'Investigação',
          targetKind: 'aptitude',
          targetKey: 'investigacao',
          beforeValue: 3,
          delta: 1,
          afterValue: 4,
          status: 'applied',
          approvedBy: NARRATOR_EMAIL,
          approvedAt: new Date().toISOString(),
        },
      ],
    })
    expect((preserved.balanceStats?.investigacao ?? 0) + (preserved.balanceStats?.sobrevivencia ?? 0)).toBe(7)

    // 12: Ladrão == Ladino (+2 Coragem) e rejeição de espécie não jogável (Hidra)
    expect(initialVirtuesForClass('Ladrão')).toEqual({ conscience: 0, selfControl: 0, courage: 2 })
    await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerToken)
      .send({
        name: 'Hidra Invalida',
        species: 'Outras espécies · Hidra',
        characterClass: 'Cavaleiro',
        hp: { current: 10, max: 10 },
      })
      .expect(400)
  })
})
