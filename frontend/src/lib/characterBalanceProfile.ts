import type { CreatedSkill, ProfileCharacterSummary } from '../types/profile'

export const BALANCE_AXIS_KEYS = [
  'combate',
  'social',
  'investigacao',
  'ocultismo',
  'estrategia',
  'exploracao',
  'sobrevivencia',
  'interpretacao',
] as const

export type BalanceAxisKey = (typeof BALANCE_AXIS_KEYS)[number]

const AXIS_LABELS: Record<BalanceAxisKey, string> = {
  combate: 'Combate',
  social: 'Social',
  investigacao: 'Investigação',
  ocultismo: 'Ocultismo',
  estrategia: 'Estratégia',
  exploracao: 'Exploração',
  sobrevivencia: 'Sobrevivência',
  interpretacao: 'Interpretação',
}

const AXIS_CONTRIBUTORS: Record<BalanceAxisKey, readonly string[]> = {
  combate: [
    'forca',
    'destreza',
    'vigor',
    'briga',
    'esquiva',
    'armasBrancas',
    'intimidacao',
    'prontidao',
    'esportes',
  ],
  social: [
    'carisma',
    'manipulacao',
    'aparencia',
    'etiqueta',
    'labia',
    'manha',
    'lideranca',
    'expressao',
    'empatia',
    'performance',
  ],
  investigacao: ['percepcao', 'inteligencia', 'raciocinio', 'investigacao', 'seguranca', 'linguistica'],
  ocultismo: ['ocultismo', 'academicos', 'ciencia', 'medicina', 'humanidade'],
  estrategia: ['raciocinio', 'politica', 'financas', 'direito', 'lideranca', 'manha', 'inteligencia'],
  exploracao: ['furtividade', 'sobrevivencia', 'prontidao', 'percepcao', 'oficios'],
  sobrevivencia: ['vigor', 'sobrevivencia', 'oficios', 'empatiaAnimais', 'esportes', 'destreza'],
  interpretacao: ['expressao', 'performance', 'empatia', 'aparencia', 'labia', 'carisma'],
}

const ATTRIBUTE_SCALE_KEYS = new Set([
  'forca',
  'destreza',
  'vigor',
  'carisma',
  'manipulacao',
  'aparencia',
  'percepcao',
  'inteligencia',
  'raciocinio',
])

function readDot(stats: Record<string, number> | null | undefined, key: string): number {
  const v = stats?.[key]
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0
  const cap = ATTRIBUTE_SCALE_KEYS.has(key) ? Math.max(6, Math.floor(v)) : 5
  return Math.max(0, Math.min(cap, v))
}

function dotToPercent(dot: number, key?: string): number {
  const scale = key && ATTRIBUTE_SCALE_KEYS.has(key) ? Math.max(6, Math.floor(dot)) : 5
  return Math.round((dot / scale) * 100)
}

const CANDIDATE_CONTRIBUTORS: Record<BalanceAxisKey, readonly string[]> = {
  combate: ['arqueiria', 'arremesso'],
  social: [],
  investigacao: ['prestidigitacao'],
  ocultismo: [],
  estrategia: ['estrategia', 'improviso'],
  exploracao: ['prestidigitacao'],
  sobrevivencia: ['arqueiria'],
  interpretacao: ['improviso'],
}

function axisFromSheet(stats: Record<string, number> | null | undefined, axis: BalanceAxisKey): number {
  const baseKeys = AXIS_CONTRIBUTORS[axis]
  const activeCandidateKeys = CANDIDATE_CONTRIBUTORS[axis].filter((k) => readDot(stats, k) > 0)
  const keys = activeCandidateKeys.length > 0 ? [...baseKeys, ...activeCandidateKeys] : baseKeys
  const percents = keys.map((k) => dotToPercent(readDot(stats, k), k))
  if (percents.length === 0) return 0
  return Math.round(percents.reduce((s, v) => s + v, 0) / percents.length)
}

function skillAxisBoost(skill: CreatedSkill): Partial<Record<BalanceAxisKey, number>> {
  const mod = Math.min(3, Math.max(0, Math.abs(skill.attributeMod))) * 8
  const attr = skill.attribute
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
  if (attr === 'dano' || attr === 'forca' || attr === 'defesa' || attr === 'vigor') {
    return { combate: mod, sobrevivencia: Math.round(mod / 2) }
  }
  if (attr === 'destreza') return { combate: Math.floor((mod * 3) / 4), exploracao: Math.floor((mod * 3) / 4) }
  if (attr === 'carisma' || attr === 'manipulacao' || attr === 'aparencia') {
    return { social: mod, interpretacao: Math.round(mod / 2) }
  }
  if (attr === 'percepcao' || attr === 'inteligencia') return { investigacao: mod, estrategia: Math.round(mod / 2) }
  if (attr === 'raciocinio') return { estrategia: mod, investigacao: Math.round(mod / 2) }
  if (attr === 'mana' || attr === 'maldicao') return { ocultismo: mod }
  if (attr === 'velocidade') return { exploracao: mod, combate: Math.round(mod / 2) }
  return { interpretacao: Math.round(mod / 2), estrategia: Math.round(mod / 2) }
}

export function computeCharacterBalanceProfile(character: ProfileCharacterSummary) {
  const sheet = character.balanceStats ?? {}
  const hasSheetData = Object.values(sheet).some((v) => typeof v === 'number' && v > 0)
  const hasSkills = (character.createdSkills?.length ?? 0) > 0
  const hasData = hasSheetData || hasSkills

  const axisValues: Record<BalanceAxisKey, number> = {
    combate: axisFromSheet(sheet, 'combate'),
    social: axisFromSheet(sheet, 'social'),
    investigacao: axisFromSheet(sheet, 'investigacao'),
    ocultismo: axisFromSheet(sheet, 'ocultismo'),
    estrategia: axisFromSheet(sheet, 'estrategia'),
    exploracao: axisFromSheet(sheet, 'exploracao'),
    sobrevivencia: axisFromSheet(sheet, 'sobrevivencia'),
    interpretacao: axisFromSheet(sheet, 'interpretacao'),
  }

  for (const skill of character.createdSkills ?? []) {
    const boost = skillAxisBoost(skill)
    for (const key of BALANCE_AXIS_KEYS) {
      axisValues[key] = Math.min(100, axisValues[key] + (boost[key] ?? 0))
    }
  }

  const axes = BALANCE_AXIS_KEYS.map((key) => ({
    key,
    label: AXIS_LABELS[key],
    value: axisValues[key],
  }))

  const values = axes.map((a) => a.value)
  const mean = values.reduce((s, v) => s + v, 0) / values.length
  const maxDev = Math.max(...values.map((v) => Math.abs(v - mean)))
  const balancePercent = Math.round(Math.max(0, Math.min(100, 100 - maxDev)))

  return { hasData, axes, balancePercent, characterName: character.name }
}
