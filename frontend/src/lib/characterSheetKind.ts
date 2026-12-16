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

export function resolveResourceProfile(species: string | null | undefined): ResourceProfile {
  const kind = resolveSheetKind(species)
  const rawLower = (species ?? '').toLowerCase()
  const norm = foldAccents(species)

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

  if (kind === 'mortal') {
    return {
      showHp: true,
      showMana: true,
      showBlood: false,
      showWill: false,
      showDreamEssence: false,
      manaLabel: 'Mana',
    }
  }

  const usesBlood = BLOOD_WILL_KEYWORDS.some((k) => norm.includes(k))
  const usesMana =
    MANA_KEYWORDS.some((k) => norm.includes(k)) ||
    rawLower.includes('fé') ||
    norm.includes('fe ') ||
    norm.includes('glamour') ||
    norm.includes('arcano')

  if (usesBlood && !usesMana) {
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
  return {
    showHp: true,
    showMana: true,
    showBlood: false,
    showWill: true,
    showDreamEssence: isFae,
    manaLabel: isFae ? 'Glamour' : 'Mana',
    secondaryEssenceLabel: isFae ? 'Essência dos Sonhos' : undefined,
  }
}
