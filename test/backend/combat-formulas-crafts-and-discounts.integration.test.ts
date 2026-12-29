import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  resetDocumentRevisionsForTests,
  setRemoteDocumentBackendForTests,
} from '../../backend/src/services/campaignDocuments.js'
import {
  completeNpcMission,
  createEntity,
  createScheduledSession,
  offerNpcMission,
  publishEntity,
  resetEntitiesForTests,
  resetSessionsForTests,
  respondNpcMission,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import { creditCoins, getCourtWallet, resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { resetIdempotencyStoreForTests } from '../../backend/src/services/idempotencyStore.js'
import { resetOperationsForTests } from '../../backend/src/services/operationLog.js'
import {
  applyCharacterXp,
  getCharacter,
  grantCharacterCraftDiscount,
  performInventoryItemAction,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { resetReferenceCatalogForTests, upsertReference } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { buyAtTable } from '../../backend/src/services/shopPurchase.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import * as BackendRules from '../../backend/src/services/rpgRulesEngine.js'
import * as FrontendRules from '../../frontend/src/lib/rpgRulesEngine.js'

const playerEmail = 'etapa2.jogador@ci.local'

describe('Valdombra 1242 — Etapa 2: Fórmulas de Combate, Ofícios e Desconto 15%', () => {
  let playerToken: string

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
    playerToken = signDevToken(playerEmail, 'Jogador Etapa 2', 'player').accessToken
  })

  it('mantém paridade total entre backend e frontend para fórmulas de HP, Mana, CA, Iniciativa e Ofícios', () => {
    const attrs = { forca: 2, destreza: 4, vigor: 3, inteligencia: 2, raciocinio: 5, percepcao: 3 }
    expect(BackendRules.computeMaxHp(10, attrs)).toBe(13)
    expect(FrontendRules.computeMaxHp(10, attrs)).toBe(13)

    // Fé e Ritos & Natureza usam Raciocínio; demais usam Inteligência
    expect(BackendRules.computeMaxMana(8, 'Clérigo', attrs)).toBe(13)
    expect(FrontendRules.computeMaxMana(8, 'Clérigo', attrs)).toBe(13)
    expect(BackendRules.computeMaxMana(8, 'Exorcista', attrs)).toBe(13)
    expect(BackendRules.computeMaxMana(8, 'Druida', attrs)).toBe(13)
    expect(BackendRules.computeMaxMana(8, 'Xamã', attrs)).toBe(13)
    expect(BackendRules.computeMaxMana(8, 'Elementalista', attrs)).toBe(10)
    expect(FrontendRules.computeMaxMana(8, 'Elementalista', attrs)).toBe(10)
    expect(BackendRules.computeMaxMana(6, 'Alquimista', attrs)).toBe(8)

    // CA = caBaseRoll + bônus defensivo equipado (nunca soma Destreza automaticamente)
    const inv = [
      { name: 'Cota de Malha', category: 'armor', slot: 'torso', rarity: 'incomum', equipped: true, status: 'ok' }, // +2
      { name: 'Elmo de Ferro', category: 'armor', slot: 'head', rarity: 'raro', equipped: true, status: 'ok' }, // +2
      { name: 'Escudo Quebrado', category: 'armor', slot: 'hands', rarity: 'ancestral', equipped: true, status: 'broken' }, // 0
      { name: 'Armadura na Mochila', category: 'armor', slot: 'torso', rarity: 'raro', equipped: false, status: 'ok' }, // 0
      { name: 'Amuleto Rúnico', category: 'trinket', slot: 'accessory', rarity: 'comum', equipped: true, status: 'ok', statsLabel: '+1 CA' }, // +1 explícito
    ]
    expect(BackendRules.computeArmorClassFromState({ caBaseRoll: 8, inventory: inv })).toEqual({
      base: 4,
      bonus: 5,
      total: 9,
      hasBaseRoll: true,
    })
    expect(FrontendRules.computeArmorClassFromState({ caBaseRoll: 8, inventory: inv })).toEqual({
      base: 4,
      bonus: 5,
      total: 9,
      hasBaseRoll: true,
    })

    // Verifica todas as raridades para armadura/escudo e elmo/acessório
    expect(BackendRules.computeEquipmentDefenseBonus({ category: 'armor', slot: 'torso', rarity: 'comum', equipped: true })).toBe(1)
    expect(BackendRules.computeEquipmentDefenseBonus({ category: 'armor', slot: 'torso', rarity: 'incomum', equipped: true })).toBe(2)
    expect(BackendRules.computeEquipmentDefenseBonus({ category: 'armor', slot: 'hands', name: 'Escudo Pesado', rarity: 'raro', equipped: true })).toBe(3)
    expect(BackendRules.computeEquipmentDefenseBonus({ category: 'armor', slot: 'torso', rarity: 'ancestral', equipped: true })).toBe(4)
    expect(BackendRules.computeEquipmentDefenseBonus({ category: 'armor', slot: 'head', rarity: 'comum', equipped: true })).toBe(1)
    expect(BackendRules.computeEquipmentDefenseBonus({ category: 'armor', slot: 'head', rarity: 'raro', equipped: true })).toBe(2)
  })

  it('calcula Iniciativa nos modos uniform e by_class com fallback de NPC e desempate por Raciocínio e Destreza', () => {
    const attrs = { raciocinio: 2, destreza: 4, percepcao: 3 }

    const uniformDuelist = BackendRules.computeInitiativeSpec({
      mode: 'uniform',
      characterClass: 'Duelista',
      attributes: attrs,
    })
    expect(uniformDuelist).toMatchObject({ formula: '1d20 + Raciocínio', attribute: 'raciocinio', classBonus: 0, modifier: 2 })

    const classDuelist = BackendRules.computeInitiativeSpec({
      mode: 'by_class',
      characterClass: 'Duelista',
      attributes: attrs,
    })
    expect(classDuelist).toMatchObject({ formula: '1d20 + Destreza + 2', attribute: 'destreza', classBonus: 2, modifier: 6 })

    const classHunter = BackendRules.computeInitiativeSpec({
      mode: 'by_class',
      characterClass: 'Caçador',
      attributes: attrs,
    })
    expect(classHunter).toMatchObject({ formula: '1d20 + Percepção + 2', attribute: 'percepcao', classBonus: 2, modifier: 5 })

    // NPC / Monstro sem classe usa 1d20 + Raciocínio mesmo em by_class
    const npcInit = BackendRules.computeInitiativeSpec({
      mode: 'by_class',
      characterClass: null,
      attributes: { raciocinio: 3, destreza: 5 },
    })
    expect(npcInit).toMatchObject({ formula: '1d20 + Raciocínio', attribute: 'raciocinio', modifier: 3 })

    // Desempate: total desc -> Raciocínio desc -> Destreza desc
    const sorted = [
      { label: 'C', total: 15, raciocinio: 2, destreza: 4 },
      { label: 'A', total: 15, raciocinio: 4, destreza: 1 },
      { label: 'B', total: 15, raciocinio: 2, destreza: 5 },
      { label: 'D', total: 18, raciocinio: 1, destreza: 1 },
    ].sort(BackendRules.compareInitiativeEntries)
    expect(sorted.map((e) => e.label)).toEqual(['D', 'A', 'B', 'C'])
  })

  it('sobe de nível rolando Dado HP da classe + Vigor e preserva sobrescrita explícita de subclasse e fallback legado', async () => {
    const knight = await upsertCharacter(playerEmail, {
      name: 'Sir Rolagem',
      species: 'Mortais',
      characterClass: 'Cavaleiro',
      level: 1,
      isPrimary: true,
      hp: { current: 14, max: 14 },
      xp: { current: 0, toNext: 50 },
      balanceStats: { vigor: 3, forca: 3 },
      vitals: { hpDie: '1d12', hpRoll: 11, manaDie: '1d6', manaRoll: 4, caDie: '1d10', caBaseRoll: 8, caValue: 8, locked: true },
    })

    const leveled = await applyCharacterXp(playerEmail, knight.id, 60)
    expect(leveled?.level).toBe(2)
    const gained = (leveled?.hp.max ?? 0) - 14
    // 1d12 (1..12) + Vigor (3) => [4, 15]
    expect(gained).toBeGreaterThanOrEqual(4)
    expect(gained).toBeLessThanOrEqual(15)
    expect(leveled?.history?.[0]?.detail).toMatch(/1d12 \+ Vigor/)

    // Subclasse com sobrescrita explícita de Dado HP no catálogo
    await upsertReference({
      kind: 'subclass',
      itemKey: 'sub_guardiao_ferro',
      name: 'Guardião de Ferro',
      className: 'Cavaleiro',
      metadata: { hpDie: '1d20' },
    })
    const subKnight = await upsertCharacter(playerEmail, {
      name: 'Sir Subclasse',
      species: 'Mortais',
      characterClass: 'Cavaleiro',
      subclass: 'Guardião de Ferro',
      level: 5,
      isPrimary: false,
      hp: { current: 40, max: 40 },
      xp: { current: 0, toNext: 150 },
      balanceStats: { vigor: 2 },
      vitals: { hpDie: '1d12', hpRoll: 10, locked: true },
    })
    const leveledSub = await applyCharacterXp(playerEmail, subKnight.id, 150)
    expect(leveledSub?.level).toBe(6)
    expect(leveledSub?.history?.[0]?.detail).toMatch(/1d20 \+ Vigor/)

    // Ficha legada sem classe oficial e sem hpRoll mantém fallback VITALS_PER_LEVEL (+5)
    const legacy = await upsertCharacter(playerEmail, {
      name: 'Legado Sem Classe',
      species: 'Vampiro',
      characterClass: null,
      level: 1,
      isPrimary: false,
      hp: { current: 10, max: 10 },
      xp: { current: 0, toNext: 50 },
    })
    const leveledLegacy = await applyCharacterXp(playerEmail, legacy.id, 60)
    expect(leveledLegacy?.level).toBe(2)
    expect(leveledLegacy?.hp.max).toBe(15)
  })

  it('recalcula vitals.caValue ao equipar/desequipar armadura com caBaseRoll e preserva fichas legadas sem caBaseRoll', async () => {
    const modern = await upsertCharacter(playerEmail, {
      name: 'Guerreira Moderna',
      species: 'Mortais',
      characterClass: 'Cavaleiro',
      level: 1,
      isPrimary: true,
      hp: { current: 12, max: 12 },
      vitals: { hpDie: '1d12', hpRoll: 10, caDie: '1d10', caBaseRoll: 7, caValue: 7, locked: true },
      inventory: [
        {
          id: 'armor-1',
          name: 'Cota de Malha Rara',
          category: 'armor',
          slot: 'torso',
          rarity: 'raro',
          weightKg: 8,
          equipped: false,
          status: 'ok',
        },
        {
          id: 'helm-1',
          name: 'Elmo Comum',
          category: 'armor',
          slot: 'head',
          rarity: 'comum',
          weightKg: 2,
          equipped: false,
          status: 'ok',
        },
      ],
    })

    const eq1 = await performInventoryItemAction({
      email: playerEmail,
      characterId: modern.id,
      itemId: 'armor-1',
      action: 'equip',
    })
    expect(eq1.vitals?.caValue).toBe(6) // floor(7/2)=3 + 3 (raro torso)

    const eq2 = await performInventoryItemAction({
      email: playerEmail,
      characterId: modern.id,
      itemId: 'helm-1',
      action: 'equip',
    })
    expect(eq2.vitals?.caValue).toBe(7) // floor(7/2)=3 + 3 + 1 (comum head)

    const unq1 = await performInventoryItemAction({
      email: playerEmail,
      characterId: modern.id,
      itemId: 'armor-1',
      action: 'unequip',
    })
    expect(unq1.vitals?.caValue).toBe(4) // floor(7/2)=3 + 1

    // Ficha legada sem caBaseRoll preserva caValue intacto
    const legacy = await upsertCharacter(playerEmail, {
      name: 'Vampiro Legado',
      species: 'Vampiro',
      level: 3,
      isPrimary: false,
      hp: { current: 18, max: 18 },
      vitals: { caDie: 'D8', caValue: 12, locked: true },
      inventory: [
        {
          id: 'leg-armor',
          name: 'Manto',
          category: 'armor',
          slot: 'torso',
          rarity: 'raro',
          weightKg: 3,
          equipped: false,
          status: 'ok',
        },
      ],
    })
    const legacyEq = await performInventoryItemAction({
      email: playerEmail,
      characterId: legacy.id,
      itemId: 'leg-armor',
      action: 'equip',
    })
    expect(legacyEq.vitals?.caValue).toBe(12)
  })

  it('entrega ferramenta inicial Comum do Ofício Principal ao criar ficha, calcula renda das 16 famílias e bônus +1', async () => {
    // 1) Todas as 16 famílias oficiais têm faixa de renda e ferramenta inicial definida
    for (const family of BackendRules.OFFICIAL_CRAFT_FAMILIES) {
      const income = BackendRules.craftIncomeTierForFamily(family)
      const tool = BackendRules.initialToolForCraft({ family })
      expect(income).not.toBeNull()
      expect(tool).not.toBeNull()
      expect(tool?.rarity).toBe('comum')
    }
    expect(BackendRules.craftIncomeTierForFamily('Alimentação')?.label).toBe('10 a 20 Bronze')
    expect(BackendRules.craftIncomeTierForFamily('Metalurgia e Armamento')?.label).toBe('15 a 30 Bronze')
    expect(BackendRules.craftIncomeTierForFamily('Saúde e Herbalismo')?.label).toBe('2 a 4 Prata')
    expect(BackendRules.initialToolForCraft({ family: 'Metalurgia e Armamento' })?.name).toBe('Ferramentas de ferreiro')
    expect(BackendRules.initialToolForCraft({ family: 'Têxtil e Couro' })?.name).toBe('Kit de costura')
    expect(BackendRules.initialToolForCraft({ family: 'Saúde e Herbalismo', craftName: 'Herbalista' })?.name).toBe('Kit de herbalismo')
    expect(BackendRules.initialToolForCraft({ family: 'Saúde e Herbalismo', craftName: 'Cirurgião' })?.name).toBe('Kit de primeiros socorros')
    expect(BackendRules.initialToolForCraft({ family: 'Erudição e Escrita' })?.name).toBe('Tinta e pena')

    // 2) POST /api/v1/me/characters com token oficial entrega ferramenta inicial automaticamente
    const rollHp = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ vitalKind: 'hp', characterClass: 'Artífice', species: 'Mortais' })
      .expect(200)
    let latestRollBody = rollHp.body
    if (latestRollBody.usesMana) {
      const rollMana = await request(app)
        .post('/api/v1/me/characters/creation-roll')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ draftRollToken: latestRollBody.draftRollToken, vitalKind: 'mana', characterClass: 'Artífice', species: 'Mortais' })
        .expect(200)
      latestRollBody = rollMana.body
    }
    const rollCa = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({ draftRollToken: latestRollBody.draftRollToken, vitalKind: 'ca', characterClass: 'Artífice', species: 'Mortais' })
      .expect(200)
    const rolls = rollCa.body.rolls
    const created = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', `Bearer ${playerToken}`)
      .send({
        name: 'Ferreira de Valdombra',
        species: 'Mortais',
        characterClass: 'Artífice',
        hp: { current: rolls.hpRoll + 2, max: rolls.hpRoll + 2 },
        ...(rollCa.body.usesMana && rolls.manaRoll != null
          ? { mana: { current: rolls.manaRoll + 2, max: rolls.manaRoll + 2 } }
          : {}),
        balanceStats: { forca: 2, vigor: 2, inteligencia: 2 },
        vitals: {
          draftRollToken: rollCa.body.draftRollToken,
          hpDie: rolls.hpDie,
          hpRoll: rolls.hpRoll,
          ...(rolls.manaDie ? { manaDie: rolls.manaDie, manaRoll: rolls.manaRoll } : {}),
          caDie: rolls.caDie,
          caBaseRoll: rolls.caBaseRoll,
        },
        identityPatch: {
          craftFamilies: ['Metalurgia e Armamento', 'Erudição e Escrita'],
          craftSpecializations: [
            {
              oficioOrigemId: 'Metalurgia e Armamento',
              craftKey: 'ferreiro',
              craftName: 'Ferreiro',
              competenceKey: 'Ofícios artesanais',
              role: 'primary',
            },
            {
              oficioOrigemId: 'Erudição e Escrita',
              craftKey: 'escriba',
              craftName: 'Escriba',
              competenceKey: 'Erudição',
              role: 'secondary',
            },
          ],
        },
      })
      .expect(201)

    expect(created.body.inventory).toHaveLength(1)
    expect(created.body.inventory[0]).toMatchObject({
      name: 'Ferramentas de ferreiro',
      rarity: 'comum',
      equipped: false,
      status: 'ok',
    })

    // 3) Mapa de bônus +1 em competências normalizadas (sem empilhar duplicado)
    const bonuses = BackendRules.getCraftCompetenceBonuses({
      craftSpecializations: created.body.identity.craftSpecializations,
    })
    expect(bonuses.oficios).toMatchObject({ bonus: 1, craftName: 'Ferreiro' })
    expect(bonuses.academicos).toMatchObject({ bonus: 1, craftName: 'Escriba' })
  })

  it('aplica desconto progressivo (5% a 15%) apenas nas 8 famílias elegíveis após missão de NPC, escalando com afinidade e maestria', async () => {
    const narratorEmail = 'mestre.etapa2@ci.local'
    const narratorUser = { email: narratorEmail, displayName: 'Mestre Etapa 2', role: 'narrator' }
    const playerUser = { email: playerEmail, displayName: 'Jogador Etapa 2', role: 'player' }

    const herbalist = await upsertCharacter(playerEmail, {
      name: 'Boticária Clara',
      species: 'Mortais',
      characterClass: 'Alquimista',
      level: 2,
      isPrimary: true,
      hp: { current: 8, max: 8 },
      identityPatch: {
        craftFamilies: ['Saúde e Herbalismo', 'Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Saúde e Herbalismo',
            craftKey: 'herbalista',
            craftName: 'Herbalista',
            competenceKey: 'medicina',
            role: 'primary',
            specialtyLevel: 0,
          },
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro',
            competenceKey: 'oficios',
            role: 'secondary',
            specialtyLevel: 0,
          },
        ],
      },
    })

    const session = await createScheduledSession({
      title: 'Feira de Valdombra',
      scheduledAt: '2026-12-20T20:00:00.000Z',
      narratorEmail,
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [
        {
          email: playerEmail,
          displayName: 'Jogador Etapa 2',
          characterId: herbalist.id,
          characterName: herbalist.name,
          joinedAt: '2026-12-20T20:00:00.000Z',
        },
      ],
    })

    const herbs = await createEntity({
      kind: 'consumable',
      shopCategory: 'consumables',
      name: 'Pacote de Ervas Medicinais',
      description: 'Insumos frescos para cataplasmas e poções.',
      rarity: 'comum',
      priceCopper: 20,
      stockTotal: 5,
    })
    await publishEntity(herbs.id)

    const unrelated = await createEntity({
      kind: 'equipment',
      shopCategory: 'gear',
      name: 'Alaúde de Corte',
      description: 'Instrumento musical nobre.',
      rarity: 'comum',
      priceCopper: 20,
      stockTotal: 5,
    })
    await publishEntity(unrelated.id)

    // 1) Sem missão de NPC concluída: 0% de desconto mesmo possuindo ofício elegível
    const stockBeforeMission = await request(app)
      .get(`/api/v1/wallets/shop-stock/${herbs.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .expect(200)
    expect(stockBeforeMission.body).toMatchObject({
      discountPercent: 0,
      discountedPriceCopper: 20,
    })

    // 2) Famílias fora das 8 elegíveis (ex.: Religião e Ritos, Submundo e Investigação) não concedem desconto
    expect(BackendRules.isCraftFamilyDiscountEligible('Religião e Ritos')).toBe(false)
    expect(BackendRules.isCraftFamilyDiscountEligible('Submundo e Investigação')).toBe(false)
    expect(BackendRules.isCraftFamilyDiscountEligible('Comércio e Hospedagem')).toBe(true)
    expect(BackendRules.isCraftFamilyDiscountEligible('Saúde e Herbalismo')).toBe(true)
    await expect(
      grantCharacterCraftDiscount(playerEmail, herbalist.id, {
        family: 'Religião e Ritos',
        npcName: 'Padre Aldric',
        missionTitle: 'Vigília da Capela',
      }),
    ).rejects.toThrow(/não é elegível/i)

    // 3) 1ª missão de NPC libera desconto base de -5% (afinidade 0, maestria 0)
    const offered1 = await offerNpcMission(session.id, narratorUser, {
      npcName: 'Boticária Helga',
      title: 'Raízes do Pântano',
      description: 'Recolha raízes medicinais antes do crepúsculo.',
      rewardDiscountFamily: 'Saúde e Herbalismo',
      rewardDiscountBasePercent: 5,
    })
    await respondNpcMission(session.id, playerUser, offered1.mission.id, {
      decision: 'accept',
      characterId: herbalist.id,
    })
    await completeNpcMission(session.id, narratorUser, offered1.mission.id)

    const stock5 = await request(app)
      .get(`/api/v1/wallets/shop-stock/${herbs.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .expect(200)
    expect(stock5.body).toMatchObject({
      discountPercent: 5,
      discountCraftName: 'Herbalista',
      discountSourceNpcName: 'Boticária Helga',
      discountBasePercent: 5,
      discountAffinityBonus: 0,
      discountMasteryBonus: 0,
      discountedPriceCopper: 19,
    })

    // 4) 2ª missão com o mesmo NPC aumenta afinidade (+1 -> +2% = 7%) e maestria Nv.3 (+3%) eleva para 10%
    const offered2 = await offerNpcMission(session.id, narratorUser, {
      npcName: 'Boticária Helga',
      title: 'Destilado Puro',
      description: 'Entregue frascos selados à botica.',
      rewardDiscountFamily: 'Saúde e Herbalismo',
      rewardDiscountBasePercent: 5,
    })
    await respondNpcMission(session.id, playerUser, offered2.mission.id, {
      decision: 'accept',
      characterId: herbalist.id,
    })
    await completeNpcMission(session.id, narratorUser, offered2.mission.id)

    const curAfter2 = getCharacter(playerEmail, herbalist.id)!
    await upsertCharacter(playerEmail, {
      ...curAfter2,
      identity: {
        ...curAfter2.identity,
        craftSpecializations: (curAfter2.identity.craftSpecializations ?? []).map((s) =>
          s.craftKey === 'herbalista' ? { ...s, specialtyLevel: 3 } : s,
        ),
      },
    })

    const stock10 = await request(app)
      .get(`/api/v1/wallets/shop-stock/${herbs.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .expect(200)
    expect(stock10.body).toMatchObject({
      discountPercent: 10,
      discountBasePercent: 5,
      discountAffinityLevel: 1,
      discountAffinityBonus: 2,
      discountMasteryLevel: 3,
      discountMasteryBonus: 3,
      discountedPriceCopper: 18,
    })

    // 5) Afinidade máxima (3 -> +6%) + Maestria Nv.5 (+5%) + Base 5% respeita o teto de 15%
    await grantCharacterCraftDiscount(playerEmail, herbalist.id, {
      family: 'Saúde e Herbalismo',
      npcName: 'Boticária Helga',
      missionTitle: 'Elixir da Corte',
      basePercent: 5,
      setAffinity: 3,
    })
    const curMax = getCharacter(playerEmail, herbalist.id)!
    await upsertCharacter(playerEmail, {
      ...curMax,
      identity: {
        ...curMax.identity,
        craftSpecializations: (curMax.identity.craftSpecializations ?? []).map((s) =>
          s.craftKey === 'herbalista' ? { ...s, specialtyLevel: 5 } : s,
        ),
      },
    })

    // Preview via /api/v1/wallets/shop-stock/:entityId no teto de 15%
    const stockDiscounted = await request(app)
      .get(`/api/v1/wallets/shop-stock/${herbs.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .expect(200)
    expect(stockDiscounted.body).toMatchObject({
      discountPercent: 15,
      discountCraftName: 'Herbalista',
      discountSourceNpcName: 'Boticária Helga',
      discountBasePercent: 5,
      discountAffinityBonus: 6,
      discountMasteryBonus: 5,
      discountedPriceCopper: 17,
    })

    const stockFull = await request(app)
      .get(`/api/v1/wallets/shop-stock/${unrelated.id}`)
      .set('Authorization', `Bearer ${playerToken}`)
      .expect(200)
    expect(stockFull.body).toMatchObject({
      discountPercent: 0,
      discountedPriceCopper: 20,
    })

    // Compra efetiva debita 17 bronze (em vez de 20) no item compatível e 20 bronze no item incompatível
    await creditCoins(playerEmail, 'copper', 40, 'Bolsa inicial')

    const buyHerbs = await buyAtTable({
      email: playerEmail,
      entityId: herbs.id,
      quantity: 1,
      sessionId: session.id,
      characterId: herbalist.id,
      operationId: 'op-desc-15-herbs',
    })
    expect(buyHerbs.status).toBe(200)
    expect(buyHerbs.body).toMatchObject({ discountPercent: 15, discountCraftName: 'Herbalista' })
    expect(getCourtWallet(playerEmail).copper).toBe(23) // 40 - 17

    const buyUnrelated = await buyAtTable({
      email: playerEmail,
      entityId: unrelated.id,
      quantity: 1,
      sessionId: session.id,
      characterId: herbalist.id,
      operationId: 'op-desc-0-lute',
    })
    expect(buyUnrelated.status).toBe(200)
    expect(getCourtWallet(playerEmail).copper).toBe(3) // 23 - 20

    // Compatibilidade de reparo/produção
    expect(
      BackendRules.canCharacterRepairOrCraftItem(getCharacter(playerEmail, herbalist.id), {
        name: 'Espada Longa',
        craftName: 'Ferreiro',
      }).eligible,
    ).toBe(true)
    expect(
      BackendRules.canCharacterRepairOrCraftItem(getCharacter(playerEmail, herbalist.id), {
        name: 'Alaúde de Corte',
        craftName: 'Luthier',
      }).eligible,
    ).toBe(false)
  })

  it('permite conceder, evoluir e remover desconto comercial de NPC via apply-sheet-update presencial e bloqueia famílias inelegíveis com 400', async () => {
    const adminToken = signDevToken('admin.etapa2@ci.local', 'Admin Etapa 2', 'admin').accessToken
    const merchant = await upsertCharacter(playerEmail, {
      name: 'Mercador Dário',
      species: 'Mortais',
      characterClass: 'Ladino',
      level: 1,
      isPrimary: true,
      hp: { current: 8, max: 8 },
      identityPatch: {
        craftFamilies: ['Comércio e Hospedagem'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Comércio e Hospedagem',
            craftKey: 'mercador',
            craftName: 'Mercador',
            competenceKey: 'labia',
            role: 'primary',
            specialtyLevel: 2,
          },
        ],
      },
    })

    // 1) Família fora das 8 elegíveis retorna 400 na rota presencial
    await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(playerEmail)}/${merchant.id}/apply-sheet-update`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        craftDiscountGrants: [
          {
            family: 'Militar e Segurança',
            npcName: 'Capitão Boris',
            missionTitle: 'Patrulha',
            basePercent: 5,
            npcAffinity: 0,
          },
        ],
      })
      .expect(400)

    // 2) Concessão presencial de Comércio e Hospedagem (base 5% + afinidade 1 [+2%] + maestria 2 [+2%] = 9%)
    const granted = await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(playerEmail)}/${merchant.id}/apply-sheet-update`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        craftDiscountGrants: [
          {
            family: 'Comércio e Hospedagem',
            npcName: 'Estalajadeiro Tomás',
            missionTitle: 'Escolta de Caravana',
            basePercent: 5,
            npcAffinity: 1,
          },
        ],
      })
      .expect(200)

    const grantId = granted.body.character.identity.craftDiscountGrants[0].id as string
    expect(grantId).toBeTruthy()
    const matchAfterGrant = BackendRules.matchCharacterCraftForShopItem(
      getCharacter(playerEmail, merchant.id),
      { name: 'Hospedagem na Pousada', shopCategory: 'services' },
    )
    expect(matchAfterGrant).toMatchObject({
      discountPercent: 9,
      basePercent: 5,
      affinityBonus: 2,
      masteryBonus: 2,
      sourceNpcName: 'Estalajadeiro Tomás',
    })

    // 3) Remoção presencial volta o desconto para 0% (null)
    await request(app)
      .post(`/api/v1/admin/chronicle/characters/${encodeURIComponent(playerEmail)}/${merchant.id}/apply-sheet-update`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        craftDiscountGrantRemovals: [grantId],
      })
      .expect(200)

    expect(
      BackendRules.matchCharacterCraftForShopItem(getCharacter(playerEmail, merchant.id), {
        name: 'Hospedagem na Pousada',
        shopCategory: 'services',
      }),
    ).toBeNull()
  })
})
