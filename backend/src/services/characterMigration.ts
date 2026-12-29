import type { ReferenceEntry } from './compendiumCatalogStore.js'
import type {
  ActiveEffect,
  CharacterIdentity,
  CharacterInventoryItem,
  CharacterLevelUpEntry,
  CharacterTurnEconomy,
  CharacterVitalsMeta,
  CharacterWallet,
  CharacterWalletLedgerEntry,
  CraftSpecializationSelection,
  CreatedSkill,
  PendingMigrationChoices,
  ProfileCharacter,
} from './profileStore.js'
import {
  CURRENT_CHARACTER_SCHEMA_VERSION,
  INITIAL_APTITUDE_POINTS,
  LEVEL_PROGRESSION_TABLE,
  OFFICIAL_APTITUDE_KEYS,
  OFFICIAL_ATTRIBUTE_KEYS,
  computeArmorClassFromState,
  computeItemPotentialDefenseBonus,
  durabilityMaxForRarity,
  foldLookup,
  getManaAttributeForClass,
  getOfficialClassProfile,
  inferWeaponMetadata,
  initialToolForCraft,
  isCombatWeaponSkill,
  isShieldLikeItem,
  isVampireSpecies,
  rebalanceStatsToBudget,
  resolveCanonicalCraftFamily,
  resolveEffectiveClassProfile,
  resolvePrimaryCraftFamily,
  sumEquippedDefenseBonus,
  type SubclassDiceOverride,
} from './rpgRulesEngine.js'

export { CURRENT_CHARACTER_SCHEMA_VERSION }

export type MigrationCatalogInput =
  | readonly ReferenceEntry[]
  | {
      equipment?: readonly ReferenceEntry[]
      subclasses?: readonly ReferenceEntry[]
      crafts?: readonly ReferenceEntry[]
      mortalOrders?: readonly ReferenceEntry[]
    }
  | null
  | undefined

export type LegacyCharacterMigrationInput = Partial<ProfileCharacter> & {
  id: string
  name: string
  species: string
  level: number
  hp: { current: number; max: number }
  copper?: number
  wallet?: Partial<CharacterWallet> & { copper?: number }
}

function toInt(value: unknown, fallback = 0): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return Math.trunc(fallback)
  return Math.trunc(n)
}

function normalizeCatalog(catalog: MigrationCatalogInput): {
  equipment: readonly ReferenceEntry[]
  subclasses: readonly ReferenceEntry[]
  crafts: readonly ReferenceEntry[]
  mortalOrders: readonly ReferenceEntry[]
} {
  if (!catalog) return { equipment: [], subclasses: [], crafts: [], mortalOrders: [] }
  if (Array.isArray(catalog)) {
    const entries = catalog as readonly ReferenceEntry[]
    return {
      equipment: entries.filter((e) => e.kind === 'equipment_type'),
      subclasses: entries.filter((e) => e.kind === 'subclass'),
      crafts: entries.filter((e) => e.kind === 'craft'),
      mortalOrders: entries.filter((e) => e.kind === 'mortal_order'),
    }
  }
  const obj = catalog as {
    equipment?: readonly ReferenceEntry[]
    subclasses?: readonly ReferenceEntry[]
    crafts?: readonly ReferenceEntry[]
    mortalOrders?: readonly ReferenceEntry[]
  }
  return {
    equipment: obj.equipment ?? [],
    subclasses: obj.subclasses ?? [],
    crafts: obj.crafts ?? [],
    mortalOrders: obj.mortalOrders ?? [],
  }
}

function toSubclassOverride(
  subclassName: string | null | undefined,
  subclasses: readonly ReferenceEntry[],
): SubclassDiceOverride | null {
  if (!subclassName?.trim()) return null
  const needle = foldLookup(subclassName)
  const entry = subclasses.find((s) => foldLookup(s.name) === needle)
  if (!entry?.metadata) return null
  const m = entry.metadata
  return {
    hpDie: typeof m.hpDie === 'string' ? m.hpDie : null,
    manaDie: typeof m.manaDie === 'string' ? m.manaDie : null,
    caDie: typeof m.caDie === 'string' ? m.caDie : null,
    initiativeBase: typeof m.initiativeBase === 'string' ? m.initiativeBase : null,
    initiativeClass: typeof m.initiativeClass === 'string' ? m.initiativeClass : null,
  }
}

function enrichInventoryItem(
  item: CharacterInventoryItem,
  equipmentById: Map<string, ReferenceEntry>,
  equipmentByName: Map<string, ReferenceEntry>,
): CharacterInventoryItem {
  const catalogMatch =
    (item.sourceEntityId ? equipmentById.get(item.sourceEntityId) : undefined) ??
    equipmentById.get(item.id) ??
    equipmentByName.get(foldLookup(item.name))
  const meta = (catalogMatch?.metadata as Record<string, unknown> | undefined) ?? null
  const next: CharacterInventoryItem = { ...item }

  const isWeapon = next.category === 'weapon'
  const isArmor = next.category === 'armor'
  const isShield = isShieldLikeItem(next)
  const isDefensiveSlot =
    next.slot === 'head' || next.slot === 'torso' || next.slot === 'hands' || next.slot === 'feet'

  if (isWeapon) {
    const inferred = inferWeaponMetadata(next.name, meta)
    if (!next.weaponType) next.weaponType = inferred.weaponType
    if (!next.gripType) next.gripType = inferred.gripType
    if (!next.activeGrip) {
      next.activeGrip =
        next.gripType === 'two_hands' || next.gripType === 'ranged' ? 'two_hands' : 'one_hand'
    }
    if (next.damageDieOneHand === undefined) next.damageDieOneHand = inferred.damageDieOneHand
    if (next.damageDieTwoHands === undefined) next.damageDieTwoHands = inferred.damageDieTwoHands
    if (!next.attackAttribute) next.attackAttribute = inferred.attackAttribute
    if (!next.damageTags || next.damageTags.length === 0) next.damageTags = inferred.damageTags
    if (!next.linkedSkillKey) next.linkedSkillKey = inferred.linkedSkillKey
  }

  if (isWeapon || isArmor || isShield) {
    const fallbackMax = durabilityMaxForRarity(next.rarity)
    const durMax = Math.max(
      1,
      toInt(next.durabilityMax ?? next.durability?.max ?? fallbackMax, fallbackMax),
    )
    const rawCur = next.durabilityCurrent ?? next.durability?.current ?? durMax
    const durCur = Math.max(0, Math.min(durMax, toInt(rawCur, durMax)))
    next.durabilityMax = durMax
    next.durabilityCurrent = durCur
    next.durability = {
      current: durCur,
      max: durMax,
    }
  }

  if (isArmor || isShield || isDefensiveSlot) {
    const derivedBonus = Math.max(0, toInt(computeItemPotentialDefenseBonus(next), 0))
    if (next.defenseBonus === undefined || next.defenseBonus === null) {
      if (isArmor || isShield || derivedBonus > 0) {
        next.defenseBonus = derivedBonus
      }
    } else {
      next.defenseBonus = Math.max(0, toInt(next.defenseBonus, derivedBonus))
    }
  }

  return next
}

function normalizeCharacterWallet(sheet: LegacyCharacterMigrationInput): {
  wallet: CharacterWallet
  walletLedger: CharacterWalletLedgerEntry[]
} {
  const rawWallet = (sheet.wallet ?? {}) as Partial<CharacterWallet> & { copper?: number }
  const legacyRootCopper =
    typeof sheet.copper === 'number' && Number.isFinite(sheet.copper) ? Math.max(0, toInt(sheet.copper)) : 0
  const legacyWalletCopper =
    typeof rawWallet.copper === 'number' && Number.isFinite(rawWallet.copper)
      ? Math.max(0, toInt(rawWallet.copper))
      : 0
  const existingBronze = Math.max(0, toInt(rawWallet.bronze ?? 0))

  const wallet: CharacterWallet = {
    gold: Math.max(0, toInt(rawWallet.gold ?? 0)),
    silver: Math.max(0, toInt(rawWallet.silver ?? 0)),
    bronze: Math.max(0, toInt(existingBronze + legacyWalletCopper + legacyRootCopper)),
    bloodCoins: Math.max(0, toInt(rawWallet.bloodCoins ?? 0)),
    sealedContracts: Math.max(0, toInt(rawWallet.sealedContracts ?? 0)),
    faeFavors: Math.max(0, toInt(rawWallet.faeFavors ?? 0)),
  }

  const walletLedger: CharacterWalletLedgerEntry[] = Array.isArray(sheet.walletLedger)
    ? sheet.walletLedger.map((entry) => ({
        ...entry,
        amount: toInt(entry.amount, 0),
      }))
    : []

  return { wallet, walletLedger }
}

function migrateCraftIdentity(
  identity: CharacterIdentity,
  craftsCatalog: readonly ReferenceEntry[],
): {
  identity: CharacterIdentity
  needsProfessions: boolean
} {
  const nextIdentity: CharacterIdentity = {
    ...identity,
    patrons: Array.isArray(identity.patrons) ? [...identity.patrons] : [],
    editCounts: {
      house: toInt(identity.editCounts?.house ?? 0),
      nature: toInt(identity.editCounts?.nature ?? 0),
      demeanor: toInt(identity.editCounts?.demeanor ?? 0),
      concept: toInt(identity.editCounts?.concept ?? 0),
      residence: toInt(identity.editCounts?.residence ?? 0),
    },
  }

  const rawSpecs = Array.isArray(nextIdentity.craftSpecializations)
    ? nextIdentity.craftSpecializations
    : []

  if (rawSpecs.length > 0) {
    nextIdentity.craftSpecializations = rawSpecs.map((spec, index): CraftSpecializationSelection => {
      const origin = resolveCanonicalCraftFamily(spec.oficioOrigemId) ?? spec.oficioOrigemId
      return {
        ...spec,
        oficioOrigemId: origin,
        role: spec.role ?? (index === 0 ? 'primary' : 'secondary'),
        specialtyLevel: Math.max(0, Math.min(5, toInt(spec.specialtyLevel ?? 0))),
        knowledgePoints: Math.max(0, toInt(spec.knowledgePoints ?? 0)),
        unlockedRecipes: Array.isArray(spec.unlockedRecipes) ? [...spec.unlockedRecipes] : [],
      }
    })
    if (!nextIdentity.craftFamilies || nextIdentity.craftFamilies.length === 0) {
      nextIdentity.craftFamilies = Array.from(
        new Set(nextIdentity.craftSpecializations.map((s) => s.oficioOrigemId).filter(Boolean)),
      ).slice(0, 2)
    }
    return { identity: nextIdentity, needsProfessions: false }
  }

  // Ficha antiga com craftKey/craftName único salvo: preserva como especialização Nv. 0 sem inventar nada
  const legacyCraftName = nextIdentity.craftName?.trim()
  const legacyCraftKey = nextIdentity.craftKey?.trim()
  if (legacyCraftName || legacyCraftKey) {
    const matched = craftsCatalog.find(
      (c) =>
        (legacyCraftKey && foldLookup(c.itemKey ?? c.id) === foldLookup(legacyCraftKey)) ||
        (legacyCraftName && foldLookup(c.name) === foldLookup(legacyCraftName)),
    )
    const family =
      resolveCanonicalCraftFamily(matched?.groupName) ??
      resolveCanonicalCraftFamily(nextIdentity.craftFamilies?.[0]) ??
      resolveCanonicalCraftFamily(legacyCraftName) ??
      matched?.groupName?.trim() ??
      'Metalurgia e Armamento'

    const spec: CraftSpecializationSelection = {
      oficioOrigemId: family,
      craftKey: legacyCraftKey || matched?.itemKey || foldLookup(legacyCraftName || family),
      craftName: legacyCraftName || matched?.name || family,
      competenceKey:
        typeof matched?.metadata?.competenceKey === 'string'
          ? matched.metadata.competenceKey
          : null,
      role: 'primary',
      specialtyLevel: 0,
      knowledgePoints: 0,
      unlockedRecipes: [],
    }
    nextIdentity.craftSpecializations = [spec]
    if (!nextIdentity.craftFamilies || nextIdentity.craftFamilies.length === 0) {
      nextIdentity.craftFamilies = [family]
    }
    return { identity: nextIdentity, needsProfessions: false }
  }

  // Sem ofícios ou especializações escolhidos -> sinalizar pendência visual (NUNCA sortear/inventar)
  const hasFamiliesOnly = Array.isArray(nextIdentity.craftFamilies) && nextIdentity.craftFamilies.length > 0
  return { identity: nextIdentity, needsProfessions: !hasFamiliesOnly }
}

/** Calcula de forma determinística todas as pendências visuais de migração de uma ficha. */
export function computePendingMigrationChoices(sheet: {
  level: number
  subclass?: string | null
  identity?: Partial<CharacterIdentity> | null
  createdSkills?: readonly CreatedSkill[] | null
}): PendingMigrationChoices {
  const idn = sheet.identity ?? {}
  const hasSpecs = Array.isArray(idn.craftSpecializations) && idn.craftSpecializations.length > 0
  const hasLegacyCraft = Boolean(idn.craftKey?.trim() || idn.craftName?.trim())
  const hasFamilies = Array.isArray(idn.craftFamilies) && idn.craftFamilies.length > 0
  const needsProfessions = !hasSpecs && !hasLegacyCraft && !hasFamilies

  const skillsMissingWeaponType = (sheet.createdSkills ?? [])
    .filter((sk) => isCombatWeaponSkill(sk))
    .map((sk) => sk.id)

  const needsSubclass = Math.trunc(sheet.level) >= 5 && !sheet.subclass?.trim()

  const out: PendingMigrationChoices = {}
  if (needsProfessions) out.needsProfessions = true
  if (skillsMissingWeaponType.length > 0) out.skillsMissingWeaponType = skillsMissingWeaponType
  if (needsSubclass) out.needsSubclass = true
  return out
}

function hasExistingInitialTool(
  inventory: readonly CharacterInventoryItem[],
  identity: CharacterIdentity,
): boolean {
  const primaryFamily = resolvePrimaryCraftFamily(identity)
  if (!primaryFamily) return false
  const expectedTool = initialToolForCraft({ family: primaryFamily })
  if (!expectedTool) return false
  const targetName = foldLookup(expectedTool.name)
  return inventory.some(
    (item) =>
      foldLookup(item.name) === targetName ||
      foldLookup(item.sourceEntityId ?? '') === foldLookup(`initial-tool:${primaryFamily}`),
  )
}

/**
 * Migrador Automático de Fichas Antigas (Valdombra 1242 — `schemaVersion = 2`).
 *
 * Regras garantidas:
 * - Inclui TODOS os estados de ficha: rascunho (`draft`), fichas que viraram rascunho/revisão
 *   (`changes` / `needsRuleReview`), aguardando (`submitted`) e aprovadas (`approved`).
 * - Zero perda de dados: preserva HP, Mana/Glamour, Sangue, CA, XP, nível, atributos, aptidões,
 *   inventário, habilidades, histórico, aprovação e saldos existentes.
 * - Zero números flutuantes: todos os cálculos numéricos usam inteiros estritos (`Math.trunc`).
 * - 100% idempotente: executar 1 vez ou N vezes produz resultado idêntico.
 */
/**
 * Audita e corrige de forma idempotente fichas legadas com pontos excedentes em
 * Atributos (orçamento inicial 6) ou Aptidões (orçamento inicial 6), preservando
 * integralmente pontos ganhos por evolução, Virtudes e Antecedentes.
 */
function auditAndRebalanceCharacterStats(params: {
  rawStats: Record<string, number> | null | undefined
  safeLevel: number
  species?: string | null
  hasExplicitClaimedRewardLevels?: boolean
  claimedRewardLevels?: number[]
  levelUpHistory?: CharacterLevelUpEntry[]
  pendingRewards?: { aptitudePoints?: number; attributePoints?: number } | null
  studyGrants?: ProfileCharacter['studyGrants']
  alreadyAudited?: boolean
  existingHistory?: CharacterProfileHistoryList
}): {
  stats: Record<string, number> | null | undefined
  historyEntries: NonNullable<ProfileCharacter['history']>
  needsNarratorStatsAudit: boolean
} {
  const existingHistory = params.existingHistory ?? []
  if (params.alreadyAudited || !params.rawStats || typeof params.rawStats !== 'object') {
    return { stats: params.rawStats, historyEntries: existingHistory, needsNarratorStatsAudit: false }
  }

  let working: Record<string, number> = {}
  for (const [k, rawV] of Object.entries(params.rawStats)) {
    const num = Number(rawV)
    if (!Number.isFinite(num)) continue
    working[k] = Math.max(0, Math.floor(num))
  }

  const hasExplicitClaimed = Boolean(
    params.hasExplicitClaimedRewardLevels && Array.isArray(params.claimedRewardLevels),
  )
  const recordedLevelUps = (params.levelUpHistory ?? [])
    .map((entry) => Math.trunc(entry.level))
    .filter((lv) => lv >= 1 && lv <= 20)
  const hasReliableLevelHistory = hasExplicitClaimed || recordedLevelUps.length > 0

  const appliedStudyAttr = (params.studyGrants ?? [])
    .filter((g) => g.status === 'applied' && g.targetKind === 'attribute' && g.delta > 0)
    .reduce((sum, g) => sum + Math.floor(g.delta), 0)
  const appliedStudyApt = (params.studyGrants ?? [])
    .filter((g) => g.status === 'applied' && g.targetKind === 'aptitude' && g.delta > 0)
    .reduce((sum, g) => sum + Math.floor(g.delta), 0)

  // Seção 11: desconsiderar nível de criação (0 ou 1 sem evolução) e bônus presumidos de Humano ou Elfo.
  const levelsToCount = new Set<number>()
  if (hasExplicitClaimed) {
    for (const lv of params.claimedRewardLevels ?? []) {
      const clean = Math.trunc(lv)
      if (clean >= 1 && clean <= 20) levelsToCount.add(clean)
    }
  } else {
    for (const lv of recordedLevelUps) {
      levelsToCount.add(lv)
    }
  }

  const earnedAttrFromRecorded = LEVEL_PROGRESSION_TABLE.filter((e) => levelsToCount.has(e.level)).reduce(
    (s, e) => s + e.attributePoints,
    0,
  )
  const earnedAptFromRecorded = LEVEL_PROGRESSION_TABLE.filter((e) => levelsToCount.has(e.level)).reduce(
    (s, e) => s + e.aptitudePoints,
    0,
  )
  const unspentAttr = Math.max(0, Math.floor(params.pendingRewards?.attributePoints ?? 0))
  const unspentApt = Math.max(0, Math.floor(params.pendingRewards?.aptitudePoints ?? 0))

  const provenAttrBudget = 6 + Math.max(0, earnedAttrFromRecorded - unspentAttr) + appliedStudyAttr
  const provenAptBudget =
    INITIAL_APTITUDE_POINTS + Math.max(0, earnedAptFromRecorded - unspentApt) + appliedStudyApt

  // Seção 11: ficha de nível > 1 sem histórico confiável de evolução:
  // - Só reduz excesso comprovado acima do máximo teórico para o nível (sem bônus racial presumido);
  // - Se houver pontos acima do orçamento inicial mas dentro do teto teórico do nível, sinaliza revisão sem descontar.
  let allowedAttrBudget = provenAttrBudget
  let allowedAptBudget = provenAptBudget
  let uncertainHistoryFlag = false
  if (params.safeLevel > 1 && !hasReliableLevelHistory) {
    const maxLevels = new Set(Array.from({ length: Math.min(20, params.safeLevel) }, (_, i) => i + 1))
    const maxEarnedAttr = LEVEL_PROGRESSION_TABLE.filter((e) => maxLevels.has(e.level)).reduce(
      (s, e) => s + e.attributePoints,
      0,
    )
    const maxEarnedApt = LEVEL_PROGRESSION_TABLE.filter((e) => maxLevels.has(e.level)).reduce(
      (s, e) => s + e.aptitudePoints,
      0,
    )
    allowedAttrBudget = 6 + Math.max(0, maxEarnedAttr - unspentAttr) + appliedStudyAttr
    allowedAptBudget =
      INITIAL_APTITUDE_POINTS + Math.max(0, maxEarnedApt - unspentApt) + appliedStudyApt
    const totalAttrNow = OFFICIAL_ATTRIBUTE_KEYS.reduce((s, k) => s + (working[k] ?? 0), 0)
    const totalAptNow = OFFICIAL_APTITUDE_KEYS.reduce((s, k) => s + (working[k] ?? 0), 0)
    if (
      (totalAttrNow > provenAttrBudget && totalAttrNow <= allowedAttrBudget) ||
      (totalAptNow > provenAptBudget && totalAptNow <= allowedAptBudget)
    ) {
      uncertainHistoryFlag = true
    }
  }

  const attrResult = rebalanceStatsToBudget(working, OFFICIAL_ATTRIBUTE_KEYS, allowedAttrBudget)
  working = attrResult.nextStats
  const aptResult = rebalanceStatsToBudget(working, OFFICIAL_APTITUDE_KEYS, allowedAptBudget)
  working = aptResult.nextStats

  const nextHistory = [...existingHistory]
  const totalRemoved = attrResult.removedPoints + aptResult.removedPoints
  if (totalRemoved > 0) {
    const summaryParts = [...attrResult.adjustments, ...aptResult.adjustments].map(
      (adj) => `${adj.key} de ${adj.from} para ${adj.to}`,
    )
    nextHistory.unshift({
      id: `audit-v2-${params.safeLevel}-${totalRemoved}`,
      at: new Date().toISOString(),
      kind: 'system',
      title: 'Auditoria automática de pontos da ficha',
      detail: `Ajustados ${totalRemoved} pontos excedentes para o orçamento oficial — ${summaryParts.join(', ')}.`,
    })
  }

  return {
    stats: working,
    historyEntries: nextHistory.slice(0, 60),
    needsNarratorStatsAudit: uncertainHistoryFlag || (totalRemoved > 0 && params.safeLevel > 0),
  }
}

type CharacterProfileHistoryList = NonNullable<ProfileCharacter['history']>

export function migrateCharacterSheet(
  rawSheet: LegacyCharacterMigrationInput,
  catalog?: MigrationCatalogInput,
): ProfileCharacter {
  const { equipment, subclasses, crafts, mortalOrders } = normalizeCatalog(catalog)
  const equipmentById = new Map<string, ReferenceEntry>()
  const equipmentByName = new Map<string, ReferenceEntry>()
  for (const entry of equipment) {
    if (entry.id) equipmentById.set(entry.id, entry)
    if (entry.itemKey) equipmentById.set(entry.itemKey, entry)
    if (entry.name) equipmentByName.set(foldLookup(entry.name), entry)
  }

  // Clona removendo eventual campo legado `copper` da raiz sem alterar a referência recebida
  const { copper: _rootCopper, ...baseCopy } = rawSheet as LegacyCharacterMigrationInput & {
    copper?: number
  }
  const cloned = JSON.parse(JSON.stringify(baseCopy)) as ProfileCharacter

  const safeLevel = Math.max(0, toInt(cloned.level ?? 1, 1))
  const safeHpMax = Math.max(1, toInt(cloned.hp?.max ?? 10, 10))
  const safeHpCurrent = Math.max(0, Math.min(safeHpMax, toInt(cloned.hp?.current ?? safeHpMax, safeHpMax)))

  const hasExplicitClaimed = Array.isArray(cloned.claimedRewardLevels)
  const existingClaimed = hasExplicitClaimed
    ? cloned.claimedRewardLevels!.map((n) => Math.trunc(n)).filter((n) => n >= 1 && n <= 20)
    : Array.isArray(cloned.levelUpHistory) && cloned.levelUpHistory.length > 0
      ? cloned.levelUpHistory.map((e) => Math.trunc(e.level)).filter((n) => n >= 1 && n <= 20)
      : []

  const statsAudit = auditAndRebalanceCharacterStats({
    rawStats: cloned.balanceStats,
    safeLevel,
    species: cloned.species,
    hasExplicitClaimedRewardLevels: hasExplicitClaimed,
    claimedRewardLevels: existingClaimed,
    levelUpHistory: Array.isArray(cloned.levelUpHistory) ? cloned.levelUpHistory : [],
    pendingRewards: cloned.pendingRewards,
    studyGrants: cloned.studyGrants,
    alreadyAudited: (cloned.statsAuditVersion ?? 0) >= 1 && (cloned.statsAuditRev ?? 0) >= 2,
    existingHistory: Array.isArray(cloned.history) ? cloned.history : [],
  })
  cloned.balanceStats = statsAudit.stats

  // 2. Enriquecimento de Armas e Equipamentos no Inventário (executado antes da CA reversa)
  const enrichedInventory = (Array.isArray(cloned.inventory) ? cloned.inventory : []).map((item) =>
    enrichInventoryItem(item, equipmentById, equipmentByName),
  )

  // 1. Dados da Classe e Bases Reversas (estritamente inteiras >= 1, sem sobrescrever existentes)
  const className = cloned.characterClass?.trim() || null
  const subclassOverride = toSubclassOverride(cloned.subclass, subclasses)
  const effectiveClass = resolveEffectiveClassProfile(className, subclassOverride)
  const officialClass = getOfficialClassProfile(className)

  const prevVitals: CharacterVitalsMeta = { ...(cloned.vitals ?? {}) }
  const speciesIsVampire = isVampireSpecies(cloned.species)
  const speciesUsesMana =
    !speciesIsVampire &&
    cloned.mana != null &&
    Number.isFinite(cloned.mana.max) &&
    toInt(cloned.mana.max) > 0

  const hpDie = prevVitals.hpDie ?? prevVitals.dadoHp ?? effectiveClass?.hpDie ?? officialClass?.hpDie ?? null
  const manaDie = speciesIsVampire
    ? null
    : (prevVitals.manaDie ?? prevVitals.dadoMana ?? effectiveClass?.manaDie ?? officialClass?.manaDie ?? null)
  const caDie = prevVitals.caDie ?? prevVitals.dadoCa ?? effectiveClass?.caDie ?? officialClass?.caDie ?? null
  const divisorCa = Math.max(1, toInt(prevVitals.divisorCa ?? 2, 2))
  const iniciativa =
    prevVitals.iniciativa ??
    effectiveClass?.initiativeByClass.formula ??
    officialClass?.initiativeByClass.formula ??
    '1d20 + Raciocínio'

  const vigor = toInt(cloned.balanceStats?.vigor ?? 0, 0)
  const hpRoll =
    prevVitals.hpRoll != null && Number.isFinite(prevVitals.hpRoll)
      ? Math.max(1, toInt(prevVitals.hpRoll))
      : Math.max(1, toInt(safeHpMax - vigor))

  let manaRoll: number | null = null
  if (speciesIsVampire) {
    manaRoll = null
  } else if (prevVitals.manaRoll != null && Number.isFinite(prevVitals.manaRoll)) {
    manaRoll = Math.max(1, toInt(prevVitals.manaRoll))
  } else if (speciesUsesMana && cloned.mana) {
    const manaAttrKey = effectiveClass?.manaAttribute ?? getManaAttributeForClass(className)
    const manaAttrVal = toInt(cloned.balanceStats?.[manaAttrKey] ?? 0, 0)
    manaRoll = Math.max(1, toInt(toInt(cloned.mana.max) - manaAttrVal))
  }

  const equippedDefenseBonus = Math.max(0, toInt(sumEquippedDefenseBonus(enrichedInventory), 0))
  const hasExplicitCaValue = prevVitals.caValue != null && Number.isFinite(prevVitals.caValue)
  const fallbackBase = 10 + Math.max(0, safeLevel - 1)
  const rawLegacyBase = hasExplicitCaValue
    ? Math.max(1, toInt(prevVitals.caValue) - equippedDefenseBonus)
    : fallbackBase
  const hasCaBaseRoll = prevVitals.caBaseRoll != null && Number.isFinite(prevVitals.caBaseRoll) && prevVitals.caBaseRoll > 0
  const caBaseRoll = hasCaBaseRoll
    ? Math.max(1, toInt(prevVitals.caBaseRoll))
    : Math.max(2, toInt(rawLegacyBase * 2))
  const caBaseBonus = Math.max(0, toInt(prevVitals.caBaseBonus ?? 0, 0))
  const computedAc = computeArmorClassFromState({
    caBaseRoll,
    caBaseBonus,
    caValue: hasExplicitCaValue ? toInt(prevVitals.caValue) : null,
    level: safeLevel,
    inventory: enrichedInventory,
  })

  const nextVitals: CharacterVitalsMeta = {
    ...prevVitals,
    hpDie,
    dadoHp: hpDie,
    hpRoll,
    manaDie,
    dadoMana: manaDie,
    manaRoll,
    caDie,
    dadoCa: caDie,
    divisorCa,
    iniciativa,
    caBaseRoll,
    caBaseBonus,
    caValue: computedAc.total,
  }

  const levelUpHistory: CharacterLevelUpEntry[] = Array.isArray(cloned.levelUpHistory)
    ? cloned.levelUpHistory
    : []
  const lastRolledLevel =
    cloned.lastRolledLevel != null && Number.isFinite(cloned.lastRolledLevel)
      ? Math.max(0, toInt(cloned.lastRolledLevel))
      : safeLevel

  // 3. Carteira por Personagem e Padronização de Bronze (copper -> bronze sem perda, idempotente)
  const { wallet, walletLedger } = normalizeCharacterWallet(rawSheet)

  // 4. Ofícios, Especializações e Maestria (Nv. 0 a 5)
  const rawIdn = cloned.identity ?? ({} as Partial<CharacterIdentity>)
  const baseIdentity: CharacterIdentity = {
    faith: null,
    house: null,
    nature: null,
    demeanor: null,
    concept: null,
    residence: null,
    chronicleName: null,
    ...rawIdn,
    patrons: Array.isArray(rawIdn.patrons) ? rawIdn.patrons : [],
    editCounts: {
      house: toInt(rawIdn.editCounts?.house ?? 0),
      nature: toInt(rawIdn.editCounts?.nature ?? 0),
      demeanor: toInt(rawIdn.editCounts?.demeanor ?? 0),
      concept: toInt(rawIdn.editCounts?.concept ?? 0),
      residence: toInt(rawIdn.editCounts?.residence ?? 0),
    },
  }
  const { identity: migratedIdentity } = migrateCraftIdentity(baseIdentity, crafts)
  // Reconciliação inequívoca de ordem de caçador em fichas antigas (sem alterar clã vampírico)
  if (!speciesIsVampire && !migratedIdentity.hunterOrderKey && cloned.clan?.trim()) {
    const clanFold = foldLookup(cloned.clan)
    const exactMatches = mortalOrders.filter(
      (order) =>
        foldLookup(order.name) === clanFold ||
        (order.itemKey && foldLookup(order.itemKey) === clanFold),
    )
    if (exactMatches.length === 1) {
      const matched = exactMatches[0]!
      migratedIdentity.hunterOrderKey =
        matched.itemKey?.trim() || foldLookup(matched.name).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
      migratedIdentity.hunterOrderName = matched.name
    }
  }
  const initialToolGranted =
    Boolean(cloned.initialToolGranted) || hasExistingInitialTool(enrichedInventory, migratedIdentity)

  // 5. Habilidades Legadas e Subclasse (Nível 5+)
  const safeSkills: CreatedSkill[] = Array.isArray(cloned.createdSkills) ? cloned.createdSkills : []
  const pendingMigrationChoices = computePendingMigrationChoices({
    level: safeLevel,
    subclass: cloned.subclass,
    identity: migratedIdentity,
    createdSkills: safeSkills,
  })
  if (statsAudit.needsNarratorStatsAudit || cloned.pendingMigrationChoices?.needsNarratorStatsAudit) {
    pendingMigrationChoices.needsNarratorStatsAudit = true
  }

  // 6. Estruturas da Mesa e Condições (inicializar somente se ausentes)
  const safeEffects: ActiveEffect[] = Array.isArray(cloned.effects)
    ? cloned.effects
    : Array.isArray(cloned.activeConditions)
      ? cloned.activeConditions
      : []
  const activeConditions: ActiveEffect[] = Array.isArray(cloned.activeConditions)
    ? cloned.activeConditions
    : [...safeEffects]
  const turnEconomy: CharacterTurnEconomy = cloned.turnEconomy
    ? {
        action: Boolean(cloned.turnEconomy.action),
        reaction: Boolean(cloned.turnEconomy.reaction),
        movement: Boolean(cloned.turnEconomy.movement),
      }
    : { action: false, reaction: false, movement: false }
  const discoveredCodexIds: string[] = Array.isArray(cloned.discoveredCodexIds)
    ? cloned.discoveredCodexIds
    : []

  const expectedUnlockedTiers: number[] = []
  if (safeLevel >= 1) expectedUnlockedTiers.push(1)
  if (safeLevel >= 7) expectedUnlockedTiers.push(2)
  if (safeLevel >= 14) expectedUnlockedTiers.push(3)
  if (safeLevel >= 18) expectedUnlockedTiers.push(4)
  const unlockedSpeciesTraitTiers = Array.from(
    new Set([...(cloned.unlockedSpeciesTraitTiers ?? []), ...expectedUnlockedTiers]),
  ).sort((a, b) => a - b)

  const primarySubclass = cloned.subclass ?? cloned.subclasses?.primary ?? null
  const secondarySubclass = cloned.secondarySubclass ?? cloned.subclasses?.secondary ?? null
  const prevPending = cloned.pendingRewards
  const pendingRewards = {
    aptitudePoints: Math.max(0, toInt(prevPending?.aptitudePoints ?? 0)),
    attributePoints: Math.max(0, toInt(prevPending?.attributePoints ?? 0)),
    pendingPrimarySubclass:
      prevPending?.pendingPrimarySubclass ?? (safeLevel >= 5 && !primarySubclass),
    pendingSecondarySubclass:
      prevPending?.pendingSecondarySubclass ?? (safeLevel >= 10 && !secondarySubclass),
  }

  const migrated: ProfileCharacter = {
    ...cloned,
    level: safeLevel,
    subclass: primarySubclass,
    secondarySubclass,
    subclasses: { primary: primarySubclass, secondary: secondarySubclass },
    claimedRewardLevels: existingClaimed,
    unlockedSpeciesTraitTiers,
    pendingRewards,
    hp: {
      current: safeHpCurrent,
      max: safeHpMax,
    },
    ...(speciesIsVampire
      ? {
          blood: cloned.blood
            ? {
                current: Math.max(0, toInt(cloned.blood.current)),
                max: Math.max(1, toInt(cloned.blood.max)),
              }
            : undefined,
        }
      : {}),
    identity: migratedIdentity,
    inventory: enrichedInventory,
    createdSkills: safeSkills,
    carryCapacityKg: cloned.carryCapacityKg ?? 28,
    sheetRevision: cloned.sheetRevision ?? 0,
    vitals: nextVitals,
    schemaVersion: CURRENT_CHARACTER_SCHEMA_VERSION,
    statsAuditVersion: 1,
    statsAuditRev: 2,
    history: statsAudit.historyEntries,
    levelUpHistory,
    lastRolledLevel,
    wallet,
    walletLedger,
    initialToolGranted,
    pendingMigrationChoices,
    effects: safeEffects,
    activeConditions,
    turnEconomy,
    discoveredCodexIds,
  }

  return migrated
}
