export type InitiativeRuleMode = 'uniform' | 'by_class'

export type OfficialAttributeKey =
  | 'forca'
  | 'destreza'
  | 'vigor'
  | 'carisma'
  | 'manipulacao'
  | 'aparencia'
  | 'percepcao'
  | 'inteligencia'
  | 'raciocinio'

export type ClassCategoryType =
  | 'Marcial'
  | 'Exploração'
  | 'Furtividade'
  | 'Magia'
  | 'Fé e Ritos'
  | 'Natureza'
  | 'Ofício Técnico'
  | 'Conhecimento'
  | 'Política'

export type ClassDiceProfile = {
  type: ClassCategoryType
  className: string
  hpDie: string
  manaDie: string
  caDie: string
  manaAttribute: 'inteligencia' | 'raciocinio'
  initiativeUniform: {
    formula: string
    attribute: OfficialAttributeKey
    bonus: number
  }
  initiativeByClass: {
    formula: string
    attribute: OfficialAttributeKey
    bonus: number
  }
}

export const MAX_SPECIALIZATIONS = 2
export const MAX_SPECIALIZATIONS_PER_ORIGIN = 1
export const MAX_CRAFT_FAMILIES = 2
export const CRAFT_COMPETENCE_BONUS = 1
export const CRAFT_SHOP_DISCOUNT_PERCENT = 15

export const OFFICIAL_ATTRIBUTE_KEYS: readonly OfficialAttributeKey[] = [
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

export const OFFICIAL_ATTRIBUTE_LABELS: Readonly<Record<OfficialAttributeKey, string>> = {
  forca: 'Força',
  destreza: 'Destreza',
  vigor: 'Vigor',
  carisma: 'Carisma',
  manipulacao: 'Manipulação',
  aparencia: 'Aparência',
  percepcao: 'Percepção',
  inteligencia: 'Inteligência',
  raciocinio: 'Raciocínio',
}

export const OFFICIAL_CLASS_PROFILES: readonly ClassDiceProfile[] = [
  {
    type: 'Marcial',
    className: 'Cavaleiro',
    hpDie: '1d12',
    manaDie: '1d6',
    caDie: '1d10',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Marcial',
    className: 'Berserker',
    hpDie: '1d12',
    manaDie: '1d4',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Marcial',
    className: 'Duelista',
    hpDie: '1d10',
    manaDie: '1d6',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Destreza + 2', attribute: 'destreza', bonus: 2 },
  },
  {
    type: 'Exploração',
    className: 'Caçador',
    hpDie: '1d10',
    manaDie: '1d6',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Percepção + 2', attribute: 'percepcao', bonus: 2 },
  },
  {
    type: 'Exploração',
    className: 'Rastreador',
    hpDie: '1d8',
    manaDie: '1d6',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Percepção + 2', attribute: 'percepcao', bonus: 2 },
  },
  {
    type: 'Furtividade',
    className: 'Assassino',
    hpDie: '1d8',
    manaDie: '1d6',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Destreza + 2', attribute: 'destreza', bonus: 2 },
  },
  {
    type: 'Furtividade',
    className: 'Ladino',
    hpDie: '1d8',
    manaDie: '1d6',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Destreza + 2', attribute: 'destreza', bonus: 2 },
  },
  {
    type: 'Magia',
    className: 'Elementalista',
    hpDie: '1d6',
    manaDie: '1d12',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Magia',
    className: 'Necromante',
    hpDie: '1d6',
    manaDie: '1d12',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Magia',
    className: 'Runista',
    hpDie: '1d8',
    manaDie: '1d12',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Fé e Ritos',
    className: 'Clérigo',
    hpDie: '1d8',
    manaDie: '1d10',
    caDie: '1d8',
    manaAttribute: 'raciocinio',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Fé e Ritos',
    className: 'Exorcista',
    hpDie: '1d10',
    manaDie: '1d10',
    caDie: '1d8',
    manaAttribute: 'raciocinio',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Percepção + 1', attribute: 'percepcao', bonus: 1 },
  },
  {
    type: 'Natureza',
    className: 'Druida',
    hpDie: '1d8',
    manaDie: '1d10',
    caDie: '1d8',
    manaAttribute: 'raciocinio',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Percepção + 1', attribute: 'percepcao', bonus: 1 },
  },
  {
    type: 'Natureza',
    className: 'Xamã',
    hpDie: '1d8',
    manaDie: '1d10',
    caDie: '1d6',
    manaAttribute: 'raciocinio',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Percepção + 1', attribute: 'percepcao', bonus: 1 },
  },
  {
    type: 'Ofício Técnico',
    className: 'Alquimista',
    hpDie: '1d6',
    manaDie: '1d8',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Ofício Técnico',
    className: 'Artífice',
    hpDie: '1d8',
    manaDie: '1d8',
    caDie: '1d8',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Conhecimento',
    className: 'Erudito',
    hpDie: '1d6',
    manaDie: '1d8',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
  {
    type: 'Política',
    className: 'Bardo',
    hpDie: '1d6',
    manaDie: '1d8',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Destreza + 1', attribute: 'destreza', bonus: 1 },
  },
  {
    type: 'Política',
    className: 'Diplomata',
    hpDie: '1d6',
    manaDie: '1d6',
    caDie: '1d6',
    manaAttribute: 'inteligencia',
    initiativeUniform: { formula: '1d20 + Raciocínio', attribute: 'raciocinio', bonus: 0 },
    initiativeByClass: { formula: '1d20 + Raciocínio + 1', attribute: 'raciocinio', bonus: 1 },
  },
] as const

export const OFFICIAL_CRAFT_FAMILIES = [
  'Alimentação',
  'Artes e Performance',
  'Campo, Caça e Extração',
  'Comércio e Hospedagem',
  'Construção e Artesanato',
  'Corte e Administração',
  'Erudição e Escrita',
  'Justiça e Leis',
  'Metalurgia e Armamento',
  'Militar e Segurança',
  'Religião e Ritos',
  'Saúde e Herbalismo',
  'Sobrenatural e Oculto',
  'Submundo e Investigação',
  'Transporte e Viagem',
  'Têxtil e Couro',
] as const

export type OfficialCraftFamily = (typeof OFFICIAL_CRAFT_FAMILIES)[number]

export function foldLookup(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

const CLASS_BY_FOLDED = new Map<string, ClassDiceProfile>(
  OFFICIAL_CLASS_PROFILES.map((profile) => [foldLookup(profile.className), profile]),
)

export function getOfficialClassProfile(className: string | null | undefined): ClassDiceProfile | null {
  const key = foldLookup(className)
  if (!key) return null
  return CLASS_BY_FOLDED.get(key) ?? null
}

/** Normaliza notações de dado como "D12", "d12", "1D12", "1d12" para "1d12". */
export function normalizeDieNotation(raw: string | null | undefined): string | null {
  if (!raw) return null
  const clean = raw.trim().toLowerCase().replace(/\s+/g, '')
  const match = /^(?:(\d+))?d(\d+)$/.exec(clean)
  if (!match) return null
  const count = match[1] ? Number(match[1]) : 1
  const sides = Number(match[2])
  if (![4, 6, 8, 10, 12, 20].includes(sides) || count !== 1) return null
  return `1d${sides}`
}

/** Converte notação "1d12" ou "D12" para o número de lados (4, 6, 8, 10, 12 ou 20). */
export function dieSidesFromNotation(raw: string | null | undefined): number | null {
  const norm = normalizeDieNotation(raw)
  if (!norm) return null
  const sides = Number(norm.slice(2))
  return Number.isFinite(sides) ? sides : null
}

/** Converte notação "1d12" para "D12" (compatibilidade legada). */
export function toShortDieLabel(raw: string | null | undefined): string | null {
  const sides = dieSidesFromNotation(raw)
  return sides ? `D${sides}` : null
}

export const CRAFT_COMPETENCE_NORMALIZATION_MAP: Readonly<Record<string, string>> = {
  'oficios artesanais': 'oficios',
  oficios_artesanais: 'oficios',
  oficios: 'oficios',
  'armas brancas': 'armasBrancas',
  armas_brancas: 'armasBrancas',
  armasbrancas: 'armasBrancas',
  'empatia com animais': 'empatiaAnimais',
  empatia_com_animais: 'empatiaAnimais',
  empatia_animais: 'empatiaAnimais',
  empatiaanimais: 'empatiaAnimais',
  sobrevivencia: 'sobrevivencia',
  erudicao: 'academicos',
  academicos: 'academicos',
  direito: 'direito',
  investigacao: 'investigacao',
  lideranca: 'lideranca',
  medicina: 'medicina',
  ocultismo: 'ocultismo',
  'ocultismo; vigilancia': 'ocultismo',
  'ocultismo;vigilancia': 'ocultismo',
  ocultismo_vigilancia: 'ocultismo',
  prestidigitacao: 'prestidigitacao',
  comercio: 'comercio',
  diplomacia: 'diplomacia',
  diplomacia_feudal: 'diplomacia',
  'diplomacia feudal': 'diplomacia',
  historia: 'historia',
  teologia: 'teologia',
  montaria: 'montaria',
  astrologia: 'astrologia',
  bestiario: 'bestiario',
  'inscricao runica': 'inscricao_runica',
  inscricao_runica: 'inscricao_runica',
  senescalia: 'senescalia',
  'historia cainita': 'tradicoes_cainitas',
  historia_cainita: 'tradicoes_cainitas',
  tradicoes_cainitas: 'tradicoes_cainitas',
  vigilancia: 'prontidao',
  prontidao: 'prontidao',
  performance: 'atuacao',
  atuacao: 'atuacao',
  instrumentos: 'musica_instrumental',
  musica_instrumental: 'musica_instrumental',
  cartografia_pratica: 'cartografia',
  'cartografia pratica': 'cartografia',
  cartografia: 'cartografia',
  engenharia: 'engenharia_medieval',
  engenharia_medieval: 'engenharia_medieval',
  mineralogia: 'geologia',
  geologia: 'geologia',
  disfarce_social: 'disfarce',
  'disfarce social': 'disfarce',
  disfarce: 'disfarce',
}

/**
 * Normaliza o campo `Competência` da aba `Ofícios` para a `Chave` oficial
 * em `Aptidões` (30) ou `Habilidades e Especialidades` (132).
 */
export function normalizeCraftCompetenceKey(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return ''

  const folded = foldLookup(trimmed)
  const exact = CRAFT_COMPETENCE_NORMALIZATION_MAP[folded]
  if (exact) return exact

  const slug = folded.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
  const bySlug = CRAFT_COMPETENCE_NORMALIZATION_MAP[slug]
  if (bySlug) return bySlug

  // Caso venha composto com ponto e vírgula ou barra (ex.: "Ocultismo; vigilância")
  if (/[;/|]/.test(folded)) {
    const firstPart = folded.split(/[;/|]/)[0]?.trim() ?? ''
    if (firstPart) {
      const firstMapped = CRAFT_COMPETENCE_NORMALIZATION_MAP[firstPart]
      if (firstMapped) return firstMapped
      const firstSlug = firstPart.replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
      if (CRAFT_COMPETENCE_NORMALIZATION_MAP[firstSlug]) {
        return CRAFT_COMPETENCE_NORMALIZATION_MAP[firstSlug]
      }
    }
  }

  // Preserva camelCase já canônico (ex.: armasBrancas, empatiaAnimais)
  if (/^[a-z][a-zA-Z0-9_]*$/.test(trimmed)) return trimmed
  return slug
}

const LEGACY_CRAFT_FAMILY_MAP: Readonly<Record<string, OfficialCraftFamily>> = {
  alimentacao: 'Alimentação',
  artes: 'Artes e Performance',
  'artes e performance': 'Artes e Performance',
  cultivo: 'Campo, Caça e Extração',
  criacao: 'Campo, Caça e Extração',
  caca: 'Campo, Caça e Extração',
  pesca: 'Campo, Caça e Extração',
  extracao: 'Campo, Caça e Extração',
  mineracao: 'Campo, Caça e Extração',
  'campo, caca e extracao': 'Campo, Caça e Extração',
  comercio: 'Comércio e Hospedagem',
  hospedagem: 'Comércio e Hospedagem',
  'comercio e hospedagem': 'Comércio e Hospedagem',
  construcao: 'Construção e Artesanato',
  madeira: 'Construção e Artesanato',
  fibras: 'Construção e Artesanato',
  ceramica: 'Construção e Artesanato',
  manufatura: 'Construção e Artesanato',
  funerarios: 'Construção e Artesanato',
  artesanato: 'Construção e Artesanato',
  'construcao e artesanato': 'Construção e Artesanato',
  administracao: 'Corte e Administração',
  diplomacia: 'Corte e Administração',
  corte: 'Corte e Administração',
  'corte e administracao': 'Corte e Administração',
  escrita: 'Erudição e Escrita',
  ensino: 'Erudição e Escrita',
  erudicao: 'Erudição e Escrita',
  'erudicao e escrita': 'Erudição e Escrita',
  justica: 'Justiça e Leis',
  leis: 'Justiça e Leis',
  'justica e leis': 'Justiça e Leis',
  metalurgia: 'Metalurgia e Armamento',
  armamento: 'Metalurgia e Armamento',
  'metalurgia e armamento': 'Metalurgia e Armamento',
  militar: 'Militar e Segurança',
  seguranca: 'Militar e Segurança',
  'militar e seguranca': 'Militar e Segurança',
  religiao: 'Religião e Ritos',
  ritos: 'Religião e Ritos',
  'religiao e ritos': 'Religião e Ritos',
  saude: 'Saúde e Herbalismo',
  herbalismo: 'Saúde e Herbalismo',
  'saude e herbalismo': 'Saúde e Herbalismo',
  sobrenatural: 'Sobrenatural e Oculto',
  oculto: 'Sobrenatural e Oculto',
  'sobrenatural e oculto': 'Sobrenatural e Oculto',
  submundo: 'Submundo e Investigação',
  informacao: 'Submundo e Investigação',
  investigacao: 'Submundo e Investigação',
  'submundo e investigacao': 'Submundo e Investigação',
  transporte: 'Transporte e Viagem',
  viagem: 'Transporte e Viagem',
  'transporte e viagem': 'Transporte e Viagem',
  texteis: 'Têxtil e Couro',
  textil: 'Têxtil e Couro',
  couro: 'Têxtil e Couro',
  'textil e couro': 'Têxtil e Couro',
}

/** Resolve qualquer nome de família (oficial v13 ou legado do seed) para uma das 16 famílias oficiais. */
export function resolveCanonicalCraftFamily(raw: string | null | undefined): OfficialCraftFamily | null {
  const folded = foldLookup(raw)
  if (!folded) return null
  return LEGACY_CRAFT_FAMILY_MAP[folded] ?? null
}

/** Parseia fórmulas de iniciativa como "1d20 + Destreza + 2" ou "1d20 + Raciocínio". */
export function parseInitiativeFormula(raw: string | null | undefined): {
  formula: string
  attribute: OfficialAttributeKey
  bonus: number
} | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed) return null
  const folded = foldLookup(trimmed)
  const attrMap: Array<[string, OfficialAttributeKey]> = [
    ['raciocinio', 'raciocinio'],
    ['destreza', 'destreza'],
    ['percepcao', 'percepcao'],
    ['inteligencia', 'inteligencia'],
    ['forca', 'forca'],
    ['vigor', 'vigor'],
    ['carisma', 'carisma'],
    ['manipulacao', 'manipulacao'],
    ['aparencia', 'aparencia'],
  ]
  const foundAttr = attrMap.find(([token]) => folded.includes(token))?.[1]
  if (!foundAttr) return null
  const bonusMatch = /([+-])\s*(\d+)\s*$/.exec(folded)
  const bonus = bonusMatch ? Number(`${bonusMatch[1]}${bonusMatch[2]}`) : 0
  return {
    formula: trimmed,
    attribute: foundAttr,
    bonus: Number.isFinite(bonus) ? bonus : 0,
  }
}

/**
 * Mescla a tabela oficial das 19 classes com eventuais sobrescritas vindas
 * da aba `Subclasses` no catálogo de referência (colunas Dado HP, Dado Mana, Dado CA,
 * Iniciativa Base e Iniciativa Classe).
 */
export function resolveEffectiveClassProfile(
  className: string | null | undefined,
  subclassOverride?: {
    hpDie?: string | null
    manaDie?: string | null
    caDie?: string | null
    initiativeBase?: string | null
    initiativeClass?: string | null
  } | null,
): ClassDiceProfile | null {
  const base = getOfficialClassProfile(className)
  if (!base) return null
  if (!subclassOverride) return base

  const hpDie = normalizeDieNotation(subclassOverride.hpDie) ?? base.hpDie
  const manaDie = normalizeDieNotation(subclassOverride.manaDie) ?? base.manaDie
  const caDie = normalizeDieNotation(subclassOverride.caDie) ?? base.caDie
  const initiativeUniform = parseInitiativeFormula(subclassOverride.initiativeBase) ?? base.initiativeUniform
  const initiativeByClass = parseInitiativeFormula(subclassOverride.initiativeClass) ?? base.initiativeByClass

  return {
    ...base,
    hpDie,
    manaDie,
    caDie,
    initiativeUniform,
    initiativeByClass,
  }
}

/* -------------------------------------------------------------------------- */
/* ETAPA 2 — Fórmulas de Combate (usando exclusivamente os 9 atributos)       */
/* -------------------------------------------------------------------------- */

export type SubclassDiceOverride = {
  hpDie?: string | null
  manaDie?: string | null
  caDie?: string | null
  initiativeBase?: string | null
  initiativeClass?: string | null
}

function safeAttr(attributes: Record<string, number> | null | undefined, key: OfficialAttributeKey): number {
  const raw = attributes?.[key]
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0
  return Math.max(0, Math.floor(raw))
}

/** HP Máximo = hpRoll (Dado HP da Classe) + Vigor. */
export function computeMaxHp(hpRoll: number, attributes?: Record<string, number> | null): number {
  const roll = Number.isFinite(hpRoll) ? Math.max(1, Math.floor(hpRoll)) : 1
  return Math.max(1, roll + safeAttr(attributes, 'vigor'))
}

/** Classes de Fé e Ritos e Natureza usam Raciocínio; demais classes usam Inteligência. */
export function getManaAttributeForClass(className?: string | null): 'inteligencia' | 'raciocinio' {
  const profile = getOfficialClassProfile(className)
  return profile?.manaAttribute ?? 'inteligencia'
}

/** Mana / Glamour Máximo = manaRoll (Dado Mana da Classe) + Inteligência (ou Raciocínio para Fé e Ritos / Natureza). */
export function computeMaxMana(
  manaRoll: number,
  className?: string | null,
  attributes?: Record<string, number> | null,
): number {
  const roll = Number.isFinite(manaRoll) ? Math.max(1, Math.floor(manaRoll)) : 1
  const attrKey = getManaAttributeForClass(className)
  return Math.max(1, roll + safeAttr(attributes, attrKey))
}

/** Ganho de HP ao subir de nível = nova rolagem do Dado HP da classe + Vigor. */
export function computeLevelUpHpGain(dieRoll: number, attributes?: Record<string, number> | null): number {
  const roll = Number.isFinite(dieRoll) ? Math.max(1, Math.floor(dieRoll)) : 1
  return Math.max(1, roll + safeAttr(attributes, 'vigor'))
}

export type DefensiveItemLike = {
  name?: string | null
  description?: string | null
  category?: string | null
  slot?: string | null
  rarity?: string | null
  equipped?: boolean | null
  status?: string | null
  statsLabel?: string | null
  defense?: number | null
  defenseBonus?: number | null
}

/** Extrai bônus numérico explícito de CA/Defesa do texto `statsLabel` (ex.: "+2 defesa", "+3 CA"). */
export function parseDefenseFromStatsLabel(statsLabel?: string | null): number {
  if (!statsLabel?.trim()) return 0
  const cleaned = statsLabel.replace(/\([^)]*\)/g, '')
  const segments = cleaned.split(/[,;·|]+/)
  let total = 0
  for (const segment of segments) {
    const match = /^\s*([+-]?\d+)\s*([a-zà-úA-ZÀ-Ú_/.\s]+?)\s*$/i.exec(segment)
    if (!match) continue
    const value = Number(match[1])
    if (!Number.isFinite(value)) continue
    const raw = match[2].trim().toLowerCase().replace(/\s+/g, ' ')
    if (
      /^(defesa|ca|armadura|armor|classe de armadura)$/.test(raw) ||
      /(?:^|\s)(defesa|ca|armadura)(?:\s|$)/.test(raw)
    ) {
      total += value
    }
  }
  return total
}

const ARMOR_OR_SHIELD_REGEX =
  /\b(armadura|cota|coura[cç]a|peitoral|gib[aã]o|brigantina|placas|loriga|escudo|broquel|pav[eê]s|rodela|targe|manto refor[cç]ado|manto blind)/i
const HELM_OR_DEFENSIVE_ACCESSORY_REGEX =
  /\b(elmo|capacete|bacinete|celada|capuz blind|greva|bra[cç]adeira|manopla|bota refor[cç]ada|ombreira|gorgerim|coroa protet|escudete|amuleto de defesa|amuleto protet|anel de prote[cç][aã]o)/i

/**
 * Calcula o bônus defensivo potencial de um item (independente de estar equipado):
 * 1) Campo numérico explícito `defense` ou bônus em `statsLabel` (+X defesa / +X CA);
 * 2) Para itens de Categoria = Defesa (`category === 'armor'` ou padrão defensivo):
 *    - Armadura / Escudo (`torso` ou `hands` com armor/escudo): Comum +1, Incomum +2, Raro/Ritualístico +3, Épico/Ancestral/Proibido +4.
 *    - Elmo / Acessório defensivo (`head`, `feet`, `accessory`, `rings`): Comum/Incomum +1, Raro/Ritualístico/Épico/Ancestral/Proibido +2.
 */
export function computeItemPotentialDefenseBonus(item: DefensiveItemLike): number {
  if (typeof item.defenseBonus === 'number' && Number.isFinite(item.defenseBonus) && item.defenseBonus !== 0) {
    return Math.trunc(item.defenseBonus)
  }
  if (typeof item.defense === 'number' && Number.isFinite(item.defense) && item.defense !== 0) {
    return Math.trunc(item.defense)
  }
  const explicit = parseDefenseFromStatsLabel(item.statsLabel)
  if (explicit !== 0) return explicit

  const category = foldLookup(item.category)
  const slot = foldLookup(item.slot)
  const nameAndDesc = `${item.name ?? ''} ${item.description ?? ''}`
  const isArmorCategory = category === 'armor' || category === 'defesa'
  const isMajorArmorOrShield =
    (isArmorCategory && (slot === 'torso' || slot === 'hands' || !slot)) ||
    ARMOR_OR_SHIELD_REGEX.test(nameAndDesc)
  const isMinorDefensive =
    (isArmorCategory && (slot === 'head' || slot === 'feet' || slot === 'accessory' || slot === 'rings')) ||
    HELM_OR_DEFENSIVE_ACCESSORY_REGEX.test(nameAndDesc)

  if (!isMajorArmorOrShield && !isMinorDefensive) return 0

  const rarity = foldLookup(item.rarity || 'comum')
  if (isMajorArmorOrShield && !(slot === 'head' || slot === 'feet' || slot === 'rings')) {
    if (rarity === 'epico' || rarity === 'ancestral' || rarity === 'proibido' || rarity === 'lendario') return 4
    if (rarity === 'raro' || rarity === 'ritualistico') return 3
    if (rarity === 'incomum') return 2
    return 1
  }

  if (
    rarity === 'raro' ||
    rarity === 'ritualistico' ||
    rarity === 'epico' ||
    rarity === 'ancestral' ||
    rarity === 'proibido' ||
    rarity === 'lendario'
  ) {
    return 2
  }
  return 1
}

/** Bônus de defesa efetivamente concedido por um item no inventário (exige equipado e não quebrado). */
export function computeEquipmentDefenseBonus(item: DefensiveItemLike): number {
  if (!item.equipped || item.status === 'broken') return 0
  return computeItemPotentialDefenseBonus(item)
}

/** Soma dos bônus de defesa de todos os itens equipados (sem somar Destreza automaticamente). */
export function sumEquippedDefenseBonus(inventory?: DefensiveItemLike[] | null): number {
  let total = 0
  for (const item of inventory ?? []) {
    total += computeEquipmentDefenseBonus(item)
  }
  return total
}

/**
 * Classe de Armadura = `caBaseRoll (Dado CA Base da Classe) + soma dos bônus de defesa dos itens equipados`.
 * Nunca soma `Destreza` automaticamente.
 * Para fichas legadas sem `caBaseRoll`, preserva `caValue` como base (ou `10 + (nível - 1)`).
 */
export function computeArmorClassFromState(params: {
  caBaseRoll?: number | null
  caValue?: number | null
  level?: number | null
  inventory?: DefensiveItemLike[] | null
}): { base: number; bonus: number; total: number; hasBaseRoll: boolean } {
  const bonus = sumEquippedDefenseBonus(params.inventory)
  if (typeof params.caBaseRoll === 'number' && Number.isFinite(params.caBaseRoll) && params.caBaseRoll > 0) {
    const base = Math.floor(params.caBaseRoll)
    return { base, bonus, total: base + bonus, hasBaseRoll: true }
  }
  const fallbackBase =
    typeof params.caValue === 'number' && Number.isFinite(params.caValue) && params.caValue > 0
      ? Math.floor(params.caValue)
      : 10 + Math.max(0, (params.level ?? 1) - 1)
  return { base: fallbackBase, bonus, total: fallbackBase + bonus, hasBaseRoll: false }
}

export type InitiativeSpec = {
  mode: InitiativeRuleMode
  formula: string
  attribute: OfficialAttributeKey
  attributeLabel: string
  attributeValue: number
  classBonus: number
  modifier: number
  raciocinio: number
  destreza: number
}

/**
 * Resolve a fórmula e o modificador de Iniciativa conforme o modo da campanha:
 * - `uniform`: `1d20 + Raciocínio` para todos os personagens, NPCs e monstros.
 * - `by_class`: fórmula da classe (`1d20 + Atributo + Bônus`) para personagens com classe oficial;
 *   NPCs/monstros/personagens sem classe usam `1d20 + Raciocínio`.
 */
export function computeInitiativeSpec(params: {
  mode: InitiativeRuleMode
  characterClass?: string | null
  subclassOverride?: SubclassDiceOverride | null
  attributes?: Record<string, number> | null
}): InitiativeSpec {
  const effective = params.characterClass
    ? resolveEffectiveClassProfile(params.characterClass, params.subclassOverride)
    : null
  const rule =
    params.mode === 'by_class' && effective
      ? effective.initiativeByClass
      : (effective?.initiativeUniform ?? {
          formula: '1d20 + Raciocínio',
          attribute: 'raciocinio' as const,
          bonus: 0,
        })

  const attributeValue = safeAttr(params.attributes, rule.attribute)
  const raciocinio = safeAttr(params.attributes, 'raciocinio')
  const destreza = safeAttr(params.attributes, 'destreza')
  return {
    mode: params.mode,
    formula: rule.formula,
    attribute: rule.attribute,
    attributeLabel: OFFICIAL_ATTRIBUTE_LABELS[rule.attribute],
    attributeValue,
    classBonus: rule.bonus,
    modifier: attributeValue + rule.bonus,
    raciocinio,
    destreza,
  }
}

export type InitiativeRankingEntry = {
  total: number
  raciocinio?: number
  destreza?: number
  roll?: number
  label?: string
}

/** Ordenação oficial de Iniciativa: maior resultado primeiro; desempate por Raciocínio, depois Destreza. */
export function compareInitiativeEntries(a: InitiativeRankingEntry, b: InitiativeRankingEntry): number {
  if (b.total !== a.total) return b.total - a.total
  const racDiff = (b.raciocinio ?? 0) - (a.raciocinio ?? 0)
  if (racDiff !== 0) return racDiff
  const desDiff = (b.destreza ?? 0) - (a.destreza ?? 0)
  if (desDiff !== 0) return desDiff
  const rollDiff = (b.roll ?? 0) - (a.roll ?? 0)
  if (rollDiff !== 0) return rollDiff
  return (a.label ?? '').localeCompare(b.label ?? '', 'pt-BR')
}

/* -------------------------------------------------------------------------- */
/* ETAPA 2 — Mecânica Completa de Ofícios (Bônus +1, Ferramenta, Renda, -15%) */
/* -------------------------------------------------------------------------- */

export type CraftSpecializationLike = {
  oficioOrigemId: string
  craftKey: string
  craftName: string
  competenceKey?: string | null
  role?: 'primary' | 'secondary'
  /** Nível de maestria da especialidade (inteiro 0..5, padrão 0 = Iniciante). */
  specialtyLevel?: number
  /** Pontos de conhecimento acumulados por prática ou treino com mentor. */
  knowledgePoints?: number
  lastMentorNpcId?: string | null
  lastMentorName?: string | null
  unlockedRecipes?: string[]
}

export type CraftCompetenceBonus = {
  bonus: number
  craftKey: string
  craftName: string
  family: string
}

/**
 * Calcula o mapa de bônus `+1` concedido pelas especializações de ofício escolhidas.
 * Cada competência vinculada recebe no máximo `+1` (sem empilhamento duplicado).
 */
export function getCraftCompetenceBonuses(params: {
  craftSpecializations?: CraftSpecializationLike[] | null
  craftKey?: string | null
  craftName?: string | null
  craftFamilies?: string[] | null
  fallbackCompetenceByCraftKey?: Readonly<
    Record<string, { competenceKey?: string | null; family?: string | null; name?: string | null }>
  >
}): Record<string, CraftCompetenceBonus> {
  const out: Record<string, CraftCompetenceBonus> = {}
  const specs = (params.craftSpecializations ?? []).slice(0, MAX_SPECIALIZATIONS)
  const seenFamilies = new Set<string>()

  for (const spec of specs) {
    const familyKey = foldLookup(resolveCanonicalCraftFamily(spec.oficioOrigemId) ?? spec.oficioOrigemId)
    if (familyKey && seenFamilies.has(familyKey)) continue
    if (familyKey) seenFamilies.add(familyKey)

    const fallback = params.fallbackCompetenceByCraftKey?.[spec.craftKey]
    const compKey = normalizeCraftCompetenceKey(spec.competenceKey ?? fallback?.competenceKey)
    if (!compKey || out[compKey]) continue
    const tier = getSpecialtyMasteryTier(spec.specialtyLevel)
    out[compKey] = {
      bonus: tier.bonus,
      craftKey: spec.craftKey,
      craftName: spec.craftName || fallback?.name || spec.craftKey,
      family: resolveCanonicalCraftFamily(spec.oficioOrigemId) ?? spec.oficioOrigemId,
    }
  }

  // Retrocompatibilidade com fichas antigas que têm apenas craftKey sem craftSpecializations
  if (specs.length === 0 && params.craftKey) {
    const fallback = params.fallbackCompetenceByCraftKey?.[params.craftKey]
    const compKey = normalizeCraftCompetenceKey(fallback?.competenceKey)
    if (compKey && !out[compKey]) {
      out[compKey] = {
        bonus: CRAFT_COMPETENCE_BONUS,
        craftKey: params.craftKey,
        craftName: params.craftName || fallback?.name || params.craftKey,
        family:
          resolveCanonicalCraftFamily(fallback?.family ?? params.craftFamilies?.[0]) ??
          fallback?.family ??
          params.craftFamilies?.[0] ??
          'Ofício',
      }
    }
  }

  return out
}

export type CraftIncomeTier = {
  tier: 'basic' | 'artisan' | 'technical'
  min: number
  max: number
  coin: 'copper' | 'silver'
  label: string
  family: OfficialCraftFamily
}

const BASIC_INCOME_FAMILIES = new Set<OfficialCraftFamily>([
  'Alimentação',
  'Campo, Caça e Extração',
  'Transporte e Viagem',
])

const ARTISAN_INCOME_FAMILIES = new Set<OfficialCraftFamily>([
  'Metalurgia e Armamento',
  'Construção e Artesanato',
  'Têxtil e Couro',
  'Militar e Segurança',
  'Comércio e Hospedagem',
  'Artes e Performance',
])

/** Faixa oficial de Renda entre Sessões (baseada no Ofício Principal). */
export function craftIncomeTierForFamily(family: string | null | undefined): CraftIncomeTier | null {
  const canonical = resolveCanonicalCraftFamily(family)
  if (!canonical) return null
  if (BASIC_INCOME_FAMILIES.has(canonical)) {
    return {
      tier: 'basic',
      min: 10,
      max: 20,
      coin: 'copper',
      label: '10 a 20 Bronze',
      family: canonical,
    }
  }
  if (ARTISAN_INCOME_FAMILIES.has(canonical)) {
    return {
      tier: 'artisan',
      min: 15,
      max: 30,
      coin: 'copper',
      label: '15 a 30 Bronze',
      family: canonical,
    }
  }
  return {
    tier: 'technical',
    min: 2,
    max: 4,
    coin: 'silver',
    label: '2 a 4 Prata',
    family: canonical,
  }
}

export type CraftStarterToolSpec = {
  name: string
  description: string
  category: 'other'
  rarity: 'comum'
  weightKg: number
  family: OfficialCraftFamily
}

const STARTER_TOOL_BY_FAMILY: Readonly<
  Record<OfficialCraftFamily, { name: string; weightKg: number; summary: string }>
> = {
  Alimentação: {
    name: 'Utensílios de cozinha de viagem',
    weightKg: 1.5,
    summary: 'Facas, tigela de cobre e temperos secos para preparo de provisões.',
  },
  'Artes e Performance': {
    name: 'Estojo artístico básico',
    weightKg: 1.2,
    summary: 'Instrumento portátil ou conjunto de pigmentos e pincéis de ofício.',
  },
  'Campo, Caça e Extração': {
    name: 'Ferramentas de campo e caça',
    weightKg: 2.0,
    summary: 'Faca de esfolar, armadilhas leves e cordame para trabalho rural e extração.',
  },
  'Comércio e Hospedagem': {
    name: 'Balança de bolso e livro-razão',
    weightKg: 1.0,
    summary: 'Pesos calibrados, ábaco simples e caderno de registros mercantis.',
  },
  'Construção e Artesanato': {
    name: 'Caixa básica de carpintaria e artesanato',
    weightKg: 2.8,
    summary: 'Formão, martelo de madeira, prumo e ferramentas manuais de oficina.',
  },
  'Corte e Administração': {
    name: 'Selo de cera e pergaminhos oficiais',
    weightKg: 0.5,
    summary: 'Lacre de cera, sinete neutro e folhas seladas para despachos administrativos.',
  },
  'Erudição e Escrita': {
    name: 'Tinta e pena',
    weightKg: 0.4,
    summary: 'Frasco de tinta ferrogálica, penas aparadas, raspadeira e caderno de pergaminho.',
  },
  'Justiça e Leis': {
    name: 'Códice de leis e tinteiro de bolso',
    weightKg: 0.9,
    summary: 'Compêndio de decretos feudais, lacre e instrumento de registro jurídico.',
  },
  'Metalurgia e Armamento': {
    name: 'Ferramentas de ferreiro',
    weightKg: 3.0,
    summary: 'Martelo de forja, tenazes, lima e pedra de amolar para reparos e manufatura.',
  },
  'Militar e Segurança': {
    name: 'Kit de manutenção de armas e vigília',
    weightKg: 1.5,
    summary: 'Óleo para lâminas, pedra de afiar, apito de guarda e fivelas sobressalentes.',
  },
  'Religião e Ritos': {
    name: 'Símbolo sagrado e incensário simples',
    weightKg: 0.8,
    summary: 'Relicário humilde, velas consagradas e resina de incenso litúrgico.',
  },
  'Saúde e Herbalismo': {
    name: 'Kit de herbalismo',
    weightKg: 1.0,
    summary: 'Almofariz, ervas secas, ataduras limpas e frascos para cataplasmas.',
  },
  'Sobrenatural e Oculto': {
    name: 'Giz ritual, velas e caderno arcano',
    weightKg: 1.0,
    summary: 'Giz mineral, velas de sebo escuro e anotações de símbolos herméticos.',
  },
  'Submundo e Investigação': {
    name: 'Gazua simples e lente de inspeção',
    weightKg: 0.6,
    summary: 'Ferramentas discretas de abertura, espelho de bolso e lupa simples.',
  },
  'Transporte e Viagem': {
    name: 'Kit de viagem e arreios',
    weightKg: 2.0,
    summary: 'Corda reforçada, correias de reparo, pederneira e mapa rudimentar.',
  },
  'Têxtil e Couro': {
    name: 'Kit de costura',
    weightKg: 0.8,
    summary: 'Agulhas de aço, sovela para couro, linhas enceradas e tesoura de ofício.',
  },
}

/**
 * Resolve a ferramenta inicial (`Comum`) entregue automaticamente ao concluir a criação
 * da ficha, vinculada ao Ofício Principal.
 */
export function initialToolForCraft(params: {
  family?: string | null
  craftKey?: string | null
  craftName?: string | null
}): CraftStarterToolSpec | null {
  const canonical = resolveCanonicalCraftFamily(params.family)
  if (!canonical) return null
  const base = STARTER_TOOL_BY_FAMILY[canonical]
  const foldedCraft = foldLookup(`${params.craftKey ?? ''} ${params.craftName ?? ''}`)

  // Diferencia Kit de primeiros socorros vs Kit de herbalismo em Saúde e Herbalismo
  let name = base.name
  let summary = base.summary
  if (
    canonical === 'Saúde e Herbalismo' &&
    /(curandeir|cirurg|medic|barbeiro|parteir|enferm|sangrador)/i.test(foldedCraft)
  ) {
    name = 'Kit de primeiros socorros'
    summary = 'Ataduras limpas, agulha de sutura, bálsamo antisséptico e lâmina esterilizada.'
  }

  const originLabel = params.craftName?.trim() ? `${params.craftName.trim()} (${canonical})` : canonical
  return {
    name,
    description: `${summary} Ferramenta inicial do ofício ${originLabel}.`,
    category: 'other',
    rarity: 'comum',
    weightKg: base.weightKg,
    family: canonical,
  }
}

/** Resolve a família do Ofício Principal a partir da identidade da ficha. */
export function resolvePrimaryCraftFamily(
  identity?: {
    craftFamilies?: string[] | null
    craftSpecializations?: CraftSpecializationLike[] | null
    craftKey?: string | null
  } | null,
  fallbackFamilyByCraftKey?: Readonly<Record<string, string | null | undefined>>,
): OfficialCraftFamily | null {
  const primarySpec =
    identity?.craftSpecializations?.find((s) => s.role === 'primary') ??
    identity?.craftSpecializations?.[0]
  if (primarySpec) {
    const byOrigin = resolveCanonicalCraftFamily(primarySpec.oficioOrigemId)
    if (byOrigin) return byOrigin
    const byKey = resolveCanonicalCraftFamily(fallbackFamilyByCraftKey?.[primarySpec.craftKey])
    if (byKey) return byKey
  }
  if (identity?.craftFamilies?.[0]) {
    const byFirstFamily = resolveCanonicalCraftFamily(identity.craftFamilies[0])
    if (byFirstFamily) return byFirstFamily
  }
  if (identity?.craftKey) {
    return resolveCanonicalCraftFamily(fallbackFamilyByCraftKey?.[identity.craftKey])
  }
  return null
}

export const CRAFT_FAMILY_MARKET_KEYWORDS: Readonly<Record<OfficialCraftFamily, readonly string[]>> = {
  Alimentação: ['comida', 'refeicao', 'racao', 'provisao', 'pao', 'vinho', 'cerveja', 'tempero', 'cozinha', 'banquete', 'alimento'],
  'Artes e Performance': ['instrumento', 'alaude', 'flauta', 'tinta', 'pincel', 'teatro', 'musica', 'pintura', 'escultura', 'arte', 'espetaculo'],
  'Campo, Caça e Extração': ['caca', 'armadilha', 'flecha', 'arco', 'minerio', 'madeira', 'lenha', 'pesca', 'semente', 'campo', 'extracao', 'animal'],
  'Comércio e Hospedagem': ['hospedagem', 'estalagem', 'taverna', 'quarto', 'comercio', 'balanca', 'caravana', 'mercadoria', 'cambio', 'transporte de carga'],
  'Construção e Artesanato': ['carpint', 'alvenaria', 'pedreiro', 'ceramica', 'vidro', 'barril', 'ferramenta', 'reparo estrutural', 'madeira', 'artesanato'],
  'Corte e Administração': ['selo', 'pergaminho', 'corte', 'etiqueta', 'brasao', 'salvo-conduto', 'auditoria', 'imposto', 'administracao'],
  'Erudição e Escrita': ['tinta', 'pena', 'pergaminho', 'livro', 'tomo', 'manuscrito', 'copista', 'encadern', 'traducao', 'mapa', 'cartografia', 'erudicao'],
  'Justiça e Leis': ['lei', 'codigo', 'contrato', 'decreto', 'advocacia', 'peticao', 'tribunal', 'justica', 'notario'],
  'Metalurgia e Armamento': ['ferreiro', 'forja', 'espada', 'adaga', 'machado', 'lanca', 'armadura', 'cota', 'elmo', 'escudo', 'metal', 'aco', 'ferro', 'afiacao', 'reparo', 'arma'],
  'Militar e Segurança': ['guarda', 'escolta', 'patrulha', 'municao', 'virote', 'flecha', 'manutencao de arma', 'militar', 'seguranca', 'vigilia'],
  'Religião e Ritos': ['incenso', 'vela', 'agua benta', 'simbolo sagrado', 'bencao', 'missa', 'rito', 'reliquia', 'clero', 'mosteiro'],
  'Saúde e Herbalismo': ['erva', 'ervas', 'pocao', 'elixir', 'unguento', 'cataplasma', 'antidoto', 'atadura', 'cura', 'medic', 'herbal', 'boticar', 'primeiros socorros', 'sangria'],
  'Sobrenatural e Oculto': ['oculto', 'ritual', 'giz', 'runa', 'amuleto', 'talisma', 'grimorio', 'alquim', 'essencia', 'reagente', 'arcano', 'exorcismo'],
  'Submundo e Investigação': ['gazua', 'veneno', 'disfarce', 'informante', 'suborno', 'contrabando', 'investigacao', 'lupa', 'falsificacao', 'chave'],
  'Transporte e Viagem': ['cavalo', 'montaria', 'cela', 'sela', 'arreio', 'carroca', 'barco', 'balsa', 'ferradura', 'viagem', 'corda', 'tocha', 'lanterna', 'mochila'],
  'Têxtil e Couro': ['couro', 'tecido', 'manto', 'capa', 'roupa', 'traje', 'bota', 'luva', 'costura', 'alfaiate', 'sela', 'bolsa', 'alforje', 'tenda', 'couraca'],
}

export type CharacterCraftProfileLike = {
  identity?: {
    craftKey?: string | null
    craftName?: string | null
    craftFamilies?: string[] | null
    craftSpecializations?: CraftSpecializationLike[] | null
  } | null
}

export type ShopItemCraftLike = {
  name?: string | null
  description?: string | null
  kind?: string | null
  shopCategory?: string | null
  craftKey?: string | null
  craftName?: string | null
  equipmentType?: string | null
  serviceType?: string | null
  statsText?: string | null
}

export type ShopDiscountMatch = {
  discountPercent: number
  matchedCraftName: string
  matchedFamily: OfficialCraftFamily | string
}

/**
 * Verifica se um item/serviço do Mercado é compatível com os ofícios/especializações
 * escolhidos pelo personagem para aplicar o desconto oficial de 15%.
 * Personagens sem ofício retornam `null` (0% de desconto).
 */
export function matchCharacterCraftForShopItem(
  character: CharacterCraftProfileLike | null | undefined,
  item: ShopItemCraftLike | null | undefined,
): ShopDiscountMatch | null {
  if (!character?.identity || !item) return null

  const specs = character.identity.craftSpecializations ?? []
  const families = new Set<OfficialCraftFamily>()
  const craftKeys = new Set<string>()
  const craftNames: Array<{ folded: string; display: string; family: string }> = []

  for (const spec of specs) {
    const canon = resolveCanonicalCraftFamily(spec.oficioOrigemId)
    if (canon) families.add(canon)
    if (spec.craftKey) craftKeys.add(foldLookup(spec.craftKey))
    if (spec.craftName) {
      craftNames.push({
        folded: foldLookup(spec.craftName),
        display: spec.craftName,
        family: canon ?? spec.oficioOrigemId,
      })
    }
  }
  for (const rawFam of character.identity.craftFamilies ?? []) {
    const canon = resolveCanonicalCraftFamily(rawFam)
    if (canon) families.add(canon)
  }
  if (character.identity.craftKey) craftKeys.add(foldLookup(character.identity.craftKey))
  if (character.identity.craftName) {
    const existing = craftNames.some((c) => c.folded === foldLookup(character.identity?.craftName))
    if (!existing) {
      craftNames.push({
        folded: foldLookup(character.identity.craftName),
        display: character.identity.craftName,
        family: [...families][0] ?? 'Ofício',
      })
    }
  }

  if (families.size === 0 && craftKeys.size === 0 && craftNames.length === 0) {
    return null
  }

  // 1) Vínculo explícito por craftKey / craftName no item do catálogo (Equipamentos.Ofício)
  const itemCraftKey = foldLookup(item.craftKey)
  const itemCraftName = foldLookup(item.craftName)
  if (itemCraftKey && craftKeys.has(itemCraftKey)) {
    const matched = specs.find((s) => foldLookup(s.craftKey) === itemCraftKey)
    return {
      discountPercent: CRAFT_SHOP_DISCOUNT_PERCENT,
      matchedCraftName: matched?.craftName || character.identity.craftName || item.craftName || item.craftKey || 'Ofício',
      matchedFamily: resolveCanonicalCraftFamily(matched?.oficioOrigemId) ?? [...families][0] ?? 'Ofício',
    }
  }
  if (itemCraftName) {
    const itemCraftFamily = resolveCanonicalCraftFamily(item.craftName)
    if (itemCraftFamily && families.has(itemCraftFamily)) {
      const matched = specs.find((s) => resolveCanonicalCraftFamily(s.oficioOrigemId) === itemCraftFamily)
      return {
        discountPercent: CRAFT_SHOP_DISCOUNT_PERCENT,
        matchedCraftName: matched?.craftName || itemCraftFamily,
        matchedFamily: itemCraftFamily,
      }
    }
    const nameMatch = craftNames.find(
      (c) => c.folded && (itemCraftName.includes(c.folded) || c.folded.includes(itemCraftName)),
    )
    if (nameMatch) {
      return {
        discountPercent: CRAFT_SHOP_DISCOUNT_PERCENT,
        matchedCraftName: nameMatch.display,
        matchedFamily: nameMatch.family,
      }
    }
  }

  // 2) Compatibilidade por serviço, insumo/consumível ou menção ao ofício/família
  const haystack = foldLookup(
    [item.name, item.description, item.serviceType, item.equipmentType, item.craftName, item.statsText]
      .filter(Boolean)
      .join(' '),
  )
  if (!haystack) return null

  const isServiceOrSupply =
    item.shopCategory === 'services' ||
    item.shopCategory === 'consumables' ||
    item.kind === 'consumable' ||
    Boolean(item.craftKey || item.craftName) ||
    /\b(insumo|material|reparo|manutenc|servi[cç]o|kit|ferramenta|ingrediente|reagente)\b/.test(haystack)

  if (!isServiceOrSupply) return null

  for (const cn of craftNames) {
    if (cn.folded.length >= 4 && haystack.includes(cn.folded)) {
      return {
        discountPercent: CRAFT_SHOP_DISCOUNT_PERCENT,
        matchedCraftName: cn.display,
        matchedFamily: cn.family,
      }
    }
  }

  for (const fam of families) {
    const keywords = CRAFT_FAMILY_MARKET_KEYWORDS[fam] ?? []
    if (keywords.some((kw) => haystack.includes(kw))) {
      const matched = specs.find((s) => resolveCanonicalCraftFamily(s.oficioOrigemId) === fam)
      return {
        discountPercent: CRAFT_SHOP_DISCOUNT_PERCENT,
        matchedCraftName: matched?.craftName || fam,
        matchedFamily: fam,
      }
    }
  }

  return null
}

export type CoinPricePart = { coin: 'gold' | 'silver' | 'copper'; amount: number }

/**
 * Aplica desconto percentual preservando as denominações exatas das moedas do preço original
 * (evita criar exigência de uma moeda que o jogador não possui).
 */
export function applyCraftDiscountToPriceParts(
  parts: CoinPricePart[],
  discountPercent: number,
): CoinPricePart[] {
  const pct = Math.max(0, Math.min(100, Math.floor(discountPercent || 0)))
  if (pct <= 0) return parts.map((p) => ({ coin: p.coin, amount: Math.floor(p.amount) }))
  const remainingPct = 100 - pct
  return parts
    .filter((p) => p.amount > 0)
    .map((part) => ({
      coin: part.coin,
      amount: Math.max(1, Math.floor((Math.floor(part.amount) * remainingPct) / 100)),
    }))
}

/** Verifica se o personagem pode reparar ou produzir/evoluir um item compatível com seus ofícios. */
export function canCharacterRepairOrCraftItem(
  character: CharacterCraftProfileLike | null | undefined,
  item: ShopItemCraftLike | null | undefined,
): { eligible: boolean; matchedCraftName?: string; matchedFamily?: string } {
  const direct = matchCharacterCraftForShopItem(character, { ...item, shopCategory: item?.shopCategory ?? 'services' })
  if (!direct) return { eligible: false }
  return {
    eligible: true,
    matchedCraftName: direct.matchedCraftName,
    matchedFamily: String(direct.matchedFamily),
  }
}

/* -------------------------------------------------------------------------- */
/* FUNCIONALIDADES AVANÇADAS — ETAPA 1 (Condições, Economia de Turno, Boss 2  */
/* Fases e Fechamento de Encontro com XP estritamente inteiro)                */
/* -------------------------------------------------------------------------- */

export type ConditionVisibility = 'public' | 'hidden_gm' | 'private'
export type ConditionTickTrigger = 'start_of_turn' | 'end_of_turn' | 'none'

/** Normaliza visibilidade de condição (legado `'private'` equivale a `'hidden_gm'`). */
export function normalizeConditionVisibility(
  raw?: string | null,
): 'public' | 'hidden_gm' {
  const folded = foldLookup(raw)
  if (folded === 'hidden_gm' || folded === 'private' || folded === 'secreta' || folded === 'oculto') {
    return 'hidden_gm'
  }
  return 'public'
}

/** Verdadeiro quando a condição é secreta do narrador e nunca pode aparecer para jogadores. */
export function isConditionHidden(raw?: string | null): boolean {
  return normalizeConditionVisibility(raw) === 'hidden_gm'
}

export type InferredConditionMechanics = {
  tickTrigger: ConditionTickTrigger
  rollModifier: number | null
  recurringDamage: number | null
  damageType: string | null
}

/**
 * Infere gatilho de turno, modificador inteiro em rolagens e dano recorrente inteiro
 * a partir da entrada de condição do catálogo (`Condições`).
 */
export function inferConditionMechanics(input: {
  itemKey?: string | null
  name?: string | null
  description?: string | null
  metadata?: Record<string, unknown> | null
}): InferredConditionMechanics {
  const key = foldLookup(input.itemKey || input.name)
  const desc = foldLookup(input.description || '')
  const metaEffect = foldLookup(typeof input.metadata?.effect === 'string' ? input.metadata.effect : '')
  const combined = `${key} ${desc} ${metaEffect}`

  let tickTrigger: ConditionTickTrigger = 'none'
  let rollModifier: number | null = null
  let recurringDamage: number | null = null
  let damageType: string | null = null

  // Metadados explícitos (se existirem) têm prioridade e são sempre inteiros
  const metaRoll = Number(input.metadata?.rollModifier)
  if (Number.isFinite(metaRoll) && input.metadata?.rollModifier !== undefined && input.metadata?.rollModifier !== '') {
    rollModifier = Math.trunc(metaRoll)
  }
  const metaDmg = Number(input.metadata?.recurringDamage)
  if (Number.isFinite(metaDmg) && metaDmg > 0) {
    recurringDamage = Math.floor(metaDmg)
  }
  const metaTrigger = typeof input.metadata?.tickTrigger === 'string' ? input.metadata.tickTrigger : ''
  if (metaTrigger === 'start_of_turn' || metaTrigger === 'end_of_turn' || metaTrigger === 'none') {
    tickTrigger = metaTrigger
  }

  // Condições recorrentes de dano por turno (start_of_turn)
  if (/(sangrando|hemorragia|sangramento)/.test(key)) {
    if (tickTrigger === 'none') tickTrigger = 'start_of_turn'
    if (recurringDamage == null) recurringDamage = 2
    damageType = 'Sangramento'
  } else if (/(envenenad|veneno|intoxicad)/.test(key)) {
    if (tickTrigger === 'none') tickTrigger = 'start_of_turn'
    if (recurringDamage == null) recurringDamage = 2
    if (rollModifier == null) rollModifier = -1
    damageType = 'Veneno'
  } else if (/(queimando|incendiad|chamas|ardendo)/.test(key)) {
    if (tickTrigger === 'none') tickTrigger = 'start_of_turn'
    if (recurringDamage == null) recurringDamage = 3
    damageType = 'Fogo'
  } else if (/(corroid|acido|necrose|apodrec)/.test(key)) {
    if (tickTrigger === 'none') tickTrigger = 'start_of_turn'
    if (recurringDamage == null) recurringDamage = 2
    damageType = 'Corrosão'
  } else if (/(asfixi|sufoc|afog)/.test(key)) {
    if (tickTrigger === 'none') tickTrigger = 'start_of_turn'
    if (recurringDamage == null) recurringDamage = 2
    damageType = 'Asfixia'
  } else if (/(congel|hipoterm|gelad)/.test(key)) {
    if (tickTrigger === 'none') tickTrigger = 'end_of_turn'
    if (rollModifier == null) rollModifier = -1
  }

  // Modificadores inteiros inferidos para penalidades/bônus comuns de combate
  if (rollModifier == null) {
    const explicitMod = combined.match(/([+-]\s*\d+)\s*(em|nos|nas|para|de)?\s*(testes|rolagens|ataques|dados|pericias)?/)
    if (explicitMod) {
      const parsed = Number(explicitMod[1].replace(/\s+/g, ''))
      if (Number.isFinite(parsed) && parsed !== 0 && Math.abs(parsed) <= 10) {
        rollModifier = Math.trunc(parsed)
      }
    }
  }
  if (rollModifier == null) {
    if (/(cego|paralisad|atordoad|incapacitad|petrificad|inconsciente)/.test(key)) {
      rollModifier = -3
      if (tickTrigger === 'none') tickTrigger = 'end_of_turn'
    } else if (/(amedrontad|apavorad|exaurid|esgotad|desorientad|confus|embriagad|nausead|enfraquecid|agarrad|imobilizad|caido|derrubad|preso)/.test(key)) {
      rollModifier = -2
      if (tickTrigger === 'none') tickTrigger = 'end_of_turn'
    } else if (/(abalad|fatigad|cansad|lento|sobrecarregad|ensurdecid|ofuscad|ferido|assustad)/.test(key)) {
      rollModifier = -1
      if (tickTrigger === 'none') tickTrigger = 'end_of_turn'
    } else if (/(aben[cç]oad|inspirad|focado|fortalecid|protegid|encorajad|motivad)/.test(key)) {
      rollModifier = 1
      if (tickTrigger === 'none') tickTrigger = 'end_of_turn'
    } else if (/(frenesi|furia|exaltad)/.test(key)) {
      rollModifier = 2
      if (tickTrigger === 'none') tickTrigger = 'end_of_turn'
    }
  }

  return { tickTrigger, rollModifier, recurringDamage, damageType }
}

/** Soma estritamente inteira de todos os modificadores de rolagem das condições ativas. */
export function sumConditionRollModifiers(
  effects: Array<{ rollModifier?: number | null; pausedAt?: string | null }> | null | undefined,
): number {
  let total = 0
  for (const eff of effects ?? []) {
    if (eff.pausedAt) continue
    if (typeof eff.rollModifier === 'number' && Number.isFinite(eff.rollModifier)) {
      total += Math.trunc(eff.rollModifier)
    }
  }
  return total
}

export type TurnEconomyState = {
  acao: boolean
  reacao: boolean
  movimento: boolean
}

export const DEFAULT_TURN_ECONOMY: TurnEconomyState = {
  acao: false,
  reacao: false,
  movimento: false,
}

export function normalizeActorEconomyKey(label: string | null | undefined): string {
  return (label ?? '').trim().toLowerCase()
}

export type EncounterMultiplierKey =
  | 'padrao'
  | 'grupo_pequeno'
  | 'grupo_organizado'
  | 'horda'
  | 'comandante'
  | 'mini_boss'
  | 'boss'
  | 'calamidade'

export type EncounterMultiplierOption = {
  key: EncounterMultiplierKey
  label: string
  bonusPercent: number
}

export const ENCOUNTER_XP_MULTIPLIERS: readonly EncounterMultiplierOption[] = [
  { key: 'padrao', label: 'Encontro padrão (+0%)', bonusPercent: 0 },
  { key: 'grupo_pequeno', label: 'Grupo pequeno (+10%)', bonusPercent: 10 },
  { key: 'grupo_organizado', label: 'Grupo organizado (+20%)', bonusPercent: 20 },
  { key: 'horda', label: 'Horda (+25%)', bonusPercent: 25 },
  { key: 'comandante', label: 'Comandante (+25%)', bonusPercent: 25 },
  { key: 'mini_boss', label: 'Mini Boss (+40%)', bonusPercent: 40 },
  { key: 'boss', label: 'Boss (+50%)', bonusPercent: 50 },
  { key: 'calamidade', label: 'Boss / Calamidade (+75%)', bonusPercent: 75 },
] as const

export function defaultBaseXpForThreatLevel(threatLevel?: string | null): number {
  switch (foldLookup(threatLevel)) {
    case 'inofensivo':
      return 10
    case 'comum':
      return 25
    case 'perigoso':
      return 60
    case 'letal':
      return 120
    case 'cataclismico':
      return 250
    default:
      return 30
  }
}

export function parseIntegerFromText(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw)
  if (typeof raw !== 'string') return null
  const match = raw.match(/\d+/)
  if (!match) return null
  const n = Number(match[0])
  return Number.isFinite(n) ? Math.floor(n) : null
}

/**
 * Calcula XP total do encontro com multiplicador oficial e divisão estritamente inteira
 * entre os jogadores presentes (zero números flutuantes).
 */
export function computeEncounterXp(params: {
  threats: Array<{ baseXp?: number | null; threatLevel?: string | null }>
  multiplierKey?: EncounterMultiplierKey | null
  playerCount: number
}): {
  xpBase: number
  bonusPercent: number
  multiplierLabel: string
  xpTotal: number
  xpPerPlayer: number
} {
  const mult =
    ENCOUNTER_XP_MULTIPLIERS.find((m) => m.key === params.multiplierKey) ??
    ENCOUNTER_XP_MULTIPLIERS[0]!
  let xpBase = 0
  for (const t of params.threats) {
    const base =
      typeof t.baseXp === 'number' && Number.isFinite(t.baseXp) && t.baseXp >= 0
        ? Math.floor(t.baseXp)
        : defaultBaseXpForThreatLevel(t.threatLevel)
    xpBase += base
  }
  const xpTotal = Math.floor((xpBase * (100 + mult.bonusPercent)) / 100)
  const count = Math.max(0, Math.floor(params.playerCount))
  const xpPerPlayer = count > 0 ? Math.floor(xpTotal / count) : 0
  return {
    xpBase,
    bonusPercent: mult.bonusPercent,
    multiplierLabel: mult.label,
    xpTotal,
    xpPerPlayer,
  }
}

export function parseMonsterLootList(raw?: string | string[] | null): string[] {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean)
  }
  return String(raw)
    .split(/[;\n,|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^(nenhum|nenhuma|-|—|n\/a)$/i.test(s))
}

export function monsterHasTwoPhases(input: {
  phasesCount?: number | null
  phasesText?: string | null
  sceneTrigger?: string | null
  phase2Abilities?: string[] | null
  phase2Summary?: string | null
}): boolean {
  if (typeof input.phasesCount === 'number' && Math.floor(input.phasesCount) >= 2) return true
  if (input.phase2Abilities && input.phase2Abilities.length > 0) return true
  if (input.phase2Summary && input.phase2Summary.trim().length > 0) return true
  const phasesText = foldLookup(input.phasesText)
  if (/\b2\s*fases?\b|\bduas\s*fases?\b|\bfase\s*2\b/.test(phasesText)) return true
  const trigger = foldLookup(input.sceneTrigger)
  if (/\bfase\s*2\b|\bsegunda\s*fase\b/.test(trigger)) return true
  return false
}

/** Alerta visual automático de Boss 2 Fases quando HP da Fase 1 atinge 50% (inteiro) ou 0. */
export function shouldAlertPhase2(threat: {
  hasPhase2?: boolean
  activePhase?: number
  hpCurrent: number
  hpMax: number
}): boolean {
  if (!threat.hasPhase2) return false
  if ((threat.activePhase ?? 1) >= 2) return false
  const hpCur = Math.floor(threat.hpCurrent)
  const hpMax = Math.max(1, Math.floor(threat.hpMax))
  return hpCur <= 0 || hpCur <= Math.floor(hpMax / 2)
}

/* -------------------------------------------------------------------------- */
/* FUNCIONALIDADES AVANÇADAS — ETAPA 2 (Espécies, Grimório/Rituais, Descanso, */
/* Maestria de Especialidade 0–5 e Bancada de Crafting/Alquimia de Campo)     */
/* -------------------------------------------------------------------------- */

export type SpecialtyMasteryTier = {
  level: 0 | 1 | 2 | 3 | 4 | 5
  title: 'Iniciante' | 'Aprendiz' | 'Oficial' | 'Especialista' | 'Mestre' | 'Grão-Mestre'
  minCharacterLevel: number
  bonus: number
  maxRarityRank: number
  maxRarityLabel: string
  canCraftFullGear: boolean
  canEvolve: boolean
  maxEvolveRarityRank: number
  canUsePoison: boolean
  maxRepairGain: number | null
  howToAdvance: string
  allowedSummary: string
}

export const SPECIALTY_MASTERY_TIERS: readonly SpecialtyMasteryTier[] = [
  {
    level: 0,
    title: 'Iniciante',
    minCharacterLevel: 0,
    bonus: 1,
    maxRarityRank: 0,
    maxRarityLabel: 'Comum (simples)',
    canCraftFullGear: false,
    canEvolve: false,
    maxEvolveRarityRank: -1,
    canUsePoison: false,
    maxRepairGain: 1,
    howToAdvance: 'Padrão inicial na criação do personagem.',
    allowedSummary: 'Afiar lâmina, remendar tecido/couro, pequeno reparo (+1 durabilidade em Comum), chás com Planta Comum e munição simples.',
  },
  {
    level: 1,
    title: 'Aprendiz',
    minCharacterLevel: 1,
    bonus: 1,
    maxRarityRank: 0,
    maxRarityLabel: 'Comum',
    canCraftFullGear: true,
    canEvolve: false,
    maxEvolveRarityRank: -1,
    canUsePoison: false,
    maxRepairGain: null,
    howToAdvance: 'Nível 1+ + prática ou 1ª instrução com NPC Mentor.',
    allowedSummary: 'Fabrica e repara equipamentos Comum completos, remédios com Planta Medicinal e receitas básicas.',
  },
  {
    level: 2,
    title: 'Oficial',
    minCharacterLevel: 3,
    bonus: 2,
    maxRarityRank: 1,
    maxRarityLabel: 'Incomum',
    canCraftFullGear: true,
    canEvolve: true,
    maxEvolveRarityRank: 1,
    canUsePoison: true,
    maxRepairGain: null,
    howToAdvance: 'Nível 3+ + treino com NPC Mentor da especialidade.',
    allowedSummary: 'Criação, reparo completo e evolução para Incomum, venenos/poções intermediárias e Licença de guilda / Oficina.',
  },
  {
    level: 3,
    title: 'Especialista',
    minCharacterLevel: 5,
    bonus: 2,
    maxRarityRank: 2,
    maxRarityLabel: 'Raro',
    canCraftFullGear: true,
    canEvolve: true,
    maxEvolveRarityRank: 2,
    canUsePoison: true,
    maxRepairGain: null,
    howToAdvance: 'Nível 5+ + Mentor intermediário/avançado.',
    allowedSummary: 'Receitas e evoluções Raro, manipulação segura de Planta Venenosa e Alucinógena e itens ligados a subclasses.',
  },
  {
    level: 4,
    title: 'Mestre',
    minCharacterLevel: 8,
    bonus: 3,
    maxRarityRank: 3,
    maxRarityLabel: 'Ritualístico / Ancestral',
    canCraftFullGear: true,
    canEvolve: true,
    maxEvolveRarityRank: 3,
    canUsePoison: true,
    maxRepairGain: null,
    howToAdvance: 'Nível 8+ + Mentor Mestre + prova prática.',
    allowedSummary: 'Itens Ritualístico/Ancestral, uso de Planta Mística, receitas secretas e melhorias superiores.',
  },
  {
    level: 5,
    title: 'Grão-Mestre',
    minCharacterLevel: 11,
    bonus: 4,
    maxRarityRank: 4,
    maxRarityLabel: 'Épico / Proibido',
    canCraftFullGear: true,
    canEvolve: true,
    maxEvolveRarityRank: 4,
    canUsePoison: true,
    maxRepairGain: null,
    howToAdvance: 'Nível 11+ + Mentor Lendário + missão de maestria.',
    allowedSummary: 'Forja, preparo e evolução de itens Épico/Proibido e obras-primas exclusivas.',
  },
] as const

export function getSpecialtyMasteryTier(level?: number | null): SpecialtyMasteryTier {
  const n = typeof level === 'number' && Number.isFinite(level) ? Math.max(0, Math.min(5, Math.floor(level))) : 0
  return SPECIALTY_MASTERY_TIERS[n] ?? SPECIALTY_MASTERY_TIERS[0]!
}

export function rarityRankFromLabel(rarity?: string | null): number {
  const f = foldLookup(rarity)
  if (f === 'incomum') return 1
  if (f === 'raro') return 2
  if (f === 'ritualistico' || f === 'ancestral') return 3
  if (f === 'epico' || f === 'proibido' || f === 'lendario') return 4
  return 0
}

export function canAdvanceSpecialtyLevel(params: {
  currentSpecialtyLevel?: number | null
  characterLevel: number
}): { allowed: boolean; nextLevel: number; requiredCharLevel: number; nextTitle: string; reason?: string } {
  const cur = getSpecialtyMasteryTier(params.currentSpecialtyLevel)
  if (cur.level >= 5) {
    return {
      allowed: false,
      nextLevel: 5,
      requiredCharLevel: cur.minCharacterLevel,
      nextTitle: cur.title,
      reason: 'Especialidade já atingiu o nível máximo (Nível 5 — Grão-Mestre).',
    }
  }
  const next = SPECIALTY_MASTERY_TIERS[cur.level + 1]!
  const charLvl = Math.max(0, Math.floor(params.characterLevel))
  if (charLvl < next.minCharacterLevel) {
    return {
      allowed: false,
      nextLevel: next.level,
      requiredCharLevel: next.minCharacterLevel,
      nextTitle: next.title,
      reason: `Requer personagem Nível ${next.minCharacterLevel}+ para alcançar Especialidade Nível ${next.level} (${next.title}).`,
    }
  }
  return {
    allowed: true,
    nextLevel: next.level,
    requiredCharLevel: next.minCharacterLevel,
    nextTitle: next.title,
  }
}

export type CraftActionKind =
  | 'simple_task'
  | 'repair_minor'
  | 'brew_basic'
  | 'brew_medicinal'
  | 'craft_full_gear'
  | 'repair_full'
  | 'brew_poison'
  | 'evolve'

export type FieldCraftRecipe = {
  key: string
  name: string
  description: string
  actionKind: CraftActionKind
  requiredLevel: 0 | 1 | 2 | 3 | 4 | 5
  rarity: 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido'
  outputCategory: 'weapon' | 'armor' | 'elixir' | 'ritual' | 'material' | 'trinket' | 'other'
  isPoison?: boolean
  requiresSecretRecipe?: boolean
  families: string[]
  materialLabel: string
  materialKeywords: string[]
  attributeKey: OfficialAttributeKey
  difficulty: number
  repairAmount?: number
}

export const FIELD_CRAFT_RECIPES: readonly FieldCraftRecipe[] = [
  {
    key: 'reparo_simples_comum',
    name: 'Pequeno Reparo (+1 durabilidade em Comum)',
    description: 'Ajuste emergencial de lâmina, couro ou tecido em equipamento Comum (+1 durabilidade).',
    actionKind: 'repair_minor',
    requiredLevel: 0,
    rarity: 'comum',
    outputCategory: 'other',
    families: ['Metalurgia e Armamento', 'Construção e Artesanato', 'Têxtil e Couro', 'Militar e Segurança'],
    materialLabel: 'Equipamento Comum danificado (sem gasto extra)',
    materialKeywords: [],
    attributeKey: 'destreza',
    difficulty: 2,
    repairAmount: 1,
  },
  {
    key: 'cha_planta_comum',
    name: 'Chá / Cataplasma de Planta Comum',
    description: 'Infusão simples com Planta Comum que restaura +2 HP fora de combate.',
    actionKind: 'brew_basic',
    requiredLevel: 0,
    rarity: 'comum',
    outputCategory: 'elixir',
    families: ['Saúde e Herbalismo', 'Alimentação', 'Alquimia e Botânica', 'Campo, Caça e Extração'],
    materialLabel: '1 Planta Comum ou Erva',
    materialKeywords: ['planta comum', 'erva', 'camomila', 'hortela', 'planta'],
    attributeKey: 'inteligencia',
    difficulty: 2,
  },
  {
    key: 'municao_simples',
    name: 'Munição Simples / Afiar Lâmina',
    description: 'Produz um conjunto de flechas simples ou afiação rápida de campo.',
    actionKind: 'simple_task',
    requiredLevel: 0,
    rarity: 'comum',
    outputCategory: 'weapon',
    families: ['Metalurgia e Armamento', 'Construção e Artesanato', 'Campo, Caça e Extração', 'Militar e Segurança'],
    materialLabel: '1 Madeira, Ferro ou Pena',
    materialKeywords: ['madeira', 'ferro', 'pedra', 'pena', 'couro', 'material'],
    attributeKey: 'destreza',
    difficulty: 2,
  },
  {
    key: 'remedio_planta_medicinal',
    name: 'Remédio de Planta Medicinal',
    description: 'Unguento restaurador preparado com Planta Medicinal (+5 HP).',
    actionKind: 'brew_medicinal',
    requiredLevel: 1,
    rarity: 'comum',
    outputCategory: 'elixir',
    families: ['Saúde e Herbalismo', 'Alquimia e Botânica'],
    materialLabel: '1 Planta Medicinal',
    materialKeywords: ['planta medicinal', 'medicinal', 'raiz', 'erva'],
    attributeKey: 'inteligencia',
    difficulty: 6,
  },
  {
    key: 'forja_arma_comum',
    name: 'Fabricar Arma ou Armadura Completa (Comum)',
    description: 'Forja ou confecção integral de equipamento Comum.',
    actionKind: 'craft_full_gear',
    requiredLevel: 1,
    rarity: 'comum',
    outputCategory: 'weapon',
    families: ['Metalurgia e Armamento', 'Têxtil e Couro', 'Construção e Artesanato'],
    materialLabel: '1 Lingote de Ferro, Aço ou Couro',
    materialKeywords: ['ferro', 'aco', 'lingote', 'couro', 'madeira', 'metal'],
    attributeKey: 'forca',
    difficulty: 6,
  },
  {
    key: 'reparo_completo_comum',
    name: 'Reparo Completo de Equipamento (Comum)',
    description: 'Restaura integralmente a durabilidade de um equipamento Comum.',
    actionKind: 'repair_full',
    requiredLevel: 1,
    rarity: 'comum',
    outputCategory: 'other',
    families: ['Metalurgia e Armamento', 'Têxtil e Couro', 'Construção e Artesanato'],
    materialLabel: 'Equipamento Comum danificado',
    materialKeywords: [],
    attributeKey: 'destreza',
    difficulty: 6,
  },
  {
    key: 'veneno_intermediario',
    name: 'Veneno / Poção Intermediária',
    description: 'Preparo alquímico de veneno de lâmina ou elixir Incomum.',
    actionKind: 'brew_poison',
    requiredLevel: 2,
    rarity: 'incomum',
    outputCategory: 'elixir',
    isPoison: true,
    families: ['Alquimia e Botânica', 'Saúde e Herbalismo'],
    materialLabel: '1 Reagente, Beladona ou Planta Venenosa',
    materialKeywords: ['veneno', 'beladona', 'reagente', 'venenosa', 'erva', 'planta'],
    attributeKey: 'inteligencia',
    difficulty: 8,
  },
  {
    key: 'evoluir_incomum',
    name: 'Evoluir Equipamento para Incomum',
    description: 'Aprimora um equipamento Comum para a raridade Incomum.',
    actionKind: 'evolve',
    requiredLevel: 2,
    rarity: 'incomum',
    outputCategory: 'weapon',
    families: ['Metalurgia e Armamento', 'Têxtil e Couro', 'Construção e Artesanato', 'Magia, Rituais e Runas'],
    materialLabel: '1 Material de Reforço + Equipamento Comum',
    materialKeywords: ['aco', 'prata', 'couro', 'runa', 'ferro', 'material'],
    attributeKey: 'inteligencia',
    difficulty: 8,
  },
  {
    key: 'extrato_venenoso_raro',
    name: 'Extrato de Planta Venenosa / Alucinógena (Raro)',
    description: 'Manipulação segura de toxinas raras e alucinógenos potentes.',
    actionKind: 'brew_poison',
    requiredLevel: 3,
    rarity: 'raro',
    outputCategory: 'elixir',
    isPoison: true,
    families: ['Alquimia e Botânica', 'Saúde e Herbalismo'],
    materialLabel: '1 Planta Venenosa ou Alucinógena',
    materialKeywords: ['venenosa', 'alucinogena', 'beladona', 'cogumelo', 'toxina'],
    attributeKey: 'inteligencia',
    difficulty: 10,
  },
  {
    key: 'evoluir_raro',
    name: 'Forjar ou Evoluir Equipamento Raro',
    description: 'Criação ou evolução superior para equipamentos de raridade Raro.',
    actionKind: 'evolve',
    requiredLevel: 3,
    rarity: 'raro',
    outputCategory: 'weapon',
    families: ['Metalurgia e Armamento', 'Têxtil e Couro', 'Magia, Rituais e Runas'],
    materialLabel: '1 Liga Rara, Prata Pura ou Cristal',
    materialKeywords: ['prata', 'cristal', 'runa', 'aco', 'raro', 'material'],
    attributeKey: 'inteligencia',
    difficulty: 10,
  },
  {
    key: 'selo_ritualistico',
    name: 'Selo ou Elixir Ritualístico (Planta Mística)',
    description: 'Infusão ritualística de alta maestria com Planta Mística ou Runas antigas.',
    actionKind: 'craft_full_gear',
    requiredLevel: 4,
    rarity: 'ancestral',
    outputCategory: 'ritual',
    families: ['Magia, Rituais e Runas', 'Alquimia e Botânica', 'Religião e Clero'],
    materialLabel: '1 Planta Mística, Cristal ou Runa Antiga',
    materialKeywords: ['mistica', 'cristal', 'runa', 'reliquia', 'essencia'],
    attributeKey: 'inteligencia',
    difficulty: 12,
  },
  {
    key: 'obra_prima_epica',
    name: 'Forja de Obra-Prima Épica',
    description: 'Criação lendária exclusiva de Grão-Mestres.',
    actionKind: 'craft_full_gear',
    requiredLevel: 5,
    rarity: 'proibido',
    outputCategory: 'weapon',
    families: ['Metalurgia e Armamento', 'Magia, Rituais e Runas', 'Construção e Artesanato'],
    materialLabel: '1 Material Lendário / Relíquia',
    materialKeywords: ['mitril', 'obsidiana', 'essencia', 'coracao', 'reliquia'],
    attributeKey: 'forca',
    difficulty: 14,
  },
] as const

export function evaluateCraftActionPermission(params: {
  specialtyLevel?: number | null
  actionKind: CraftActionKind
  targetRarity?: string | null
  isPoison?: boolean
  requiresSecretRecipe?: boolean
  recipeKey?: string | null
  unlockedRecipes?: string[] | null
  familyLabel?: string | null
}): {
  allowed: boolean
  requiredLevel: number
  requiredTitle: string
  reason?: string
} {
  const tier = getSpecialtyMasteryTier(params.specialtyLevel)
  const rarityRank = rarityRankFromLabel(params.targetRarity)
  const famText = params.familyLabel ? ` de ${params.familyLabel}` : ''

  let requiredLevel = 0
  if (params.actionKind === 'craft_full_gear' || params.actionKind === 'repair_full' || params.actionKind === 'brew_medicinal') {
    requiredLevel = Math.max(requiredLevel, 1)
  }
  if (params.isPoison || params.actionKind === 'brew_poison') {
    requiredLevel = Math.max(requiredLevel, 2)
  }
  if (params.actionKind === 'evolve') {
    requiredLevel = Math.max(requiredLevel, 2)
  }
  if (rarityRank === 1) requiredLevel = Math.max(requiredLevel, 2)
  if (rarityRank === 2) requiredLevel = Math.max(requiredLevel, 3)
  if (rarityRank === 3) requiredLevel = Math.max(requiredLevel, 4)
  if (rarityRank >= 4) requiredLevel = Math.max(requiredLevel, 5)

  const requiredTier = getSpecialtyMasteryTier(requiredLevel)
  if (tier.level < requiredLevel) {
    return {
      allowed: false,
      requiredLevel,
      requiredTitle: requiredTier.title,
      reason: `Requer Especialidade Nível ${requiredLevel} (${requiredTier.title}) — aprenda com um Mentor${famText}.`,
    }
  }
  if (
    params.requiresSecretRecipe &&
    params.recipeKey &&
    !(params.unlockedRecipes ?? []).includes(params.recipeKey)
  ) {
    return {
      allowed: false,
      requiredLevel,
      requiredTitle: requiredTier.title,
      reason: `Receita secreta bloqueada — desbloqueie treinando com um Mentor${famText}.`,
    }
  }
  return {
    allowed: true,
    requiredLevel,
    requiredTitle: requiredTier.title,
  }
}

/**
 * Escala a Renda de Ofício entre atos de forma estritamente inteira conforme o Nível da Especialidade (0..5):
 * Nv.0 = 100%, Nv.1 = 120%, Nv.2 = 140%, Nv.3 = 160%, Nv.4 = 180%, Nv.5 = 200%.
 */
export function scaleCraftIncomeBySpecialtyLevel(baseAmount: number, specialtyLevel?: number | null): number {
  const base = Math.max(0, Math.floor(baseAmount))
  const lvl = getSpecialtyMasteryTier(specialtyLevel).level
  return Math.floor((base * (100 + lvl * 20)) / 100)
}

export function isVampireSpecies(species?: string | null): boolean {
  const f = foldLookup(species)
  return f.includes('vampir') || f.includes('cainit') || f.includes('morto-vivo')
}

/** Avalia estado de Fome Vampírica / Compulsão com limiar estritamente inteiro. */
export function evaluateVampireHunger(params: {
  species?: string | null
  blood?: { current: number; max: number } | null
}): { isVampire: boolean; hungry: boolean; critical: boolean; threshold: number; current: number; max: number } {
  const isVampire = isVampireSpecies(params.species)
  const max = Math.max(1, Math.floor(params.blood?.max ?? 10))
  const current = Math.max(0, Math.floor(params.blood?.current ?? max))
  const threshold = Math.max(2, Math.floor(max / 3))
  return {
    isVampire,
    hungry: isVampire && current <= threshold,
    critical: isVampire && current <= 1,
    threshold,
    current,
    max,
  }
}

export function isBloodReserveItem(item: { name?: string | null; description?: string | null; category?: string | null }): boolean {
  const blob = foldLookup(`${item.name ?? ''} ${item.description ?? ''}`)
  return (
    blob.includes('sangue') ||
    blob.includes('vitae') ||
    blob.includes('hemoglob') ||
    blob.includes('frasco carmesim')
  )
}

export type SpeciesPowerPreset = {
  id: string
  speciesTag: string
  name: string
  resource: 'blood' | 'glamour' | 'mana' | 'will'
  resourceLabel: string
  cost: number
  summary: string
}

export const SPECIES_POWER_PRESETS: readonly SpeciesPowerPreset[] = [
  {
    id: 'vamp_despertar_sangue',
    speciesTag: 'vampiro',
    name: 'Despertar do Sangue (Disciplina)',
    resource: 'blood',
    resourceLabel: 'Sangue',
    cost: 1,
    summary: 'Ativa uma disciplina de clã ou reforça atributos físicos até o fim da cena.',
  },
  {
    id: 'vamp_regeneracao',
    speciesTag: 'vampiro',
    name: 'Cura pela Vitae',
    resource: 'blood',
    resourceLabel: 'Sangue',
    cost: 2,
    summary: 'Converte vitae em regeneração física imediata (+3 HP inteiros).',
  },
  {
    id: 'feerico_encanto',
    speciesTag: 'feerico',
    name: 'Tecer Encanto (Glamour)',
    resource: 'glamour',
    resourceLabel: 'Glamour',
    cost: 2,
    summary: 'Manifesta ilusão, glamour feérico ou passo entre véus.',
  },
  {
    id: 'licantropo_furia',
    speciesTag: 'licantropo',
    name: 'Impulso da Fúria (Metamorfose)',
    resource: 'will',
    resourceLabel: 'Força de Vontade',
    cost: 1,
    summary: 'Canaliza forma bestial ou regeneração licantrópica em combate.',
  },
  {
    id: 'arcano_canalizar',
    speciesTag: 'mago',
    name: 'Canalizar Éter (Mana)',
    resource: 'mana',
    resourceLabel: 'Mana',
    cost: 2,
    summary: 'Concentra energia arcana para fortalecer o próximo efeito ou defesa.',
  },
  {
    id: 'mortal_determinacao',
    speciesTag: 'mortal',
    name: 'Determinação Inabalável',
    resource: 'will',
    resourceLabel: 'Força de Vontade',
    cost: 1,
    summary: 'Supera medo ou dor e garante foco imediato na ação atual.',
  },
] as const

export function getSpeciesPowersForCharacter(species?: string | null, clan?: string | null): SpeciesPowerPreset[] {
  const s = foldLookup(`${species ?? ''} ${clan ?? ''}`)
  if (isVampireSpecies(s)) {
    return SPECIES_POWER_PRESETS.filter((p) => p.speciesTag === 'vampiro' || p.speciesTag === 'mortal')
  }
  if (s.includes('feeric') || s.includes('fada') || s.includes('changeling') || s.includes('elf')) {
    return SPECIES_POWER_PRESETS.filter((p) => p.speciesTag === 'feerico' || p.speciesTag === 'mortal')
  }
  if (s.includes('licantrop') || s.includes('lobisom') || s.includes('fera') || s.includes('garou')) {
    return SPECIES_POWER_PRESETS.filter((p) => p.speciesTag === 'licantropo' || p.speciesTag === 'mortal')
  }
  if (s.includes('mago') || s.includes('arcan') || s.includes('brux')) {
    return SPECIES_POWER_PRESETS.filter((p) => p.speciesTag === 'mago' || p.speciesTag === 'mortal')
  }
  return SPECIES_POWER_PRESETS.filter((p) => p.speciesTag === 'mortal' || p.speciesTag === 'mago')
}

export type AnalyzedRitual = {
  id: string
  name: string
  school: string
  description: string
  requiresComponents: boolean
  consumesComponent: boolean
  componentHints: string[]
  resourceType: 'mana' | 'glamour' | 'blood' | 'will'
  resourceLabel: string
  resourceCost: number
  attributeKey: OfficialAttributeKey
}

/** Analisa uma entrada da aba Magia para checagem automática de componentes e custos inteiros. */
export function analyzeSpellRitual(entry: {
  id?: string
  itemKey?: string
  name: string
  description?: string | null
  groupName?: string | null
  metadata?: Record<string, unknown> | null
}): AnalyzedRitual {
  const desc = entry.description ?? ''
  const metaText = Object.values(entry.metadata ?? {})
    .filter((v) => typeof v === 'string')
    .join(' ')
  const combined = foldLookup(`${entry.name} ${entry.groupName ?? ''} ${desc} ${metaText}`)

  const requiresComponents =
    /(componente|recitac|ritual|ingrediente|vela|sal|incenso|giz|erva|reagente|sacrific|catalisador|sangue ritual)/.test(
      combined,
    ) || foldLookup(entry.groupName).includes('ritual')

  const consumesComponent =
    requiresComponents &&
    !/(foco permanente|nao consome|reutilizavel)/.test(combined)

  const hintCandidates = [
    'componente ritual',
    'vela',
    'sal',
    'incenso',
    'giz',
    'erva',
    'sangue',
    'cristal',
    'runa',
    'reagente',
    'cinza',
    'prata',
  ]
  const componentHints = hintCandidates.filter((kw) => combined.includes(kw))
  if (requiresComponents && componentHints.length === 0) {
    componentHints.push('componente ritual')
  }

  let resourceType: 'mana' | 'glamour' | 'blood' | 'will' = 'mana'
  let resourceLabel = 'Mana'
  if (/(glamour|feeric|sonho)/.test(combined)) {
    resourceType = 'glamour'
    resourceLabel = 'Glamour'
  } else if (/(vitae|hemomanc|taumaturg|sangue)/.test(combined) && !/(componente)/.test(foldLookup(entry.name))) {
    resourceType = 'blood'
    resourceLabel = 'Sangue'
  } else if (/(fe ritual|milagre|oracao|bencao|clerigo|sagrado|exorc)/.test(combined)) {
    resourceType = 'will'
    resourceLabel = 'Fé Ritual / Vontade'
  }

  const parsedCost =
    parseIntegerFromText(entry.metadata?.cost) ??
    parseIntegerFromText(entry.metadata?.manaCost) ??
    parseIntegerFromText(desc.match(/custo[:\s]*(\d+)/i)?.[1]) ??
    (requiresComponents ? 2 : 1)
  const resourceCost = Math.max(1, Math.min(20, Math.floor(parsedCost)))

  const attributeKey: OfficialAttributeKey =
    resourceType === 'will' || /(natureza|druida|xama|fe)/.test(combined) ? 'raciocinio' : 'inteligencia'

  return {
    id: entry.itemKey || entry.id || foldLookup(entry.name),
    name: entry.name,
    school: entry.groupName || 'Magia / Rito',
    description: desc,
    requiresComponents,
    consumesComponent,
    componentHints,
    resourceType,
    resourceLabel,
    resourceCost,
    attributeKey,
  }
}

export function checkRitualComponentsInInventory<
  T extends { id: string; name: string; description?: string; category?: string; quantity?: number; charges?: number },
>(inventory: T[] | null | undefined, ritual: AnalyzedRitual): {
  ok: boolean
  matchedItem: T | null
  missingLabel: string | null
} {
  if (!ritual.requiresComponents) {
    return { ok: true, matchedItem: null, missingLabel: null }
  }
  const items = inventory ?? []
  const match = items.find((item) => {
    const qty = item.quantity ?? item.charges ?? 1
    if (qty <= 0) return false
    if (item.category === 'ritual') return true
    const blob = foldLookup(`${item.name} ${item.description ?? ''}`)
    if (blob.includes('componente') || blob.includes('ritual') || blob.includes('reagente')) return true
    return ritual.componentHints.some((kw) => kw.length >= 3 && blob.includes(kw))
  })
  if (match) {
    return { ok: true, matchedItem: match, missingLabel: null }
  }
  return {
    ok: false,
    matchedItem: null,
    missingLabel: `Requer Componentes rituais no inventário (${ritual.componentHints.slice(0, 3).join(', ') || 'Componente ritual'}).`,
  }
}

export function findLongRestSuppliesInInventory<
  T extends { id: string; name: string; description?: string; category?: string; quantity?: number; charges?: number },
>(inventory: T[] | null | undefined): {
  ration: T | null
  water: T | null
  fuel: T | null
  missing: string[]
} {
  const items = (inventory ?? []).filter((item) => (item.quantity ?? item.charges ?? 1) > 0)
  const findBy = (re: RegExp) =>
    items.find((item) => re.test(foldLookup(`${item.name} ${item.description ?? ''}`))) ?? null
  const ration = findBy(/(racao|racoes|comida|alimento|pao|carne|provis|mantimento)/)
  const water = findBy(/(agua|cantil|odre|garrafa de agua|suco|vinho|hidrata)/)
  const fuel = findBy(/(combustivel|lenha|madeira|tocha|oleo|carvao|fogueira|lamparina)/)
  const missing: string[] = []
  if (!ration) missing.push('Rações')
  if (!water) missing.push('Água')
  if (!fuel) missing.push('Combustível')
  return { ration, water, fuel, missing }
}

export function computeShortRestRecovery(params: {
  hpCurrent: number
  hpMax: number
  manaCurrent?: number
  manaMax?: number
  percent?: number
}): { hpGain: number; hpNext: number; manaGain: number; manaNext: number } {
  const pct = Math.max(5, Math.min(100, Math.floor(params.percent ?? 25)))
  const hpMax = Math.max(1, Math.floor(params.hpMax))
  const hpCur = Math.max(0, Math.floor(params.hpCurrent))
  const hpRawGain = Math.max(1, Math.floor((hpMax * pct) / 100))
  const hpNext = Math.min(hpMax, hpCur + hpRawGain)
  const hpGain = hpNext - hpCur

  const manaMax = Math.max(0, Math.floor(params.manaMax ?? 0))
  const manaCur = Math.max(0, Math.floor(params.manaCurrent ?? 0))
  const manaRawGain = manaMax > 0 ? Math.max(1, Math.floor((manaMax * pct) / 100)) : 0
  const manaNext = manaMax > 0 ? Math.min(manaMax, manaCur + manaRawGain) : 0
  const manaGain = manaNext - manaCur

  return { hpGain, hpNext, manaGain, manaNext }
}

/* -------------------------------------------------------------------------- */
/* FUNCIONALIDADES AVANÇADAS — ETAPA 3 (Mentores de Ofício, Névoa de          */
/* Informação / Diário do Grupo e Tesouro do Grupo)                           */
/* -------------------------------------------------------------------------- */

export type NamedCraftMentor = {
  id: string
  name: string
  specialtyHint: string
  family: OfficialCraftFamily
  suggestedSecrets: string[]
}

export const NAMED_CRAFT_MENTORS: readonly NamedCraftMentor[] = [
  {
    id: 'mentor-borin',
    name: 'Mestre Borin',
    specialtyHint: 'Ferreiro / Metalurgia',
    family: 'Metalurgia e Armamento',
    suggestedSecrets: ['Têmpera de Aço Negro', 'Forja de Lâmina Equilibrada'],
  },
  {
    id: 'mentor-helena',
    name: 'Arquivista Helena',
    specialtyHint: 'Escriba / Erudita',
    family: 'Erudição e Escrita',
    suggestedSecrets: ['Decifração de Códices Proibidos', 'Tinta Simpática Arcana'],
  },
  {
    id: 'mentor-beatrix',
    name: 'Irmã Beatrix',
    specialtyHint: 'Curandeira / Clero',
    family: 'Religião e Ritos',
    suggestedSecrets: ['Unguento Consagrado', 'Selo de Proteção contra Pragas'],
  },
  {
    id: 'mentor-ronan',
    name: 'Caçador Ronan',
    specialtyHint: 'Rastreador / Caça',
    family: 'Campo, Caça e Extração',
    suggestedSecrets: ['Armadilha de Prata', 'Extração de Glândulas de Monstro'],
  },
  {
    id: 'mentor-soraya',
    name: 'Astróloga Soraya',
    specialtyHint: 'Astróloga / Ocultismo',
    family: 'Sobrenatural e Oculto',
    suggestedSecrets: ['Mapa Estelar de Presságios', 'Alinhamento de Lua Nova'],
  },
  {
    id: 'mentor-corvus',
    name: 'Mestre Alquimista Corvus',
    specialtyHint: 'Alquimista / Venenos',
    family: 'Saúde e Herbalismo',
    suggestedSecrets: ['Destilação de Beladona Pura', 'Elixir da Fênix Cinzenta'],
  },
  {
    id: 'mentor-morrigan',
    name: 'Bruxa Morrigan do Brejo',
    specialtyHint: 'Herbalista / Plantas Místicas',
    family: 'Saúde e Herbalismo',
    suggestedSecrets: ['Infusão de Raiz Sombria', 'Antídoto Universal do Pântano'],
  },
  {
    id: 'mentor-thalion',
    name: 'Arquidruida Thalion',
    specialtyHint: 'Botânica / Ritos Naturais',
    family: 'Saúde e Herbalismo',
    suggestedSecrets: ['Seiva de Carvalho Ancestral', 'Essência da Névoa Verde'],
  },
  {
    id: 'mentor-orin',
    name: 'Runista Orin',
    specialtyHint: 'Runista / Gravação',
    family: 'Sobrenatural e Oculto',
    suggestedSecrets: ['Runa de Guarda Férrea', 'Glifo de Chama Eterna'],
  },
  {
    id: 'mentor-ulfrik',
    name: 'Xamã Ulfrik',
    specialtyHint: 'Xamã / Totens e Ritos',
    family: 'Sobrenatural e Oculto',
    suggestedSecrets: ['Totem de Sangue Gelado', 'Incenso dos Espíritos'],
  },
  {
    id: 'mentor-durin',
    name: 'Mestre Ferreiro Durin',
    specialtyHint: 'Armeiro / Obras-Primas',
    family: 'Metalurgia e Armamento',
    suggestedSecrets: ['Liga de Prata Lunar', 'Armadura de Placas Reforçadas'],
  },
] as const

export function isMentorNpcEntity(entity: {
  name?: string | null
  description?: string | null
  isCraftMentor?: boolean | null
}): boolean {
  if (entity.isCraftMentor) return true
  const foldedName = foldLookup(entity.name)
  if (NAMED_CRAFT_MENTORS.some((m) => foldLookup(m.name) === foldedName)) return true
  const desc = foldLookup(entity.description)
  return /\bmentor\b|\bmestre ferreiro\b|\bmestre alquimista\b|\barquidruida\b/.test(desc)
}

export type FogOfWarFieldKey =
  | 'secretNote'
  | 'hiddenAffiliation'
  | 'narratorNotes'
  | 'signs'
  | 'weaknesses'
  | 'resistances'
  | 'phase2'

export const FOG_OF_WAR_NPC_FIELDS: readonly { key: FogOfWarFieldKey; label: string }[] = [
  { key: 'secretNote', label: 'Segredo' },
  { key: 'hiddenAffiliation', label: 'Filiação oculta' },
  { key: 'narratorNotes', label: 'Notas do narrador' },
] as const

export const FOG_OF_WAR_MONSTER_FIELDS: readonly { key: FogOfWarFieldKey; label: string }[] = [
  { key: 'signs', label: 'Sinais' },
  { key: 'weaknesses', label: 'Fraquezas' },
  { key: 'resistances', label: 'Resistências' },
  { key: 'phase2', label: 'Habilidades de Fase 2' },
] as const

export type TreasuryCurrencyKey = 'gold' | 'silver' | 'copper' | 'bloodCoins' | 'sealedContracts'

export const TREASURY_CURRENCY_LABELS: Record<TreasuryCurrencyKey, string> = {
  gold: 'Ouro',
  silver: 'Prata',
  copper: 'Bronze',
  bloodCoins: 'Moeda de Sangue',
  sealedContracts: 'Contrato Selado',
}

/* ============================================================================
 * MIGRADOR AUTOMÁTICO DE FICHAS ANTIGAS (VALDOMBRA 1242 — schemaVersion = 2)
 * ============================================================================ */

export const CURRENT_CHARACTER_SCHEMA_VERSION = 2

export type WeaponGripType = 'light' | 'one_hand' | 'versatile' | 'two_hands' | 'ranged'
export type ActiveGripMode = 'one_hand' | 'two_hands'

export const WEAPON_TYPE_OPTIONS = [
  'Espada',
  'Espada Longa',
  'Espada Curta',
  'Montante',
  'Sabre / Florete',
  'Adaga / Punhal',
  'Machado',
  'Machado de Guerra',
  'Maça / Martelo',
  'Lança / Alabarda',
  'Arco',
  'Besta',
  'Funda / Arremesso',
  'Cajado / Bastão',
  'Foice / Mangual',
  'Arma Improvisada / Desarmado',
] as const

export type WeaponTypeOption = (typeof WEAPON_TYPE_OPTIONS)[number]

/** Durabilidade máxima estritamente inteira por raridade (Comum 10, Incomum 15, Raro/Ritualístico 20, Épico/Ancestral/Proibido 30). */
export function durabilityMaxForRarity(rarity?: string | null): number {
  const norm = foldLookup(rarity || 'comum')
  if (norm === 'epico' || norm === 'ancestral' || norm === 'proibido' || norm === 'lendario') return 30
  if (norm === 'raro' || norm === 'ritualistico') return 20
  if (norm === 'incomum') return 15
  return 10
}

export function isShieldLikeItem(item: { name?: string | null; description?: string | null; category?: string | null }): boolean {
  const text = `${item.name ?? ''} ${item.description ?? ''}`
  return /\b(escudo|broquel|pav[eê]s|rodela|targe|escudete)\b/i.test(text)
}

export type InferredWeaponMetadata = {
  weaponType: string
  gripType: WeaponGripType
  activeGrip: ActiveGripMode
  damageDieOneHand: string | null
  damageDieTwoHands: string | null
  attackAttribute: OfficialAttributeKey
  damageTags: string[]
  linkedSkillKey: string
}

export function inferWeaponMetadata(
  name: string,
  catalogMeta?: Record<string, unknown> | null,
): InferredWeaponMetadata {
  const folded = foldLookup(name)
  const meta = catalogMeta ?? {}
  const strMeta = (keys: string[]): string | null => {
    for (const k of keys) {
      const v = meta[k]
      if (typeof v === 'string' && v.trim()) return v.trim()
    }
    return null
  }

  let weaponType = strMeta(['weaponType', 'tipo_arma', 'subtipo', 'categoria']) ?? 'Espada'
  let gripType: WeaponGripType = 'one_hand'
  let damageDieOneHand: string | null = '1d6'
  let damageDieTwoHands: string | null = null
  let attackAttribute: OfficialAttributeKey = 'forca'
  let damageTags: string[] = ['cortante']
  let linkedSkillKey = 'armas_brancas'

  if (/\b(montante|claymore|zweihander|espada grande|espada de duas maos)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Montante'
    gripType = 'two_hands'
    damageDieOneHand = null
    damageDieTwoHands = '2d6'
    attackAttribute = 'forca'
    damageTags = ['cortante', 'pesada']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(alabarda|glaive|pique|partazana|lanca longa)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Lança / Alabarda'
    gripType = 'two_hands'
    damageDieOneHand = null
    damageDieTwoHands = '1d10'
    attackAttribute = 'forca'
    damageTags = ['perfurante', 'alcance']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(machado grande|machado de guerra|machado de duas maos|machado pesado)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Machado de Guerra'
    gripType = 'two_hands'
    damageDieOneHand = null
    damageDieTwoHands = '1d12'
    attackAttribute = 'forca'
    damageTags = ['cortante', 'pesada']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(besta|balestra|arbaleste)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Besta'
    gripType = 'ranged'
    damageDieOneHand = null
    damageDieTwoHands = '1d10'
    attackAttribute = 'destreza'
    damageTags = ['perfurante', 'distancia']
    linkedSkillKey = 'arquearia'
  } else if (/\b(arco)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Arco'
    gripType = 'ranged'
    damageDieOneHand = null
    damageDieTwoHands = '1d8'
    attackAttribute = 'destreza'
    damageTags = ['perfurante', 'distancia']
    linkedSkillKey = 'arquearia'
  } else if (/\b(funda|azagaia|dardo|faca de arremesso|machadinha de arremesso)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Funda / Arremesso'
    gripType = 'light'
    damageDieOneHand = '1d4'
    damageDieTwoHands = null
    attackAttribute = 'destreza'
    damageTags = ['arremesso']
    linkedSkillKey = 'arquearia'
  } else if (/\b(adaga|punhal|estilete|faca|kriss|misericordia)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Adaga / Punhal'
    gripType = 'light'
    damageDieOneHand = '1d4'
    damageDieTwoHands = null
    attackAttribute = 'destreza'
    damageTags = ['perfurante', 'leve']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(florete|rapieira|sabre|estoque|cimitarra)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Sabre / Florete'
    gripType = 'one_hand'
    damageDieOneHand = '1d8'
    damageDieTwoHands = null
    attackAttribute = 'destreza'
    damageTags = ['perfurante', 'acuidade']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(espada longa|bastarda)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Espada Longa'
    gripType = 'versatile'
    damageDieOneHand = '1d8'
    damageDieTwoHands = '1d10'
    attackAttribute = 'forca'
    damageTags = ['cortante', 'versatil']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(espada curta|gladio)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Espada Curta'
    gripType = 'light'
    damageDieOneHand = '1d6'
    damageDieTwoHands = null
    attackAttribute = 'destreza'
    damageTags = ['perfurante', 'leve']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(espada|lamina)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Espada'
    gripType = 'versatile'
    damageDieOneHand = '1d8'
    damageDieTwoHands = '1d10'
    attackAttribute = 'forca'
    damageTags = ['cortante', 'versatil']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(machado|machadinha)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Machado'
    gripType = 'versatile'
    damageDieOneHand = '1d8'
    damageDieTwoHands = '1d10'
    attackAttribute = 'forca'
    damageTags = ['cortante']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(maca|martelo|clava|porrete|mangual|estrela da manha)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Maça / Martelo'
    gripType = /\b(guerra|pesado|duas maos)\b/.test(folded) ? 'two_hands' : 'one_hand'
    damageDieOneHand = gripType === 'two_hands' ? null : '1d8'
    damageDieTwoHands = gripType === 'two_hands' ? '1d12' : null
    attackAttribute = 'forca'
    damageTags = ['contundente']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(lanca|tridente|chu[cç]o)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Lança / Alabarda'
    gripType = 'versatile'
    damageDieOneHand = '1d6'
    damageDieTwoHands = '1d8'
    attackAttribute = 'forca'
    damageTags = ['perfurante', 'versatil']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(cajado|bastao|bordao)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Cajado / Bastão'
    gripType = 'versatile'
    damageDieOneHand = '1d6'
    damageDieTwoHands = '1d8'
    attackAttribute = 'forca'
    damageTags = ['contundente', 'versatil']
    linkedSkillKey = 'armas_brancas'
  } else if (/\b(foice)\b/.test(folded)) {
    weaponType = strMeta(['weaponType', 'tipo_arma']) ?? 'Foice / Mangual'
    gripType = 'one_hand'
    damageDieOneHand = '1d6'
    damageDieTwoHands = '1d8'
    attackAttribute = 'forca'
    damageTags = ['cortante']
    linkedSkillKey = 'armas_brancas'
  }

  // Sobrescritas explícitas vindas do catálogo Equipamentos, se presentes
  const metaGrip = foldLookup(strMeta(['gripType', 'empunhadura']))
  if (metaGrip === 'light' || metaGrip === 'leve') gripType = 'light'
  else if (metaGrip === 'one_hand' || metaGrip === '1 mao' || metaGrip === 'uma mao') gripType = 'one_hand'
  else if (metaGrip === 'versatile' || metaGrip === 'versatil') gripType = 'versatile'
  else if (metaGrip === 'two_hands' || metaGrip === '2 maos' || metaGrip === 'duas maos') gripType = 'two_hands'
  else if (metaGrip === 'ranged' || metaGrip === 'distancia') gripType = 'ranged'

  const metaDie1 = normalizeDieNotation(strMeta(['damageDieOneHand', 'dano_1m', 'dano']))
  const metaDie2 = normalizeDieNotation(strMeta(['damageDieTwoHands', 'dano_2m']))
  if (metaDie1) damageDieOneHand = metaDie1
  if (metaDie2) damageDieTwoHands = metaDie2

  const metaAttr = foldLookup(strMeta(['attackAttribute', 'atributo_ataque', 'atributo']))
  if ((OFFICIAL_ATTRIBUTE_KEYS as readonly string[]).includes(metaAttr)) {
    attackAttribute = metaAttr as OfficialAttributeKey
  }

  const metaTags = meta.damageTags ?? meta.tags_dano
  if (Array.isArray(metaTags) && metaTags.length > 0) {
    damageTags = metaTags.map((t) => String(t).trim()).filter(Boolean)
  } else if (typeof metaTags === 'string' && metaTags.trim()) {
    damageTags = metaTags.split(/[,;/|]+/).map((t) => t.trim()).filter(Boolean)
  }

  const metaSkill = strMeta(['linkedSkillKey', 'pericia_vinculada', 'competencia'])
  if (metaSkill) linkedSkillKey = normalizeCraftCompetenceKey(metaSkill) || linkedSkillKey

  const activeGrip: ActiveGripMode =
    gripType === 'two_hands' || gripType === 'ranged' ? 'two_hands' : 'one_hand'

  return {
    weaponType,
    gripType,
    activeGrip,
    damageDieOneHand,
    damageDieTwoHands,
    attackAttribute,
    damageTags,
    linkedSkillKey,
  }
}

const COMBAT_WEAPON_SKILL_REGEX =
  /\b(golpe|ataque|corte|estocada|perfura|impacto|tiro|disparo|flecha|virote|espada|machado|adaga|punhal|lanca|alabarda|arco|besta|maca|martelo|lamina|arma|esgrima|duelo|investida|pancada|furia armada|dano fisico)\b/

export function isCombatWeaponSkill(skill: {
  name?: string | null
  howItWorks?: string | null
  attribute?: string | null
  die?: string | null
  weaponType?: string | null
  isWeaponDamageSkill?: boolean | null
}): boolean {
  if (skill.isWeaponDamageSkill === false) return false
  if (skill.weaponType && skill.weaponType.trim()) return false
  const text = foldLookup(`${skill.name ?? ''} ${skill.howItWorks ?? ''}`)
  if (COMBAT_WEAPON_SKILL_REGEX.test(text)) return true
  const attr = foldLookup(skill.attribute)
  const die = foldLookup(skill.die)
  if (
    (attr === 'forca' || attr === 'destreza') &&
    /\b(1d4|1d6|1d8|1d10|1d12|2d6|2d8|d6|d8|d10|d12)\b/.test(die) &&
    /\b(dano|ferimento|acerto|combate|inimigo|alvo)\b/.test(text)
  ) {
    return true
  }
  return false
}

export type PendingMigrationChoicesLike = {
  needsProfessions?: boolean
  skillsMissingWeaponType?: string[]
  needsSubclass?: boolean
} | null | undefined

export function hasPendingMigrationChoices(pending: PendingMigrationChoicesLike): boolean {
  if (!pending) return false
  return Boolean(
    pending.needsProfessions ||
      pending.needsSubclass ||
      (Array.isArray(pending.skillsMissingWeaponType) && pending.skillsMissingWeaponType.length > 0),
  )
}

/* ============================================================================
 * PROGRESSÃO NÍVEL 0 A 20, LIMITE DE HABILIDADES, TRAÇOS DE ESPÉCIE (6 RAÇAS),
 * COMBATE POR ROUNDS/REAÇÕES E CONDIÇÕES PERSISTENTES (VALDOMBRA 1242)
 * ============================================================================ */

export type SkillOrigin = 'player' | 'item' | 'gm'

/** Fórmula oficial do limitador de habilidades de origem do jogador (2 no Nv.0 até 12 no Nv.20). */
export function getMaxPlayerSkills(level: number): number {
  const safeLevel = Math.max(0, Math.min(20, Math.trunc(level)))
  return 2 + Math.floor(safeLevel / 2)
}

export function isPlayerOriginSkill(skill: { origin?: SkillOrigin | null }): boolean {
  return (skill.origin ?? 'player') === 'player'
}

export function countPlayerSkills(skills?: ReadonlyArray<{ origin?: SkillOrigin | null }> | null): number {
  let total = 0
  for (const sk of skills ?? []) {
    if (isPlayerOriginSkill(sk)) total += 1
  }
  return total
}

export function evaluatePlayerSkillLimit(
  level: number,
  skills?: ReadonlyArray<{ origin?: SkillOrigin | null }> | null,
): {
  used: number
  max: number
  remaining: number
  isLegacyOverCap: boolean
  canAddPlayerSkill: boolean
  label: string
} {
  const max = getMaxPlayerSkills(level)
  const used = countPlayerSkills(skills)
  const isLegacyOverCap = used > max
  const remaining = Math.max(0, max - used)
  return {
    used,
    max,
    remaining,
    isLegacyOverCap,
    canAddPlayerSkill: used < max,
    label: isLegacyOverCap ? `${used} / ${max} (legado)` : `${used} / ${max}`,
  }
}

export type LevelProgressionEntry = {
  readonly level: number
  readonly aptitudePoints: number
  readonly skillSlots: number
  readonly attributePoints: number
  readonly speciesTraitTier: 1 | 2 | 3 | 4 | null
  readonly unlocksPrimarySubclass: boolean
  readonly unlocksSecondarySubclass: boolean
  readonly rewardCount: number
  readonly reward1Label: string
  readonly reward2Label: string | null
}

/**
 * Tabela oficial travada de progressão de Nível 0 ao 20:
 * 1) +1 Ponto de Aptidão estritamente nos níveis ímpares (1, 3, 5, 7, 9, 11, 13, 15, 17, 19).
 * 2) +1 Espaço de Habilidade estritamente nos níveis pares (2, 4, 6, 8, 10, 12, 14, 16, 18, 20).
 * 3) Máximo de 2 recompensas por nível e nunca dois níveis seguidos com 2 recompensas.
 */
export const LEVEL_PROGRESSION_TABLE: readonly LevelProgressionEntry[] = Object.freeze([
  { level: 0, aptitudePoints: 0, skillSlots: 2, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 0, reward1Label: '2 Habilidades iniciais (Base de criação)', reward2Label: 'Ofício Nv. 0 (Iniciante) + Ferramenta inicial' },
  { level: 1, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: 1, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Ponto de Aptidão', reward2Label: 'Traço de Espécie — Grau 1' },
  { level: 2, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Espaço de Habilidade (total 3)', reward2Label: null },
  { level: 3, aptitudePoints: 1, skillSlots: 0, attributePoints: 1, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Ponto de Aptidão', reward2Label: '+1 Ponto de Atributo' },
  { level: 4, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Espaço de Habilidade (total 4)', reward2Label: null },
  { level: 5, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: true, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Ponto de Aptidão', reward2Label: 'Desbloqueio da 1ª Subclasse' },
  { level: 6, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Espaço de Habilidade (total 5)', reward2Label: null },
  { level: 7, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: 2, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Ponto de Aptidão', reward2Label: 'Traço de Espécie — Grau 2' },
  { level: 8, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Espaço de Habilidade (total 6)', reward2Label: null },
  { level: 9, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Ponto de Aptidão', reward2Label: null },
  { level: 10, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: true, rewardCount: 2, reward1Label: '+1 Espaço de Habilidade (total 7)', reward2Label: 'Desbloqueio da 2ª Subclasse' },
  { level: 11, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Ponto de Aptidão', reward2Label: null },
  { level: 12, aptitudePoints: 0, skillSlots: 1, attributePoints: 1, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Espaço de Habilidade (total 8)', reward2Label: '+1 Ponto de Atributo' },
  { level: 13, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Ponto de Aptidão', reward2Label: null },
  { level: 14, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: 3, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Espaço de Habilidade (total 9)', reward2Label: 'Traço de Espécie — Grau 3' },
  { level: 15, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Ponto de Aptidão', reward2Label: null },
  { level: 16, aptitudePoints: 0, skillSlots: 1, attributePoints: 1, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Espaço de Habilidade (total 10)', reward2Label: '+1 Ponto de Atributo' },
  { level: 17, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Ponto de Aptidão', reward2Label: null },
  { level: 18, aptitudePoints: 0, skillSlots: 1, attributePoints: 0, speciesTraitTier: 4, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Espaço de Habilidade (total 11)', reward2Label: 'Traço de Espécie — Grau 4' },
  { level: 19, aptitudePoints: 1, skillSlots: 0, attributePoints: 0, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 1, reward1Label: '+1 Ponto de Aptidão', reward2Label: null },
  { level: 20, aptitudePoints: 0, skillSlots: 1, attributePoints: 1, speciesTraitTier: null, unlocksPrimarySubclass: false, unlocksSecondarySubclass: false, rewardCount: 2, reward1Label: '+1 Espaço de Habilidade (total 12)', reward2Label: '+1 Ponto de Atributo' },
])

export type SpeciesTraitRaceKey = 'humano' | 'vampiro' | 'licantropo' | 'feerico' | 'elfo' | 'anao'

export type SpeciesTraitPassiveBonus = {
  willMax?: number
  bloodMax?: number
  manaMax?: number
  caBaseRoll?: number
  mentorKnowledgeBonus?: number
}

export type SpeciesTraitTierEntry = {
  raceKey: SpeciesTraitRaceKey
  raceLabel: string
  tier: 1 | 2 | 3 | 4
  unlockLevel: 1 | 7 | 14 | 18
  name: string
  summary: string
  passiveBonus?: SpeciesTraitPassiveBonus
}

export const SPECIES_TRAIT_CATALOG: Readonly<Record<SpeciesTraitRaceKey, readonly SpeciesTraitTierEntry[]>> = Object.freeze({
  humano: [
    {
      raceKey: 'humano',
      raceLabel: 'Humano (Urbano, Rural ou Nobre)',
      tier: 1,
      unlockLevel: 1,
      name: 'Determinação Mortal',
      summary: '+1 em 1 Aptidão ligada à variação (Urbano: Lábia/Manha; Rural: Sobrevivência/Ofícios; Nobre: Etiqueta/Liderança) e +1 em Força de Vontade máxima.',
      passiveBonus: { willMax: 1 },
    },
    {
      raceKey: 'humano',
      raceLabel: 'Humano (Urbano, Rural ou Nobre)',
      tier: 2,
      unlockLevel: 7,
      name: 'Sangue Frio',
      summary: '1x por cena, permite rerrolar 1 teste de atributo/aptidão falho mantendo o novo resultado.',
    },
    {
      raceKey: 'humano',
      raceLabel: 'Humano (Urbano, Rural ou Nobre)',
      tier: 3,
      unlockLevel: 14,
      name: 'Adaptação de Veterano',
      summary: 'Reduz em 1 (mínimo 1) o custo de Força de Vontade ou Mana em testes sob pressão e concede +1 ponto extra de Conhecimento de Ofício ao treinar com Mentores.',
      passiveBonus: { mentorKnowledgeBonus: 1 },
    },
    {
      raceKey: 'humano',
      raceLabel: 'Humano (Urbano, Rural ou Nobre)',
      tier: 4,
      unlockLevel: 18,
      name: 'Legado Indomável',
      summary: '1x por sessão, converte uma falha crítica (1 natural) em falha comum ou ignora penalidades de ferimento até o fim do combate atual.',
    },
  ],
  vampiro: [
    {
      raceKey: 'vampiro',
      raceLabel: 'Vampiro (Clã / Linhagem)',
      tier: 1,
      unlockLevel: 1,
      name: 'Despertar do Sangue',
      summary: 'Desbloqueia o 1º poder de Disciplina do Clã/Linhagem e permite gastar 1 Ponto de Sangue para curar 2 HP fora de dano solar/fogo.',
    },
    {
      raceKey: 'vampiro',
      raceLabel: 'Vampiro (Clã / Linhagem)',
      tier: 2,
      unlockLevel: 7,
      name: 'Domínio da Besta',
      summary: '+2 em testes contra Frenesi e Compulsões do Clã; desbloqueia o 2º poder de Disciplina de Clã.',
    },
    {
      raceKey: 'vampiro',
      raceLabel: 'Vampiro (Clã / Linhagem)',
      tier: 3,
      unlockLevel: 14,
      name: 'Sangue Espesso',
      summary: 'Aumenta Pontos de Sangue máximos em +2 e permite gastar 1 Ponto de Sangue para receber +2 em Força, Destreza ou Vigor até o fim da cena.',
      passiveBonus: { bloodMax: 2 },
    },
    {
      raceKey: 'vampiro',
      raceLabel: 'Vampiro (Clã / Linhagem)',
      tier: 4,
      unlockLevel: 18,
      name: 'Presença Anciã',
      summary: 'Desbloqueia o 3º poder de Disciplina de Clã/Linhagem e impõe -2 em testes mentais de inimigos comuns contra sua autoridade/intimidação.',
    },
  ],
  licantropo: [
    {
      raceKey: 'licantropo',
      raceLabel: 'Licantropo (vulnerabilidade a Prata)',
      tier: 1,
      unlockLevel: 1,
      name: 'Instinto Predador',
      summary: 'Visão noturna natural, +2 em Percepção para rastrear cheiros/sons e garras naturais (1d6 + Força, dano cortante).',
    },
    {
      raceKey: 'licantropo',
      raceLabel: 'Licantropo (vulnerabilidade a Prata)',
      tier: 2,
      unlockLevel: 7,
      name: 'Sangue Regenerativo',
      summary: 'Recupera +2 HP automaticamente no início do turno em combate (desativado se sofreu dano de Prata na rodada anterior).',
    },
    {
      raceKey: 'licantropo',
      raceLabel: 'Licantropo (vulnerabilidade a Prata)',
      tier: 3,
      unlockLevel: 14,
      name: 'Forma de Guerra',
      summary: '1x por cena, assume postura bestial completa ganhando +2 em Força, +2 em Vigor e +2 de CA natural por 3 rodadas.',
    },
    {
      raceKey: 'licantropo',
      raceLabel: 'Licantropo (vulnerabilidade a Prata)',
      tier: 4,
      unlockLevel: 18,
      name: 'Alfa da Matilha',
      summary: 'Aliados próximos recebem +1 em Iniciativa e resistência a Medo; regeneração sobe para +4 HP por turno (ainda bloqueada por Prata).',
    },
  ],
  feerico: [
    {
      raceKey: 'feerico',
      raceLabel: 'Feérico (vulnerabilidade a Ferro Frio)',
      tier: 1,
      unlockLevel: 1,
      name: 'Centelha do Outro Lado',
      summary: 'Enxerga através de névoas sobrenaturais/auras ocultas; +2 em testes sociais ou ilusórios gastando 1 Glamour.',
    },
    {
      raceKey: 'feerico',
      raceLabel: 'Feérico (vulnerabilidade a Ferro Frio)',
      tier: 2,
      unlockLevel: 7,
      name: 'Passo do Véu',
      summary: '1x por cena, desloca-se entre sombras/folhagens sem provocar reação inimiga e recebe +1 contra encantamentos mentais.',
    },
    {
      raceKey: 'feerico',
      raceLabel: 'Feérico (vulnerabilidade a Ferro Frio)',
      tier: 3,
      unlockLevel: 14,
      name: 'Palavra Vinculante',
      summary: 'Juramentos firmados livremente geram marca feérica e aumentam Glamour (mana.max) em +3.',
      passiveBonus: { manaMax: 3 },
    },
    {
      raceKey: 'feerico',
      raceLabel: 'Feérico (vulnerabilidade a Ferro Frio)',
      tier: 4,
      unlockLevel: 18,
      name: 'Soberania do Crepúsculo',
      summary: '1x por sessão, distorce a cena criando ilusão de área ou anulando 1 magia/efeito mental (sem efeito contra Ferro Frio).',
    },
  ],
  elfo: [
    {
      raceKey: 'elfo',
      raceLabel: 'Elfo (Silvestre, Sombrio ou Lunar)',
      tier: 1,
      unlockLevel: 1,
      name: 'Sentidos Ancestrais',
      summary: 'Visão na penumbra, +1 em Percepção e +1 na aptidão da variação (Silvestre: Sobrevivência; Sombrio: Furtividade; Lunar: Ocultismo).',
    },
    {
      raceKey: 'elfo',
      raceLabel: 'Elfo (Silvestre, Sombrio ou Lunar)',
      tier: 2,
      unlockLevel: 7,
      name: 'Passo Silencioso',
      summary: 'Move-se em terreno difícil natural sem penalidade e reduz em 1 o custo de Mana em magias naturais, lunares ou de sombra.',
    },
    {
      raceKey: 'elfo',
      raceLabel: 'Elfo (Silvestre, Sombrio ou Lunar)',
      tier: 3,
      unlockLevel: 14,
      name: 'Precisão Secular',
      summary: '+1 permanente em acerto com armas de precisão (Arcos, Adagas, Sabres ou focos arcanos) e imunidade a sono mágico.',
    },
    {
      raceKey: 'elfo',
      raceLabel: 'Elfo (Silvestre, Sombrio ou Lunar)',
      tier: 4,
      unlockLevel: 18,
      name: 'Eco das Eras',
      summary: '1x por sessão, entra em clareza absoluta durante 1 cena: ignora penalidades de distância/escuridão e soma +2 em Iniciativa.',
    },
  ],
  anao: [
    {
      raceKey: 'anao',
      raceLabel: 'Anão (Montanhês, Profundo ou Rúnico)',
      tier: 1,
      unlockLevel: 1,
      name: 'Sangue de Pedra',
      summary: '+2 em resistência contra venenos, toxinas e derrubada/empurrão; visão no escuro subterrâneo.',
    },
    {
      raceKey: 'anao',
      raceLabel: 'Anão (Montanhês, Profundo ou Rúnico)',
      tier: 2,
      unlockLevel: 7,
      name: 'Mãos da Forja',
      summary: '+1 permanente em reparo, mineração e avaliação de metais/pedras; armaduras pesadas não reduzem sua Iniciativa.',
    },
    {
      raceKey: 'anao',
      raceLabel: 'Anão (Montanhês, Profundo ou Rúnico)',
      tier: 3,
      unlockLevel: 14,
      name: 'Muralha Viva',
      summary: '+1 permanente na CA Base e reduz todo dano contundente ou de veneno recebido em 2 (mínimo 1).',
      passiveBonus: { caBaseRoll: 1 },
    },
    {
      raceKey: 'anao',
      raceLabel: 'Anão (Montanhês, Profundo ou Rúnico)',
      tier: 4,
      unlockLevel: 18,
      name: 'Coração de Adamante',
      summary: '1x por sessão, ao cair a 0 HP, permanece de pé com 1 HP e ignora atordoamento até o fim da próxima rodada.',
    },
  ],
})

export function resolveSpeciesTraitRaceKey(species?: string | null): SpeciesTraitRaceKey {
  const s = foldLookup(species)
  if (s.includes('vampir') || s.includes('cainit') || s.includes('dhampir')) return 'vampiro'
  if (s.includes('licantrop') || s.includes('lupin') || s.includes('lobisom') || s.includes('garou')) return 'licantropo'
  if (s.includes('feeric') || s.includes('fada') || s.includes('changeling') || s.includes('sidhe')) return 'feerico'
  if (s.includes('elf')) return 'elfo'
  if (s.includes('anao') || s.includes('anoes') || s.includes('dwar')) return 'anao'
  return 'humano'
}

export function getSpeciesTraitsForCharacter(species?: string | null): readonly SpeciesTraitTierEntry[] {
  return SPECIES_TRAIT_CATALOG[resolveSpeciesTraitRaceKey(species)]
}

/* ============================================================================
 * ETAPA 4 — COMBATE POR ROUNDS EM FASES & ESCALA INTEIRA DE REAÇÕES
 * ============================================================================ */

export type EnemyReactionTier = 'common' | 'elite' | 'mini_boss' | 'boss'
export type ReactionDecisionKind = 'accept' | 'dodge' | 'defend' | 'counter'

export function inferEnemyReactionTier(
  threatLevel?: string | null,
  phasesCount?: number | null,
): EnemyReactionTier {
  const t = foldLookup(threatLevel)
  if (phasesCount === 2 || t === 'cataclismico' || t === 'boss' || t === 'calamidade') return 'boss'
  if (t === 'letal' || t === 'mini_boss' || t === 'miniboss') return 'mini_boss'
  if (t === 'perigoso' || t === 'elite') return 'elite'
  return 'common'
}

/** Limite estritamente inteiro de Reações por round para inimigos, escalonado ao tamanho da mesa. */
export function computeMaxEnemyReactions(
  tier: EnemyReactionTier,
  playersAtTable: number,
  phase2ExtraReactions = 0,
): number {
  const players = Math.max(1, Math.trunc(playersAtTable))
  const bonus = Math.max(0, Math.trunc(phase2ExtraReactions))
  if (tier === 'common') return 1
  if (tier === 'elite') return 2
  if (tier === 'mini_boss') return Math.max(2, Math.floor(players / 2))
  return Math.max(3, Math.ceil(players / 2)) + bonus
}

/** Redução de dano por bloqueio/defesa (estritamente inteiro, nunca flutuante). */
export function computeDefendedDamage(rawDamage: number): number {
  return Math.max(0, Math.floor(Math.trunc(rawDamage) / 2))
}

/* ============================================================================
 * ETAPA 5 — MOTOR DE CONDIÇÕES PERSISTENTES & 3 VIAS DE REMOÇÃO
 * ============================================================================ */

export const MOMENTARY_SCENE_CONDITION_KEYS = new Set<string>([
  'caido',
  'desarmado',
  'agarrado',
  'sobrecarregado',
  'fatigado',
])

export function isPersistentCondition(condition: {
  conditionKey?: string | null
  name?: string | null
  persistent?: boolean | null
}): boolean {
  if (condition.persistent === false) return false
  if (condition.persistent === true) return true
  const key = foldLookup(condition.conditionKey || condition.name)
  if (!key) return true
  for (const momentary of MOMENTARY_SCENE_CONDITION_KEYS) {
    if (key === momentary || key.includes(momentary)) return false
  }
  return true
}

export type ConditionRemovalMethod = 'ally_skill' | 'consumable' | 'npc_care' | 'scene_physical'

export const SPECIALIST_NPC_CARERS = [
  { id: 'irma_celina', name: 'Irmã Celina', specialty: 'Curandeira / Santa', cures: ['sangrando', 'envenenado', 'infectado', 'queimadura', 'doente', 'trauma'] },
  { id: 'irma_beatrix', name: 'Irmã Beatrix', specialty: 'Exorcista / Sacerdotisa', cures: ['amaldicoado', 'possuido', 'corrompido', 'trauma', 'paralisado', 'cego'] },
  { id: 'arquidruida_thalion', name: 'Arquidruida Thalion', specialty: 'Druida / Herbalista', cures: ['envenenado', 'infectado', 'paralisado', 'cego', 'sangrando', 'corrompido'] },
  { id: 'bruxa_morrigan', name: 'Bruxa Morrigan', specialty: 'Herbalista / Ocultista', cures: ['amaldicoado', 'envenenado', 'possuido', 'corrompido', 'queimadura', 'trauma'] },
  { id: 'medico_da_corte', name: 'Médico / Cirurgião da Corte', specialty: 'Médico / Curandeiro', cures: ['sangrando', 'queimadura', 'infectado', 'fraturado', 'envenenado', 'cego'] },
  { id: 'sacerdote_exorcista', name: 'Sacerdote / Exorcista', specialty: 'Sacerdote / Exorcista', cures: ['amaldicoado', 'possuido', 'corrompido', 'trauma'] },
] as const

const CONSUMABLE_CURE_PATTERNS: ReadonlyArray<{ itemRegex: RegExp; conditionPatterns: RegExp[] }> = [
  {
    itemRegex: /contra-?beladona|antidoto|teriaga|soro|detox|neutralizador/,
    conditionPatterns: [/envenen/, /toxi/, /infect/, /doent/, /paralis/],
  },
  {
    itemRegex: /curativo|bandagem|atadura|unguento|pomada|cataplasma|sutura|bolsa medica/,
    conditionPatterns: [/sangr/, /hemorrag/, /queimad/, /infect/, /ferid/, /fratur/],
  },
  {
    itemRegex: /agua solar|santa eulalia|agua benta|sal purificado|incenso bento|oleo sagrado|reliquia pura/,
    conditionPatterns: [/amaldic/, /possui/, /corromp/, /trauma/, /cego/, /paralis/, /medo/, /terror/],
  },
  {
    itemRegex: /elixir de purific|panaceia|pocao purific|balsamo maior|elixir restaur/,
    conditionPatterns: [/.*/],
  },
]

export function itemCanRemoveCondition(
  item: {
    name?: string | null
    description?: string | null
    category?: string | null
    removesConditions?: string[] | null
  },
  condition: { conditionKey?: string | null; name?: string | null },
): boolean {
  const condText = foldLookup(`${condition.conditionKey ?? ''} ${condition.name ?? ''}`)
  if (!condText) return false
  if (Array.isArray(item.removesConditions) && item.removesConditions.length > 0) {
    return item.removesConditions.some((tag) => {
      const t = foldLookup(tag)
      return t === '*' || t === 'todas' || t === 'all' || condText.includes(t) || t.includes(condText)
    })
  }
  const itemText = foldLookup(`${item.name ?? ''} ${item.description ?? ''}`)
  for (const rule of CONSUMABLE_CURE_PATTERNS) {
    if (rule.itemRegex.test(itemText) && rule.conditionPatterns.some((rx) => rx.test(condText))) {
      return true
    }
  }
  return false
}

export function skillCanRemoveCondition(
  skill: {
    name?: string | null
    howItWorks?: string | null
    removesConditions?: string[] | null
  },
  condition: { conditionKey?: string | null; name?: string | null },
): boolean {
  const condText = foldLookup(`${condition.conditionKey ?? ''} ${condition.name ?? ''}`)
  if (!condText) return false
  if (Array.isArray(skill.removesConditions) && skill.removesConditions.length > 0) {
    return skill.removesConditions.some((tag) => {
      const t = foldLookup(tag)
      return t === '*' || t === 'todas' || t === 'all' || condText.includes(t) || t.includes(condText)
    })
  }
  const skText = foldLookup(`${skill.name ?? ''} ${skill.howItWorks ?? ''}`)
  if (/purific|exorcis|banir mald|remover mald|absolvic|luz divina/.test(skText)) {
    return /amaldic|possui|corromp|trauma|cego|paralis|medo/.test(condText)
  }
  if (/curar veneno|neutralizar|antidoto|detox|purgar/.test(skText)) {
    return /envenen|toxi|infect|doent|paralis/.test(condText)
  }
  if (/estancar|sutura|cura maior|restaurac|imposicao de maos|bencao de cura|medicina/.test(skText)) {
    return /sangr|queimad|infect|envenen|cego|paralis|trauma|fratur/.test(condText)
  }
  return false
}

export function describeConditionCurePaths(condition: { conditionKey?: string | null; name?: string | null }): string {
  const condText = foldLookup(`${condition.conditionKey ?? ''} ${condition.name ?? ''}`)
  if (/envenen|toxi|infect/.test(condText)) {
    return 'Removível por: Antídoto / Elixir Contra-Beladona / Teriaga, habilidade de cura/purga de aliado ou atendimento de Curandeiro/Druida/Herbalista.'
  }
  if (/amaldic|possui|corromp/.test(condText)) {
    return 'Removível por: Água Solar de Santa Eulália / Sal Purificado, habilidade de exorcismo/purificação de aliado ou atendimento de Sacerdote/Exorcista/Santa.'
  }
  if (/sangr|queimad|fratur/.test(condText)) {
    return 'Removível por: Bolsa de Curativos / Unguento, habilidade de estancar/cura de aliado ou atendimento de Médico/Curandeiro.'
  }
  return 'Removível por: Habilidade compatível de aliado, consumível curativo/purificador ou atendimento de NPC especialista.'
}
