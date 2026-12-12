export type UserProfile = {
  userId: string
  publicId?: string
  email: string
  displayName: string
  handle: string
  role: string
  memberSince: string
  avatarUrl: string | null
  bannerUrl: string | null
  badges: string[]
  preferences: {
    fiefOrigin: string | null
    narrativePreference: string | null
    bio: string | null
    visibility: 'private' | 'court' | 'open'
    notifySessions: boolean
    notifyChronicle: boolean
    courtTitle: string | null
    chronicleSlogan: string | null
    archiveFocus: string | null
    defaultRpgTitle: string | null
  }
  accountMetrics: {
    characters: number | null
    sessions: number | null
    chronicles: number | null
    totalXp: number | null
  }
  lineageStats: {
    charactersCreated: number | null
    sessionsParticipated: number | null
    hoursPlayed: number | null
    chronicleWins: number | null
    xpAccumulated: number | null
    favoriteClass: string | null
  }
  characters: ProfileCharacterSummary[]
}

export type CharacterInventoryItem = {
  id: string
  name: string
  description?: string
  category: 'weapon' | 'armor' | 'elixir' | 'ritual' | 'material' | 'trinket' | 'other'
  rarity: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
  weightKg: number
  equipped?: boolean
  slot?: 'head' | 'torso' | 'hands' | 'feet' | 'rings' | 'accessory' | null
  status?: 'ok' | 'broken' | 'cooldown' | 'drop'
  statsLabel?: string
  durability?: { current: number; max: number }
  charges?: number
  quantity?: number
  sourceEntityId?: string
}

/** Habilidades criadas pelo jogador (ficha + uso na sessão). */
export type CreatedSkill = {
  id: string
  name: string
  die: string
  attribute: string
  attributeMod: number
  howItWorks: string
  /** Custo de mana/glamour ao usar na sessão (0 = sem custo). */
  manaCost?: number
  /** Custo de pontos de Sangue para disciplinas vampíricas. */
  bloodCost?: number
  /** Chave de pré-requisito no catálogo (atributo, habilidade ou ofício). */
  prerequisiteKey?: string
}

export type CharacterIdentity = {
  faith?: string | null
  house?: string | null
  nature?: string | null
  demeanor?: string | null
  concept?: string | null
  residence?: string | null
  extraLanguage?: string | null
  sire?: string | null
  ambition?: string | null
  secretWeakness?: string | null
  sireRelation?: string | null
  craftKey?: string | null
  craftName?: string | null
  socialRank?: string | null
  specialties?: Record<string, string[]>
  backgroundsNote?: string | null
  patrons: string[]
  chronicleName?: string | null
  editCounts: {
    house: number
    nature: number
    demeanor: number
    concept: number
    residence: number
  }
}

export type CharacterVitalsMeta = {
  hpDie?: string | null
  manaDie?: string | null
  caDie?: string | null
  caValue?: number | null
  /** Após o jogador informar HP/Mana na criação, não pode alterar (só +5/nível). */
  locked?: boolean
}

export type CharacterActiveEffect = {
  id: string
  itemId?: string
  conditionKey?: string
  name: string
  source?: string
  effectText?: string
  removalRule?: string
  visibility?: 'public' | 'private'
  startedAt?: string
  pausedAt?: string | null
  remainingTurns: number | null
  endsAt: string | null
}

export type ActiveEffect = CharacterActiveEffect

export type CharacterHistoryEvent = {
  id: string
  at: string
  kind: 'creation' | 'session' | 'reward' | 'humanity' | 'condition' | 'system'
  title: string
  detail?: string
  sessionId?: string
}

export type ProfileCharacterSummary = {
  id: string
  name: string
  species: string
  clan?: string
  level: number
  isPrimary?: boolean
  showOnHome?: boolean
  portraitUrl?: string | null
  hp: { current: number; max: number }
  blood?: { current: number; max: number }
  mana?: { current: number; max: number }
  will?: { current: number; max: number }
  dreamEssence?: { current: number; max: number }
  xp?: { current: number; toNext: number }
  subclass?: string | null
  secondarySubclass?: string | null
  needsRuleReview?: boolean
  ruleReviewNote?: string | null
  approval?: 'draft' | 'submitted' | 'changes' | 'approved'
  reviewNote?: string | null
  effects?: CharacterActiveEffect[]
  history?: CharacterHistoryEvent[]
  characterClass?: string | null
  identity?: CharacterIdentity
  inventory?: CharacterInventoryItem[]
  createdSkills?: CreatedSkill[]
  carryCapacityKg?: number
  vitals?: CharacterVitalsMeta | null
  /** Atributos, habilidades, virtudes, antecedentes (bolinhas da ficha). */
  balanceStats?: Record<string, number> | null
  sheetRevision?: number
}

export type BalanceStatsResponse =
  | { found: false }
  | { found: true; hasData: false; characterName: string }
  | {
      found: true
      hasData: true
      characterName: string
      axes: { key: string; label: string; value: number }[]
      balancePercent: number
    }
