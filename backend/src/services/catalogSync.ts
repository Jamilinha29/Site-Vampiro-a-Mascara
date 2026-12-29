import { randomUUID } from 'node:crypto'
import {
  createEntity,
  listEntities,
  updateEntity,
  type ArchiveCategory,
  type BestiaryTier,
  type ChronicleEntity,
  type EntityKind,
  type ShopCategory,
} from './sessionsAndCatalogStore.js'
import { foldPublishDecision } from './playerCatalogAccess.js'
import {
  foldLookup,
  normalizeRarityWithOriginal,
  normalizeThreatLevelWithLabel,
  parseOfferPriceText,
} from './rpgRulesEngine.js'

export type CatalogImportMode = 'complement' | 'update' | 'sync' | 'skip'

export type EntityImportCandidate = Omit<ChronicleEntity, 'id' | 'createdAt' | 'updatedAt' | 'visibility'> & {
  visibility?: 'draft' | 'published'
}

export type ComplementaryMergeResult = {
  preview: boolean
  mode: CatalogImportMode
  create: number
  completed: number
  kept: number
  duplicate: number
  removed: number
  items: ChronicleEntity[]
}

const VALID_ATTR_KEYS = [
  'forca',
  'destreza',
  'vigor',
  'carisma',
  'manipulacao',
  'aparencia',
  'percepcao',
  'inteligencia',
  'raciocinio',
] as const

export function sanitizeNoSlashParens(raw: string): string {
  return raw
    .replace(/\s*\(\s*([^)]*)\s*\)/g, (_m, inner: string) => (inner.trim() ? ` — ${inner.trim()}` : ''))
    .replace(/\s*\/\s*/g, ' e ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function parseIntFloor(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw)
  if (typeof raw !== 'string') return undefined
  const match = /-?\d+/.exec(raw.replace(',', '.'))
  if (!match) return undefined
  const num = Number(match[0])
  return Number.isFinite(num) ? Math.floor(num) : undefined
}

export function parseWeightKg(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Number(raw.toFixed(2))
  if (typeof raw !== 'string') return undefined
  const match = /(\d+(?:[.,]\d+)?)\s*kg/i.exec(raw) ?? /(\d+(?:[.,]\d+)?)/.exec(raw)
  if (!match) return undefined
  const n = Number(match[1]!.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : undefined
}

export function parseCoinsFromText(raw: unknown): {
  priceGold?: number
  priceSilver?: number
  priceCopper?: number
  priceText?: string
  consultationOnly?: boolean
} {
  const parsed = parseOfferPriceText(typeof raw === 'number' || typeof raw === 'string' ? raw : null)
  return {
    ...(parsed.priceGold ? { priceGold: parsed.priceGold } : {}),
    ...(parsed.priceSilver ? { priceSilver: parsed.priceSilver } : {}),
    ...(parsed.priceCopper ? { priceCopper: parsed.priceCopper } : {}),
    ...(parsed.priceText ? { priceText: parsed.priceText } : {}),
    ...(parsed.consultationOnly ? { consultationOnly: true } : {}),
  }
}

export function parseAttributeModsFromText(
  raw: string,
): Array<{ attr: string; value: number }> | undefined {
  if (!raw.trim() || foldLookup(raw) === 'nenhum') return undefined
  const parts = raw
    .split(/[;,\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  const mods: Array<{ attr: string; value: number }> = []
  for (const part of parts) {
    const m = /([+-]?\d+)\s+(.+)/.exec(part)
    if (!m) continue
    const value = Math.trunc(Number(m[1]))
    if (!Number.isFinite(value) || value === 0) continue
    const rawAttr = foldLookup(m[2]!)
    const matched = VALID_ATTR_KEYS.find((k) => rawAttr.includes(k)) ?? rawAttr.split(/\s+/)[0] ?? ''
    if (!matched) continue
    mods.push({ attr: matched, value: Math.max(-20, Math.min(20, value)) })
    if (mods.length >= 3) break
  }
  return mods.length ? mods : undefined
}

export function normalizeRarity(raw: string): ChronicleEntity['rarity'] {
  return normalizeRarityWithOriginal(raw).internal
}

export function normalizeThreatLevel(raw: string): ChronicleEntity['threatLevel'] {
  return normalizeThreatLevelWithLabel(raw).internal
}

function splitListValues(raw: unknown, max: number): string[] | undefined {
  if (Array.isArray(raw)) {
    const clean = raw.map((x) => sanitizeNoSlashParens(String(x))).filter(Boolean).slice(0, max)
    return clean.length ? clean : undefined
  }
  if (typeof raw !== 'string') return undefined
  const clean = raw
    .split(/[;\n|]+/)
    .map((x) => sanitizeNoSlashParens(x))
    .filter((x) => x && x !== '—' && x !== '-')
    .slice(0, max)
  return clean.length ? clean : undefined
}

function metadataString(meta: Record<string, unknown> | undefined, key: string): string {
  if (!meta) return ''
  const v = meta[key]
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
}

function withPublishGate(
  meta: Record<string, unknown>,
  base: Record<string, string> | undefined,
  whenAbsent: 'draft' | 'published',
): { visibility: 'draft' | 'published'; extraMetadata?: Record<string, string> } {
  const extra = { ...(base ?? {}) }
  const raw = metadataString(meta, 'publishToPlayers') || metadataString(meta, 'publicar_para_jogadores')
  if (!raw) {
    return { visibility: whenAbsent, extraMetadata: Object.keys(extra).length ? extra : undefined }
  }
  const decision = foldPublishDecision(raw)
  extra.publishDecision = decision
  if (decision !== 'sim') {
    extra.publishRevoked = 'sim'
    return { visibility: 'draft', extraMetadata: extra }
  }
  return { visibility: 'published', extraMetadata: extra }
}

const CONFIDENTIAL_FOG_METADATA_KEYS = new Set([
  'ownerEmail',
  'secret',
  'secretNote',
  'notas_secretas_do_narrador',
  'notasSecretas',
  'notasSecretasDoNarrador',
  'narratorNotes',
  'hiddenAffiliation',
  'organization',
  'sceneTrigger',
  'signs',
  'weaknesses',
  'resistances',
  'phase2Posture',
  'phase2Abilities',
  'phase2Resistances',
  'phase2TriggerText',
  'publishToPlayers',
])

function collectExtraMetadata(meta: Record<string, unknown> | undefined): Record<string, string> | undefined {
  if (!meta) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(meta)) {
    if (CONFIDENTIAL_FOG_METADATA_KEYS.has(k)) continue
    if (v == null) continue
    const s = Array.isArray(v) ? v.join(', ') : String(v).trim()
    if (!s || s === '—') continue
    out[k] = sanitizeNoSlashParens(s)
  }
  return Object.keys(out).length ? out : undefined
}

export function referenceRowToEntityCandidate(
  kind: 'equipment_type' | 'material' | 'monster_type' | 'npc' | 'magic' | 'relic' | 'grimoire',
  row: { name: string; description?: string; groupName?: string; className?: string; metadata?: Record<string, unknown> },
): EntityImportCandidate | null {
  const name = sanitizeNoSlashParens((row.name ?? '').trim())
  if (!name) return null
  const meta = row.metadata ?? {}
  const desc = sanitizeNoSlashParens((row.description ?? '').trim())

  if (kind === 'monster_type') {
    const threatRaw = metadataString(meta, 'danger') || metadataString(meta, 'type') || row.groupName || ''
    const threatNormalized = normalizeThreatLevelWithLabel(threatRaw)
    const threatLevel = threatNormalized.internal
    const threatLevelLabel = threatNormalized.originalLabel
    const hpMax = parseIntFloor(metadataString(meta, 'hp')) ?? 40
    const manaMax = parseIntFloor(metadataString(meta, 'mana')) ?? 0
    const baseXp = parseIntFloor(metadataString(meta, 'baseXp'))
    const phasesRaw = metadataString(meta, 'phases')
    const phase2Name = sanitizeNoSlashParens(metadataString(meta, 'phase2Posture'))
    const phase2TriggerText = sanitizeNoSlashParens(
      metadataString(meta, 'phase2TriggerText') || metadataString(meta, 'gatilho_fase_2'),
    )
    const phase2Abilities = splitListValues(
      meta.phase2Abilities ?? meta.habilidades_fase_2,
      12,
    )
    const phase2Resistances = sanitizeNoSlashParens(
      metadataString(meta, 'phase2Resistances') || metadataString(meta, 'resistencias_fase_2'),
    )
    const phase2HpBonus = parseIntFloor(metadataString(meta, 'phase2HpBonus') || metadataString(meta, 'hp_fase_2'))
    const phasesCount = phasesRaw.includes('2') || Boolean(phase2Name && phase2Name !== '—') ? 2 : 1
    const stats = {
      for: Math.max(1, Math.min(10, parseIntFloor(metadataString(meta, 'statFor') || metadataString(meta, 'for')) ?? 3)),
      des: Math.max(1, Math.min(10, parseIntFloor(metadataString(meta, 'statDes') || metadataString(meta, 'des')) ?? 2)),
      vig: Math.max(1, Math.min(10, parseIntFloor(metadataString(meta, 'statVig') || metadataString(meta, 'vig')) ?? 3)),
      int: Math.max(1, Math.min(10, parseIntFloor(metadataString(meta, 'statInt') || metadataString(meta, 'int')) ?? 2)),
      sab: Math.max(1, Math.min(10, parseIntFloor(metadataString(meta, 'statSab') || metadataString(meta, 'sab')) ?? 2)),
      car: Math.max(1, Math.min(10, parseIntFloor(metadataString(meta, 'statCar') || metadataString(meta, 'car')) ?? 1)),
    }
    const publishGate = withPublishGate(meta, collectExtraMetadata(meta), 'draft')
    const visibility = publishGate.visibility
    const explicitTier = foldLookup(metadataString(meta, 'bestiaryTier'))
    const bestiaryTier: BestiaryTier =
      explicitTier === 'known' || explicitTier === 'conhecido'
        ? 'known'
        : explicitTier === 'rumors' || explicitTier === 'rumores'
          ? 'rumors'
          : 'classified'
    const creatureType = sanitizeNoSlashParens(metadataString(meta, 'category') || row.groupName || 'Monstro')
    const weapons = splitListValues(metadataString(meta, 'weapons'), 5)
    const abilities = splitListValues(metadataString(meta, 'abilities'), 20)
    const lootTable = splitListValues(metadataString(meta, 'loot'), 30)
    const passiveTraits = splitListValues(metadataString(meta, 'passiveTraits'), 12)
    const monsterExtra = {
      ...(publishGate.extraMetadata ?? {}),
      ...(threatLevelLabel ? { threatLevelLabel } : {}),
    }
    return {
      kind: 'monster',
      name,
      description: desc || `${creatureType} de ameaça ${threatLevelLabel}`,
      visibility,
      bestiaryTier,
      classification: 'monster',
      creatureType,
      threatLevel,
      threatLevelLabel,
      hpMax,
      manaMax,
      statsText: `HP ${hpMax} · Mana ${manaMax} · Tipo ${creatureType}`,
      creatureStats: stats,
      ...(weapons ? { weapons } : {}),
      ...(abilities ? { abilities } : {}),
      ...(lootTable ? { lootTable } : {}),
      ...(passiveTraits ? { passiveTraits } : {}),
      ...(baseXp !== undefined ? { baseXp } : {}),
      creatureSize: sanitizeNoSlashParens(metadataString(meta, 'size')) || undefined,
      creatureSpeed: sanitizeNoSlashParens(metadataString(meta, 'speed')) || undefined,
      creatureSenses: sanitizeNoSlashParens(metadataString(meta, 'senses')) || undefined,
      defenseNote: sanitizeNoSlashParens(metadataString(meta, 'defenseNote')) || undefined,
      primaryAttackName: sanitizeNoSlashParens(metadataString(meta, 'primaryAttackName')) || undefined,
      primaryAttackDesc: sanitizeNoSlashParens(metadataString(meta, 'primaryAttackDesc')) || undefined,
      secondaryAttackName: sanitizeNoSlashParens(metadataString(meta, 'secondaryAttackName')) || undefined,
      secondaryAttackDesc: sanitizeNoSlashParens(metadataString(meta, 'secondaryAttackDesc')) || undefined,
      sceneTrigger: sanitizeNoSlashParens(metadataString(meta, 'sceneTrigger')) || undefined,
      signs: sanitizeNoSlashParens(metadataString(meta, 'signs')) || undefined,
      weaknesses: sanitizeNoSlashParens(metadataString(meta, 'weaknesses')) || undefined,
      resistances: sanitizeNoSlashParens(metadataString(meta, 'resistances')) || undefined,
      phasesCount,
      phase2Name: phase2Name || undefined,
      ...(phase2TriggerText ? { phase2TriggerText } : {}),
      ...(phase2Abilities ? { phase2Abilities } : {}),
      ...(phase2Resistances ? { phase2Resistances } : {}),
      ...(phase2HpBonus !== undefined && phase2HpBonus > 0 ? { phase2HpBonus } : {}),
      regionText: sanitizeNoSlashParens(metadataString(meta, 'region')) || undefined,
      habitatText: sanitizeNoSlashParens(metadataString(meta, 'habitat')) || undefined,
      originText: sanitizeNoSlashParens(metadataString(meta, 'origin')) || undefined,
      suggestedClass: sanitizeNoSlashParens(metadataString(meta, 'suggestedClass')) || undefined,
      extraMetadata: Object.keys(monsterExtra).length ? monsterExtra : undefined,
    }
  }

  if (kind === 'material') {
    const coins = parseCoinsFromText(metadataString(meta, 'price'))
    const category = sanitizeNoSlashParens(metadataString(meta, 'category') || row.groupName || 'Material')
    const weightKg = parseWeightKg(metadataString(meta, 'weight')) ?? 0.5
    const rawDesc = sanitizeNoSlashParens(metadataString(meta, 'rawDescription') || desc)
    const application = sanitizeNoSlashParens(metadataString(meta, 'application'))
    const origin = sanitizeNoSlashParens(metadataString(meta, 'origin') || metadataString(meta, 'acquisition'))
    const rawRarity = metadataString(meta, 'rarity')
    const rarityMeta = normalizeRarityWithOriginal(rawRarity)
    const publishGate = withPublishGate(meta, collectExtraMetadata(meta), 'draft')
    const materialExtra = {
      ...(publishGate.extraMetadata ?? {}),
      ...(rawRarity ? { originalRarity: rarityMeta.originalLabel } : {}),
    }
    return {
      kind: 'equipment',
      name,
      description: rawDesc || application || origin || 'Material de ofício e melhoria',
      visibility: publishGate.visibility,
      shopCategory: 'materials',
      equipmentType: category || 'Material',
      rarity: rarityMeta.internal,
      weightKg,
      craftName: sanitizeNoSlashParens(metadataString(meta, 'craft') || application) || undefined,
      originText: origin || undefined,
      regionText: sanitizeNoSlashParens(metadataString(meta, 'region')) || undefined,
      habitatText: sanitizeNoSlashParens(metadataString(meta, 'location')) || undefined,
      stockTotal: parseIntFloor(metadataString(meta, 'stock')) ?? 10,
      ...coins,
      extraMetadata: Object.keys(materialExtra).length ? materialExtra : undefined,
    }
  }

  if (kind === 'npc') {
    if (metadataString(meta, 'npcSection') === 'arquetipo') return null
    const roleText = sanitizeNoSlashParens(metadataString(meta, 'role'))
    const regionText = sanitizeNoSlashParens(metadataString(meta, 'region'))
    const location = sanitizeNoSlashParens(metadataString(meta, 'location'))
    const suggestedClass = sanitizeNoSlashParens(metadataString(meta, 'suggestedClass') || row.className || '')
    const secretNote = sanitizeNoSlashParens(metadataString(meta, 'secret'))
    const hiddenAffiliation = sanitizeNoSlashParens(metadataString(meta, 'organization'))
    const hpMax = parseIntFloor(metadataString(meta, 'hp'))
    return {
      kind: 'npc',
      name,
      description: desc || [roleText, regionText].filter(Boolean).join(' · ') || 'Personagem da crônica',
      visibility: 'draft',
      archiveCategory: 'chronicles',
      roleText: roleText || undefined,
      regionText: regionText || undefined,
      location: location || undefined,
      suggestedClass: suggestedClass || undefined,
      secretNote: secretNote || undefined,
      hiddenAffiliation: hiddenAffiliation || undefined,
      ...(hpMax !== undefined ? { hpMax } : {}),
      extraMetadata: collectExtraMetadata(meta),
    }
  }

  // equipment_type, magic, relic, grimoire
  const category = sanitizeNoSlashParens(metadataString(meta, 'category') || row.groupName || '')
  const catFold = foldLookup(category)
  const typeLabel = sanitizeNoSlashParens(metadataString(meta, 'type') || '')
  const typeFold = foldLookup(typeLabel)
  const coins = parseCoinsFromText(metadataString(meta, 'price'))
  const hasPrice = Boolean(coins.priceGold || coins.priceSilver || coins.priceCopper)
  const healHp = parseIntFloor(metadataString(meta, 'healHp'))
  const healMana = parseIntFloor(metadataString(meta, 'healMana'))
  const healBlood = parseIntFloor(metadataString(meta, 'healBlood'))
  const mods = parseAttributeModsFromText(metadataString(meta, 'attribute'))
  const rawRarity = metadataString(meta, 'rarity')
  const rarityMeta = normalizeRarityWithOriginal(rawRarity)
  const rarity = rarityMeta.internal
  const weightKg = parseWeightKg(metadataString(meta, 'weight')) ?? 0.5
  const suggestedClass = sanitizeNoSlashParens(metadataString(meta, 'suggestedClass') || row.className || '')
  const roleText = sanitizeNoSlashParens(metadataString(meta, 'role'))
  const restrictionText = sanitizeNoSlashParens(metadataString(meta, 'restriction'))
  const publishGate = withPublishGate(meta, undefined, 'draft')

  const classifRaw = metadataString(meta, 'classification') || metadataString(meta, 'classificacao')
  const classifFold = foldLookup(classifRaw)
  const explicitClassifGrimoire =
    classifFold.includes('grimorio') || classifFold.includes('grimoire') || classifFold.includes('ritual') || classifFold === 'magia'
  const explicitClassifRelic = classifFold.includes('reliquia') || classifFold.includes('relic')
  const explicitClassifAmulet = classifFold.includes('amuleto') || classifFold.includes('amulet')

  const isRelic = explicitClassifRelic || (!explicitClassifGrimoire && !explicitClassifAmulet && (kind === 'relic' || catFold.includes('reliquia')))
  const isAmulet = explicitClassifAmulet || (!explicitClassifGrimoire && !explicitClassifRelic && (catFold.includes('amuleto') || typeFold.includes('amuleto')))
  const isGrimoire =
    explicitClassifGrimoire ||
    (!explicitClassifRelic &&
      !explicitClassifAmulet &&
      (kind === 'grimoire' ||
        kind === 'magic' ||
        catFold === 'magia' ||
        catFold.includes('grimorio') ||
        typeFold.includes('runa') ||
        typeFold.includes('grimorio')))
  const isFood =
    catFold.includes('aliment') ||
    catFold.includes('provis') ||
    catFold.includes('racao') ||
    catFold.includes('comida') ||
    catFold.includes('sustento') ||
    typeFold.includes('aliment') ||
    typeFold.includes('provis')
  const isExplicitEquipmentCategory =
    catFold.includes('arma') ||
    catFold.includes('armadura') ||
    catFold.includes('escudo') ||
    catFold.includes('elmo') ||
    catFold.includes('bota') ||
    catFold.includes('greva') ||
    catFold.includes('manopla') ||
    catFold.includes('manto') ||
    catFold.includes('capa') ||
    catFold.includes('veste') ||
    catFold.includes('equipamento') ||
    typeFold.includes('arma') ||
    typeFold.includes('armadura') ||
    typeFold.includes('escudo')
  const isConsumable =
    !isGrimoire &&
    !isRelic &&
    !isAmulet &&
    !isExplicitEquipmentCategory &&
    (isFood ||
      catFold.includes('pocao') ||
      catFold.includes('veneno') ||
      catFold.includes('elixir') ||
      catFold.includes('unguento') ||
      catFold.includes('antidoto') ||
      catFold.includes('consumiv') ||
      typeFold.includes('pocao') ||
      typeFold.includes('consumiv') ||
      (healHp !== undefined && healHp > 0) ||
      (healMana !== undefined && healMana > 0) ||
      (healBlood !== undefined && healBlood > 0))
  const isMaterial = catFold === 'material' || catFold === 'materiais'

  let entityKind: EntityKind = 'equipment'
  let shopCategory: ShopCategory | undefined = 'gear'
  let archiveCategory: ArchiveCategory | undefined
  let classification: ChronicleEntity['classification']

  if (isGrimoire) {
    entityKind = 'archive'
    shopCategory = undefined
    archiveCategory = 'rituals'
    classification = 'grimoire'
  } else if (isRelic) {
    entityKind = 'archive'
    shopCategory = undefined
    archiveCategory = 'relics'
    classification = 'relic'
  } else if (isAmulet) {
    entityKind = 'archive'
    shopCategory = undefined
    archiveCategory = 'chronicles'
    classification = 'amulet'
  } else if (isFood) {
    entityKind = 'consumable'
    shopCategory = 'food'
  } else if (isConsumable) {
    entityKind = 'consumable'
    shopCategory = 'consumables'
  } else if (isMaterial) {
    entityKind = 'equipment'
    shopCategory = 'materials'
  } else {
    entityKind = 'equipment'
    shopCategory = 'gear'
  }

  const stockRaw = parseIntFloor(metadataString(meta, 'stock'))
  const stockTotal =
    entityKind === 'archive'
      ? undefined
      : stockRaw !== undefined
        ? stockRaw
        : hasPrice
          ? 10
          : 0

  return {
    kind: entityKind,
    name,
    description: desc || roleText || sanitizeNoSlashParens(metadataString(meta, 'ability')) || name,
    visibility: publishGate.visibility,
    ...(shopCategory ? { shopCategory } : {}),
    ...(archiveCategory ? { archiveCategory } : {}),
    ...(classification ? { classification } : {}),
    ...(entityKind === 'consumable' ? { consumableKind: isFood ? 'food' : 'daily' } : {}),
    equipmentType: typeLabel || category || undefined,
    ...(isGrimoire ? { magicType: sanitizeNoSlashParens(metadataString(meta, 'magicType') || typeLabel) || undefined } : {}),
    ...(isGrimoire ? { cooldownText: sanitizeNoSlashParens(metadataString(meta, 'cooldown')) || undefined } : {}),
    ...(isRelic || isAmulet
      ? { relicAmuletType: sanitizeNoSlashParens(metadataString(meta, 'relicAmuletType') || typeLabel) || undefined }
      : {}),
    rarity,
    weightKg,
    ...(mods ? { attributeMods: mods } : {}),
    ...(mods && isFood ? { bonusAttribute: mods[0]!.attr, bonusValue: mods[0]!.value } : {}),
    ...(healHp !== undefined && healHp > 0 ? { healHp } : {}),
    ...(healMana !== undefined && healMana > 0 ? { healMana } : {}),
    ...(healBlood !== undefined && healBlood > 0 ? { healBlood } : {}),
    craftName: sanitizeNoSlashParens(metadataString(meta, 'craft')) || undefined,
    restrictionText: restrictionText || undefined,
    handsText: sanitizeNoSlashParens(metadataString(meta, 'hands')) || undefined,
    sizeText: sanitizeNoSlashParens(metadataString(meta, 'size')) || undefined,
    storageText: sanitizeNoSlashParens(metadataString(meta, 'storage')) || undefined,
    evolutionText: sanitizeNoSlashParens(metadataString(meta, 'evolution')) || undefined,
    materialsText: sanitizeNoSlashParens(metadataString(meta, 'materials')) || undefined,
    suggestedClass: suggestedClass || undefined,
    roleText: roleText || undefined,
    ...(stockTotal !== undefined ? { stockTotal } : {}),
    ...coins,
    extraMetadata: {
      ...(collectExtraMetadata(meta) ?? {}),
      ...(publishGate.extraMetadata ?? {}),
      ...(rawRarity ? { originalRarity: rarityMeta.originalLabel } : {}),
    },
  }
}

export function entityMatchKey(input: { kind: string; name: string; classification?: string }): string {
  const cls = input.classification ? `:${foldLookup(input.classification)}` : ''
  return `${input.kind}:${foldLookup(input.name)}${cls}`
}

function isEmptyVal(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim().length === 0
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === 'object') return Object.keys(value as object).length === 0
  return false
}

const COMPLEMENT_FIELDS: Array<keyof ChronicleEntity> = [
  'description',
  'archiveCategory',
  'shopCategory',
  'downloadCategory',
  'clan',
  'sheetType',
  'craftKey',
  'craftName',
  'bestiaryTier',
  'classification',
  'creatureType',
  'threatLevel',
  'threatLevelLabel',
  'priceText',
  'consultationOnly',
  'rarity',
  'weightKg',
  'hpMax',
  'manaMax',
  'defense',
  'abilities',
  'weapons',
  'location',
  'attributeMods',
  'relicAmuletType',
  'magicType',
  'cooldownText',
  'equipmentType',
  'serviceType',
  'consumableKind',
  'healHp',
  'healMana',
  'healBlood',
  'bonusAttribute',
  'bonusValue',
  'stockTotal',
  'statsText',
  'priceGold',
  'priceSilver',
  'priceCopper',
  'creatureSize',
  'creatureSpeed',
  'creatureSenses',
  'defenseNote',
  'primaryAttackName',
  'primaryAttackDesc',
  'secondaryAttackName',
  'secondaryAttackDesc',
  'sceneTrigger',
  'narratorNotes',
  'phasesCount',
  'phase2Name',
  'phase2TriggerText',
  'phase2Abilities',
  'phase2Resistances',
  'phase2HpBonus',
  'lootTable',
  'baseXp',
  'signs',
  'weaknesses',
  'resistances',
  'creatureStats',
  'passiveTraits',
  'restrictionText',
  'handsText',
  'sizeText',
  'storageText',
  'evolutionText',
  'materialsText',
  'suggestedClass',
  'roleText',
  'regionText',
  'habitatText',
  'originText',
]

export function buildComplementaryEntityPatch(
  existing: ChronicleEntity,
  incoming: Partial<ChronicleEntity>,
): Partial<Omit<ChronicleEntity, 'id' | 'createdAt'>> | null {
  const patch: Record<string, unknown> = {}
  let changed = false

  for (const field of COMPLEMENT_FIELDS) {
    const incomingVal = incoming[field]
    if (isEmptyVal(incomingVal)) continue
    const existingVal = existing[field]
    if (field === 'stockTotal' || field === 'baseXp') {
      if (existingVal === undefined || existingVal === null) {
        patch[field] = incomingVal
        changed = true
      }
      continue
    }
    if (isEmptyVal(existingVal)) {
      patch[field] = incomingVal
      changed = true
    }
  }

  // Merge missing keys in extraMetadata without overwriting saved values
  if (incoming.extraMetadata && Object.keys(incoming.extraMetadata).length > 0) {
    const nextMeta = { ...(existing.extraMetadata ?? {}) }
    let metaChanged = false
    for (const [k, v] of Object.entries(incoming.extraMetadata)) {
      if (!v || !v.trim()) continue
      if (!nextMeta[k] || !nextMeta[k]!.trim()) {
        nextMeta[k] = v
        metaChanged = true
      }
    }
    if (metaChanged) {
      patch.extraMetadata = nextMeta
      changed = true
    }
  }

  // Image: only fill if existing has none AND incoming explicitly provides one
  if (isEmptyVal(existing.imageUrl) && !isEmptyVal(incoming.imageUrl)) {
    patch.imageUrl = incoming.imageUrl
    changed = true
  }

  if (incoming.extraMetadata?.publishRevoked === 'sim' && existing.visibility !== 'draft') {
    patch.visibility = 'draft'
    changed = true
  }

  return changed ? (patch as Partial<Omit<ChronicleEntity, 'id' | 'createdAt'>>) : null
}

function sameEntityFieldValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a === 'string' && typeof b === 'string') return a.trim() === b.trim()
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false
  try {
    const normalize = (val: unknown): unknown => {
      if (Array.isArray(val)) return val.map(normalize)
      if (val && typeof val === 'object') {
        return Object.keys(val as Record<string, unknown>)
          .sort()
          .reduce<Record<string, unknown>>((acc, key) => {
            const v = (val as Record<string, unknown>)[key]
            if (v !== undefined) acc[key] = normalize(v)
            return acc
          }, {})
      }
      return typeof val === 'string' ? val.trim() : val
    }
    return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))
  } catch {
    return false
  }
}

/** Atualiza apenas os campos alterados da nova planilha, mantendo itens idênticos intocados e preservando retrato, estoque e campos vazios. */
export function buildImportedEntityPatch(
  existing: ChronicleEntity,
  incoming: Partial<ChronicleEntity>,
): Partial<Omit<ChronicleEntity, 'id' | 'createdAt'>> | null {
  const patch: Record<string, unknown> = {}
  let changed = false
  for (const field of COMPLEMENT_FIELDS) {
    if (field === 'stockTotal' || field === 'imageUrl') continue
    const incomingVal = incoming[field]
    if (isEmptyVal(incomingVal)) continue
    if (!sameEntityFieldValue(existing[field], incomingVal)) {
      patch[field] = incomingVal
      changed = true
    }
  }
  if (isEmptyVal(existing.imageUrl) && !isEmptyVal(incoming.imageUrl)) {
    patch.imageUrl = incoming.imageUrl
    changed = true
  }
  if (incoming.extraMetadata?.publishRevoked === 'sim' && existing.visibility !== 'draft') {
    patch.visibility = 'draft'
    changed = true
  } else if (
    incoming.visibility === 'published' &&
    existing.visibility !== 'published' &&
    incoming.extraMetadata?.publishDecision === 'sim'
  ) {
    patch.visibility = 'published'
    changed = true
  }
  const nextMeta = { ...(existing.extraMetadata ?? {}) }
  let metaChanged = false
  if (typeof patch.description === 'string') {
    nextMeta.importDescription = patch.description
    metaChanged = true
  }
  for (const [key, value] of Object.entries(incoming.extraMetadata ?? {})) {
    if (!value || !value.trim()) continue
    if ((nextMeta[key] ?? '').trim() !== value.trim()) {
      nextMeta[key] = value
      metaChanged = true
    }
  }
  if (metaChanged) {
    patch.extraMetadata = nextMeta
    changed = true
  }
  return changed ? (patch as Partial<Omit<ChronicleEntity, 'id' | 'createdAt'>>) : null
}

export async function applyComplementaryEntityImport(
  candidates: EntityImportCandidate[],
  opts: {
    mode?: CatalogImportMode
    ownerEmail: string
    canManage: (entity: ChronicleEntity) => boolean
    previewOnly?: boolean
    /** Retira da oferta só entidades já marcadas como vindas da mesma aba. Nunca apaga a ficha. */
    allowWithdrawal?: boolean
    resolveCreate?: (candidate: EntityImportCandidate, id: string) => Promise<EntityImportCandidate>
  },
): Promise<ComplementaryMergeResult> {
  const mode = opts.mode ?? 'complement'
  const editable = listEntities().filter(opts.canManage)
  const byKey = new Map<string, ChronicleEntity>()
  const byNameOnly = new Map<string, ChronicleEntity>()
  for (const item of editable) {
    byKey.set(entityMatchKey(item), item)
    byNameOnly.set(`${item.kind}:${foldLookup(item.name)}`, item)
  }

  const matchedIds = new Set<string>()
  const importedKinds = new Set<EntityKind>()
  let createCount = 0
  let completedCount = 0
  let keptCount = 0
  const savedItems: ChronicleEntity[] = []

  for (const candidate of candidates) {
    importedKinds.add(candidate.kind)
    const fullKey = entityMatchKey(candidate)
    const nameKey = `${candidate.kind}:${foldLookup(candidate.name)}`
    const existing = byKey.get(fullKey) ?? byNameOnly.get(nameKey)

    if (existing) {
      matchedIds.add(existing.id)
      if (mode === 'skip') {
        keptCount += 1
        continue
      }
      const patch =
        mode === 'update' || mode === 'sync'
          ? buildImportedEntityPatch(existing, candidate)
          : buildComplementaryEntityPatch(existing, candidate)
      if (!patch) {
        keptCount += 1
        continue
      }
      completedCount += 1
      if (!opts.previewOnly) {
        const updated = await updateEntity(existing.id, patch)
        if (updated) savedItems.push(updated)
      }
      continue
    }

    createCount += 1
    if (opts.previewOnly) {
      const dummyId = randomUUID()
      const dummy: ChronicleEntity = {
        ...candidate,
        id: dummyId,
        visibility: candidate.visibility ?? 'draft',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      byKey.set(fullKey, dummy)
      byNameOnly.set(nameKey, dummy)
      continue
    }

    const id = randomUUID()
    const resolved = opts.resolveCreate ? await opts.resolveCreate(candidate, id) : candidate
    const created = await createEntity({
      ...resolved,
      id,
      ownerEmail: opts.ownerEmail.toLowerCase(),
      visibility: resolved.visibility ?? 'draft',
    })
    byKey.set(fullKey, created)
    byNameOnly.set(nameKey, created)
    matchedIds.add(created.id)
    savedItems.push(created)
  }

  let removedCount = 0
  if (mode === 'sync' && opts.allowWithdrawal && candidates.length > 0) {
    const importedSheets = new Set(
      candidates.map((row) => row.extraMetadata?.importSheet).filter((sheet): sheet is string => Boolean(sheet)),
    )
    for (const item of editable) {
      if (item.extraMetadata?.importOrigin !== 'workbook') continue
      const sheet = item.extraMetadata?.importSheet
      if (!sheet || !importedSheets.has(sheet)) continue
      if (!importedKinds.has(item.kind)) continue
      if (matchedIds.has(item.id)) continue
      if (item.visibility === 'draft' && item.extraMetadata?.publishRevoked === 'sim') continue
      removedCount += 1
      if (!opts.previewOnly) {
        await updateEntity(item.id, {
          visibility: 'draft',
          extraMetadata: { ...(item.extraMetadata ?? {}), publishRevoked: 'sim', publishDecision: 'nao' },
        })
      }
    }
  }

  return {
    preview: Boolean(opts.previewOnly),
    mode,
    create: createCount,
    completed: completedCount,
    kept: keptCount,
    duplicate: completedCount + keptCount,
    removed: removedCount,
    items: savedItems,
  }
}

export async function propagateReferenceWorkbookToChronicle(
  sheets: Record<string, Array<Partial<Record<string, unknown>> & { name?: string }>>,
  opts: {
    ownerEmail: string
    canManage: (entity: ChronicleEntity) => boolean
    mode?: CatalogImportMode
    allowWithdrawal?: boolean
    kindFromSheet: (sheetName: string) => string | null
  },
) {
  const candidates: EntityImportCandidate[] = []
  const mapKinds = new Set(['equipment_type', 'material', 'monster_type', 'npc', 'magic', 'relic', 'grimoire'])
  for (const [sheetName, rows] of Object.entries(sheets)) {
    const kind = opts.kindFromSheet(sheetName)
    if (!kind || !mapKinds.has(kind)) continue
    for (const row of rows) {
      if (!row?.name) continue
      const candidate = referenceRowToEntityCandidate(
        kind as 'equipment_type' | 'material' | 'monster_type' | 'npc' | 'magic' | 'relic' | 'grimoire',
        {
          name: String(row.name),
          description: typeof row.description === 'string' ? row.description : '',
          groupName: typeof row.groupName === 'string' ? row.groupName : undefined,
          className: typeof row.className === 'string' ? row.className : undefined,
          metadata:
            row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : undefined,
        },
      )
      if (candidate) {
        candidate.extraMetadata = {
          ...(candidate.extraMetadata ?? {}),
          importOrigin: 'workbook',
          importSheet: sheetName,
        }
        candidates.push(candidate)
      }
    }
  }
  if (!candidates.length) {
    return { create: 0, completed: 0, kept: 0, removed: 0 }
  }
  const requested = opts.mode ?? 'complement'
  const result = await applyComplementaryEntityImport(candidates, {
    mode: requested === 'sync' ? 'sync' : requested === 'update' ? 'update' : requested === 'skip' ? 'skip' : 'complement',
    allowWithdrawal: requested === 'sync' && opts.allowWithdrawal === true,
    ownerEmail: opts.ownerEmail,
    canManage: opts.canManage,
    previewOnly: false,
  })
  return {
    create: result.create,
    completed: result.completed,
    kept: result.kept,
    removed: result.removed,
  }
}
