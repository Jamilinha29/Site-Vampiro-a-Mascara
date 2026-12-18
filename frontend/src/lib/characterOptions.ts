import {
  getOfficialClassProfile,
  OFFICIAL_CLASS_PROFILES,
  resolveCanonicalPlayableOtherRaceId,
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
  'Ateísmo e ceticismo',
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

/** Natureza especial do vampiro (nunca apaga o clã selecionado; mantém compatibilidade com valores legados). */
export const VAMPIRE_LINEAGE_CONDITION_DETAILS = [
  {
    id: 'Nenhuma',
    label: 'Nenhuma',
    desc: 'Linhagem regular, reconhecida na corte segundo a posição do seu clã.',
  },
  {
    id: 'Caitiff',
    label: 'Caitiff',
    desc: 'Sem clã reconhecido ou sem as marcas tradicionais de sangue; pode jogar sem clã.',
  },
  {
    id: 'Sangue Fraco',
    label: 'Sangue Fraco',
    desc: 'Sangue rarefeito das gerações mais recentes, mais próximo da mortalidade e à margem da corte.',
  },
  {
    id: 'Ancião Desperto',
    label: 'Ancião Desperto',
    desc: 'Desperto de um longo torpor em 1242, carregando memórias e dívidas de séculos passados.',
  },
  {
    id: 'Dívida de Sangue',
    label: 'Dívida de Sangue',
    desc: 'Preso por favor grave, prestação ou juramento de sangue a um senhor ou facção.',
  },
  {
    id: 'Traído',
    label: 'Traído',
    desc: 'Rompeu laços após traição interna do próprio clã ou senhor.',
  },
  {
    id: 'Expulso',
    label: 'Expulso',
    desc: 'Banido formalmente do domínio ou círculo de sua casa.',
  },
  {
    id: 'Caçado pela Corte',
    label: 'Caçado pela Corte',
    desc: 'Sob decreto de perseguição ativa ou suspeita grave nas cortes da região.',
  },
] as const

export const VAMPIRE_LINEAGE_CONDITIONS = VAMPIRE_LINEAGE_CONDITION_DETAILS.map((item) => item.label)
export type VampireLineageCondition = (typeof VAMPIRE_LINEAGE_CONDITION_DETAILS)[number]['label']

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
  if (key === 'assassino' || key === 'cacador' || key === 'ladino' || key === 'ladrao') {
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

/** 20 Naturezas (verdadeira alma) disponíveis na Etapa 03 do Wizard. */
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
    id: 'confidente',
    name: 'Confidente',
    desc: 'Acolhe segredos e fortalece aliados pela escuta e conselho.',
    willpower: 'Recupera ao conquistar uma confissão decisiva ou guiar um aliado.',
  },
  {
    id: 'conspirador',
    name: 'Conspirador',
    desc: 'Tece alianças ocultas e planos pacientes nos bastidores.',
    willpower: 'Recupera ao ver um plano secreto prevalecer sem expor sua mão.',
  },
  {
    id: 'cuidador',
    name: 'Cuidador',
    desc: 'Protege aliados e ampara os vulneráveis.',
    willpower: 'Recupera ao proteger alguém de perigo real.',
  },
  {
    id: 'curioso',
    name: 'Curioso',
    desc: 'Busca desvendar mistérios, relíquias e verdades interditas.',
    willpower: 'Recupera ao descobrir um segredo oculto ou decifrar um enigma.',
  },
  {
    id: 'fanatico',
    name: 'Fanático',
    desc: 'Consagra tudo a uma causa, fé ou dogma absoluto.',
    willpower: 'Recupera ao cumprir um objetivo crucial de sua causa.',
  },
  {
    id: 'galante-natureza',
    name: 'Galante',
    desc: 'Anseia admiração, brilho e glória perante cortes e multidões.',
    willpower: 'Recupera ao impressionar decisivamente uma corte ou rival.',
  },
  {
    id: 'inquisidor',
    name: 'Inquisidor',
    desc: 'Persegue heresias, corrupções e infratores sem trégua.',
    willpower: 'Recupera ao expor ou punir um culpado com provas concretas.',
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
    id: 'perfeccionista',
    name: 'Perfeccionista',
    desc: 'Exige excelência irrepreensível de sua arte, ofício e conduta.',
    willpower: 'Recupera ao concluir uma obra ou ação sem falhas.',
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

/** 20 Comportamentos (máscara social) disponíveis na Etapa 03 do Wizard. */
export const WIZARD_DEMEANORS = [
  { id: 'altruista', name: 'Altruísta', desc: 'Demonstra generosidade e prontidão para servir antes de cobrar preço.' },
  { id: 'benfeitor', name: 'Benfeitor', desc: 'Oferece favores — e cobranças — com sorriso sereno.' },
  { id: 'bravata', name: 'Bravata', desc: 'Exibe coragem e audácia para inspirar respeito ou temor.' },
  { id: 'calculista', name: 'Calculista', desc: 'Pesa palavras e gestos com frieza, sem demonstrar emoções precipitadas.' },
  { id: 'cetico', name: 'Cético', desc: 'Questiona promessas, dogmas e lealdades fáceis.' },
  { id: 'conformista', name: 'Conformista', desc: 'Mistura-se às regras locais para não atrair olhares.' },
  { id: 'cortesao', name: 'Cortesão', desc: 'Máscara de graça, etiqueta e protocolo na corte.' },
  { id: 'devoto', name: 'Devoto', desc: 'Apresenta piedade, reverência e apego público às tradições sagradas.' },
  { id: 'diplomatico', name: 'Diplomata', desc: 'Media conflitos enquanto oculta suas reais intenções.' },
  { id: 'enigmatico', name: 'Enigmático', desc: 'Mantém gestos e palavras envoltos em mistério.' },
  { id: 'erudito', name: 'Erudito', desc: 'Projeta calma, método e domínio intelectual.' },
  { id: 'galante', name: 'Galante', desc: 'Encanta salões com charme, lisonja e elegância.' },
  { id: 'ironico', name: 'Irônico', desc: 'Usa humor mordaz e sarcasmo leve para desarmar interlocutores.' },
  { id: 'juiz', name: 'Juiz', desc: 'Avalia e sentencia com aparência de equilíbrio.' },
  { id: 'mediador', name: 'Mediador', desc: 'Acalma ânimos exaltados e propõe acordos pragmáticos entre rivais.' },
  { id: 'mistico', name: 'Místico', desc: 'Fala por presságios, ritos e sinais ocultos.' },
  { id: 'reservado', name: 'Reservado', desc: 'Observa em silêncio e revela o mínimo sobre si.' },
  { id: 'sombrio', name: 'Sombrio', desc: 'Mantém postura grave, melancólica e distante diante dos demais.' },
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
  'Espectro',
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

export type PlayableOtherRace = {
  id: string
  label: string
  types: readonly string[]
  description?: string
}

export function resolvePlayableOtherRaces(
  catalogRows:
    | ReadonlyArray<{
        name: string
        description?: string | null
        groupName?: string | null
        metadata?: Record<string, unknown>
      }>
    | undefined,
): PlayableOtherRace[] {
  if (catalogRows === undefined || catalogRows.length === 0) {
    return OTHER_SPECIES_OPTIONS.map((o) => ({ id: o.id, label: o.label, types: o.types }))
  }

  const fold = (v: string | null | undefined) =>
    (v ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const metaStr = (m: Record<string, unknown> | undefined, k: string) =>
    typeof m?.[k] === 'string' ? (m[k] as string).trim() : ''

  const parsed: PlayableOtherRace[] = []
  const seenIds = new Set<string>()

  for (const row of catalogRows) {
    const canonicalId = resolveCanonicalPlayableOtherRaceId(row.name)
    if (!canonicalId) continue

    const playableFlag = fold(
      metaStr(row.metadata, 'playable') || metaStr(row.metadata, 'jogavel') || row.groupName,
    )
    if (
      playableFlag &&
      (playableFlag.startsWith('nao') ||
        playableFlag.includes('monstro') ||
        playableFlag === 'false' ||
        playableFlag === '0' ||
        playableFlag.includes('desativ') ||
        playableFlag.includes('bloque'))
    ) {
      continue
    }

    const canonical = OTHER_SPECIES_OPTIONS.find((opt) => opt.id === canonicalId)
    if (!canonical || seenIds.has(canonical.id)) continue
    seenIds.add(canonical.id)

    const rawSubtypes = metaStr(row.metadata, 'subtypes')
      .split(/[,;/·|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const types = rawSubtypes.length > 0 ? rawSubtypes : canonical.types
    parsed.push({
      id: canonical.id,
      label: canonical.label,
      types,
      description: row.description?.trim() || undefined,
    })
  }

  return parsed
}
