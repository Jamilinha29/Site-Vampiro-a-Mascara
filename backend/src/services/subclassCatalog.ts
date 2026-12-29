import { ATTRIBUTE_KEYS } from './characterCreationRules.js'
import { listReference, refreshReferenceFromDatabase, type ReferenceEntry } from './compendiumCatalogStore.js'
import { getSupabaseAdmin } from './supabaseClient.js'
import { foldLookup, OFFICIAL_APTITUDE_KEYS, type OfficialAptitudeKey, resolveEffectiveClassProfile } from './rpgRulesEngine.js'

export const CHARACTER_CLASSES = [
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

export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number]

export type SubclassEvaluationContext = {
  className: string
  attributes?: Record<string, number> | null
  faith?: string | null
  level?: number | null
}

export type SubclassRecommendation = {
  name: string
  className: string
  type: string
  role: string
  religion: string
  focusAttributes: AttributeKey[]
  focusAttributeLabels: string[]
  requirements: string
  unlockLevel: number | null
  marco: string
  specialization: string
  skills: string
  description: string
  hpDie?: string
  manaDie?: string
  caDie?: string
  initiativeBase?: string
  initiativeClass?: string
  matchedScore: number
  focused: boolean
  eligible: boolean
  religionEligible: boolean
  missingRequirements: string[]
}

const ATTRIBUTE_DEFINITIONS: Array<{
  key: AttributeKey
  label: string
  aliases: string[]
}> = [
  { key: 'forca', label: 'Força', aliases: ['forca', 'for'] },
  { key: 'destreza', label: 'Destreza', aliases: ['destreza', 'des', 'agilidade'] },
  { key: 'vigor', label: 'Vigor', aliases: ['vigor', 'vig', 'constituicao', 'resistencia'] },
  { key: 'carisma', label: 'Carisma', aliases: ['carisma', 'car'] },
  { key: 'manipulacao', label: 'Manipulação', aliases: ['manipulacao', 'man'] },
  { key: 'aparencia', label: 'Aparência', aliases: ['aparencia', 'apa'] },
  { key: 'percepcao', label: 'Percepção', aliases: ['percepcao', 'per'] },
  { key: 'inteligencia', label: 'Inteligência', aliases: ['inteligencia', 'int'] },
  { key: 'raciocinio', label: 'Raciocínio', aliases: ['raciocinio', 'rac', 'astucia'] },
]

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = Object.fromEntries(
  ATTRIBUTE_DEFINITIONS.map((d) => [d.key, d.label]),
) as Record<AttributeKey, string>

const OPEN_RELIGION_TOKENS = new Set([
  '',
  'qualquer',
  'qualquer religiao',
  'qualquer fe',
  'todas',
  'todos',
  'nenhuma',
  'livre',
  'indiferente',
  'any',
  'sem restricao',
  'sem restricoes',
  '-',
  '—',
])

const LIGHT_ALIGNMENT_TOKENS = new Set([
  'luz',
  'branca',
  'branco',
  'caminho iluminado',
  'iluminado',
  'iluminada',
  'fe da luz',
  'solar',
  'verdadeira',
  'fe verdadeira',
])

const DARK_ALIGNMENT_TOKENS = new Set([
  'trevas',
  'negra',
  'negro',
  'caminho negro',
  'sombria',
  'sombrio',
  'fe das trevas',
  'paganismo',
  'pagao',
  'paga',
  'escuridao',
])

function foldText(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function readMetaString(meta: Record<string, unknown> | undefined, ...keys: string[]): string {
  if (!meta) return ''
  for (const key of keys) {
    const val = meta[key]
    if (typeof val === 'string' && val.trim()) return val.trim()
    if (typeof val === 'number' && Number.isFinite(val)) return String(val)
  }
  return ''
}

function escapeRegex(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Extrai chaves canônicas de atributos de strings como "Força e Vigor", "Inteligência / Percepção".
 */
export function parseFocusAttributes(raw: string | null | undefined): AttributeKey[] {
  const norm = foldText(raw)
  if (!norm) return []

  const hits: Array<{ key: AttributeKey; index: number }> = []
  for (const def of ATTRIBUTE_DEFINITIONS) {
    let earliest = -1
    for (const alias of def.aliases) {
      const rx = new RegExp(`(?:^|[^a-z])${escapeRegex(alias)}(?:[^a-z]|$)`, 'i')
      const match = rx.exec(norm)
      if (match) {
        const pos = match.index
        if (earliest < 0 || pos < earliest) earliest = pos
      }
    }
    if (earliest >= 0) hits.push({ key: def.key, index: earliest })
  }

  hits.sort((a, b) => a.index - b.index)
  return hits.map((h) => h.key)
}

export type ParsedAttributeRequirement = {
  key: AttributeKey
  label: string
  min: number
}

/**
 * Faz o parse de requisitos numéricos de atributos como "Força 3 e Vigor 2", "Destreza >= 4", "3 em Percepção".
 */
export function parseAttributeRequirements(raw: string | null | undefined): ParsedAttributeRequirement[] {
  const norm = foldText(raw)
  if (!norm) return []

  const reqMap = new Map<AttributeKey, { min: number; index: number }>()
  const record = (key: AttributeKey, val: number, index: number) => {
    if (!Number.isFinite(val) || val <= 0) return
    const prev = reqMap.get(key)
    if (!prev) {
      reqMap.set(key, { min: val, index })
    } else {
      reqMap.set(key, { min: Math.max(prev.min, val), index: Math.min(prev.index, index) })
    }
  }

  for (const def of ATTRIBUTE_DEFINITIONS) {
    const aliasGroup = def.aliases.map(escapeRegex).join('|')
    const afterPattern = new RegExp(
      `(?:^|[^a-z])(?:${aliasGroup})(?:[^a-z0-9]{1,4}|\\s+(?:minimo|min\\.?|igual\\s+a|de)?\\s*)(?:>=|=>|:)?\\s*(\\d+)\\+?`,
      'gi',
    )
    let m: RegExpExecArray | null
    while ((m = afterPattern.exec(norm)) !== null) {
      record(def.key, Number(m[1]), m.index)
    }

    const beforePattern = new RegExp(
      `(?:^|[^a-z0-9])(\\d+)\\+?\\s*(?:em|de|pontos?\\s+(?:em|de))\\s+(?:${aliasGroup})(?:[^a-z]|$)`,
      'gi',
    )
    while ((m = beforePattern.exec(norm)) !== null) {
      record(def.key, Number(m[1]), m.index)
    }
  }

  return ATTRIBUTE_DEFINITIONS.filter((def) => reqMap.has(def.key))
    .sort((a, b) => reqMap.get(a.key)!.index - reqMap.get(b.key)!.index)
    .map((def) => ({
      key: def.key,
      label: def.label,
      min: reqMap.get(def.key)!.min,
    }))
}

export type ParsedAptitudeRequirement = {
  key: OfficialAptitudeKey
  label: string
  min: number
}

const APTITUDE_REQUIREMENTS: Array<{ key: OfficialAptitudeKey; label: string; aliases: string[] }> = [
  { key: 'armasBrancas', label: 'Armas Brancas', aliases: ['armas brancas', 'armas_brancas'] },
  { key: 'empatiaAnimais', label: 'Empatia com Animais', aliases: ['empatia com animais', 'empatia_com_animais'] },
  { key: 'estrategia', label: 'Estratégia', aliases: ['estrategia e logistica', 'estrategia_e_logistica', 'estrategia'] },
  { key: 'esportes', label: 'Esportes', aliases: ['atletismo', 'esportes'] },
  { key: 'academicos', label: 'Acadêmicos', aliases: ['erudicao', 'academicos'] },
  { key: 'sobrevivencia', label: 'Sobrevivência', aliases: ['sobrevivencia'] },
  { key: 'furtividade', label: 'Furtividade', aliases: ['furtividade'] },
  { key: 'esquiva', label: 'Esquiva', aliases: ['esquiva'] },
  { key: 'arremesso', label: 'Arremesso', aliases: ['arremesso'] },
  { key: 'ocultismo', label: 'Ocultismo', aliases: ['ocultismo'] },
  { key: 'politica', label: 'Política', aliases: ['politica'] },
  { key: 'ciencia', label: 'Ciência', aliases: ['ciencia'] },
  { key: 'labia', label: 'Lábia', aliases: ['labia'] },
  { key: 'medicina', label: 'Medicina', aliases: ['medicina'] },
  { key: 'investigacao', label: 'Investigação', aliases: ['investigacao'] },
  { key: 'expressao', label: 'Expressão', aliases: ['expressao'] },
  { key: 'oficios', label: 'Ofícios', aliases: ['oficios'] },
  { key: 'prontidao', label: 'Prontidão', aliases: ['prontidao', 'vigilancia'] },
  { key: 'briga', label: 'Briga', aliases: ['briga'] },
  { key: 'empatia', label: 'Empatia', aliases: ['empatia'] },
  { key: 'intimidacao', label: 'Intimidação', aliases: ['intimidacao'] },
  { key: 'lideranca', label: 'Liderança', aliases: ['lideranca'] },
  { key: 'manha', label: 'Manha', aliases: ['manha'] },
  { key: 'improviso', label: 'Improviso', aliases: ['improviso'] },
  { key: 'etiqueta', label: 'Etiqueta', aliases: ['etiqueta'] },
  { key: 'performance', label: 'Performance', aliases: ['performance'] },
  { key: 'seguranca', label: 'Segurança', aliases: ['seguranca'] },
  { key: 'prestidigitacao', label: 'Prestidigitação', aliases: ['prestidigitacao'] },
  { key: 'arqueiria', label: 'Arqueiria', aliases: ['arqueiria'] },
  { key: 'financas', label: 'Finanças', aliases: ['financas'] },
  { key: 'direito', label: 'Direito', aliases: ['direito'] },
  { key: 'linguistica', label: 'Linguística', aliases: ['linguistica'] },
]

export function parseProgressionRequirements(raw: string | null | undefined): {
  attributes: ParsedAttributeRequirement[]
  aptitudes: ParsedAptitudeRequirement[]
  unresolved: string[]
} {
  const attributes = parseAttributeRequirements(raw)
  const norm = foldLookup(raw)
  const aptMap = new Map<OfficialAptitudeKey, { min: number; index: number; label: string }>()
  const defs = [...APTITUDE_REQUIREMENTS].sort(
    (a, b) => Math.max(...b.aliases.map((x) => x.length)) - Math.max(...a.aliases.map((x) => x.length)),
  )
  for (const def of defs) {
    if (!OFFICIAL_APTITUDE_KEYS.includes(def.key)) continue
    for (const alias of def.aliases) {
      const token = escapeRegex(alias)
      const after = new RegExp(`(?:^|[^a-z])(?:${token})(?:[^a-z0-9]{1,4}|\\s+)(?:>=|=>|:)?\\s*(\\d+)\\+?`, 'gi')
      const before = new RegExp(`(?:^|[^a-z0-9])(\\d+)\\+?\\s*(?:em|de)\\s+(?:${token})(?:[^a-z]|$)`, 'gi')
      for (const rx of [after, before]) {
        let m: RegExpExecArray | null
        while ((m = rx.exec(norm)) !== null) {
          const val = Number(m[1])
          if (!Number.isFinite(val) || val <= 0) continue
          const prev = aptMap.get(def.key)
          if (!prev || val > prev.min) aptMap.set(def.key, { min: val, index: m.index, label: def.label })
        }
      }
    }
  }
  const aptitudes = [...aptMap.entries()]
    .sort((a, b) => a[1].index - b[1].index)
    .map(([key, row]) => ({ key, label: row.label, min: row.min }))

  const known = new Set<string>([
    ...attributes.map((a) => foldLookup(a.label)),
    ...aptitudes.flatMap((a) => {
      const def = defs.find((d) => d.key === a.key)
      return [foldLookup(a.label), ...(def?.aliases ?? [])]
    }),
  ])
  const unresolved = norm
    .split(/\s+e\s+|,|;/)
    .map((part) => part.trim())
    .filter((part) => /\d/.test(part) && ![...known].some((token) => token && part.includes(token)))

  return { attributes, aptitudes, unresolved }
}

export function parseUnlockLevel(raw: string | null | undefined): number | null {
  const norm = foldText(raw)
  if (!norm) return null
  const match = /(\d+)/.exec(norm)
  if (!match) return null
  const num = Number(match[1])
  return Number.isFinite(num) && num >= 0 && num <= 20 ? num : null
}

function resolveFaithAlignments(faith: string | null | undefined): {
  segments: string[]
  alignments: Set<'luz' | 'trevas'>
} {
  const norm = foldText(faith)
  if (!norm) return { segments: [], alignments: new Set() }

  const segments = norm
    .split(/[·|/,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const alignments = new Set<'luz' | 'trevas'>()

  for (const seg of segments) {
    if (LIGHT_ALIGNMENT_TOKENS.has(seg)) alignments.add('luz')
    if (DARK_ALIGNMENT_TOKENS.has(seg)) alignments.add('trevas')
  }

  // Consulta o catálogo de religiões (aba Religiões) para mapear o nome da religião ao alinhamento Luz/Trevas
  const catalogFaiths = listReference('faith')
  for (const entry of catalogFaiths) {
    const entryName = foldText(entry.name)
    if (!entryName) continue
    if (segments.some((seg) => seg === entryName || seg.includes(entryName) || entryName.includes(seg))) {
      if (entry.faithPath === 'luz' || entry.faithPath === 'trevas') {
        alignments.add(entry.faithPath)
      }
    }
  }

  return { segments, alignments }
}

/**
 * Avalia se a religião da subclasse é compatível com a fé/religião do personagem.
 * - "Qualquer" (ou vazio) sempre é liberado.
 * - Subclasses com religião específica só são liberadas quando coincidem com a religião ou alinhamento do personagem.
 */
export function isReligionCompatible(
  subclassReligion: string | null | undefined,
  characterFaith: string | null | undefined,
): boolean {
  const raw = foldText(subclassReligion)
  if (OPEN_RELIGION_TOKENS.has(raw)) return true

  const { segments, alignments } = resolveFaithAlignments(characterFaith)
  const hasCharacterFaith = segments.length > 0

  // Opções separadas por "/", ",", ";", "|" ou " ou "
  const options = raw
    .split(/\s+ou\s+|[/,;|]+/i)
    .map((s) => s.trim())
    .filter(Boolean)

  if (options.length === 0) return true

  // Caso especial: restrição negativa explícita ("exceto trevas", "nao trevas")
  const negativeOnly = options.every((opt) => opt.startsWith('exceto ') || opt.startsWith('nao '))
  if (negativeOnly) {
    for (const opt of options) {
      const forbidden = opt.replace(/^(exceto|nao)\s+/, '').trim()
      if (LIGHT_ALIGNMENT_TOKENS.has(forbidden) && alignments.has('luz')) return false
      if (DARK_ALIGNMENT_TOKENS.has(forbidden) && alignments.has('trevas')) return false
      if (segments.some((seg) => seg === forbidden || seg.includes(forbidden))) return false
    }
    return true
  }

  if (!hasCharacterFaith) {
    return options.some(
      (opt) =>
        OPEN_RELIGION_TOKENS.has(opt) ||
        opt.includes('sem religiao') ||
        opt.includes('sem fe') ||
        opt.includes('ateis') ||
        opt.includes('secular'),
    )
  }

  for (const opt of options) {
    if (OPEN_RELIGION_TOKENS.has(opt)) return true
    if (LIGHT_ALIGNMENT_TOKENS.has(opt) && alignments.has('luz')) return true
    if (DARK_ALIGNMENT_TOKENS.has(opt) && alignments.has('trevas')) return true
    for (const seg of segments) {
      if (seg === opt || (opt.length >= 3 && (seg.includes(opt) || opt.includes(seg)))) {
        return true
      }
    }
  }

  return false
}

export function classFromHouse(house?: string | null) {
  if (!house) return null
  const parts = house.split(' · ').map((part) => part.trim()).filter(Boolean)
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if ((CHARACTER_CLASSES as readonly string[]).includes(parts[i])) return parts[i]
  }
  return null
}

function readAttrValue(attributes: Record<string, number> | null | undefined, key: AttributeKey): number {
  const raw = attributes?.[key]
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0
  return Math.max(0, Math.floor(raw))
}

function getTopDevelopedAttributeKeys(attributes: Record<string, number> | null | undefined): {
  topKeys: Set<AttributeKey>
  totalPoints: number
} {
  const entries = ATTRIBUTE_KEYS.map((key) => ({ key, value: readAttrValue(attributes, key) }))
  const totalPoints = entries.reduce((sum, item) => sum + item.value, 0)
  const positive = entries.filter((item) => item.value > 0).sort((a, b) => b.value - a.value)
  if (positive.length === 0) {
    return { topKeys: new Set(), totalPoints: 0 }
  }
  // Considera os 2 principais níveis investidos (incluindo empates no 2º maior valor positivo)
  const cutoff = positive[Math.min(1, positive.length - 1)].value
  const topKeys = new Set<AttributeKey>(positive.filter((item) => item.value >= cutoff).map((item) => item.key))
  return { topKeys, totalPoints }
}

type RawSubclassItem = {
  name: string
  className: string
  type: string
  role: string
  religion: string
  focusRaw: string
  requirements: string
  unlockLevelRaw: string
  marco: string
  specialization: string
  skills: string
  description: string
  hpDie: string
  manaDie: string
  caDie: string
  initiativeBase: string
  initiativeClass: string
}

function toRawSubclassItem(row: ReferenceEntry): RawSubclassItem {
  const meta = row.metadata
  const religion = readMetaString(meta, 'religion', 'religiao', 'fe') || 'Qualquer'
  const focusRaw = readMetaString(meta, 'focusAttributes', 'atributos', 'atributo')
  const requirements = readMetaString(meta, 'requirements', 'requisitos', 'requisito')
  const unlockLevelRaw = readMetaString(meta, 'unlockLevel', 'desbloqueio', 'nivel')
  const marco = readMetaString(meta, 'milestone', 'marco', 'marco_narrativo')
  const specialization = readMetaString(meta, 'specialization', 'especializacao', 'especializacoes')
  const skills = readMetaString(meta, 'skills', 'habilidades', 'poderes')
  const type = readMetaString(meta, 'type', 'tipo', 'categoria')
  const role = readMetaString(meta, 'role', 'funcao', 'papel')
  const hpDie = readMetaString(meta, 'hpDie', 'dado_hp', 'hp_die')
  const manaDie = readMetaString(meta, 'manaDie', 'dado_mana', 'mana_die')
  const caDie = readMetaString(meta, 'caDie', 'dado_ca', 'dado_ca_base', 'ca_die')
  const initiativeBase = readMetaString(meta, 'initiativeBase', 'iniciativa_base', 'iniciativa_regra_unica')
  const initiativeClass = readMetaString(meta, 'initiativeClass', 'iniciativa_classe', 'iniciativa_por_classe')

  return {
    name: row.name.trim(),
    className: row.className.trim(),
    type,
    role,
    religion,
    focusRaw,
    requirements,
    unlockLevelRaw,
    marco,
    specialization,
    skills,
    description: row.description?.trim() ?? '',
    hpDie,
    manaDie,
    caDie,
    initiativeBase,
    initiativeClass,
  }
}

async function loadRawSubclassesForClass(className: string): Promise<RawSubclassItem[]> {
  const clean = className.trim()
  if (!clean) return []
  await refreshReferenceFromDatabase()
  const targetFold = foldText(clean)
  const imported = listReference('subclass').filter((row) => foldText(row.className) === targetFold)
  if (imported.length > 0) {
    return imported.map(toRawSubclassItem)
  }

  const sb = getSupabaseAdmin()
  if (!sb) return []
  const { data, error } = await sb
    .from('SubclassesPersonagem')
    .select('name, sort_order')
    .eq('class_name', clean)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  if (error || !data) return []
  return data.map((row) => ({
    name: String(row.name),
    className: clean,
    type: '',
    role: '',
    religion: 'Qualquer',
    focusRaw: '',
    requirements: '',
    unlockLevelRaw: '',
    marco: '',
    specialization: '',
    skills: '',
    description: '',
    hpDie: '',
    manaDie: '',
    caDie: '',
    initiativeBase: '',
    initiativeClass: '',
  }))
}

/**
 * Avalia e ranqueia subclasses para uma classe dado o contexto do personagem
 * (atributos investidos na ficha, fé/religião e nível atual).
 */
export async function evaluateSubclassesForCharacter(
  context: SubclassEvaluationContext,
): Promise<SubclassRecommendation[]> {
  const rawList = await loadRawSubclassesForClass(context.className)
  if (rawList.length === 0) return []

  const attributes = context.attributes ?? null
  const { topKeys, totalPoints } = getTopDevelopedAttributeKeys(attributes)

  type DraftEval = SubclassRecommendation & {
    overlapWithTop: number
    hasExplicitFocus: boolean
  }

  const evaluated: DraftEval[] = rawList.map((item) => {
    const progression = parseProgressionRequirements(item.requirements)
    const parsedReqs = progression.attributes
    const focusFromColumn = parseFocusAttributes(item.focusRaw)
    const focusAttributes: AttributeKey[] =
      focusFromColumn.length > 0
        ? focusFromColumn
        : parsedReqs.map((req) => req.key)
    const focusAttributeLabels = focusAttributes.map((k) => ATTRIBUTE_LABELS[k])
    const unlockLevel = parseUnlockLevel(item.unlockLevelRaw)

    const missingRequirements: string[] = []
    const religionEligible = isReligionCompatible(item.religion, context.faith)
    if (!religionEligible) {
      missingRequirements.push(`Requer Religião: ${item.religion}`)
    }

    if (context.level != null && unlockLevel != null && context.level < unlockLevel) {
      missingRequirements.push(`Requer Nível ${unlockLevel} (atual: ${context.level})`)
    }

    for (const req of parsedReqs) {
      const currentVal = readAttrValue(attributes, req.key)
      if (currentVal < req.min) {
        missingRequirements.push(`${req.label} ${req.min} (atual: ${currentVal})`)
      }
    }
    for (const req of progression.aptitudes) {
      const currentVal = Math.max(0, Math.floor(attributes?.[req.key] ?? 0))
      if (currentVal < req.min) {
        missingRequirements.push(`${req.label} ${req.min} (atual: ${currentVal})`)
      }
    }
    for (const pending of progression.unresolved) {
      missingRequirements.push(`Requisito sem vínculo aprovado: ${pending}`)
    }

    const matchedScore = focusAttributes.reduce((sum, key) => sum + readAttrValue(attributes, key), 0)
    const overlapWithTop = focusAttributes.filter((key) => topKeys.has(key)).length

    // Se a subclasse define foco de atributos mas não tem requisitos numéricos explícitos,
    // exige ao menos algum investimento nos atributos do foco quando a ficha já possui atributos distribuídos.
    if (
      focusAttributes.length > 0 &&
      parsedReqs.length === 0 &&
      totalPoints > 0 &&
      matchedScore === 0
    ) {
      missingRequirements.push(`Requer investimento em ${focusAttributeLabels.join(' ou ')}`)
    }

    const eligible = missingRequirements.length === 0
    const effectiveDice = resolveEffectiveClassProfile(item.className || context.className.trim(), {
      hpDie: item.hpDie || null,
      manaDie: item.manaDie || null,
      caDie: item.caDie || null,
      initiativeBase: item.initiativeBase || null,
      initiativeClass: item.initiativeClass || null,
    })

    return {
      name: item.name,
      className: item.className || context.className.trim(),
      type: item.type,
      role: item.role,
      religion: item.religion || 'Qualquer',
      focusAttributes,
      focusAttributeLabels,
      requirements: item.requirements,
      unlockLevel,
      marco: item.marco,
      specialization: item.specialization,
      skills: item.skills,
      description: item.description,
      ...(effectiveDice
        ? {
            hpDie: effectiveDice.hpDie,
            manaDie: effectiveDice.manaDie,
            caDie: effectiveDice.caDie,
            initiativeBase: effectiveDice.initiativeUniform.formula,
            initiativeClass: effectiveDice.initiativeByClass.formula,
          }
        : {}),
      matchedScore,
      focused: false,
      eligible,
      religionEligible,
      missingRequirements,
      overlapWithTop,
      hasExplicitFocus: focusAttributes.length > 0,
    }
  })

  const eligibleWithFocus = evaluated.filter((e) => e.eligible && e.hasExplicitFocus)
  const maxEligibleScore = eligibleWithFocus.reduce((max, e) => Math.max(max, e.matchedScore), 0)

  for (const item of evaluated) {
    if (!item.eligible || !item.religionEligible) {
      item.focused = false
      continue
    }
    if (!item.hasExplicitFocus || totalPoints === 0) {
      item.focused = true
      continue
    }
    const minNeededOverlap = Math.ceil(item.focusAttributes.length / 2)
    const strongTopMatch = item.overlapWithTop >= minNeededOverlap && item.matchedScore > 0
    const strongScoreMatch =
      item.overlapWithTop > 0 &&
      maxEligibleScore > 0 &&
      item.matchedScore >= Math.ceil(maxEligibleScore * 0.6)
    item.focused = strongTopMatch || strongScoreMatch
  }

  evaluated.sort((a, b) => {
    if (a.focused !== b.focused) return a.focused ? -1 : 1
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1
    if (a.religionEligible !== b.religionEligible) return a.religionEligible ? -1 : 1
    if (b.matchedScore !== a.matchedScore) return b.matchedScore - a.matchedScore
    if (b.overlapWithTop !== a.overlapWithTop) return b.overlapWithTop - a.overlapWithTop
    return a.name.localeCompare(b.name, 'pt-BR')
  })

  return evaluated.map(({ overlapWithTop: _ov, hasExplicitFocus: _hf, ...rec }) => rec)
}

export async function listSubclassesForClass(className: string): Promise<string[]> {
  const rows = await evaluateSubclassesForCharacter({ className })
  return rows.map((r) => r.name)
}
