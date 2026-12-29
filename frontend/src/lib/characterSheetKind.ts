import { isMagicClassProfile } from './rpgRulesEngine'

export type SheetKind = 'mortal' | 'vampire' | 'other'

export type ResourceProfile = {
  showHp: boolean
  showMana: boolean
  showBlood: boolean
  showWill: boolean
  showDreamEssence: boolean
  manaLabel: string
  secondaryEssenceLabel?: string
}

const BLOOD_WILL_KEYWORDS = ['vampiro', 'cainita']

const MANA_KEYWORDS = [
  'mortal',
  'cacador',
  'humana',
  'humano',
  'mago',
  'feiticeiro',
  'feerico',
  'fada',
  'changeling',
  'mutante',
]

const OTHER_SPECIES_PREFIX_RE = /^outras?\s+(?:esp[ée]cies?|ra[çc]as?)$/i

function foldAccents(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function normalizeCompareKey(value: string): string {
  return foldAccents(value).replace(/\s+/g, ' ').trim()
}

export function dedupeJoinedParts(
  parts: ReadonlyArray<string | null | undefined>,
  separator = ' · ',
): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of parts) {
    if (!part) continue
    for (const seg of part.split(/\s*·\s*/)) {
      const clean = seg.trim()
      if (!clean) continue
      const key = normalizeCompareKey(clean)
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push(clean)
    }
  }
  return out.join(separator)
}

export function formatFactionDisplay(
  house: string | null | undefined,
  socialRank?: string | null,
  characterClass?: string | null,
): string {
  if (!house?.trim()) return ''
  const excluded = new Set<string>()
  for (const ex of [socialRank, characterClass]) {
    if (!ex?.trim()) continue
    for (const seg of ex.split(/\s*·\s*/)) {
      const k = normalizeCompareKey(seg)
      if (k) excluded.add(k)
    }
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const seg of house.split(/\s*·\s*/)) {
    const clean = seg.trim()
    if (!clean) continue
    const key = normalizeCompareKey(clean)
    if (!key || excluded.has(key) || seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out.join(' · ')
}

export function formatSpeciesDisplay(
  species: string | null | undefined,
  otherSpeciesKind?: string | null,
): string {
  const raw = (species ?? '').trim()
  const fallbackKind = (otherSpeciesKind ?? '').trim()
  const segments = raw
    .split(/\s*·\s*/)
    .map((s) => s.trim())
    .filter(Boolean)

  let candidate = ''
  if (segments.length > 0) {
    if (OTHER_SPECIES_PREFIX_RE.test(segments[0]!)) {
      candidate = segments[1] || fallbackKind || ''
    } else {
      candidate = segments[0]!
    }
  } else if (fallbackKind) {
    candidate = fallbackKind
  }

  const folded = normalizeCompareKey(candidate)
  if (!folded || OTHER_SPECIES_PREFIX_RE.test(candidate)) {
    return fallbackKind || ''
  }
  if (folded === 'vampiros' || folded === 'vampiro') return 'Vampiro'
  if (folded === 'cacadores' || folded === 'cacador') return 'Caçador'
  if (folded === 'mortais') return 'Mortal'
  if (folded === 'humanos') return 'Humano'
  return candidate
}

export function formatSpeciesVariation(
  species: string | null | undefined,
  identity?: { vampireStage?: string | null; otherSpeciesType?: string | null } | null,
): string {
  const mainSpeciesKey = normalizeCompareKey(formatSpeciesDisplay(species, identity?.otherSpeciesType))

  const extractVariation = (raw: string): string => {
    const segs = raw
      .split(/\s*·\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
    const filtered = segs.filter((seg, idx) => {
      if (OTHER_SPECIES_PREFIX_RE.test(seg)) return false
      if (idx <= 1 && mainSpeciesKey && normalizeCompareKey(seg) === mainSpeciesKey) return false
      return true
    })
    return dedupeJoinedParts(filtered)
  }

  if (identity?.vampireStage?.trim()) {
    const stage = extractVariation(identity.vampireStage)
    if (stage) return stage
  }

  const raw = (species ?? '').trim()
  const segments = raw
    .split(/\s*·\s*/)
    .map((s) => s.trim())
    .filter(Boolean)

  if (segments.length >= 3 && OTHER_SPECIES_PREFIX_RE.test(segments[0]!)) {
    const tail = dedupeJoinedParts(segments.slice(2))
    if (tail) return tail
  }
  if (segments.length >= 2 && !OTHER_SPECIES_PREFIX_RE.test(segments[0]!)) {
    const tail = dedupeJoinedParts(segments.slice(1))
    if (tail) return tail
  }

  if (identity?.otherSpeciesType?.trim()) {
    const candidate = extractVariation(identity.otherSpeciesType)
    if (candidate) return candidate
  }

  return ''
}

export function resolveSheetKind(species: string | null | undefined): SheetKind {
  const s = foldAccents(species)
  if (s.includes('vampiro') || s.includes('cainita')) return 'vampire'
  if (s.includes('mortal') || s.includes('cacador') || s.includes('humana') || s.includes('humano')) {
    return 'mortal'
  }
  return 'other'
}

export function resolveResourceProfile(
  species: string | null | undefined,
  characterClass?: string | null,
  subclass?: string | null,
  secondarySubclass?: string | null,
): ResourceProfile {
  const kind = resolveSheetKind(species)
  const rawLower = (species ?? '').toLowerCase()
  const norm = foldAccents(species)
  const usesMagicByClass = isMagicClassProfile(characterClass, subclass, secondarySubclass)

  if (kind === 'vampire') {
    return {
      showHp: true,
      showMana: false,
      showBlood: true,
      showWill: true,
      showDreamEssence: false,
      manaLabel: 'Mana',
    }
  }

  const isFae =
    norm.includes('feer') ||
    norm.includes('fada') ||
    norm.includes('glamour') ||
    norm.includes('changeling') ||
    rawLower.includes('féer')
  if (isFae) {
    return {
      showHp: true,
      showMana: true,
      showBlood: false,
      showWill: true,
      showDreamEssence: true,
      manaLabel: 'Glamour',
      secondaryEssenceLabel: 'Essência dos Sonhos',
    }
  }

  if (kind === 'mortal') {
    return {
      showHp: true,
      showMana: usesMagicByClass,
      showBlood: false,
      showWill: true,
      showDreamEssence: false,
      manaLabel: 'Mana',
    }
  }

  const usesBlood = BLOOD_WILL_KEYWORDS.some((k) => norm.includes(k))
  const explicitMagicSpecies =
    norm.includes('mago') ||
    norm.includes('feiticeiro') ||
    rawLower.includes('fé') ||
    norm.includes('glamour') ||
    norm.includes('arcano') ||
    MANA_KEYWORDS.some((k) => k !== 'mortal' && k !== 'cacador' && k !== 'humano' && k !== 'humana' && k !== 'mutante' && norm.includes(k))

  const showMana = usesMagicByClass || explicitMagicSpecies
  return {
    showHp: true,
    showMana,
    showBlood: usesBlood,
    showWill: true,
    showDreamEssence: false,
    manaLabel: 'Mana',
  }
}
