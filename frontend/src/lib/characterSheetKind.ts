import { isMagicClassProfile } from './valdombraRules'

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

const BLOOD_WILL_KEYWORDS = [
  'vampiro',
  'cainita',
  'licantropo',
  'garou',
  'lobisomem',
  'wraith',
  'espectro',
  'demonio',
]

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

function foldAccents(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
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
      showWill: false,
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

  if (usesBlood && !usesMagicByClass && !explicitMagicSpecies) {
    return {
      showHp: true,
      showMana: false,
      showBlood: true,
      showWill: true,
      showDreamEssence: false,
      manaLabel: 'Mana',
    }
  }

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
