import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { app } from '../../backend/src/index.js'
import {
  addSceneThreat,
  confirmSessionPresence,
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
import { ensureProfile, getCharacter, resetProfilesForTests, upsertCharacter } from '../../backend/src/services/profileStore.js'
import { mergeReferenceKind, resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { parseProgressionRequirements } from '../../backend/src/services/subclassCatalog.js'
import { resolveD5Prize } from '../../backend/src/services/encounterD5Loot.js'

const gmEmail = 'mestre.fase2@ci.local'
const pEmail = 'jogador.fase2@ci.local'

describe('Fase 2 — travas de mesa, durabilidade, subclasse, tesouro e D5', () => {
  beforeEach(() => {
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetReferenceCatalogForTests()
  })

  it('lê o segundo requisito de aptidão e não troca a subclasse já escolhida', async () => {
    expect(parseProgressionRequirements('Vigor 3 e Esquiva 2').aptitudes).toEqual([
      { key: 'esquiva', label: 'Esquiva', min: 2 },
    ])
    expect(parseProgressionRequirements('Vigor 3 e Esquiva 2').attributes.map((row) => row.key)).toEqual(['vigor'])

    await mergeReferenceKind('subclass', [
      {
        name: 'Bastião da Muralha',
        className: 'Cavaleiro',
        description: 'Defesa da muralha.',
        metadata: { religion: 'Qualquer', requirements: 'Vigor 3 e Esquiva 2', unlockLevel: '5' },
      },
      {
        name: 'Caçador de Gigantes',
        className: 'Cavaleiro',
        description: 'Outra trilha.',
        metadata: { religion: 'Qualquer', requirements: 'Força 3', unlockLevel: '5' },
      },
    ])
    await ensureProfile(pEmail, 'Jogador', 'player')
    const token = signDevToken(pEmail, 'Jogador', 'player').accessToken
    const hero = await upsertCharacter(pEmail, {
      name: 'Milo',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 5,
      hp: { current: 12, max: 12 },
      balanceStats: { vigor: 3, esquiva: 1, forca: 3 },
    })
    const denied = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/spend-reward`)
      .set('Authorization', `Bearer ${token}`)
      .send({ kind: 'primary_subclass', subclass: 'Bastião da Muralha' })
    expect(denied.status).toBe(400)
    expect(getCharacter(pEmail, hero.id)?.subclass ?? '').toBe('')

    await upsertCharacter(pEmail, { ...getCharacter(pEmail, hero.id)!, balanceStats: { vigor: 3, esquiva: 2, forca: 3 } })
    const chosen = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/spend-reward`)
      .set('Authorization', `Bearer ${token}`)
      .send({ kind: 'primary_subclass', subclass: 'Bastião da Muralha' })
    expect(chosen.status).toBe(200)
    const swapped = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/spend-reward`)
      .set('Authorization', `Bearer ${token}`)
      .send({ kind: 'primary_subclass', subclass: 'Caçador de Gigantes' })
    expect(swapped.status).toBe(409)
    expect(getCharacter(pEmail, hero.id)?.subclass).toBe('Bastião da Muralha')
  })

  it('não fabrica fora da mesa, não repara peça íntegra e desmonta uma única vez', async () => {
    await ensureProfile(pEmail, 'Jogador', 'player')
    const token = signDevToken(pEmail, 'Jogador', 'player').accessToken
    const hero = await upsertCharacter(pEmail, {
      name: 'Oficial',
      species: 'Humano',
      characterClass: 'Artífice',
      level: 2,
      hp: { current: 10, max: 10 },
      identity: {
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
            specialtyLevel: 1,
            knowledgePoints: 0,
            unlockedRecipes: [],
          },
        ],
      },
      inventory: [
        { id: 'full-sword', name: 'Espada', category: 'weapon', rarity: 'comum', weightKg: 1, durability: { current: 10, max: 10 }, status: 'ok' },
        { id: 'iron', name: 'Lingote de Ferro', category: 'material', rarity: 'comum', weightKg: 1, quantity: 2 },
        {
          id: 'broken-blade',
          name: 'Lâmina quebrada',
          category: 'weapon',
          rarity: 'comum',
          weightKg: 1,
          status: 'broken',
          durability: { current: 0, max: 10 },
          salvageReturns: [{ name: 'Sucata de metal', quantity: 2 }],
        },
      ],
    })
    const outside = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/craft`)
      .set('Authorization', `Bearer ${token}`)
      .send({ recipeKey: 'reparo_simples_comum', targetItemId: 'full-sword', materialItemId: 'iron' })
    expect(outside.status).toBe(403)
    expect(getCharacter(pEmail, hero.id)?.inventory.find((item) => item.id === 'iron')?.quantity).toBe(2)

    await ensureProfile(gmEmail, 'Mestre', 'narrator')
    const session = await createScheduledSession({
      title: 'Oficina',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [{ email: pEmail, displayName: 'Jogador', characterId: hero.id, characterName: hero.name, joinedAt: new Date().toISOString() }],
    })
    await ensureHandoutForScheduledSession(session.id)
    const intact = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/craft`)
      .set('Authorization', `Bearer ${token}`)
      .send({ sessionId: session.id, recipeKey: 'reparo_simples_comum', targetItemId: 'full-sword', materialItemId: 'iron' })
    expect(intact.status).toBe(400)
    expect(getCharacter(pEmail, hero.id)?.inventory.find((item) => item.id === 'iron')?.quantity).toBe(2)

    const op = 'desmonte-fase2-1'
    const first = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/items/broken-blade/action`)
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'dismantle', sessionId: session.id, operationId: op })
    expect(first.status).toBe(200)
    const second = await request(app)
      .post(`/api/v1/me/characters/${hero.id}/items/broken-blade/action`)
      .set('Authorization', `Bearer ${token}`)
      .send({ action: 'dismantle', sessionId: session.id, operationId: op })
    expect(second.status).toBe(200)
    const bag = getCharacter(pEmail, hero.id)?.inventory ?? []
    expect(bag.some((item) => item.id === 'broken-blade')).toBe(false)
    expect(bag.find((item) => item.name === 'Sucata de metal')?.quantity).toBe(2)
  })

  it('não abate vivo, não soma a fase 2 duas vezes e liquida o D5 uma vez', async () => {
    await ensureProfile(gmEmail, 'Mestre', 'narrator')
    await ensureProfile(pEmail, 'Jogador', 'player')
    const gmToken = signDevToken(gmEmail, 'Mestre', 'narrator').accessToken
    const pToken = signDevToken(pEmail, 'Jogador', 'player').accessToken
    const hero = await upsertCharacter(pEmail, {
      name: 'Caçador',
      species: 'Humano',
      characterClass: 'Caçador',
      level: 1,
      hp: { current: 10, max: 10 },
      xp: { current: 0, toNext: 100 },
    })
    const session = await createScheduledSession({
      title: 'Clareira',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [{ email: pEmail, displayName: 'Jogador', characterId: hero.id, characterName: hero.name, joinedAt: new Date().toISOString() }],
    })
    const single = await createEntity({
      kind: 'monster',
      name: 'Lobo de uma fase',
      description: 'Uma fase.',
      visibility: 'published',
      threatLevel: 'comum',
      hpMax: 20,
      baseXp: 20,
      ownerEmail: gmEmail,
    })
    await publishEntity(single.id)
    const addedSingle = await addSceneThreat(session.id, single.id, { email: gmEmail, role: 'narrator' })
    const singleId = addedSingle.ok ? addedSingle.handout.sceneThreats[0]!.id : ''
    const phase = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/threats/${singleId}/phase-2`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ restoreHp: 5 })
    expect(phase.status).toBe(409)
    const still = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/threats/${singleId}/phase-2`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ restoreHp: 5 })
    expect(still.status).toBe(409)

    const aliveClose = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/close-encounter`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ threatIds: [singleId], playerCharacterIds: [hero.id] })
    expect(aliveClose.status).toBe(400)
    expect(getCharacter(pEmail, hero.id)?.xp?.current ?? 0).toBe(0)

    const boss = await createEntity({
      kind: 'monster',
      name: 'Fera de duas fases',
      description: 'Duas fases.',
      visibility: 'published',
      threatLevel: 'letal',
      hpMax: 20,
      phasesCount: 2,
      phase2HpBonus: 5,
      phase2Abilities: ['Investida'],
      baseXp: 20,
      bestiaryTier: 'known',
      weaknesses: 'Fogo intenso\nÁcido',
      extraMetadata: {
        lootGrants: JSON.stringify([
          { itemId: 'pele', name: 'Pele comum', quantity: 1, rarity: 'comum', rank: 1 },
          { itemId: 'presa', name: 'Presa rara', quantity: 1, rarity: 'raro', rank: 5 },
        ]),
      },
      ownerEmail: gmEmail,
    })
    await publishEntity(boss.id)
    const addedBoss = await addSceneThreat(session.id, boss.id, { email: gmEmail, role: 'narrator' })
    const bossThreat = addedBoss.ok ? addedBoss.handout.sceneThreats.find((t) => t.entityId === boss.id) : undefined
    const firstPhase = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/threats/${bossThreat!.id}/phase-2`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({})
    expect(firstPhase.status).toBe(200)
    expect(firstPhase.body.threat.hpCurrent).toBe(25)
    const secondPhase = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/threats/${bossThreat!.id}/phase-2`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({})
    expect(secondPhase.status).toBe(409)

    await request(app)
      .patch(`/api/v1/admin/chronicle/scheduled-sessions/${session.id}/scene-threats/${bossThreat!.id}`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ hpDelta: -25 })

    const closed = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/close-encounter`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        threatIds: [bossThreat!.id],
        playerCharacterIds: [hero.id],
        clearDefeatedThreats: false,
        operationId: 'encontro-fase2',
      })
    expect(closed.status).toBe(200)
    expect(closed.body.xp.xpPerPlayer).toBe(20)
    const repeated = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/close-encounter`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        threatIds: [bossThreat!.id],
        playerCharacterIds: [hero.id],
        clearDefeatedThreats: false,
        operationId: 'encontro-fase2-outro',
      })
    expect(repeated.status).toBe(200)
    expect(repeated.body.xp.xpPerPlayer).toBe(0)
    expect(getCharacter(pEmail, hero.id)?.xp?.current).toBe(20)

    await confirmSessionPresence(session.id, { email: pEmail, displayName: 'Jogador', role: 'player' })
    const rights = await request(app)
      .get(`/api/v1/content/sessions/${session.id}/d5`)
      .set('Authorization', `Bearer ${pToken}`)
    expect(rights.body.rights).toHaveLength(1)
    const rightId = rights.body.rights[0].id as string
    const claim = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/d5/${rightId}`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ face: 5 })
    expect(claim.status).toBe(200)
    expect(claim.body.right.resultLabel).toBe('1 Presa rara')
    const again = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/d5/${rightId}`)
      .set('Authorization', `Bearer ${pToken}`)
      .send({ face: 1 })
    expect(again.body.replayed).toBe(true)
    expect(getCharacter(pEmail, hero.id)?.inventory.filter((item) => item.name === 'Presa rara')).toHaveLength(1)

    const revealed = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/reveal-field`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ entityId: boss.id, fieldKey: 'weaknesses', reveal: true, customContent: 'Fogo intenso' })
    expect(revealed.status).toBe(200)
    const bestiary = await request(app)
      .get(`/api/v1/content/bestiary?tier=known&sessionId=${session.id}`)
      .set('Authorization', `Bearer ${pToken}`)
    const viewed = bestiary.body.find((row: { id: string }) => row.id === boss.id)
    expect(viewed.weaknesses).toBe('Fogo intenso')
    expect(String(viewed.weaknesses)).not.toContain('Ácido')
  })

  it('conserva contratos selados no saldo e registra contratos de NPC sem criar itens de bolsa', async () => {
    expect(resolveD5Prize(1, [
      { itemId: 'a', name: 'A', quantity: 1, rarity: 'comum', rank: 1 },
      { itemId: 'b', name: 'B', quantity: 1, rarity: 'raro', rank: 5 },
    ], false).label).toBe('5 moedas de Bronze')

    await ensureProfile(pEmail, 'Jogador', 'player')
    await ensureProfile(gmEmail, 'Mestre', 'narrator')
    const hero = await upsertCharacter(pEmail, {
      name: 'Bolsa',
      species: 'Humano',
      characterClass: 'Ladino',
      level: 1,
      hp: { current: 8, max: 8 },
      wallet: { gold: 0, silver: 0, bronze: 0, bloodCoins: 0, sealedContracts: 0, faeFavors: 0 },
    })
    await creditCoins(pEmail, 'copper', 99, 'Troco', { characterId: hero.id })
    await creditCoins(pEmail, 'copper', 1, 'Mais um bronze', { characterId: hero.id })
    expect(getCourtWallet(pEmail, hero.id)).toMatchObject({ silver: 1, bronze: 0 })
    expect(listCourtLedger(pEmail).some((entry) => entry.label.includes('100 Bronze convertidos em 1 Prata'))).toBe(true)

    const session = await createScheduledSession({
      title: 'Cofre',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: gmEmail,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      seats: [{ email: pEmail, displayName: 'Jogador', characterId: hero.id, characterName: hero.name, joinedAt: new Date().toISOString() }],
    })
    await ensureHandoutForScheduledSession(session.id)
    await confirmSessionPresence(session.id, { email: pEmail, displayName: 'Jogador', role: 'player' })
    const token = signDevToken(pEmail, 'Jogador', 'player').accessToken
    const gmToken = signDevToken(gmEmail, 'Mestre', 'narrator').accessToken
    const blank = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${token}`)
      .send({ direction: 'player_to_treasury', fromCharacterId: hero.id, coin: 'sealedContracts', amount: 1 })
    expect(blank.status).toBe(400)
    const minted = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/adjust`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ currencyDeltas: { sealedContracts: 1 } })
    expect(minted.status).toBe(400)

    const issued = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/adjust`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ issueSealedContracts: { toCharacterId: hero.id, amount: 2 } })
    expect(issued.status).toBe(200)
    expect(getCharacter(pEmail, hero.id)?.wallet?.sealedContracts).toBe(2)

    const contributed = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${token}`)
      .send({ direction: 'player_to_treasury', fromCharacterId: hero.id, coin: 'sealedContracts', amount: 1 })
    expect(contributed.status).toBe(200)
    expect(contributed.body.treasury.sealedContracts).toBe(1)
    expect(getCharacter(pEmail, hero.id)?.wallet?.sealedContracts).toBe(1)

    const withdrawn = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({ direction: 'treasury_to_player', toCharacterId: hero.id, coin: 'sealedContracts', amount: 1 })
    expect(withdrawn.status).toBe(200)
    expect(withdrawn.body.treasury.sealedContracts).toBe(0)
    expect(getCharacter(pEmail, hero.id)?.wallet?.sealedContracts).toBe(2)

    const registered = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/adjust`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        createContract: {
          characterId: hero.id,
          npcName: 'Dona Amália',
          npcType: 'Informante',
          contractType: 'Busca e entrega',
          description: 'Recuperar a carta no cais e entregar à contratante.',
        },
      })
    expect(registered.status).toBe(200)
    expect(registered.body.treasury.contracts[0]).toMatchObject({
      characterId: hero.id,
      characterName: hero.name,
      npcName: 'Dona Amália',
      npcType: 'Informante',
      contractType: 'Busca e entrega',
      description: 'Recuperar a carta no cais e entregar à contratante.',
    })
    expect(getCharacter(pEmail, hero.id)?.inventory).toHaveLength(0)

    const legacyItem = {
      id: 'legacy-treasury-item',
      label: 'Chave antiga',
      quantity: 1,
      category: 'trinket' as const,
      rarity: 'comum' as const,
      source: 'Cofre legado',
      addedAt: new Date().toISOString(),
    }
    await updateSessionPartyTreasury(session.id, (current) => ({ ...current, items: [legacyItem] }))
    const newDeposit = await request(app)
      .post(`/api/v1/content/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${token}`)
      .send({ direction: 'player_to_treasury', fromCharacterId: hero.id, itemId: 'item-p1' })
    expect(newDeposit.status).toBe(400)

    const legacyWithdrawal = await request(app)
      .post(`/api/v1/admin/chronicle/sessions/${session.id}/treasury/transfer`)
      .set('Authorization', `Bearer ${gmToken}`)
      .send({
        direction: 'treasury_to_player',
        toCharacterId: hero.id,
        itemId: legacyItem.id,
      })
    expect(legacyWithdrawal.status).toBe(200)
    expect(legacyWithdrawal.body.treasury.items).toHaveLength(0)
    expect(getCharacter(pEmail, hero.id)?.inventory.some((item) => item.name === 'Chave antiga')).toBe(true)
  })
})
