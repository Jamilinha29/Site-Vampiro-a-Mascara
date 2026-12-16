import {
  getOfficialClassProfile,
  OFFICIAL_CLASS_PROFILES,
  toShortDieLabel,
  type ClassDiceProfile,
} from './valdombraRules'

export { getOfficialClassProfile, OFFICIAL_CLASS_PROFILES, type ClassDiceProfile }

/** Fés genéricas (vampiros / outras espécies). */
export const FAITH_OPTIONS = [
  'Cristianismo',
  'Islamismo',
  'Judaísmo',
  'Paganismo',
  'Heregia',
  'Ateísmo / ceticismo',
  'Culto ancestral',
  'Sem fé declarada',
] as const

/** Caminhos de fé (catedrais vêm do catálogo ADM). */
export const MORTAL_FAITH_PATHS = [
  { id: 'luz', label: 'Luz' },
  { id: 'trevas', label: 'Trevas' },
] as const

export type MortalFaithPathId = (typeof MORTAL_FAITH_PATHS)[number]['id']

/** Clãs / ordens mortais (caçadores etc.) — não são clãs vampíricos. */
export const MORTAL_CLAN_OPTIONS = [
  'Inquisidores',
  'Caçadores da Aurora',
  'Guardiões do Véu',
  'Irmandade do Martelo',
  'Vigilantes de Santiago',
  'Companhia da Cruz Quebrada',
  'Ordem do Lumen',
  'Mercenários da Máscara',
  'Sem ordem',
] as const

/** Estágios vampíricos independentes do clã escolhido. */
export const VAMPIRE_STAGE_OPTIONS = ['Recém-transformado', 'Estabelecido'] as const
export type VampireStageOption = (typeof VAMPIRE_STAGE_OPTIONS)[number]

/** Condições especiais de linhagem (nunca apagam o clã selecionado). */
export const VAMPIRE_LINEAGE_CONDITIONS = [
  'Nenhuma',
  'Caitiff / Sem Clã',
  'Traído',
  'Expulso',
  'Em Dívida de Sangue',
  'Caçado pela Corte',
] as const
export type VampireLineageCondition = (typeof VAMPIRE_LINEAGE_CONDITIONS)[number]

/** Pool rígido de pontos iniciais em Atributos (0 a 6 em cada um, soma máxima 6). */
export const INITIAL_ATTRIBUTE_POINTS = 6
export const MAX_INITIAL_ATTRIBUTE = 6

export const ATTRIBUTE_KEYS = [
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

export type InitialVirtues = {
  conscience: number
  selfControl: number
  courage: number
}

function normalizeClassKey(characterClass: string | null | undefined): string {
  return (characterClass ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/**
 * Virtudes iniciais automáticas por Classe na criação de personagem:
 * - Assassino, Caçador, Ladino: { conscience: 0, selfControl: 0, courage: 2 }
 * - Cavaleiro: { conscience: 3, selfControl: 1, courage: 2 }
 * - Demais classes: { conscience: 0, selfControl: 0, courage: 0 }
 */
export function initialVirtuesForClass(characterClass: string | null | undefined): InitialVirtues {
  const key = normalizeClassKey(characterClass)
  if (key === 'assassino' || key === 'cacador' || key === 'ladino') {
    return { conscience: 0, selfControl: 0, courage: 2 }
  }
  if (key === 'cavaleiro') {
    return { conscience: 3, selfControl: 1, courage: 2 }
  }
  return { conscience: 0, selfControl: 0, courage: 0 }
}

/** Outras espécies jogáveis (excluindo Humano, Vampiro e monstros). */
export const OTHER_SPECIES_OPTIONS = [
  {
    id: 'licantropo',
    label: 'Licantropo',
    types: ['Hereditário', 'Amaldiçoado', 'Guardião espiritual'],
  },
  {
    id: 'feerico',
    label: 'Feérico',
    types: ['Fada do Outro Lado', 'Changeling', 'Guardião dos pactos'],
  },
  {
    id: 'elfo',
    label: 'Elfo',
    types: ['Silvestre', 'Sombrio', 'Lunar'],
  },
  {
    id: 'anao',
    label: 'Anão',
    types: ['Montanhês', 'Profundo', 'Rúnico'],
  },
] as const

/** 14 Naturezas (verdadeira alma) disponíveis na Etapa 03 do Wizard. */
export const WIZARD_NATURES = [
  {
    id: 'autocrata',
    name: 'Autocrata',
    desc: 'Comanda e exige obediência.',
    willpower: 'Recupera Vontade ao impor sua autoridade sobre outros.',
  },
  {
    id: 'arquiteto',
    name: 'Arquiteto',
    desc: 'Constrói legados duradouros e instituições.',
    willpower: 'Recupera ao erguer ou consolidar algo que permaneça.',
  },
  {
    id: 'cavaleiro-andante',
    name: 'Cavaleiro Andante',
    desc: 'Vive por um código rígido de honra e bravura.',
    willpower: 'Recupera ao defender sua honra mesmo sob grave risco.',
  },
  {
    id: 'cuidador',
    name: 'Cuidador',
    desc: 'Protege aliados e ampara os vulneráveis.',
    willpower: 'Recupera ao proteger alguém de perigo real.',
  },
  {
    id: 'fanatico',
    name: 'Fanático',
    desc: 'Consagra tudo a uma causa, fé ou dogma absoluto.',
    willpower: 'Recupera ao cumprir um objetivo crucial de sua causa.',
  },
  {
    id: 'juiz',
    name: 'Juiz',
    desc: 'Busca ordem, verdade e sentenças equilibradas.',
    willpower: 'Recupera ao resolver uma disputa ou desmascarar uma mentira.',
  },
  {
    id: 'martir',
    name: 'Mártir',
    desc: 'Suporta sacrifícios pessoais por sua casa ou crença.',
    willpower: 'Recupera ao sacrificar algo valioso em favor de outro.',
  },
  {
    id: 'monstro',
    name: 'Monstro',
    desc: 'Abraça a própria ferocidade para sobreviver à noite.',
    willpower: 'Recupera ao ceder ao instinto e triunfar pelo terror.',
  },
  {
    id: 'penitente',
    name: 'Penitente',
    desc: 'Busca redenção por erros do passado.',
    willpower: 'Recupera ao confessar uma falha e aceitar penitência.',
  },
  {
    id: 'predador',
    name: 'Predador',
    desc: 'Enxerga o mundo como território de caça e domínio.',
    willpower: 'Recupera ao superar um rival à altura em astúcia ou força.',
  },
  {
    id: 'rebelde',
    name: 'Rebelde',
    desc: 'Desafia tradições, cortes e senhores.',
    willpower: 'Recupera ao desafiar com sucesso uma autoridade.',
  },
  {
    id: 'sobrevivente',
    name: 'Sobrevivente',
    desc: 'Adapta-se a qualquer caos para permanecer de pé.',
    willpower: 'Recupera ao escapar de uma ameaça letal.',
  },
  {
    id: 'solitario',
    name: 'Solitário',
    desc: 'Prefere sombras, silêncio e autonomia absoluta.',
    willpower: 'Recupera ao resolver um dilema sem ajuda alheia.',
  },
  {
    id: 'visionario',
    name: 'Visionário',
    desc: 'Persegue um destino maior que a própria época.',
    willpower: 'Recupera ao convencer outros a seguir sua visão.',
  },
] as const

/** 14 Comportamentos (máscara social) disponíveis na Etapa 03 do Wizard. */
export const WIZARD_DEMEANORS = [
  { id: 'benfeitor', name: 'Benfeitor', desc: 'Oferece favores — e cobranças — com sorriso sereno.' },
  { id: 'bravata', name: 'Bravata', desc: 'Exibe coragem e audácia para inspirar respeito ou temor.' },
  { id: 'cetico', name: 'Cético', desc: 'Questiona promessas, dogmas e lealdades fáceis.' },
  { id: 'conformista', name: 'Conformista', desc: 'Mistura-se às regras locais para não atrair olhares.' },
  { id: 'cortesao', name: 'Cortesão', desc: 'Máscara de graça, etiqueta e protocolo na corte.' },
  { id: 'diplomatico', name: 'Diplomata', desc: 'Media conflitos enquanto oculta suas reais intenções.' },
  { id: 'enigmatico', name: 'Enigmático', desc: 'Mantém gestos e palavras envoltos em mistério.' },
  { id: 'erudito', name: 'Erudito', desc: 'Projeta calma, método e domínio intelectual.' },
  { id: 'galante', name: 'Galante', desc: 'Encanta salões com charme, lisonja e elegância.' },
  { id: 'juiz', name: 'Juiz', desc: 'Avalia e sentencia com aparência de equilíbrio.' },
  { id: 'mistico', name: 'Místico', desc: 'Fala por presságios, ritos e sinais ocultos.' },
  { id: 'reservado', name: 'Reservado', desc: 'Observa em silêncio e revela o mínimo sobre si.' },
  { id: 'tradicionalista', name: 'Tradicionalista', desc: 'Defende costumes, linhagens e hierarquias antigas.' },
  { id: 'valentao', name: 'Valentão', desc: 'Impõe presença física e intimidação imediata.' },
] as const

export const SOCIAL_RANK_BY_SPECIES: Record<string, readonly string[]> = {
  mortal: ['Civil', 'Camponês'],
  vampiro: ['Nobre', 'Servo'],
  outros: ['Nobre', 'Servo', 'Livre'],
}

export function resolveCharacterClass(character: {
  characterClass?: string | null
  identity?: { house?: string | null } | null
}) {
  if (character.characterClass) return character.characterClass
  const house = character.identity?.house
  if (!house) return null
  const parts = house.split(' · ').map((part) => part.trim()).filter(Boolean)
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if ((CHARACTER_CLASS_OPTIONS as readonly string[]).includes(parts[i])) return parts[i]
  }
  return null
}

export const CHARACTER_CLASS_OPTIONS = [
  'Alquimista',
  'Artífice',
  'Assassino',
  'Bardo',
  'Berserker',
  'Cavaleiro',
  'Caçador',
  'Clérigo',
  'Diplomata',
  'Druida',
  'Duelista',
  'Elementalista',
  'Erudito',
  'Exorcista',
  'Ladino',
  'Necromante',
  'Rastreador',
  'Runista',
  'Xamã',
] as const

export const CRAFT_FAMILIES_V13 = [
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

/** Dado de CA Base oficial da classe (fonte única de verdade Valdombra 1242). */
export function classArmorDie(characterClass: string | null | undefined) {
  if (!characterClass) return null
  const profile = getOfficialClassProfile(characterClass)
  return profile ? (toShortDieLabel(profile.caDie) ?? 'D8') : 'D8'
}

export function classHpDie(characterClass: string | null | undefined) {
  if (!characterClass) return null
  const profile = getOfficialClassProfile(characterClass)
  return profile ? (toShortDieLabel(profile.hpDie) ?? 'D8') : 'D10'
}

export function classManaDie(characterClass: string | null | undefined) {
  if (!characterClass) return null
  const profile = getOfficialClassProfile(characterClass)
  return profile ? (toShortDieLabel(profile.manaDie) ?? 'D8') : 'D10'
}

export const NPC_CREATURE_TYPES = [
  'Mortal',
  'Vampiro',
  'Anão',
  'Fantasma',
  'Dhampir',
  'Feérico',
  'Mago',
  'Outro',
] as const

export const MONSTER_CREATURE_TYPES = [
  'Vampiro',
  'Lobisomem',
  'Ghost / Espectro',
  'Demônio',
  'Colosso',
  'Bestas da noite',
  'Constructo',
  'Outro',
] as const

export type IdentityFieldKey = 'house' | 'nature' | 'concept' | 'residence' | 'demeanor'

export const IDENTITY_EDIT_LIMIT = 2
export const MAX_PATRONS = 2

export function formatMortalFaithValue(pathLabel: string, cathedralLabel: string, precept: string) {
  return [pathLabel, cathedralLabel, precept]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' · ')
}

export function parseMortalFaith(value: string | null | undefined) {
  if (!value) return { pathId: '' as '' | MortalFaithPathId, cathedralId: '', precept: '' }
  const [pathLabel, cathedralLabel, precept = ''] = value.split(' · ').map((s) => s.trim())
  const path = MORTAL_FAITH_PATHS.find((p) => p.label === pathLabel)
  return {
    pathId: (path?.id ?? '') as '' | MortalFaithPathId,
    cathedralId: cathedralLabel,
    precept,
  }
}
