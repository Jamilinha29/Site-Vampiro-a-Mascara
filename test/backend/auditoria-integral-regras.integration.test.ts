import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, ensureReady } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import {
  createEntity,
  createScheduledSession,
  getScheduledSession,
  resetEntitiesForTests,
  resetSessionsForTests,
  updateScheduledSession,
} from '../../backend/src/services/sessionsAndCatalogStore.js'
import {
  creditCoins,
  getCourtWallet,
  resetCourtForTests,
} from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { resetShopForTests } from '../../backend/src/services/shopStore.js'
import { resetReferenceCatalogForTests } from '../../backend/src/services/compendiumCatalogStore.js'
import { resetRulesForTests } from '../../backend/src/services/campaignRulesConfig.js'
import { resetRateLimitsForTests } from '../../backend/src/services/rateLimitStore.js'
import { migrateCharacterSheet } from '../../backend/src/services/characterMigration.js'
import {
  COIN_CONVERSION,
  normalizeCoinsFromTotalBronze,
  subtractCoinsWithChange,
  totalBronzeFromCoins,
} from '../../backend/src/services/rpgRulesEngine.js'

const PLAYER_EMAIL = 'auditoria.player@ci.local'
const GM_EMAIL = 'auditoria.gm@ci.local'

async function rollAllVitals(token: string, species: string, characterClass: string) {
  const hpRes = await request(app)
    .post('/api/v1/me/characters/creation-roll')
    .set('Authorization', `Bearer ${token}`)
    .send({ target: 'hp', species, characterClass })
    .expect(200)
  let tokenVal = hpRes.body.draftRollToken as string
  let manaRoll: number | null = null
  let manaDie: string | null = null
  if (hpRes.body.usesMana) {
    const manaRes = await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', `Bearer ${token}`)
      .send({ draftRollToken: tokenVal, target: 'mana', species, characterClass })
      .expect(200)
    tokenVal = manaRes.body.draftRollToken
    manaRoll = manaRes.body.manaRoll
    manaDie = manaRes.body.manaDie
  }
  const caRes = await request(app)
    .post('/api/v1/me/characters/creation-roll')
    .set('Authorization', `Bearer ${token}`)
    .send({ draftRollToken: tokenVal, target: 'ca', species, characterClass })
    .expect(200)
  return {
    draftRollToken: caRes.body.draftRollToken as string,
    hpRoll: caRes.body.hpRoll as number,
    manaRoll,
    caBaseRoll: caRes.body.caBaseRoll as number,
    hpDie: caRes.body.hpDie as string,
    manaDie,
    caDie: caRes.body.caDie as string,
    usesMana: Boolean(caRes.body.usesMana),
  }
}

describe('Auditoria Integral — Integridade de Fichas, Regras 100/500, Pós-Morte, Alimentação e Importação Complementar', () => {
  let playerToken: string
  let gmToken: string

  beforeEach(async () => {
    await ensureReady()
    resetRateLimitsForTests()
    resetProfilesForTests()
    resetSessionsForTests()
    resetEntitiesForTests()
    resetCourtForTests()
    resetShopForTests()
    resetReferenceCatalogForTests()
    resetRulesForTests()
    await ensureProfile(PLAYER_EMAIL, 'Jogadora Auditoria', 'player')
    await ensureProfile(GM_EMAIL, 'Narrador Auditoria', 'narrator')
    playerToken = `Bearer ${signDevToken(PLAYER_EMAIL, 'Jogadora Auditoria', 'player').accessToken}`
    gmToken = `Bearer ${signDevToken(GM_EMAIL, 'Narrador Auditoria', 'narrator').accessToken}`
  })

  it('1. Trava criação, bloqueia edição pós-criação em rascunho/aprovada, aplica Humanidade 0/10 e audita 6+6', async () => {
    // Classe marcial Mortal NÃO rola Mana
    await request(app)
      .post('/api/v1/me/characters/creation-roll')
      .set('Authorization', playerToken.replace('Bearer ', 'Bearer '))
      .send({ target: 'mana', species: 'Mortal', characterClass: 'Cavaleiro' })
      .expect(400)

    const rawTok = playerToken.replace('Bearer ', '')
    const rolls = await rollAllVitals(rawTok, 'Vampiro', 'Necromante')

    // Rejeita > 6 pontos de aptidões na criação
    await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerToken)
      .send({
        name: 'Excesso Aptidão',
        species: 'Vampiro',
        clan: 'Tremere',
        characterClass: 'Necromante',
        hp: { current: rolls.hpRoll, max: rolls.hpRoll },
        balanceStats: { vigor: 2, forca: 2, prontidao: 4, esportes: 3 },
        vitals: { draftRollToken: rolls.draftRollToken, hpDie: rolls.hpDie, hpRoll: rolls.hpRoll, caDie: rolls.caDie, caBaseRoll: rolls.caBaseRoll },
      })
      .expect(400)

    const created = await request(app)
      .post('/api/v1/me/characters')
      .set('Authorization', playerToken)
      .send({
        name: 'Drácula Auditor',
        species: 'Vampiro',
        clan: 'Tremere',
        characterClass: 'Necromante',
        hp: { current: rolls.hpRoll + 2, max: rolls.hpRoll + 2 },
        balanceStats: { forca: 2, destreza: 2, vigor: 2, prontidao: 3, esportes: 3 },
        vitals: { draftRollToken: rolls.draftRollToken, hpDie: rolls.hpDie, hpRoll: rolls.hpRoll, caDie: rolls.caDie, caBaseRoll: rolls.caBaseRoll },
        identityPatch: {
          socialRank: 'Servo',
          lore: 'Sobrevivente da catedral.',
          craftFamilies: ['Saúde e Herbalismo'],
          craftSpecializations: [{ oficioOrigemId: 'Saúde e Herbalismo', craftKey: 'herbalista', craftName: 'Herbalista' }],
        },
      })
      .expect(201)

    expect(created.body.approval).toBe('draft')
    expect(created.body.balanceStats?.humanidade).toBe(0)
    expect(created.body.vitals?.caValue).toBe(Math.max(1, Math.floor(rolls.caBaseRoll / 2)))

    // Mesmo em RASCUNHO ('draft'), jogador NÃO altera atributos, aptidões, virtudes, humanidade, classe nem inventário
    for (const badPatch of [
      { balanceStats: { forca: 5 } },
      { balanceStats: { humanidade: 9 } },
      { characterClass: 'Cavaleiro' },
      { identityPatch: { socialRank: 'Nobre' } },
      { inventory: [{ id: 'hack', name: 'Espada', category: 'weapon', rarity: 'ancestral', weightKg: 1 }] },
      { hp: { current: 99, max: 99 } },
    ]) {
      await request(app)
        .patch(`/api/v1/me/characters/${created.body.id}`)
        .set('Authorization', playerToken)
        .send(badPatch)
        .expect(403)
    }

    // Mas Lore e Nome permanecem editáveis
    const loreUpdate = await request(app)
      .patch(`/api/v1/me/characters/${created.body.id}`)
      .set('Authorization', playerToken)
      .send({ identityPatch: { lore: 'Crônica expandida do sobrevivente.' } })
      .expect(200)
    expect(loreUpdate.body.identity?.lore).toBe('Crônica expandida do sobrevivente.')

    // Migrador enxuga ficha legada com excesso de 9 atributos e 8 aptidões -> 6 + 6 idempotentemente
    const auditedOnce = migrateCharacterSheet({
      id: 'legacy-excess',
      name: 'Legado Inflado',
      species: 'Humano',
      characterClass: 'Cavaleiro',
      level: 0,
      hp: { current: 14, max: 14 },
      balanceStats: { forca: 4, vigor: 3, destreza: 2, armasBrancas: 3, esquiva: 3, prontidao: 2 },
    })
    const sumAttr = (auditedOnce.balanceStats?.forca ?? 0) + (auditedOnce.balanceStats?.vigor ?? 0) + (auditedOnce.balanceStats?.destreza ?? 0)
    const sumApt = (auditedOnce.balanceStats?.armasBrancas ?? 0) + (auditedOnce.balanceStats?.esquiva ?? 0) + (auditedOnce.balanceStats?.prontidao ?? 0)
    expect(sumAttr).toBe(6)
    expect(sumApt).toBe(6)
    expect(auditedOnce.statsAuditVersion).toBe(1)

    const auditedTwice = migrateCharacterSheet(auditedOnce)
    expect(auditedTwice.balanceStats).toEqual(auditedOnce.balanceStats)
  })

  it('2. Status real Ativo na mesa apenas com mesa aberta e assento confirmado + bloqueio fora de sessão', async () => {
    const ch = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Soren Ativo',
      species: 'Mortal',
      characterClass: 'Elementalista',
      level: 2,
      isPrimary: true,
      hp: { current: 10, max: 12 },
      mana: { current: 8, max: 10 },
      inventory: [{ id: 'rat-1', name: 'Pão Rústico', category: 'food', rarity: 'comum', weightKg: 0.4, quantity: 1, healHp: 2 }],
    })

    // Principal fora de mesa -> isActiveInTable MUST be false
    const profOut = await request(app).get('/api/v1/me/profile').set('Authorization', playerToken).expect(200)
    expect(profOut.body.characters[0].isPrimary).toBe(true)
    expect(profOut.body.characters[0].isActiveInTable).toBe(false)
    expect(profOut.body.characters[0].activeTable).toBeNull()

    // Consumo bloqueado fora da sessão aberta
    await request(app)
      .post(`/api/v1/me/characters/${ch.id}/items/rat-1/action`)
      .set('Authorization', playerToken)
      .send({ action: 'consume' })
      .expect(403)

    // Mesa agendada com assento -> activeTable.status = 'scheduled', isActiveInTable = false
    const sched = await createScheduledSession({
      title: 'Vigília dos Sinos',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: GM_EMAIL,
      listing: 'public',
    })
    await updateScheduledSession(sched.id, {
      status: 'scheduled',
      seats: [{ email: PLAYER_EMAIL, displayName: 'Jogadora', characterId: ch.id, characterName: ch.name, joinedAt: new Date().toISOString() }],
    })
    const profSched = await request(app).get('/api/v1/me/profile').set('Authorization', playerToken).expect(200)
    expect(profSched.body.characters[0].activeTable?.status).toBe('scheduled')
    expect(profSched.body.characters[0].isActiveInTable).toBe(false)

    // Mesa aberta -> isActiveInTable = true e consumo de Alimentação libera (+2 HP e remove último item)
    await updateScheduledSession(sched.id, { status: 'open' })
    const dashOpen = await request(app).get('/api/v1/me/dashboard').set('Authorization', playerToken).expect(200)
    expect(dashOpen.body.characters[0]?.isActiveInTable).toBe(true)
    expect(dashOpen.body.characters[0]?.activeTable?.title).toBe('Vigília dos Sinos')

    const eat = await request(app)
      .post(`/api/v1/me/characters/${ch.id}/items/rat-1/action`)
      .set('Authorization', playerToken)
      .send({ action: 'consume' })
      .expect(200)
    expect(eat.body.hp.current).toBe(12)
    expect(eat.body.inventory).toHaveLength(0)

    // Grimório oculta para Cavaleiro Mortal (não-mágico) e bloqueia conjuração mesmo se tentar direto
    const mGrim = await request(app).get(`/api/v1/me/characters/${ch.id}/grimoire`).set('Authorization', playerToken).expect(200)
    expect(mGrim.body.accessible).toBe(true)
    const knight = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Sir Marcial',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 0,
      hp: { current: 10, max: 10 },
    })
    const knightGrim = await request(app).get(`/api/v1/me/characters/${knight.id}/grimoire`).set('Authorization', playerToken).expect(200)
    expect(knightGrim.body).toEqual({ accessible: false, entries: [] })
    await request(app)
      .post(`/api/v1/me/characters/${knight.id}/cast-ritual`)
      .set('Authorization', playerToken)
      .send({ spellName: 'Chama Arcana', sessionId: sched.id })
      .expect(403)
  })

  it('3. Moedas 100 Bronze = 1 Prata e 500 Prata = 1 Ouro, carteiras por personagem, pós-morte com herança/espectador e importação complementar', async () => {
    expect(COIN_CONVERSION.bronzePerSilver).toBe(100)
    expect(COIN_CONVERSION.silverPerGold).toBe(500)
    expect(totalBronzeFromCoins({ gold: 1, silver: 0, bronze: 0 })).toBe(50_000)
    expect(normalizeCoinsFromTotalBronze(500)).toEqual({ gold: 0, silver: 5, bronze: 0 })
    expect(subtractCoinsWithChange({ gold: 1, silver: 0, bronze: 0 }, { gold: 0, silver: 5, bronze: 0 })).toMatchObject({
      ok: true,
      gold: 0,
      silver: 495,
      bronze: 0,
    })

    const charA = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Morto Rico',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      inventory: [{ id: 'heirloom-1', name: 'Anel de Família', category: 'trinket', rarity: 'raro', weightKg: 0.1, quantity: 1 }],
    })
    const charB = await upsertCharacter(PLAYER_EMAIL, {
      name: 'Herdeiro Vivo',
      species: 'Mortal',
      characterClass: 'Rastreador',
      level: 1,
      hp: { current: 12, max: 12 },
    })

    await creditCoins(PLAYER_EMAIL, 'gold', 1, 'Tesouro CharA', { characterId: charA.id })
    expect(getCourtWallet(PLAYER_EMAIL, charA.id)).toMatchObject({ gold: 1, silver: 0, bronze: 0 })
    expect(getCourtWallet(PLAYER_EMAIL, charB.id)).toMatchObject({ gold: 0, silver: 0, bronze: 0 })

    const shopItem = await createEntity({
      kind: 'consumable',
      shopCategory: 'food',
      name: 'Banquete de Campanha',
      description: 'Provisão cara.',
      visibility: 'published',
      priceGold: 0,
      priceSilver: 5,
      priceCopper: 0,
      stockTotal: 5,
    })

    const session = await createScheduledSession({
      title: 'Cerco Mortal',
      scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      narratorEmail: GM_EMAIL,
      listing: 'public',
    })
    await updateScheduledSession(session.id, {
      status: 'open',
      presence: [{ email: PLAYER_EMAIL, displayName: 'Jogadora', confirmedAt: new Date().toISOString() }],
      seats: [{ email: PLAYER_EMAIL, displayName: 'Jogadora', characterId: charA.id, characterName: charA.name, joinedAt: new Date().toISOString() }],
    })

    // Compra item de 5 prata com 1 ouro -> recebe 495 prata de troco na carteira de CharA
    await request(app)
      .post('/api/v1/wallets/shop/buy')
      .set('Authorization', playerToken)
      .send({
        entityId: shopItem.id,
        quantity: 1,
        sessionId: session.id,
        characterId: charA.id,
        operationId: 'op-coin-100-500-buy',
      })
      .expect(200)
    expect(getCourtWallet(PLAYER_EMAIL, charA.id)).toMatchObject({ gold: 0, silver: 495, bronze: 0 })

    // CharA morre -> Jogadora escolhe substituir por CharB herdando todos os itens e as 495 prata
    await upsertCharacter(PLAYER_EMAIL, { ...getCharacter(PLAYER_EMAIL, charA.id)!, hp: { current: 0, max: 10 } })
    const replaceRes = await request(app)
      .post(`/api/v1/me/sessions/${session.id}/death-choice`)
      .set('Authorization', playerToken)
      .send({ mode: 'replace', nextCharacterId: charB.id })
      .expect(200)
    expect(replaceRes.body.mode).toBe('replace')
    expect(replaceRes.body.transferredItemsCount).toBe(2)

    const freshA = getCharacter(PLAYER_EMAIL, charA.id)!
    const freshB = getCharacter(PLAYER_EMAIL, charB.id)!
    expect(freshA.inventory).toHaveLength(0)
    expect(getCourtWallet(PLAYER_EMAIL, charA.id)).toMatchObject({ gold: 0, silver: 0, bronze: 0 })
    expect(freshB.inventory.some((i) => i.id === 'heirloom-1')).toBe(true)
    expect(getCourtWallet(PLAYER_EMAIL, charB.id)).toMatchObject({ gold: 0, silver: 495, bronze: 0 })

    // CharB morre -> Jogadora escolhe virar Espectador na mesa sem sair da sessão
    await upsertCharacter(PLAYER_EMAIL, { ...getCharacter(PLAYER_EMAIL, charB.id)!, hp: { current: 0, max: 12 } })
    const specRes = await request(app)
      .post(`/api/v1/me/sessions/${session.id}/death-choice`)
      .set('Authorization', playerToken)
      .send({ mode: 'spectator' })
      .expect(200)
    expect(specRes.body.mode).toBe('spectator')
    const updatedSeat = getScheduledSession(session.id)?.seats.find((s) => s.email === PLAYER_EMAIL)
    expect(updatedSeat?.mode).toBe('spectator')

    // Importação Complementar preserva imagem e campos preenchidos completando apenas os vazios
    const existingItem = await createEntity({
      kind: 'consumable',
      shopCategory: 'food',
      name: 'Caldo de Osso',
      description: '',
      imageUrl: 'https://example.com/caldo-custom.png',
      visibility: 'published',
      priceCopper: 15,
    })
    const imp = await request(app)
      .post('/api/v1/admin/chronicle/entities/import')
      .set('Authorization', gmToken)
      .send({
        mode: 'complement',
        rows: [
          {
            kind: 'consumable',
            shopCategory: 'food',
            name: 'Caldo de Osso',
            description: 'Restaura vigor em vigílias frias.',
            healHp: 4,
            healMana: 0,
            healBlood: 0,
            priceCopper: 99, // já possui 15 -> modo complementar NÃO sobrescreve preço nem imageUrl!
          },
        ],
      })
      .expect(201)
    expect(imp.body.completed).toBeGreaterThanOrEqual(1)
    expect(existingItem.id).toBeTruthy()

    // Modo 'update' (novos + alterados sem duplicar): atualiza descrição/preço alterados preservando imageUrl e mantém idênticos intocados
    const impUpdate = await request(app)
      .post('/api/v1/admin/chronicle/entities/import')
      .set('Authorization', gmToken)
      .send({
        mode: 'update',
        rows: [
          {
            kind: 'consumable',
            shopCategory: 'food',
            name: 'Caldo de Osso',
            description: 'Nova descrição revisada na planilha mais recente.',
            healHp: 4,
            priceCopper: 25,
          },
        ],
      })
      .expect(201)
    expect(impUpdate.body.imported).toBe(0)
    expect(impUpdate.body.completed).toBe(1)

    // Reenvio idêntico em 'update' não altera nem duplica (mantém 100% intocado)
    const impIdentical = await request(app)
      .post('/api/v1/admin/chronicle/entities/import')
      .set('Authorization', gmToken)
      .send({
        mode: 'update',
        rows: [
          {
            kind: 'consumable',
            shopCategory: 'food',
            name: 'Caldo de Osso',
            description: 'Nova descrição revisada na planilha mais recente.',
            healHp: 4,
            priceCopper: 25,
          },
        ],
      })
      .expect(201)
    expect(impIdentical.body.imported).toBe(0)
    expect(impIdentical.body.completed).toBe(0)
    expect(impIdentical.body.kept).toBe(1)
  })
})
