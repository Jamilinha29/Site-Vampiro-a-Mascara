import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../../backend/src/index.js'
import { signDevToken } from '../../backend/src/services/devAuth.js'
import {
  CURRENT_CHARACTER_SCHEMA_VERSION,
  migrateCharacterSheet,
} from '../../backend/src/services/characterMigration.js'
import {
  ensureProfile,
  getCharacter,
  resetProfilesForTests,
  upsertCharacter,
} from '../../backend/src/services/profileStore.js'
import { resetCourtForTests } from '../../backend/src/services/alliancesWalletsAndAuctionsStore.js'
import { computeArmorClassFromState } from '../../backend/src/services/rpgRulesEngine.js'

describe('Migrador Automático de Fichas Antigas (Valdombra 1242 — schemaVersion = 2)', () => {
  beforeEach(() => {
    resetProfilesForTests()
    resetCourtForTests()
  })

  it('1. Zero perda de dados: preserva HP, Mana, CA, itens, habilidades e converte copper -> bronze', () => {
    const legacy = {
      id: 'legacy-1',
      name: 'Aldric de Valdombra',
      species: 'Mortal',
      level: 3,
      characterClass: 'Cavaleiro',
      hp: { current: 11, max: 16 },
      mana: { current: 5, max: 8 },
      xp: { current: 40, toNext: 150 },
      balanceStats: { forca: 3, vigor: 3, inteligencia: 2, raciocinio: 2 },
      vitals: { caValue: 14 },
      wallet: { gold: 4, silver: 7, copper: 25 },
      inventory: [
        {
          id: 'w1',
          name: 'Espada Longa de Ferro',
          category: 'weapon' as const,
          rarity: 'incomum' as const,
          weightKg: 1.8,
          equipped: true,
        },
        {
          id: 'a1',
          name: 'Cota de Malha Reforçada',
          category: 'armor' as const,
          rarity: 'raro' as const,
          weightKg: 9,
          equipped: true,
          slot: 'torso' as const,
          statsLabel: '+3 defesa',
        },
      ],
      createdSkills: [
        {
          id: 'sk-1',
          name: 'Golpe Poderoso com Espada',
          die: '1d8',
          attribute: 'forca',
          attributeMod: 3,
          howItWorks: 'Desfere um corte pesado causando dano extra com a lâmina.',
        },
        {
          id: 'sk-2',
          name: 'Oração de Vigília',
          die: '1d6',
          attribute: 'raciocinio',
          attributeMod: 2,
          howItWorks: 'Mantém o grupo alerta durante a noite.',
        },
      ],
    }

    const migrated = migrateCharacterSheet(legacy)

    expect(migrated.schemaVersion).toBe(CURRENT_CHARACTER_SCHEMA_VERSION)
    expect(migrated.hp).toEqual({ current: 11, max: 16 })
    expect(migrated.mana).toEqual({ current: 5, max: 8 })
    expect(migrated.xp).toEqual({ current: 40, toNext: 150 })
    expect(migrated.vitals?.dadoHp).toBe('1d12')
    expect(migrated.vitals?.dadoMana).toBe('1d6')
    expect(migrated.vitals?.dadoCa).toBe('1d10')
    expect(migrated.vitals?.divisorCa).toBe(2)
    expect(migrated.vitals?.iniciativa).toBe('1d20 + Raciocínio + 1')

    // Auditoria 6 pontos de atributo no legado (10 -> 6: vigor 3 -> 2, inteligencia 2 -> 1) preservando HP/Mana/CA totais
    expect(migrated.vitals?.hpRoll).toBe(14) // 16 - 2 vigor auditado
    expect(migrated.vitals?.manaRoll).toBe(6) // 8 - 2 inteligencia preservada
    expect(migrated.vitals?.caBaseRoll).toBe(22) // (14 - 3 defesa equipada) * 2 -> floor(22 / 2) = 11
    expect(migrated.vitals?.caValue).toBe(14)

    // CA recalculada preserva exatamente 14
    const ac = computeArmorClassFromState({
      caBaseRoll: migrated.vitals?.caBaseRoll,
      caValue: migrated.vitals?.caValue,
      level: migrated.level,
      inventory: migrated.inventory,
    })
    expect(ac.total).toBe(14)

    // Enriquecimento de armas e armaduras
    const sword = migrated.inventory.find((i) => i.id === 'w1')!
    expect(sword.weaponType).toBe('Espada Longa')
    expect(sword.gripType).toBe('versatile')
    expect(sword.activeGrip).toBe('one_hand')
    expect(sword.damageDieOneHand).toBe('1d8')
    expect(sword.damageDieTwoHands).toBe('1d10')
    expect(sword.durabilityMax).toBe(15) // Incomum = 15
    expect(sword.durabilityCurrent).toBe(15)

    const armor = migrated.inventory.find((i) => i.id === 'a1')!
    expect(armor.durabilityMax).toBe(20) // Raro = 20
    expect(armor.durabilityCurrent).toBe(20)
    expect(armor.defenseBonus).toBe(3)

    // Carteira: copper -> bronze sem perda e novas moedas inicializadas com 0
    expect(migrated.wallet).toEqual({
      gold: 4,
      silver: 7,
      bronze: 25,
      bloodCoins: 0,
      sealedContracts: 0,
      faeFavors: 0,
    })
    expect((migrated.wallet as Record<string, unknown>).copper).toBeUndefined()
    expect(migrated.walletLedger).toEqual([])
    expect(migrated.levelUpHistory).toEqual([])
    expect(migrated.lastRolledLevel).toBe(3)
    expect(migrated.turnEconomy).toEqual({ action: false, reaction: false, movement: false })
    expect(migrated.discoveredCodexIds).toEqual([])

    // Habilidade de combate sem weaponType sinalizada; habilidade não-arma não
    expect(migrated.pendingMigrationChoices?.skillsMissingWeaponType).toEqual(['sk-1'])
  })

  it('2. Idempotência: rodar migrateCharacterSheet 10 vezes produz exatamente o mesmo resultado', () => {
    const legacy = {
      id: 'legacy-idem',
      name: 'Balthazar',
      species: 'Mortal',
      level: 2,
      characterClass: 'Duelista',
      hp: { current: 10, max: 12 },
      mana: { current: 4, max: 7 },
      balanceStats: { vigor: 2, inteligencia: 2 },
      vitals: { caValue: 13 },
      wallet: { gold: 1, silver: 2, copper: 14, bronze: 6 },
      inventory: [
        {
          id: 'i-armor',
          name: 'Gibão de Couro',
          category: 'armor' as const,
          rarity: 'comum' as const,
          weightKg: 3,
          equipped: true,
          slot: 'torso' as const,
        },
      ],
    }

    const first = migrateCharacterSheet(legacy)
    let current = first
    for (let i = 0; i < 9; i++) {
      current = migrateCharacterSheet(current)
    }

    expect(current).toEqual(first)
    expect(current.vitals?.hpRoll).toBe(first.vitals?.hpRoll)
    expect(current.vitals?.caBaseRoll).toBe(first.vitals?.caBaseRoll)
    expect(current.wallet?.bronze).toBe(20) // 14 copper + 6 bronze somados apenas uma vez
  })

  it('3. Zero números flutuantes: bases reversas sempre resultam em inteiros >= 1', () => {
    const weirdLegacy = {
      id: 'legacy-float',
      name: 'Corvus',
      species: 'Elfo',
      level: 4,
      characterClass: 'Clérigo',
      hp: { current: 3.7 as unknown as number, max: 4.9 as unknown as number },
      mana: { current: 2.2 as unknown as number, max: 3.8 as unknown as number },
      balanceStats: { vigor: 6, raciocinio: 6 }, // maior que max -> deve truncar com piso >= 1
      vitals: { caValue: 8.5 as unknown as number },
      inventory: [
        {
          id: 'sh1',
          name: 'Escudo Pesado',
          category: 'armor' as const,
          rarity: 'ancestral' as const,
          weightKg: 5,
          equipped: true,
          slot: 'hands' as const,
          statsLabel: '+12 defesa',
        },
      ],
    }

    const migrated = migrateCharacterSheet(weirdLegacy)
    expect(Number.isInteger(migrated.vitals?.hpRoll)).toBe(true)
    expect(Number.isInteger(migrated.vitals?.manaRoll)).toBe(true)
    expect(Number.isInteger(migrated.vitals?.caBaseRoll)).toBe(true)
    expect(Number.isInteger(migrated.vitals?.divisorCa)).toBe(true)
    expect(migrated.vitals!.hpRoll!).toBeGreaterThanOrEqual(1)
    expect(migrated.vitals!.manaRoll!).toBeGreaterThanOrEqual(1)
    expect(migrated.vitals!.caBaseRoll!).toBeGreaterThanOrEqual(1)
  })

  it('4. Pendências corretas e Vampiro sem Mana preservando Sangue intacto', () => {
    const vampireLvl6 = {
      id: 'legacy-vamp',
      name: 'Carmilla',
      species: 'Vampiro',
      clan: 'Toreador',
      level: 6,
      characterClass: 'Duelista',
      hp: { current: 18, max: 20 },
      blood: { current: 7, max: 10 },
      balanceStats: { vigor: 4, destreza: 4 },
      vitals: { caValue: 12 },
      approval: 'changes' as const, // ficha que voltou para rascunho/revisão ao subir atualização
      needsRuleReview: true,
      inventory: [],
      createdSkills: [],
    }

    const migrated = migrateCharacterSheet(vampireLvl6)
    expect(migrated.schemaVersion).toBe(2)
    expect(migrated.vitals?.manaRoll).toBeNull()
    expect(migrated.vitals?.manaDie).toBeNull()
    expect(migrated.mana).toBeUndefined()
    expect(migrated.blood).toEqual({ current: 7, max: 10 })
    expect(migrated.approval).toBe('changes')
    expect(migrated.needsRuleReview).toBe(true)
    expect(migrated.pendingMigrationChoices?.needsProfessions).toBe(true)
    expect(migrated.pendingMigrationChoices?.needsSubclass).toBe(true)
  })

  it('5. Lazy Migration, Lote ADM (incluindo rascunhos e fichas que viraram rascunho) e ferramenta inicial única', async () => {
    const gmEmail = 'mestre.mig@ci.local'
    const p1Email = 'player.mig1@ci.local'
    const p2Email = 'player.mig2@ci.local'
    const gmToken = signDevToken(gmEmail, 'Mestre Migrador', 'narrator').accessToken
    const p1Token = signDevToken(p1Email, 'Jogadora Rascunho', 'player').accessToken

    await ensureProfile(gmEmail, 'Mestre Migrador', 'narrator')
    await ensureProfile(p1Email, 'Jogadora Rascunho', 'player')
    await ensureProfile(p2Email, 'Jogador Revisão', 'player')

    // Ficha em rascunho (draft) sem schemaVersion
    const draftChar = await upsertCharacter(p1Email, {
      name: 'Helena Rascunho',
      species: 'Mortal',
      level: 5,
      characterClass: 'Cavaleiro',
      hp: { current: 14, max: 14 },
      mana: { current: 6, max: 6 },
      approval: 'draft',
      balanceStats: { vigor: 2, inteligencia: 2, forca: 3 },
      vitals: { caValue: 12 },
      createdSkills: [
        {
          id: 'sk-old-cut',
          name: 'Corte Vertical',
          die: '1d8',
          attribute: 'forca',
          attributeMod: 3,
          howItWorks: 'Ataque com espada que causa dano cortante.',
        },
      ],
    })

    // Ficha que virou rascunho/revisão (changes + needsRuleReview) em outro jogador
    const revertedChar = await upsertCharacter(p2Email, {
      name: 'Lúcio Revisão',
      species: 'Vampiro',
      clan: 'Brujah',
      level: 3,
      characterClass: 'Berserker',
      hp: { current: 16, max: 16 },
      blood: { current: 8, max: 10 },
      approval: 'changes',
      needsRuleReview: true,
      ruleReviewNote: 'Virou rascunho/revisão na atualização anterior.',
      balanceStats: { vigor: 3 },
      vitals: { caValue: 11 },
    })

    // Lazy Migration na leitura GET /api/v1/me/profile migra a ficha em draft automaticamente
    const profRes = await request(app)
      .get('/api/v1/me/profile')
      .set('Authorization', `Bearer ${p1Token}`)
      .expect(200)

    const loadedDraft = profRes.body.characters.find((c: { id: string }) => c.id === draftChar.id)
    expect(loadedDraft.schemaVersion).toBe(2)
    expect(loadedDraft.approval).toBe('draft')
    expect(loadedDraft.vitals.hpRoll).toBe(12)
    expect(loadedDraft.pendingMigrationChoices.needsProfessions).toBe(true)
    expect(loadedDraft.pendingMigrationChoices.needsSubclass).toBe(true)
    expect(loadedDraft.pendingMigrationChoices.skillsMissingWeaponType).toEqual(['sk-old-cut'])

    // Lote ADM migra a ficha restante que virou rascunho/revisão (p2) sem remigrar p1
    const batchRes = await request(app)
      .post('/api/v1/admin/chronicle/migrate-legacy-characters')
      .set('Authorization', `Bearer ${gmToken}`)
      .expect(200)

    expect(batchRes.body.updated).toBe(1)
    expect(batchRes.body.draftsUpdated).toBe(1)
    expect(batchRes.body.alreadyUpToDate).toBe(1)
    expect(batchRes.body.errors).toBe(0)

    const migratedReverted = getCharacter(p2Email, revertedChar.id)
    expect(migratedReverted?.schemaVersion).toBe(2)
    expect(migratedReverted?.approval).toBe('changes')
    expect(migratedReverted?.vitals?.manaRoll).toBeNull()
    expect(migratedReverted?.blood).toEqual({ current: 8, max: 10 })

    // Resolver Ofícios pelo banner entrega a ferramenta inicial EXATAMENTE 1 VEZ
    const resolve1 = await request(app)
      .post(`/api/v1/me/characters/${draftChar.id}/resolve-migration`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        craftFamilies: ['Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro',
          },
        ],
        skillWeaponTypes: [{ skillId: 'sk-old-cut', weaponType: 'Espada Longa' }],
      })
      .expect(200)

    expect(resolve1.body.initialToolAdded).toBeTruthy()
    expect(resolve1.body.character.initialToolGranted).toBe(true)
    expect(resolve1.body.character.identity.craftSpecializations[0].specialtyLevel).toBe(0)
    expect(resolve1.body.character.pendingMigrationChoices.needsProfessions).toBeUndefined()
    expect(resolve1.body.character.pendingMigrationChoices.skillsMissingWeaponType).toBeUndefined()
    const invCountAfterFirst = resolve1.body.character.inventory.length
    expect(invCountAfterFirst).toBe(1)

    // Chamar novamente NÃO duplica ferramenta inicial
    const resolve2 = await request(app)
      .post(`/api/v1/me/characters/${draftChar.id}/resolve-migration`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        craftFamilies: ['Metalurgia e Armamento'],
        craftSpecializations: [
          {
            oficioOrigemId: 'Metalurgia e Armamento',
            craftKey: 'ferreiro',
            craftName: 'Ferreiro',
          },
        ],
      })
      .expect(200)

    expect(resolve2.body.initialToolAdded).toBeNull()
    expect(resolve2.body.character.inventory.length).toBe(invCountAfterFirst)
  })
})
