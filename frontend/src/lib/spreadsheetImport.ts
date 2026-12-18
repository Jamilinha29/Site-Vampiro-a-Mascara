import type { ReferenceEntry } from '../services/api'
import {
  normalizeCraftCompetenceKey,
  normalizeDieNotation,
  normalizeRarityWithOriginal,
  normalizeThreatLevelWithLabel,
  parseOfferPriceText,
} from './valdombraRules'

export type CompendiumKindId = 'attribute' | 'ability' | 'craft' | 'resource' | 'condition'

export type ReferenceKindId =
  | 'faith'
  | 'mortal_order'
  | 'monster_type'
  | 'equipment_type'
  | 'subclass'
  | 'attribute'
  | 'aptitude'
  | 'ability'
  | 'ready_skill'
  | 'craft'
  | 'resource'
  | 'condition'
  | 'material'
  | 'npc'
  | 'race'
  | 'vampire_clan'
  | 'bloodline'
  | 'myth'
  | 'xp_rule'
  | 'magic'
  | 'relic'
  | 'grimoire'

export type ReferenceExtraMode = 'faith' | 'class' | 'compendium' | 'rich' | 'none'

export type ParsedReferenceDraft = {
  name: string
  description: string
  className: string
  faithPath: '' | 'luz' | 'trevas'
  itemKey?: string
  groupName?: string
  status?: 'approved' | 'specialty' | 'candidate' | 'partial' | 'proposed'
  parentKey?: string
  era?: 'medieval' | 'fantasia' | 'moderna' | 'depende_epoca'
  metadata?: Record<string, unknown>
}

export type ParsedWorkbookResult = {
  sheets: Record<string, ParsedReferenceDraft[]>
  rejections: Array<{ sheet: string; line: number; message: string }>
  detectedSheetNames?: string[]
}

const GROUP_SINGULAR: Record<string, string> = {
  físicos: 'Físico',
  fisicos: 'Físico',
  físico: 'Físico',
  fisico: 'Físico',
  sociais: 'Social',
  social: 'Social',
  mentais: 'Mental',
  mental: 'Mental',
  talentos: 'Talento',
  talento: 'Talento',
  perícias: 'Perícia',
  pericias: 'Perícia',
  perícia: 'Perícia',
  pericia: 'Perícia',
  conhecimentos: 'Conhecimento',
  conhecimento: 'Conhecimento',
}

export function normalizeSingleWordGroup(raw: string): string {
  const clean = raw.trim()
  if (!clean) return ''
  const mapped = GROUP_SINGULAR[clean.toLowerCase()]
  if (mapped) return mapped
  return clean.split(/\s+/)[0] ?? clean
}

/**
 * Normaliza o campo `groupName` conforme o catálogo:
 * Ofícios (`craft`) e catálogos ricos da v13 preservam integralmente nomes compostos
 * (como as 16 famílias consolidadas de Ofícios).
 */
export function normalizeGroupForKind(kind: string, raw: string): string {
  const clean = raw.trim()
  if (!clean) return ''
  if (kind === 'attribute' || kind === 'ability') {
    return normalizeSingleWordGroup(clean)
  }
  return clean
}

export function normalizeKeySlug(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function normalizeStatusValue(
  raw: string,
): 'approved' | 'specialty' | 'candidate' | 'partial' | 'proposed' {
  const s = raw.trim().toLowerCase()
  if (!s || s === 'existe' || s === 'approved' || s === 'aprovado') return 'approved'
  if (s === 'specialty' || s.includes('especialidade')) return 'specialty'
  if (s === 'candidate' || s.includes('candidata')) return 'candidate'
  if (s === 'partial' || s === 'parcial') return 'partial'
  if (s === 'proposed' || s === 'proposto') return 'proposed'
  return 'approved'
}

export function normalizeEraValue(
  raw: string,
): 'medieval' | 'fantasia' | 'moderna' | 'depende_epoca' {
  const s = raw.trim().toLowerCase()
  if (s === 'moderna' || s.includes('modern')) return 'moderna'
  if (s === 'depende_epoca' || s.includes('depende')) return 'depende_epoca'
  if (s === 'fantasia' || s.includes('fantas') || s.includes('fantást')) return 'fantasia'
  return 'medieval'
}

export function normalizeFaithPathValue(raw: string): '' | 'luz' | 'trevas' {
  const s = normalizeHeader(raw)
  if (!s) return ''
  if (s === 'luz' || s.includes('branc') || s.includes('iluminad') || s.includes('solar')) return 'luz'
  if (s === 'trevas' || s.includes('negr') || s.includes('sombri') || s.includes('escur') || s.includes('pagan')) {
    return 'trevas'
  }
  return ''
}

const SHEET_NAME_TO_KIND: Record<string, ReferenceKindId> = {
  // 18 abas oficiais da v13
  religioes: 'faith',
  religiao: 'faith',
  fe: 'faith',
  faith: 'faith',
  catedrais: 'faith',
  cacadores: 'mortal_order',
  cacador: 'mortal_order',
  'ordens mortais': 'mortal_order',
  ordens: 'mortal_order',
  mortal_order: 'mortal_order',
  monstros: 'monster_type',
  monstro: 'monster_type',
  'tipos de monstro': 'monster_type',
  criaturas: 'monster_type',
  monster_type: 'monster_type',
  equipamentos: 'equipment_type',
  equipamento: 'equipment_type',
  'tipos de equipamento': 'equipment_type',
  consumiveis: 'equipment_type',
  consumivel: 'equipment_type',
  alimentacao: 'equipment_type',
  equipment_type: 'equipment_type',
  subclasses: 'subclass',
  subclasse: 'subclass',
  subclass: 'subclass',
  atributos: 'attribute',
  atributo: 'attribute',
  attribute: 'attribute',
  aptidoes: 'aptitude',
  aptidao: 'aptitude',
  aptitude: 'aptitude',
  'habilidades e especialidades': 'ability',
  habilidades: 'ability',
  habilidade: 'ability',
  especialidades: 'ability',
  ability: 'ability',
  'habilidades prontas': 'ready_skill',
  'habilidade pronta': 'ready_skill',
  ready_skill: 'ready_skill',
  oficios: 'craft',
  oficio: 'craft',
  profissoes: 'craft',
  profissao: 'craft',
  craft: 'craft',
  recursos: 'resource',
  recurso: 'resource',
  resource: 'resource',
  condicoes: 'condition',
  condicao: 'condition',
  condition: 'condition',
  materiais: 'material',
  material: 'material',
  npcs: 'npc',
  npc: 'npc',
  racas: 'race',
  raca: 'race',
  especies: 'race',
  race: 'race',
  'clas vampiricos': 'vampire_clan',
  clas: 'vampire_clan',
  vampire_clan: 'vampire_clan',
  bloodlines: 'bloodline',
  bloodline: 'bloodline',
  'contos e mitos': 'myth',
  mitos: 'myth',
  contos: 'myth',
  myth: 'myth',
  'regras de xp': 'xp_rule',
  'regra de xp': 'xp_rule',
  xp: 'xp_rule',
  xp_rule: 'xp_rule',
  // Compatibilidade legada
  magia: 'magic',
  magic: 'magic',
  reliquias: 'relic',
  reliquia: 'relic',
  relic: 'relic',
  grimorio: 'grimoire',
  grimorios: 'grimoire',
  grimoire: 'grimoire',
}

export function sheetNameToReferenceKind(sheetName: string): ReferenceKindId | null {
  const cleaned = normalizeHeader(sheetName)
    .replace(/^[^\p{L}\p{N}]+/gu, '')
    .replace(/^\d+[\s._-]+/, '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .replace(/\s*&\s*/g, ' e ')
    .replace(/\s+/g, ' ')
    .trim()
  if (SHEET_NAME_TO_KIND[cleaned]) return SHEET_NAME_TO_KIND[cleaned]
  const raw = sheetName.trim().toLowerCase()
  if (SHEET_NAME_TO_KIND[raw]) return SHEET_NAME_TO_KIND[raw]
  return null
}

/** Parser CSV compatível com células multilinhas entre aspas e delimitador `,` ou `;`. */
export function parseMultilineCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  if (!clean.trim()) return []

  let commaCount = 0
  let semiCount = 0
  let inQuotes = false
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && ch === ',') commaCount += 1
    else if (!inQuotes && ch === ';') semiCount += 1
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break
  }
  const delimiter = semiCount > commaCount ? ';' : ','

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (ch === '"') {
      if (quoted && clean[i + 1] === '"') {
        cell += '"'
        i += 1
      } else {
        quoted = !quoted
      }
      continue
    }
    if (ch === delimiter && !quoted) {
      row.push(cell.trim())
      cell = ''
      continue
    }
    if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1
      row.push(cell.trim())
      if (row.some((c) => c.length > 0)) {
        rows.push(row)
      }
      row = []
      cell = ''
      continue
    }
    cell += ch
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim())
    if (row.some((c) => c.length > 0)) rows.push(row)
  }
  return rows
}

function normalizeHeader(cell: string): string {
  return cell
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
}

function makeColReader(headers: string[], cells: string[]) {
  const norm = headers.map(normalizeHeader)
  const consumed = new Set<number>()

  const col = (...names: string[]) => {
    const targets = names.map(normalizeHeader)
    for (const target of targets) {
      const exactIdx = norm.findIndex((h) => h === target)
      if (exactIdx >= 0) {
        consumed.add(exactIdx)
        return (cells[exactIdx] ?? '').trim()
      }
    }
    for (const target of targets) {
      if (target.length < 4) continue
      const partialIdx = norm.findIndex((h) => h.startsWith(target) || h.includes(target))
      if (partialIdx >= 0) {
        consumed.add(partialIdx)
        return (cells[partialIdx] ?? '').trim()
      }
    }
    return ''
  }

  const extraColumns = (): Record<string, string> => {
    const extras: Record<string, string> = {}
    for (let i = 0; i < headers.length; i += 1) {
      if (consumed.has(i)) continue
      const headerLabel = (headers[i] ?? '').trim()
      const val = (cells[i] ?? '').trim()
      if (!headerLabel || !val) continue
      const key = normalizeKeySlug(headerLabel)
      if (key) extras[key] = val
    }
    return extras
  }

  return { col, extraColumns, norm }
}

function nonEmptyCellCount(row: string[]): number {
  let count = 0
  for (const c of row) {
    if (c.trim().length > 0) count += 1
  }
  return count
}

function isSectionBannerRow(row: string[]): boolean {
  const nonEmpty = row.map((c) => c.trim()).filter(Boolean)
  if (nonEmpty.length !== 1) return false
  const text = nonEmpty[0]
  const norm = normalizeHeader(text)
  if (
    norm.includes('classificacao e arquetipos de npcs') ||
    norm.includes('arquetipos de npcs') ||
    norm.startsWith('catalogo ') ||
    norm.startsWith('observac') ||
    norm.startsWith('nota:') ||
    norm.startsWith('total:') ||
    norm.startsWith('legenda')
  ) {
    return true
  }
  // Título de seção em caixa alta com várias palavras em célula única
  if (text.length >= 16 && text === text.toUpperCase() && /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{4}/.test(text)) {
    return true
  }
  return false
}

const HEADER_SIGNATURES: Record<ReferenceKindId, { primary: string[]; support: string[] }> = {
  faith: {
    primary: ['religiao', 'catedral', 'fe', 'nome', 'name'],
    support: ['alinhamento', 'divindade', 'poder', 'regiao', 'perfil', 'descricao', 'caminho', 'faith_path'],
  },
  mortal_order: {
    primary: ['ordem', 'cacador', 'nome', 'name'],
    support: ['raca', 'classe', 'especializacoes', 'presas', 'equipamentos', 'descricao'],
  },
  monster_type: {
    primary: ['criatura', 'monstro', 'nome', 'name'],
    support: ['categoria', 'tipo', 'perigo', 'fases', 'hp', 'mana', 'classe', 'habilidades', 'habitat', 'fraquezas', 'descricao'],
  },
  equipment_type: {
    primary: ['equipamento', 'item', 'nome', 'name', 'tipo'],
    support: ['categoria', 'tipo', 'funcao', 'raridade', 'atributo', 'classe', 'preco', 'peso', 'oficio', 'materiais', 'descricao'],
  },
  subclass: {
    primary: ['subclasse', 'nome', 'name'],
    support: [
      'classe',
      'class_name',
      'tipo',
      'religiao',
      'funcao',
      'atributos',
      'dado hp',
      'dado mana',
      'dado ca',
      'iniciativa base',
      'iniciativa classe',
      'vida',
      'mana',
      'desbloqueio',
      'requisitos',
      'marco',
      'habilidades',
    ],
  },
  attribute: {
    primary: ['atributo', 'nome', 'name'],
    support: ['chave', 'grupo', 'categoria', 'definicao', 'o que mede', 'exemplo', 'exemplo na cronica', 'descricao'],
  },
  aptitude: {
    primary: ['aptidao', 'habilidade', 'nome', 'name'],
    support: ['categoria', 'grupo', 'tipo', 'definicao', 'descricao', 'atributo', 'exemplo', 'chave'],
  },
  ability: {
    primary: ['habilidade', 'especialidade', 'habilidade / especialidade', 'nome', 'name'],
    support: ['aptidao', 'chave', 'tipo', 'dado', 'requisito', 'efeito', 'atributo', 'grupo', 'habilidade-base', 'descricao', 'referencia'],
  },
  ready_skill: {
    primary: ['nome da habilidade', 'habilidade pronta', 'nome', 'name'],
    support: ['perfil', 'classes indicadas', 'especies indicadas', 'tipo de mecanica', 'limite de cargas', 'recurso acumulado', 'efeito'],
  },
  craft: {
    primary: ['oficio', 'profissao', 'nome', 'name'],
    support: ['familia', 'grupo', 'chave', 'competencia', 'aptidao', 'descricao', 'como aparece em jogo', 'situacao'],
  },
  resource: {
    primary: ['recurso', 'nome', 'name'],
    support: ['chave', 'grupo', 'categoria', 'regra', 'uso ou regra', 'descricao', 'formato'],
  },
  condition: {
    primary: ['condicao', 'nome', 'name'],
    support: ['chave', 'grupo', 'categoria', 'efeito', 'remocao', 'termino ou remocao', 'efeito ou significado', 'descricao'],
  },
  material: {
    primary: ['material', 'nome', 'item', 'name'],
    support: ['categoria', 'tipo', 'raridade', 'origem', 'regiao', 'oficio', 'preco', 'peso', 'descricao', 'propriedades', 'uso'],
  },
  npc: {
    primary: ['npc', 'nome', 'arquetipo', 'classificacao', 'titulo', 'name'],
    support: ['categoria', 'classificacao', 'tipo', 'papel', 'funcao', 'faccao', 'raca', 'regiao', 'descricao', 'comportamento', 'alinhamento', 'hp', 'nivel'],
  },
  race: {
    primary: ['raca', 'especie', 'nome', 'name'],
    support: ['categoria', 'tipo', 'subtipos', 'subtipo', 'jogavel', 'recursos', 'virtudes', 'tracos', 'fraquezas', 'descricao'],
  },
  vampire_clan: {
    primary: ['cla', 'nome', 'name'],
    support: ['categoria', 'grupo', 'tipo', 'epiteto', 'disciplinas', 'fraqueza', 'maldicao', 'descricao', 'perfil'],
  },
  bloodline: {
    primary: ['bloodline', 'linhagem', 'nome', 'name'],
    support: ['cla', 'cla pai', 'cla de origem', 'origem', 'epiteto', 'disciplinas', 'fraqueza', 'descricao'],
  },
  myth: {
    primary: ['conto', 'mito', 'titulo', 'lenda', 'nome', 'name'],
    support: ['categoria', 'tipo', 'regiao', 'origem', 'verdade', 'gancho', 'descricao', 'resumo', 'narrativa', 'texto'],
  },
  xp_rule: {
    primary: ['regra', 'tipo', 'patamar', 'nivel', 'faixa', 'acao', 'titulo', 'nome', 'categoria', 'name'],
    support: [
      'aplicacao',
      'bonus',
      'observacao',
      'fases',
      'perigo',
      'faixa xp',
      'uso',
      'classes',
      'habilidades',
      'armas',
      'xp',
      'xp base',
      'xp necessario',
      'xp total',
      'recompensa',
      'limite',
      'condicao',
      'formula',
      'descricao',
      'detalhe',
      'etapa',
    ],
  },
  magic: {
    primary: ['magia', 'tipo', 'nome', 'name'],
    support: ['descricao', 'description', 'categoria'],
  },
  relic: {
    primary: ['reliquia', 'tipo', 'nome', 'name'],
    support: ['descricao', 'description', 'categoria'],
  },
  grimoire: {
    primary: ['grimorio', 'magia', 'ritual', 'nome', 'name'],
    support: ['tipo de magia', 'tempo de recarga', 'funcao', 'restricao', 'categoria', 'descricao'],
  },
}

function matchesHeaderForKind(kind: ReferenceKindId, row: string[]): boolean {
  if (nonEmptyCellCount(row) < 2) return false
  const norm = row.map(normalizeHeader)
  const sig = HEADER_SIGNATURES[kind]
  const hasPrimary = norm.some((h) => sig.primary.includes(h))
  if (!hasPrimary) return false
  const supportHits = norm.filter((h) => sig.support.some((s) => h === s || (s.length >= 4 && h.includes(s)))).length
  return supportHits >= 1
}

function detectHeaderKindFromRow(row: string[]): ReferenceKindId | null {
  if (nonEmptyCellCount(row) < 2) return null
  const norm = row.map(normalizeHeader)
  // 1) Formato clássico do Compêndio (com coluna 'chave')
  if (norm.includes('chave') && norm.includes('atributo')) return 'attribute'
  if (norm.includes('chave') && norm.includes('habilidade')) return 'ability'
  if (norm.includes('chave') && norm.includes('oficio')) return 'craft'
  if (norm.includes('chave') && norm.includes('recurso')) return 'resource'
  if (norm.includes('chave') && norm.includes('condicao')) return 'condition'
  if (norm.includes('chave') && norm.includes('aptidao')) return 'aptitude'

  // 2) Assinaturas específicas da planilha v13 (ordem da mais específica para a mais genérica)
  if (norm.includes('subclasse') && (norm.includes('classe') || norm.includes('class_name'))) return 'subclass'
  if (norm.includes('religiao') && (norm.includes('alinhamento') || norm.includes('divindade'))) return 'faith'
  if (norm.includes('ordem') && (norm.includes('presas') || norm.includes('especializacoes'))) return 'mortal_order'
  if (norm.includes('criatura') && (norm.includes('perigo') || norm.includes('habitat') || norm.includes('fraquezas'))) {
    return 'monster_type'
  }
  if (
    norm.includes('nome da habilidade') &&
    (norm.includes('classes indicadas') || norm.includes('recurso acumulado') || norm.includes('perfil'))
  ) {
    return 'ready_skill'
  }
  if (
    (norm.includes('grimorio') || norm.includes('tipo de magia')) &&
    (norm.includes('tempo de recarga') || norm.includes('funcao') || norm.includes('restricao'))
  ) {
    return 'grimoire'
  }
  if (norm.includes('equipamento') && (norm.includes('categoria') || norm.includes('raridade') || norm.includes('preco'))) {
    return 'equipment_type'
  }
  if (
    (norm.includes('cura hp') || norm.includes('cura mana') || norm.includes('cura sangue')) &&
    (norm.includes('nome') || norm.includes('item') || norm.includes('consumivel') || norm.includes('equipamento'))
  ) {
    return 'equipment_type'
  }
  if (norm.includes('bloodline')) return 'bloodline'
  if (norm.includes('cla') && (norm.includes('disciplinas') || norm.includes('epiteto') || norm.includes('fraqueza'))) {
    return 'vampire_clan'
  }
  if (norm.includes('aptidao') && (norm.includes('efeito') || norm.includes('dado') || norm.includes('habilidade') || norm.includes('especialidade'))) {
    return 'ability'
  }
  if (norm.includes('aptidao')) return 'aptitude'
  if (norm.includes('oficio') && (norm.includes('familia') || norm.includes('grupo'))) return 'craft'
  if (norm.includes('atributo') && (norm.includes('definicao') || norm.includes('exemplo'))) return 'attribute'
  if (norm.includes('recurso') && norm.includes('regra')) return 'resource'
  if (norm.includes('condicao') && (norm.includes('efeito') || norm.includes('remocao'))) return 'condition'
  if (norm.includes('material')) return 'material'
  if (norm.includes('raca') && (norm.includes('subtipos') || norm.includes('subtipo') || norm.includes('descricao'))) {
    return 'race'
  }
  if (norm.includes('npc') || norm.includes('arquetipo')) return 'npc'
  if (norm.includes('conto') || norm.includes('mito')) return 'myth'
  if (xpSectionOf(row)) return 'xp_rule'

  return null
}

/** A aba Descrição é índice. Não vira catálogo. */
export function isCatalogIndexSheet(sheetName: string): boolean {
  const cleaned = normalizeHeader(sheetName)
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim()
  return cleaned === 'descricao' || cleaned.startsWith('descricao geral')
}

export function xpSectionOf(row: string[]): 'regra' | 'tipo' | 'patamar' | null {
  const norm = row.map(normalizeHeader)
  if (norm.includes('regra') && norm.includes('aplicacao') && (norm.includes('bonus') || norm.includes('observacao'))) {
    return 'regra'
  }
  if (norm.includes('tipo') && norm.includes('fases') && norm.includes('perigo')) return 'tipo'
  if (norm.includes('patamar') && norm.includes('classes') && norm.includes('habilidades')) return 'patamar'
  return null
}

function isIndexIdentityRow(row: string[]): boolean {
  const first = normalizeHeader(row.find((cell) => cell.trim()) ?? '')
  if (!first) return false
  if (first === 'total de registros' || first === 'aba do catalogo' || first.startsWith('descricao geral')) return true
  return Boolean(SHEET_NAME_TO_KIND[first])
}

function setIf(obj: Record<string, unknown>, key: string, value: string | undefined) {
  if (value && value.trim()) obj[key] = value.trim()
}

function cleanImportText(raw: string): string {
  return raw
    .replace(/\s*\(\s*([^)]*)\s*\)/g, (_m, inner: string) => (inner.trim() ? ` — ${inner.trim()}` : ''))
    .replace(/\s*\/\s*/g, ' e ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function joinParts(parts: Array<[string, string]>): string {
  return parts
    .filter(([, value]) => Boolean(value && value.trim()))
    .map(([label, value]) => `${cleanImportText(label)}: ${cleanImportText(value.trim())}`)
    .join(' · ')
}

function mapRowForKind(
  kind: ReferenceKindId,
  headers: string[],
  cells: string[],
  context?: { npcSection?: 'campanha' | 'arquetipo'; xpSection?: 'regra' | 'tipo' | 'patamar' },
): ParsedReferenceDraft | null {
  const { col, extraColumns } = makeColReader(headers, cells)
  const metadata: Record<string, unknown> = {}

  const mergeExtras = () => {
    const extras = extraColumns()
    for (const [k, v] of Object.entries(extras)) {
      if (!(k in metadata)) metadata[k] = v
    }
  }

  switch (kind) {
    case 'faith': {
      const alignment = col('alinhamento', 'caminho', 'faith_path', 'path')
      const name = col('religiao', 'catedral', 'fe', 'nome', 'name', 'tipo')
      const deity = col('divindade', 'entidade', 'deus')
      const power = col('poder', 'dons', 'bencao', 'milagre')
      const region = col('regiao', 'territorio', 'origem')
      const profile = col('perfil', 'dogma', 'preceitos')
      const rawDesc = col('descricao', 'description', 'resumo')
      if (!name) return null
      setIf(metadata, 'alignment', alignment)
      setIf(metadata, 'deity', deity)
      setIf(metadata, 'power', power)
      setIf(metadata, 'region', region)
      setIf(metadata, 'profile', profile)
      mergeExtras()
      const description =
        rawDesc ||
        joinParts([
          ['Divindade', deity],
          ['Poder', power],
          ['Região', region],
          ['Perfil', profile],
        ])
      return {
        name,
        description,
        className: '',
        faithPath: normalizeFaithPathValue(alignment),
        groupName: alignment || region || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'mortal_order': {
      const name = col('ordem', 'cacador', 'nome', 'name', 'tipo')
      const race = col('raca', 'especie')
      const suggestedClass = col('classe', 'classe sugerida')
      const specializations = col('especializacoes', 'especializacao')
      const prey = col('presas', 'alvo', 'alvos')
      const equipment = col('equipamentos', 'equipamento', 'armas')
      const rawDesc = col('descricao', 'description', 'resumo')
      if (!name) return null
      setIf(metadata, 'race', race)
      setIf(metadata, 'suggestedClass', suggestedClass)
      setIf(metadata, 'specializations', specializations)
      setIf(metadata, 'prey', prey)
      setIf(metadata, 'equipment', equipment)
      mergeExtras()
      const description =
        rawDesc ||
        joinParts([
          ['Classe', suggestedClass],
          ['Presas', prey],
          ['Especializações', specializations],
          ['Equipamentos', equipment],
        ])
      return {
        name,
        description,
        className: '',
        faithPath: '',
        groupName: suggestedClass || race || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'monster_type': {
      const name = col('criatura', 'monstro', 'nome', 'name', 'tipo')
      const category = col('categoria', 'grupo')
      const type = col('tipo', 'subtipo')
      const danger = col('perigo', 'ameaca', 'nivel de ameaca')
      const phases = col('fases', 'fase')
      const hp = col('hp', 'vida')
      const mana = col('mana', 'energia')
      const suggestedClass = col('classe')
      const abilities = col('habilidades', 'poderes')
      const weapons = col('armas', 'ataques')
      const region = col('regiao')
      const habitat = col('habitat', 'local')
      const stage = col('etapa', 'camada', 'ato')
      const rawDesc = col('descricao', 'description')
      const loot = col('ganhos', 'espolios', 'drop', 'drops', 'recompensa')
      const baseXp = col('xp base')
      const xp1to5 = col('xp 1-5 jogadores', 'xp 1 a 5 jogadores', 'xp jogadores')
      const xp1 = col('xp 1 jogador')
      const xp2 = col('xp 2 jogadores')
      const xp3 = col('xp 3 jogadores')
      const xp4 = col('xp 4 jogadores')
      const xp5 = col('xp 5 jogadores')
      const origin = col('origem')
      const signs = col('sinais', 'indicios', 'rastros')
      const weaknesses = col('fraquezas', 'fraqueza', 'vulnerabilidades')
      const size = col('tamanho', 'porte')
      const speed = col('velocidade', 'deslocamento')
      const senses = col('sentidos')
      const statFor = col('for', 'forca')
      const statDes = col('des', 'destreza')
      const statVig = col('vig', 'vigor')
      const statInt = col('int', 'inteligencia')
      const statSab = col('sab', 'sabedoria')
      const statCar = col('car', 'carisma')
      const defenseNote = col('defesa e armadura', 'defesa', 'armadura')
      const primaryAttackName = col('ataque principal')
      const primaryAttackDesc = col('descricao ataque principal')
      const secondaryAttackName = col('ataque secundario')
      const secondaryAttackDesc = col('descricao ataque secundario')
      const sceneTrigger = col('gatilho de cena', 'gatilho')
      const passiveTraits = col('tracos passivos')
      const phase2Posture = col('postura fase 2', 'fase 2')
      const resistances = col('resistencias', 'imunidades')
      const publishToPlayers = col('publicar para jogadores', 'publicar')
      if (!name) return null
      setIf(metadata, 'category', category)
      setIf(metadata, 'type', type)
      setIf(metadata, 'danger', danger)
      setIf(metadata, 'phases', phases)
      setIf(metadata, 'hp', hp)
      setIf(metadata, 'mana', mana)
      setIf(metadata, 'suggestedClass', suggestedClass)
      setIf(metadata, 'abilities', abilities)
      setIf(metadata, 'weapons', weapons)
      setIf(metadata, 'region', region)
      setIf(metadata, 'habitat', habitat)
      setIf(metadata, 'stage', stage)
      setIf(metadata, 'loot', loot)
      setIf(metadata, 'baseXp', baseXp)
      setIf(metadata, 'xp1to5Players', xp1to5)
      setIf(metadata, 'xp1Player', xp1)
      setIf(metadata, 'xp2Players', xp2)
      setIf(metadata, 'xp3Players', xp3)
      setIf(metadata, 'xp4Players', xp4)
      setIf(metadata, 'xp5Players', xp5)
      setIf(metadata, 'origin', origin)
      setIf(metadata, 'signs', signs)
      setIf(metadata, 'weaknesses', weaknesses)
      setIf(metadata, 'size', size)
      setIf(metadata, 'speed', speed)
      setIf(metadata, 'senses', senses)
      setIf(metadata, 'statFor', statFor)
      setIf(metadata, 'statDes', statDes)
      setIf(metadata, 'statVig', statVig)
      setIf(metadata, 'statInt', statInt)
      setIf(metadata, 'statSab', statSab)
      setIf(metadata, 'statCar', statCar)
      setIf(metadata, 'defenseNote', defenseNote)
      setIf(metadata, 'primaryAttackName', primaryAttackName)
      setIf(metadata, 'primaryAttackDesc', primaryAttackDesc)
      setIf(metadata, 'secondaryAttackName', secondaryAttackName)
      setIf(metadata, 'secondaryAttackDesc', secondaryAttackDesc)
      setIf(metadata, 'sceneTrigger', sceneTrigger)
      setIf(metadata, 'passiveTraits', passiveTraits)
      setIf(metadata, 'phase2Posture', phase2Posture)
      setIf(metadata, 'resistances', resistances)
      setIf(metadata, 'publishToPlayers', publishToPlayers)
      mergeExtras()
      const description = cleanImportText(
        rawDesc ||
          joinParts([
            ['Perigo', danger],
            ['Habitat', habitat],
            ['Fraquezas', weaknesses],
          ]),
      )
      return {
        name: cleanImportText(name),
        description,
        className: '',
        faithPath: '',
        groupName: cleanImportText(category || type || '') || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'equipment_type':
    case 'grimoire': {
      const name = col('equipamento', 'consumivel', 'item', 'grimorio', 'magia', 'reliquia', 'nome', 'name')
      const category = col('categoria', 'grupo')
      const type = col('tipo', 'subtipo')
      const role = col('funcao', 'uso')
      const rarity = col('raridade')
      const attribute = col('atributo', 'atributos')
      const suggestedClass = col('classe')
      const ability = col('habilidade', 'efeito')
      const restriction = col('restricao', 'requisito')
      const price = col('preco', 'valor', 'custo')
      const hands = col('maos', 'empunhadura')
      const size = col('porte', 'tamanho')
      const weight = col('peso')
      const storage = col('armazenamento', 'espaco', 'slots')
      const evolution = col('evolucao', 'melhoria')
      const craft = col('oficio', 'profissao')
      const materials = col('materiais', 'material')
      const rawDesc = col('descricao', 'description')
      const healHp = col('cura hp', 'hp')
      const healMana = col('cura mana', 'mana')
      const healBlood = col('cura sangue', 'sangue')
      const magicType = col('tipo de magia')
      const cooldown = col('tempo de recarga', 'recarga')
      const relicAmuletType = col('tipo de reliquia', 'tipo de amuleto')
      const stock = col('estoque', 'quantidade')
      const durability = col('durabilidade')
      const classification = col('classificacao')
      const publishToPlayers = col('publicar para jogadores', 'publicar')
      const fallbackName = name || type
      if (!fallbackName) return null
      setIf(metadata, 'category', category || (kind === 'grimoire' ? 'Magia' : ''))
      setIf(metadata, 'type', type)
      setIf(metadata, 'role', role)
      setIf(metadata, 'rarity', rarity)
      setIf(metadata, 'attribute', attribute)
      setIf(metadata, 'suggestedClass', suggestedClass)
      setIf(metadata, 'ability', ability)
      setIf(metadata, 'restriction', restriction)
      setIf(metadata, 'price', price)
      setIf(metadata, 'hands', hands)
      setIf(metadata, 'size', size)
      setIf(metadata, 'weight', weight)
      setIf(metadata, 'storage', storage)
      setIf(metadata, 'evolution', evolution)
      setIf(metadata, 'craft', craft)
      setIf(metadata, 'materials', materials)
      setIf(metadata, 'healHp', healHp)
      setIf(metadata, 'healMana', healMana)
      setIf(metadata, 'healBlood', healBlood)
      setIf(metadata, 'magicType', magicType)
      setIf(metadata, 'cooldown', cooldown)
      setIf(metadata, 'relicAmuletType', relicAmuletType)
      setIf(metadata, 'stock', stock)
      setIf(metadata, 'durability', durability)
      setIf(metadata, 'classification', classification)
      setIf(metadata, 'publishToPlayers', publishToPlayers)
      mergeExtras()
      const description = cleanImportText(
        rawDesc ||
          joinParts([
            ['Função', role],
            ['Habilidade', ability],
            ['Restrição', restriction],
          ]),
      )
      return {
        name: cleanImportText(fallbackName),
        description,
        className: cleanImportText(suggestedClass),
        faithPath: '',
        groupName: cleanImportText(category || type || (kind === 'grimoire' ? 'Magia' : '')) || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'subclass': {
      const className = col('classe', 'class_name')
      const name = col('subclasse', 'nome', 'name', 'tipo')
      const type = col('tipo', 'categoria')
      const religion = col('religiao', 'fe', 'alinhamento')
      const role = col('funcao', 'papel')
      const focusAttributes = col('atributos', 'atributo')
      const hpDieRaw = col('dado hp', 'dado_hp', 'hp_die')
      const manaDieRaw = col('dado mana', 'dado_mana', 'mana_die')
      const caDieRaw = col('dado ca base', 'dado ca', 'dado_ca', 'ca_die')
      const initiativeBase = col('iniciativa base', 'iniciativa (regra unica)', 'iniciativa regra unica', 'iniciativa_base')
      const initiativeClass = col('iniciativa classe', 'iniciativa (por classe)', 'iniciativa por classe', 'iniciativa_classe')
      const hp = col('vida', 'hp')
      const mana = col('mana')
      const equipment = col('equipamento', 'equipamentos')
      const unlockLevel = col('desbloqueio', 'nivel', 'nivel de desbloqueio')
      const requirements = col('requisitos', 'requisito')
      const milestone = col('marco', 'marco narrativo')
      const specialization = col('especializacao', 'especializacoes')
      const skills = col('habilidades', 'poderes')
      const rawDesc = col('descricao', 'description')
      if (!name) return null
      setIf(metadata, 'type', type)
      setIf(metadata, 'religion', religion)
      setIf(metadata, 'role', role)
      setIf(metadata, 'focusAttributes', focusAttributes)
      setIf(metadata, 'hpDie', normalizeDieNotation(hpDieRaw) ?? hpDieRaw)
      setIf(metadata, 'manaDie', normalizeDieNotation(manaDieRaw) ?? manaDieRaw)
      setIf(metadata, 'caDie', normalizeDieNotation(caDieRaw) ?? caDieRaw)
      setIf(metadata, 'initiativeBase', initiativeBase)
      setIf(metadata, 'initiativeClass', initiativeClass)
      setIf(metadata, 'hp', hp)
      setIf(metadata, 'mana', mana)
      setIf(metadata, 'equipment', equipment)
      setIf(metadata, 'unlockLevel', unlockLevel)
      setIf(metadata, 'requirements', requirements)
      setIf(metadata, 'milestone', milestone)
      setIf(metadata, 'specialization', specialization)
      setIf(metadata, 'skills', skills)
      mergeExtras()
      const description =
        rawDesc ||
        joinParts([
          ['Função', role],
          ['Religião', religion],
          ['Atributos', focusAttributes],
          ['Requisitos', requirements],
          ['Marco', milestone],
          ['Especialização', specialization],
        ])
      return {
        name,
        description,
        className,
        faithPath: '',
        groupName: type || religion || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'ready_skill': {
      const itemKey = col('chave', 'item_key', 'key')
      const name = col('nome da habilidade', 'habilidade pronta', 'nome', 'name')
      const profile = col('perfil', 'grupo', 'categoria')
      const indicatedClasses = col('classes indicadas', 'classe', 'classes')
      const indicatedSpecies = col('especies indicadas', 'especie', 'especies')
      const mechanicType = col('tipo de mecanica', 'mecanica', 'tipo')
      const die = col('dado', 'parada')
      const suggestedAttribute = col('atributo principal', 'atributo')
      const bonusText = col('bonus inteiro', 'bonus')
      const maxChargesRaw = col('limite de cargas', 'cargas')
      const resourceName = col('recurso acumulado', 'recurso')
      const usageCost = col('custo de uso', 'custo')
      const usageTiming = col('momento de uso', 'momento')
      const rawDesc = col('descricao', 'description')
      const effect = col('efeito', 'como funciona')
      if (!name && !itemKey) return null
      setIf(metadata, 'profile', cleanImportText(profile))
      setIf(metadata, 'indicatedClasses', cleanImportText(indicatedClasses))
      setIf(metadata, 'indicatedSpecies', cleanImportText(indicatedSpecies))
      setIf(metadata, 'mechanicType', cleanImportText(mechanicType))
      setIf(metadata, 'die', normalizeDieNotation(die) ?? cleanImportText(die))
      setIf(metadata, 'suggestedAttribute', cleanImportText(suggestedAttribute))
      setIf(metadata, 'bonusText', cleanImportText(bonusText))
      const maxChargesParsed = Number(maxChargesRaw)
      if (Number.isFinite(maxChargesParsed) && maxChargesParsed >= 0) {
        metadata.maxCharges = Math.floor(maxChargesParsed)
      }
      setIf(metadata, 'resourceName', cleanImportText(resourceName))
      setIf(metadata, 'usageCost', cleanImportText(usageCost))
      setIf(metadata, 'usageTiming', cleanImportText(usageTiming))
      setIf(metadata, 'effect', cleanImportText(effect))
      setIf(metadata, 'rawDescription', cleanImportText(rawDesc))
      mergeExtras()
      return {
        name: cleanImportText(name || itemKey),
        description: cleanImportText(rawDesc || effect || name),
        className: cleanImportText(indicatedClasses),
        faithPath: '',
        itemKey: itemKey || normalizeKeySlug(name) || undefined,
        groupName: cleanImportText(profile || mechanicType) || undefined,
        status: 'approved',
        era: 'medieval',
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'aptitude': {
      const itemKey = col('chave', 'item_key', 'key')
      const name = col('aptidao', 'habilidade', 'nome', 'name')
      const groupRaw = col('categoria', 'grupo', 'tipo')
      const description = col('definicao', 'descricao', 'uso em jogo', 'description')
      const example = col('exemplo', 'exemplo na cronica')
      const attribute = col('atributo', 'atributo sugerido')
      const statusRaw = col('situacao', 'status')
      const eraRaw = col('ambientacao', 'era', 'epoca')
      if (!name && !itemKey) return null
      setIf(metadata, 'example', example)
      setIf(metadata, 'suggestedAttribute', attribute)
      mergeExtras()
      return {
        name,
        description,
        className: '',
        faithPath: '',
        itemKey: itemKey || normalizeKeySlug(name) || undefined,
        groupName: groupRaw.trim() || undefined,
        status: statusRaw ? normalizeStatusValue(statusRaw) : 'approved',
        era: eraRaw ? normalizeEraValue(eraRaw) : 'medieval',
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'attribute':
    case 'ability':
    case 'craft':
    case 'resource':
    case 'condition': {
      const itemKey = col('chave', 'item_key', 'key')
      const name =
        kind === 'attribute'
          ? col('atributo', 'nome', 'name')
          : kind === 'ability'
            ? col('habilidade / especialidade', 'habilidade', 'especialidade', 'nome', 'name')
            : kind === 'craft'
              ? col('oficio', 'profissao', 'nome', 'name')
              : kind === 'resource'
                ? col('recurso', 'nome', 'name')
                : col('condicao', 'nome', 'name')
      if (!name && !itemKey) return null

      const groupRaw =
        kind === 'craft'
          ? col('familia', 'grupo', 'categoria', 'group_name', 'group')
          : col('grupo', 'categoria', 'familia', 'tipo', 'group_name', 'group')

      const aptitudeRaw =
        kind === 'ability'
          ? col('aptidao', 'habilidade-base', 'competencia', 'parent_key')
          : kind === 'craft'
            ? col('competencia', 'aptidao', 'habilidade-base', 'parent_key')
            : col('parent_key', 'habilidade-base')

      const typeCol = col('tipo')
      const statusRaw = col('situacao', 'status')
      const eraRaw = col('ambientacao', 'era', 'epoca')
      const die = col('dado', 'parada')
      const requirement = col('requisito', 'requisitos', 'pre-requisito')
      const effect = col('efeito', 'efeito ou significado')
      const rule = col('regra', 'uso ou regra')
      const removalRule = col('remocao', 'termino ou remocao', 'cura', 'alivio')
      const definition = col('definicao', 'o que mede')
      const example = col('exemplo', 'exemplo na cronica', 'example')
      const scoreRange = col('pontuacao', 'escala', 'score_range')
      const suggestedAttribute = col('atributo', 'atributo sugerido', 'suggested_attribute')
      const format = col('formato', 'format')
      const targetScope = col('aplicacao', 'alvo / aplicacao', 'alvo', 'target_scope')
      const codeBinding = col('vinculo no codigo', 'code_binding')
      const screensRaw = col('telas', 'screens')
      const rawDesc = col('uso em jogo', 'como aparece em jogo', 'descricao', 'description')
      const reference = col('referencia')

      const description = cleanImportText(
        kind === 'attribute'
          ? definition || rawDesc
          : kind === 'ability'
            ? rawDesc || effect || definition
            : kind === 'resource'
              ? rule || rawDesc || effect
              : kind === 'condition'
                ? effect || rawDesc
                : rawDesc || definition || effect,
      )

      if (aptitudeRaw) setIf(metadata, 'aptitudeName', cleanImportText(aptitudeRaw))
      setIf(metadata, 'reference', cleanImportText(reference))
      setIf(metadata, 'rawDescription', cleanImportText(rawDesc))
      setIf(metadata, 'type', cleanImportText(typeCol))
      setIf(metadata, 'die', cleanImportText(die))
      setIf(metadata, 'requirement', cleanImportText(requirement))
      setIf(metadata, 'effect', cleanImportText(effect))
      setIf(metadata, 'rule', cleanImportText(rule))
      setIf(metadata, 'removalRule', cleanImportText(removalRule))
      setIf(metadata, 'example', cleanImportText(example))
      setIf(metadata, 'scoreRange', cleanImportText(scoreRange))
      setIf(metadata, 'suggestedAttribute', cleanImportText(suggestedAttribute))
      setIf(metadata, 'format', cleanImportText(format))
      setIf(metadata, 'targetScope', cleanImportText(targetScope))
      setIf(metadata, 'codeBinding', codeBinding)
      if (screensRaw) {
        const screens = screensRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (screens.length) metadata.screens = screens
      }
      mergeExtras()

      const inferredStatus = statusRaw
        ? normalizeStatusValue(statusRaw)
        : kind === 'ability' && typeCol && normalizeHeader(typeCol).includes('especialidade')
          ? 'specialty'
          : 'approved'

      const parentKey =
        kind === 'craft'
          ? normalizeCraftCompetenceKey(aptitudeRaw)
          : aptitudeRaw
            ? aptitudeRaw.includes('_') || /^[a-z0-9_]+$/.test(aptitudeRaw)
              ? aptitudeRaw
              : normalizeKeySlug(aptitudeRaw)
            : ''
      if (kind === 'craft' && parentKey) {
        metadata.competenceKey = parentKey
        if (aptitudeRaw && aptitudeRaw !== parentKey) {
          metadata.rawCompetence = aptitudeRaw
        }
      }

      return {
        name,
        description,
        className: '',
        faithPath: '',
        itemKey: itemKey || undefined,
        groupName: normalizeGroupForKind(kind, groupRaw),
        status: inferredStatus,
        parentKey: parentKey || undefined,
        era: normalizeEraValue(eraRaw),
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'material': {
      const name = col('material', 'nome', 'item', 'name')
      const category = col('categoria', 'tipo', 'grupo')
      const rarity = col('raridade')
      const purpose = col('finalidade')
      const origin = col('origem', 'fonte', 'extracao')
      const region = col('regiao', 'habitat', 'local')
      const location = col('localizacao', 'local')
      const acquisition = col('obtencao')
      const craft = col('oficio', 'oficios', 'uso em oficio')
      const application = col('aplicacao', 'uso')
      const price = col('preco', 'valor')
      const weight = col('peso')
      const stock = col('estoque', 'quantidade')
      const properties = col('propriedades', 'efeito', 'uso')
      const rawDesc = col('descricao', 'description')
      const publishToPlayers = col('publicar para jogadores', 'publicar')
      if (!name) return null
      setIf(metadata, 'category', cleanImportText(category))
      setIf(metadata, 'rarity', cleanImportText(rarity))
      setIf(metadata, 'purpose', cleanImportText(purpose))
      setIf(metadata, 'origin', cleanImportText(origin || acquisition))
      setIf(metadata, 'acquisition', cleanImportText(acquisition))
      setIf(metadata, 'region', cleanImportText(region))
      setIf(metadata, 'location', cleanImportText(location))
      setIf(metadata, 'craft', cleanImportText(craft))
      setIf(metadata, 'application', cleanImportText(application))
      setIf(metadata, 'price', cleanImportText(price))
      setIf(metadata, 'weight', cleanImportText(weight))
      setIf(metadata, 'stock', stock)
      setIf(metadata, 'properties', cleanImportText(properties))
      setIf(metadata, 'rawDescription', cleanImportText(rawDesc))
      setIf(metadata, 'publishToPlayers', cleanImportText(publishToPlayers))
      mergeExtras()
      const description = cleanImportText(
        rawDesc || properties || application || joinParts([['Origem', origin || acquisition], ['Aplicação', application || craft]]),
      )
      return {
        name: cleanImportText(name),
        description,
        className: '',
        faithPath: '',
        groupName: cleanImportText(category || rarity || '') || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'npc': {
      const npcSection = context?.npcSection ?? 'campanha'
      const name =
        npcSection === 'arquetipo'
          ? col('nome', 'arquetipo', 'classificacao', 'tipo', 'titulo', 'name')
          : col('npc', 'nome', 'arquetipo', 'titulo', 'name')
      const classification = col('classificacao', 'grupo', 'categoria', 'tipo', 'faccao')
      const tableType = col('tabela')
      const role = col('funcao', 'papel', 'ocupacao', 'oficio')
      const race = col('raca', 'especie')
      const session = col('sessao')
      const suggestedClass = col('classe')
      const importance = col('importancia')
      const relation = col('relacao')
      const organization = col('organizacao', 'faccao')
      const clan = col('cla', 'linhagem', 'ordem')
      const region = col('regiao')
      const location = col('local', 'residencia')
      const level = col('nivel')
      const alignment = col('alinhamento', 'fe', 'religiao')
      const behavior = col('comportamento', 'personalidade', 'motivacao')
      const statusVal = col('status')
      const secret = col('segredo')
      const hp = col('hp', 'vida')
      const mana = col('mana')
      const attributes = col('atributos')
      const abilities = col('habilidades', 'pericias')
      const rawDesc = col('descricao', 'description', 'resumo', 'perfil', 'notas')
      if (!name) return null
      metadata.npcSection = npcSection
      setIf(metadata, 'classification', cleanImportText(classification))
      setIf(metadata, 'table', cleanImportText(tableType))
      setIf(metadata, 'role', cleanImportText(role))
      setIf(metadata, 'race', cleanImportText(race))
      setIf(metadata, 'session', cleanImportText(session))
      setIf(metadata, 'suggestedClass', cleanImportText(suggestedClass))
      setIf(metadata, 'importance', cleanImportText(importance))
      setIf(metadata, 'relation', cleanImportText(relation))
      setIf(metadata, 'organization', cleanImportText(organization))
      setIf(metadata, 'clan', cleanImportText(clan))
      setIf(metadata, 'region', cleanImportText(region))
      setIf(metadata, 'location', cleanImportText(location))
      setIf(metadata, 'level', level)
      setIf(metadata, 'alignment', cleanImportText(alignment))
      setIf(metadata, 'behavior', cleanImportText(behavior))
      setIf(metadata, 'lifeStatus', cleanImportText(statusVal))
      setIf(metadata, 'secret', cleanImportText(secret))
      setIf(metadata, 'hp', hp)
      setIf(metadata, 'mana', mana)
      setIf(metadata, 'attributes', cleanImportText(attributes))
      setIf(metadata, 'abilities', cleanImportText(abilities))
      mergeExtras()
      const description = cleanImportText(
        rawDesc ||
          joinParts([
            ['Função', role],
            ['Raça', race],
            ['Região', region],
            ['Comportamento', behavior],
          ]),
      )
      const defaultGroup = npcSection === 'arquetipo' ? 'Arquétipo' : 'Campanha'
      return {
        name: cleanImportText(name),
        description,
        className: cleanImportText(suggestedClass),
        faithPath: '',
        groupName: cleanImportText(classification || tableType || defaultGroup),
        metadata,
      }
    }

    case 'race': {
      const name = col('raca', 'especie', 'nome', 'name')
      const category = col('categoria', 'tipo', 'grupo', 'origem')
      const subtypes = col('subtipos', 'subtipo', 'variantes', 'linhagens')
      const playable = col('jogavel', 'disponibilidade', 'status')
      const resources = col('recursos', 'reservas', 'recurso')
      const virtues = col('virtudes')
      const traits = col('tracos', 'caracteristicas', 'habilidades', 'bonus')
      const weaknesses = col('fraquezas', 'fraqueza', 'restricoes')
      const rawDesc = col('descricao', 'description', 'resumo')
      if (!name) return null
      setIf(metadata, 'category', category)
      setIf(metadata, 'subtypes', subtypes)
      setIf(metadata, 'playable', playable)
      setIf(metadata, 'resources', resources)
      setIf(metadata, 'virtues', virtues)
      setIf(metadata, 'traits', traits)
      setIf(metadata, 'weaknesses', weaknesses)
      mergeExtras()
      const description =
        rawDesc ||
        joinParts([
          ['Subtipos', subtypes],
          ['Recursos', resources],
          ['Traços', traits],
        ])
      return {
        name,
        description,
        className: '',
        faithPath: '',
        groupName: category || playable || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'vampire_clan': {
      const name = col('cla', 'nome', 'linhagem', 'name')
      const tier = col('categoria', 'grupo', 'tipo', 'hierarquia', 'status')
      const epithet = col('epiteto', 'alcunha', 'titulo')
      const disciplines = col('disciplinas', 'poderes')
      const weakness = col('fraqueza', 'maldicao', 'defeito', 'bane')
      const faction = col('faccao', 'seita', 'alinhamento')
      const rawDesc = col('descricao', 'description', 'perfil', 'resumo')
      if (!name) return null
      setIf(metadata, 'tier', tier)
      setIf(metadata, 'epithet', epithet)
      setIf(metadata, 'disciplines', disciplines)
      setIf(metadata, 'weakness', weakness)
      setIf(metadata, 'faction', faction)
      mergeExtras()
      const description =
        rawDesc ||
        joinParts([
          ['Epíteto', epithet],
          ['Disciplinas', disciplines],
          ['Fraqueza', weakness],
        ])
      return {
        name,
        description,
        className: '',
        faithPath: '',
        groupName: tier || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'bloodline': {
      const name = col('bloodline', 'linhagem', 'nome', 'name')
      const parentClan = col('cla pai', 'cla de origem', 'cla', 'origem')
      const epithet = col('epiteto', 'alcunha', 'titulo')
      const disciplines = col('disciplinas', 'poderes')
      const weakness = col('fraqueza', 'maldicao', 'defeito')
      const rarity = col('raridade', 'categoria', 'tipo')
      const rawDesc = col('descricao', 'description', 'perfil', 'resumo')
      if (!name) return null
      setIf(metadata, 'parentClan', parentClan)
      setIf(metadata, 'epithet', epithet)
      setIf(metadata, 'disciplines', disciplines)
      setIf(metadata, 'weakness', weakness)
      setIf(metadata, 'rarity', rarity)
      mergeExtras()
      const description =
        rawDesc ||
        joinParts([
          ['Clã de origem', parentClan],
          ['Disciplinas', disciplines],
          ['Fraqueza', weakness],
        ])
      return {
        name,
        description,
        className: '',
        faithPath: '',
        groupName: parentClan || rarity || undefined,
        parentKey: parentClan ? normalizeKeySlug(parentClan) : undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'myth': {
      const name = col('conto', 'mito', 'titulo', 'lenda', 'nome', 'name')
      const category = col('categoria', 'tipo', 'tema')
      const region = col('regiao', 'origem', 'local')
      const truth = col('verdade', 'fato', 'segredo')
      const hook = col('gancho', 'uso em mesa', 'aventura')
      const rawDesc = col('descricao', 'texto', 'narrativa', 'historia', 'resumo', 'description')
      if (!name) return null
      setIf(metadata, 'category', category)
      setIf(metadata, 'region', region)
      setIf(metadata, 'truth', truth)
      setIf(metadata, 'hook', hook)
      mergeExtras()
      return {
        name,
        description: rawDesc || joinParts([['Região', region], ['Gancho', hook]]),
        className: '',
        faithPath: '',
        groupName: category || region || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'xp_rule': {
      const section = context?.xpSection ?? 'regra'
      const name =
        section === 'tipo'
          ? col('tipo', 'nome', 'name')
          : section === 'patamar'
            ? col('patamar', 'nome', 'name')
            : col('regra', 'nivel', 'acao', 'evento', 'titulo', 'nome', 'name')
      const application = col('aplicacao')
      const bonusText = section === 'regra' ? col('bonus') : ''
      const note = col('observacao', 'uso')
      const phases = col('fases')
      const danger = col('perigo')
      const xpRange = col('faixa xp')
      const classes = col('classes')
      const skills = col('habilidades')
      const weapons = col('armas')
      if (!name || normalizeHeader(name) === 'total de registros') return null
      if (name.trim().startsWith('=')) return null
      setIf(metadata, 'xpSection', section)
      setIf(metadata, 'unit', section === 'regra' ? 'modificador' : section === 'tipo' ? 'faixa' : 'patamar')
      setIf(metadata, 'application', application)
      if (bonusText && !bonusText.startsWith('=') && bonusText !== '—') setIf(metadata, 'bonusText', bonusText)
      setIf(metadata, 'note', note)
      setIf(metadata, 'phases', phases)
      setIf(metadata, 'danger', danger)
      if (xpRange && !xpRange.startsWith('=')) setIf(metadata, 'xpRange', xpRange)
      setIf(metadata, 'classes', classes)
      setIf(metadata, 'skills', skills)
      setIf(metadata, 'weapons', weapons)
      mergeExtras()
      const description =
        section === 'tipo'
          ? joinParts([
              ['Fases', phases],
              ['Perigo', danger],
              ['Faixa', xpRange],
              ['Uso', note],
            ])
          : section === 'patamar'
            ? joinParts([
                ['Classes', classes],
                ['Habilidades', skills],
                ['Armas', weapons],
                ['Aplicação', application],
              ])
            : joinParts([
                ['Aplicação', application],
                ['Bônus', bonusText],
                ['Observação', note],
              ])
      return {
        name,
        description,
        className: '',
        faithPath: '',
        groupName: section,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }

    case 'magic':
    case 'relic':
    default: {
      const name = col('nome', 'name', 'tipo', 'magia', 'reliquia')
      const description = col('descricao', 'description')
      const group = col('categoria', 'grupo', 'tipo')
      if (!name) return null
      mergeExtras()
      return {
        name,
        description,
        className: '',
        faithPath: '',
        groupName: group && group !== name ? group : undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
      }
    }
  }
}

/**
 * Extrai registros de uma grade (aba de XLSX ou CSV) conhecendo opcionalmente o `kind` da aba.
 * Detecta automaticamente a linha real de cabeçalho (ex.: linha 4 na planilha v13),
 * pula títulos/subtítulos/linhas vazias e suporta seções duplas como NPCs + Arquétipos.
 */
export function extractSheetRows(
  grid: string[][],
  hintKind?: ReferenceKindId | null,
  sheetLabel?: string,
): ParsedWorkbookResult {
  const sheets: Record<string, ParsedReferenceDraft[]> = {}
  const rejections: Array<{ sheet: string; line: number; message: string }> = []

  let activeKind: ReferenceKindId | null = null
  let activeHeaders: string[] = []
  let npcSection: 'campanha' | 'arquetipo' = 'campanha'
  let awaitingSecondNpcHeader = false
  let xpSection: 'regra' | 'tipo' | 'patamar' = 'regra'

  if (sheetLabel && isCatalogIndexSheet(sheetLabel)) {
    return { sheets, rejections }
  }

  for (let i = 0; i < grid.length; i += 1) {
    const row = grid[i]
    if (!row || nonEmptyCellCount(row) === 0) continue
    const nextXpSection = xpSectionOf(row)
    if (nextXpSection && (hintKind === 'xp_rule' || hintKind == null || activeKind === 'xp_rule')) {
      activeKind = 'xp_rule'
      activeHeaders = row
      xpSection = nextXpSection
      if (!sheets.xp_rule) sheets.xp_rule = []
      continue
    }
    if (isIndexIdentityRow(row) && !(hintKind && matchesHeaderForKind(hintKind, row))) continue

    // Verifica banner de seção interna em NPCs ("CLASSIFICAÇÃO E ARQUÉTIPOS DE NPCS")
    const joinedNorm = normalizeHeader(row.filter(Boolean).join(' '))
    if (
      (activeKind === 'npc' || hintKind === 'npc') &&
      joinedNorm.includes('arquetipo') &&
      (joinedNorm.includes('classificacao') || joinedNorm.includes('npc')) &&
      nonEmptyCellCount(row) <= 2
    ) {
      npcSection = 'arquetipo'
      awaitingSecondNpcHeader = true
      continue
    }

    // Se aguardando segundo cabeçalho em NPCs, tenta detectar cabeçalho da tabela de arquétipos
    if (awaitingSecondNpcHeader && matchesHeaderForKind('npc', row)) {
      activeKind = 'npc'
      activeHeaders = row
      awaitingSecondNpcHeader = false
      if (!sheets.npc) sheets.npc = []
      continue
    }

    // Se a aba tem hintKind explícito (ex.: aba "Religiões" ou "Ofícios" do XLSX)
    if (hintKind) {
      if (!activeHeaders.length) {
        if (matchesHeaderForKind(hintKind, row)) {
          activeKind = hintKind
          activeHeaders = row
          if (!sheets[hintKind]) sheets[hintKind] = []
        }
        continue
      }
      // Em NPCs, também permite detectar um segundo cabeçalho mesmo sem banner explícito
      if (hintKind === 'npc' && matchesHeaderForKind('npc', row)) {
        const hasArchetypeCol = row
          .map(normalizeHeader)
          .some((h) => h === 'arquetipo' || h === 'classificacao' || h === 'tabela')
        if (hasArchetypeCol) npcSection = 'arquetipo'
        activeHeaders = row
        continue
      }
    } else {
      // Sem hintKind (ex.: CSV empilhado com múltiplas seções): detecta troca de seção pelo cabeçalho
      const detected = detectHeaderKindFromRow(row)
      if (detected) {
        activeKind = detected
        activeHeaders = row
        npcSection = 'campanha'
        if (!sheets[detected]) sheets[detected] = []
        continue
      }
    }

    if (!activeKind || !activeHeaders.length) continue
    if (isSectionBannerRow(row)) continue

    // Ignora linha de cabeçalho repetida por engano no meio da planilha
    if (
      row.length === activeHeaders.length &&
      row.every((c, idx) => normalizeHeader(c) === normalizeHeader(activeHeaders[idx] ?? ''))
    ) {
      continue
    }

    // Na planilha clássica do Compêndio com coluna 'chave', pula subtítulos sem chave
    const normHeaders = activeHeaders.map(normalizeHeader)
    const keyIdx = normHeaders.indexOf('chave')
    if (keyIdx >= 0 && !(row[keyIdx] ?? '').trim()) {
      continue
    }

    const mapped = mapRowForKind(activeKind, activeHeaders, row, { npcSection, xpSection })
    if (!mapped) continue
    if (!mapped.name) {
      rejections.push({
        sheet: sheetLabel || activeKind,
        line: i + 1,
        message: `Chave "${mapped.itemKey ?? ''}" sem nome preenchido.`,
      })
      continue
    }
    if (activeKind === 'subclass' && !mapped.className) {
      rejections.push({
        sheet: sheetLabel || activeKind,
        line: i + 1,
        message: `Subclasse "${mapped.name}" sem classe vinculada.`,
      })
      continue
    }
    if (sheetLabel) {
      mapped.metadata = { ...(mapped.metadata ?? {}), originSheet: sheetLabel }
    }
    sheets[activeKind].push(mapped)
  }

  return { sheets, rejections }
}

/**
 * Extrai múltiplas seções (ou aba única) de uma tabela de células vinda de CSV ou XLSX.
 */
export function extractCompendiumFromGrid(
  grid: string[][],
  fallbackSheetName?: string,
): ParsedWorkbookResult {
  const hintKind = fallbackSheetName ? sheetNameToReferenceKind(fallbackSheetName) : null
  return extractSheetRows(grid, hintKind, fallbackSheetName)
}

/** Lê linhas de CSV para uma aba específica (compatível com todas as 18 abas da v13 e CSVs simples). */
export function parseSingleKindCsv(
  kind: string,
  extra: ReferenceExtraMode,
  text: string,
): { rows: ParsedReferenceDraft[]; rejections: Array<{ line: number; message: string }> } {
  const table = parseMultilineCsv(text)
  if (!table.length) return { rows: [], rejections: [] }

  const resolvedKind = sheetNameToReferenceKind(kind)
  if (resolvedKind) {
    const richExtract = extractSheetRows(table, resolvedKind, kind)
    if (richExtract.sheets[resolvedKind]?.length) {
      return {
        rows: richExtract.sheets[resolvedKind],
        rejections: richExtract.rejections.map((r) => ({ line: r.line, message: r.message })),
      }
    }
  }

  if (extra === 'compendium') {
    const multi = extractCompendiumFromGrid(table, kind)
    if (multi.sheets[kind]?.length) {
      return {
        rows: multi.sheets[kind],
        rejections: multi.rejections.map((r) => ({ line: r.line, message: r.message })),
      }
    }
    const header = table[0].map(normalizeHeader)
    const hasHeader = header.some((c) => ['chave', 'key', 'item_key', 'nome', 'name', 'descricao'].includes(c))
    const start = hasHeader ? 1 : 0
    const rows: ParsedReferenceDraft[] = []
    const rejections: Array<{ line: number; message: string }> = []
    for (let i = start; i < table.length; i += 1) {
      const cells = table[i]
      const itemKey = hasHeader
        ? cells[header.findIndex((h) => ['chave', 'key', 'item_key'].includes(h))] ?? ''
        : cells[0] ?? ''
      const name = hasHeader
        ? cells[
            header.findIndex((h) =>
              ['nome', 'name', 'tipo', 'atributo', 'aptidao', 'habilidade', 'oficio', 'recurso', 'condicao'].includes(h),
            )
          ] ?? ''
        : cells[1] || cells[0] || ''
      const groupName = hasHeader
        ? cells[header.findIndex((h) => ['familia', 'grupo', 'categoria', 'group'].includes(h))] ?? ''
        : cells[2] ?? ''
      const description = hasHeader
        ? cells[header.findIndex((h) => ['descricao', 'description', 'definicao', 'efeito', 'regra'].includes(h))] ?? ''
        : cells[3] ?? ''
      if (!name.trim()) {
        rejections.push({ line: i + 1, message: 'Nome obrigatório ausente.' })
        continue
      }
      rows.push({
        name: name.trim(),
        description: description.trim(),
        className: '',
        faithPath: '',
        itemKey: itemKey.trim() || undefined,
        groupName: normalizeGroupForKind(kind, groupName),
        status: 'approved',
        era: 'medieval',
      })
    }
    return { rows, rejections }
  }

  const header = table[0].map(normalizeHeader)
  const start = header.some((cell) =>
    ['name', 'tipo', 'nome', 'class_name', 'classe', 'subclasse', 'religiao', 'ordem', 'criatura', 'equipamento'].includes(
      cell,
    ),
  )
    ? 1
    : 0
  const index = (labels: string[]) => header.findIndex((cell) => labels.includes(cell))
  const nameAt =
    start === 0
      ? extra === 'class'
        ? 1
        : 0
      : index(['name', 'nome', 'subclasse', 'religiao', 'ordem', 'criatura', 'equipamento', 'material', 'raca', 'cla', 'tipo'])
  const descriptionAt = start === 0 ? (extra === 'class' ? 2 : 1) : index(['description', 'descricao'])
  const classAt = start === 0 ? (extra === 'class' ? 0 : -1) : index(['class_name', 'classe'])
  const pathAt = index(['faith_path', 'alinhamento', 'caminho', 'path'])
  const groupAt = index(['categoria', 'familia', 'grupo', 'tipo'])

  const rows: ParsedReferenceDraft[] = []
  const rejections: Array<{ line: number; message: string }> = []
  table.slice(start).forEach((cells, offset) => {
    const line = start + offset + 1
    const name = ((nameAt >= 0 ? cells[nameAt] : '') ?? '').trim()
    if (!name) {
      rejections.push({ line, message: 'Nome em branco.' })
      return
    }
    const className = ((classAt >= 0 ? cells[classAt] : '') ?? '').trim()
    if (extra === 'class' && !className) {
      rejections.push({ line, message: `Subclasse "${name}" sem classe vinculada.` })
      return
    }
    const path = normalizeFaithPathValue((pathAt >= 0 ? cells[pathAt] : '') ?? '')
    const groupRaw = ((groupAt >= 0 ? cells[groupAt] : '') ?? '').trim()
    rows.push({
      name,
      description: ((descriptionAt >= 0 ? cells[descriptionAt] : '') ?? '').trim(),
      className,
      faithPath: path,
      ...(groupRaw && groupRaw !== name ? { groupName: groupRaw } : {}),
    })
  })
  return { rows, rejections }
}

// ---------------------------------------------------------------------------
// Leitor nativo de arquivos .xlsx (ZIP + XML do Office Open XML, zero libs externas)
// ---------------------------------------------------------------------------

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador não suporta leitura direta de .xlsx. Exporte como CSV UTF-8.')
  }
  const copy = new Uint8Array(compressed.byteLength)
  copy.set(compressed)

  // Drena `readable` em paralelo ao `write` para evitar deadlock de backpressure
  // em entradas XML maiores que o buffer interno (~64 KB) do DecompressionStream.
  const stream = new DecompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  const reader = stream.readable.getReader()

  const writeTask = (async () => {
    try {
      await writer.write(copy)
      await writer.close()
    } catch (err) {
      await writer.abort(err).catch(() => undefined)
      throw err
    }
  })()

  const readTask = (async () => {
    const chunks: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        chunks.push(value)
        total += value.byteLength
      }
    }
    const out = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      out.set(chunk, offset)
      offset += chunk.byteLength
    }
    return out
  })()

  const [, inflated] = await Promise.all([writeTask, readTask])
  return inflated
}

function normalizeZipPath(rawPath: string): string {
  const parts = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').split('/')
  const resolved: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') resolved.pop()
    else resolved.push(part)
  }
  return resolved.join('/').toLowerCase()
}

function readZip64Sizes(
  view: DataView,
  extraStart: number,
  extraLen: number,
  uncompressedSize32: number,
  compressedSize32: number,
  localHeaderOffset32: number,
): { compressedSize: number; localHeaderOffset: number } {
  let compressedSize = compressedSize32
  let localHeaderOffset = localHeaderOffset32
  let p = extraStart
  const end = extraStart + extraLen
  while (p + 4 <= end) {
    const headerId = view.getUint16(p, true)
    const dataSize = view.getUint16(p + 2, true)
    p += 4
    if (headerId === 0x0001 && p + dataSize <= end) {
      let q = p
      if (uncompressedSize32 === 0xffffffff && q + 8 <= p + dataSize) {
        q += 8
      }
      if (compressedSize32 === 0xffffffff && q + 8 <= p + dataSize) {
        compressedSize = Number(view.getBigUint64(q, true))
        q += 8
      }
      if (localHeaderOffset32 === 0xffffffff && q + 8 <= p + dataSize) {
        localHeaderOffset = Number(view.getBigUint64(q, true))
      }
      break
    }
    p += dataSize
  }
  return { compressedSize, localHeaderOffset }
}

async function unzipXlsxEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let eocdOffset = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Arquivo .xlsx inválido (cabeçalho ZIP não encontrado).')
  }
  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)
  const decoder = new TextDecoder('utf-8')
  const files = new Map<string, string>()

  let ptr = cdOffset
  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compressedSize32 = view.getUint32(ptr + 20, true)
    const uncompressedSize32 = view.getUint32(ptr + 24, true)
    const fileNameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localHeaderOffset32 = view.getUint32(ptr + 42, true)
    const rawName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + fileNameLen))
    const extraStart = ptr + 46 + fileNameLen
    const { compressedSize, localHeaderOffset } = readZip64Sizes(
      view,
      extraStart,
      extraLen,
      uncompressedSize32,
      compressedSize32,
      localHeaderOffset32,
    )
    ptr += 46 + fileNameLen + extraLen + commentLen

    const name = normalizeZipPath(rawName)
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue
    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue
    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    if (dataStart + compressedSize > bytes.length) continue
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize)

    if (method === 0) {
      files.set(name, decoder.decode(rawSlice))
    } else if (method === 8) {
      const inflated = await inflateRawBytes(rawSlice)
      files.set(name, decoder.decode(inflated))
    }
  }
  return files
}

function tagsByLocalName(root: Document | Element, localName: string): Element[] {
  const byNs = typeof root.getElementsByTagNameNS === 'function' ? Array.from(root.getElementsByTagNameNS('*', localName)) : []
  if (byNs.length > 0) return byNs
  return Array.from(root.getElementsByTagName(localName))
}

function colLettersToIndex(ref: string): number {
  const match = /^[A-Z]+/i.exec(ref)
  if (!match) return 0
  const letters = match[0].toUpperCase()
  let idx = 0
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return Math.max(0, idx - 1)
}

function parseSheetXmlToGrid(xmlText: string, sharedStrings: string[]): string[][] {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml')
  const rowNodes = tagsByLocalName(doc, 'row')
  const grid: string[][] = []
  for (const rowNode of rowNodes) {
    const cellNodes = tagsByLocalName(rowNode, 'c')
    const row: string[] = []
    for (const c of cellNodes) {
      const ref = c.getAttribute('r') ?? ''
      const colIdx = ref ? colLettersToIndex(ref) : row.length
      const type = c.getAttribute('t') ?? ''
      let val = ''
      if (type === 'inlineStr') {
        val = tagsByLocalName(c, 't')
          .map((t) => t.textContent ?? '')
          .join('')
      } else {
        const vText = tagsByLocalName(c, 'v')[0]?.textContent ?? ''
        if (type === 's') {
          const sIdx = Number(vText)
          val = Number.isFinite(sIdx) ? (sharedStrings[sIdx] ?? '') : ''
        } else {
          val = vText
        }
      }
      while (row.length <= colIdx) row.push('')
      row[colIdx] = val.trim()
    }
    if (row.some((cell) => cell.length > 0)) {
      grid.push(row)
    }
  }
  return grid
}

export async function parseXlsxWorkbook(buffer: ArrayBuffer): Promise<ParsedWorkbookResult> {
  const entries = await unzipXlsxEntries(buffer)
  const sharedXml = entries.get('xl/sharedstrings.xml')
  const sharedStrings: string[] = []
  if (sharedXml) {
    const doc = new DOMParser().parseFromString(sharedXml, 'application/xml')
    const siNodes = tagsByLocalName(doc, 'si')
    for (const si of siNodes) {
      const text = tagsByLocalName(si, 't')
        .filter((t) => t.parentElement?.localName !== 'rPh' && t.parentElement?.tagName !== 'rPh')
        .map((t) => t.textContent ?? '')
        .join('')
      sharedStrings.push(text)
    }
  }

  const relsXml = entries.get('xl/_rels/workbook.xml.rels') ?? ''
  const relMap = new Map<string, string>()
  if (relsXml) {
    const relDoc = new DOMParser().parseFromString(relsXml, 'application/xml')
    for (const rel of tagsByLocalName(relDoc, 'Relationship')) {
      const id = rel.getAttribute('Id') ?? ''
      const rawTarget = (rel.getAttribute('Target') ?? '').trim()
      if (id && rawTarget) {
        const clean = rawTarget.replace(/\\/g, '/')
        const fullTarget = clean.startsWith('/')
          ? normalizeZipPath(clean)
          : normalizeZipPath(clean.toLowerCase().startsWith('xl/') ? clean : `xl/${clean}`)
        relMap.set(id, fullTarget)
      }
    }
  }

  const workbookXml = entries.get('xl/workbook.xml') ?? ''
  const wbDoc = new DOMParser().parseFromString(workbookXml, 'application/xml')
  const sheetNodes = tagsByLocalName(wbDoc, 'sheet')

  const combinedSheets: Record<string, ParsedReferenceDraft[]> = {}
  const combinedRejections: Array<{ sheet: string; line: number; message: string }> = []
  const detectedSheetNames: string[] = []

  for (let i = 0; i < sheetNodes.length; i += 1) {
    const node = sheetNodes[i]
    const sheetName = node.getAttribute('name') ?? `sheet${i + 1}`
    detectedSheetNames.push(sheetName)
    if (isCatalogIndexSheet(sheetName) || sheetName.startsWith('_xlnm')) continue
    const rId =
      node.getAttribute('r:id') ??
      node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ??
      node.getAttribute('id') ??
      ''
    const path = relMap.get(rId) ?? `xl/worksheets/sheet${i + 1}.xml`
    const sheetXml = entries.get(path)
    if (!sheetXml) continue
    const grid = parseSheetXmlToGrid(sheetXml, sharedStrings)
    const hintKind = sheetNameToReferenceKind(sheetName)
    const extracted = extractSheetRows(grid, hintKind, sheetName)
    for (const [kindKey, list] of Object.entries(extracted.sheets)) {
      if (!list.length) continue
      combinedSheets[kindKey] = [...(combinedSheets[kindKey] ?? []), ...list]
    }
    combinedRejections.push(...extracted.rejections)
  }

  return { sheets: combinedSheets, rejections: combinedRejections, detectedSheetNames }
}

export function draftToReferencePayload(
  extra: ReferenceExtraMode,
  draft: ParsedReferenceDraft,
  existingId?: string,
  kind?: string,
): Partial<ReferenceEntry> & { name: string } {
  const base: Partial<ReferenceEntry> & { name: string } = {
    ...(existingId ? { id: existingId } : {}),
    name: draft.name.trim(),
    description: draft.description,
    className: draft.className,
    faithPath: draft.faithPath,
  }
  const normalizedGroup = draft.groupName
    ? kind
      ? normalizeGroupForKind(kind, draft.groupName)
      : extra === 'compendium'
        ? draft.groupName.trim()
        : draft.groupName.trim()
    : ''

  if (extra === 'compendium' || extra === 'rich' || extra === 'class' || extra === 'faith') {
    return {
      ...base,
      ...(draft.itemKey ? { itemKey: draft.itemKey.trim() } : {}),
      ...(normalizedGroup ? { groupName: normalizedGroup } : {}),
      ...(draft.status ? { status: draft.status } : {}),
      ...(draft.parentKey ? { parentKey: draft.parentKey.trim() } : {}),
      ...(draft.era ? { era: draft.era } : {}),
      ...(draft.metadata && Object.keys(draft.metadata).length ? { metadata: draft.metadata } : {}),
    }
  }
  return base
}

function parseIntFloorSafe(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw)
  if (typeof raw !== 'string') return undefined
  const m = /-?\d+/.exec(raw.replace(',', '.'))
  return m ? Math.floor(Number(m[0])) : undefined
}

function parseWeightKgSafe(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Number(raw.toFixed(2))
  if (typeof raw !== 'string') return undefined
  const m = /(\d+(?:[.,]\d+)?)\s*kg/i.exec(raw) ?? /(\d+(?:[.,]\d+)?)/.exec(raw)
  if (!m) return undefined
  const n = Number(m[1]!.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : undefined
}

function parseCoinsSafe(raw: unknown): {
  priceGold?: number
  priceSilver?: number
  priceCopper?: number
  priceText?: string
  consultationOnly?: boolean
} {
  const parsed = parseOfferPriceText(typeof raw === 'string' || typeof raw === 'number' ? raw : null)
  return {
    ...(parsed.priceGold ? { priceGold: parsed.priceGold } : {}),
    ...(parsed.priceSilver ? { priceSilver: parsed.priceSilver } : {}),
    ...(parsed.priceCopper ? { priceCopper: parsed.priceCopper } : {}),
    ...(parsed.priceText ? { priceText: parsed.priceText } : {}),
    ...(parsed.consultationOnly ? { consultationOnly: true } : {}),
  }
}

function parseAttributeModsSafe(raw: string): Array<{ attr: string; value: number }> | undefined {
  if (!raw.trim() || raw.trim().toLowerCase() === 'nenhum') return undefined
  const keys = ['forca', 'destreza', 'vigor', 'carisma', 'manipulacao', 'aparencia', 'percepcao', 'inteligencia', 'raciocinio']
  const out: Array<{ attr: string; value: number }> = []
  for (const part of raw.split(/[;,\n]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = /([+-]?\d+)\s+(.+)/.exec(part)
    if (!m) continue
    const val = Math.trunc(Number(m[1]))
    if (!Number.isFinite(val) || val === 0) continue
    const fold = m[2]!.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const attr = keys.find((k) => fold.includes(k)) ?? fold.split(/\s+/)[0] ?? ''
    if (attr) out.push({ attr, value: Math.max(-20, Math.min(20, val)) })
    if (out.length >= 3) break
  }
  return out.length ? out : undefined
}

export function normalizeRaritySafe(raw: string): 'comum' | 'incomum' | 'raro' | 'ancestral' | 'proibido' {
  return normalizeRarityWithOriginal(raw).internal
}

export function workbookToEntityCandidates(
  sheets: Record<string, ParsedReferenceDraft[]>,
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = []
  const metaStr = (m: Record<string, unknown> | undefined, k: string) =>
    m && m[k] != null ? String(m[k]).trim() : ''
  const splitList = (raw: string, max: number) => {
    const items = raw
      .split(/[;\n|]+/)
      .map((s) => cleanImportText(s))
      .filter((s) => s && s !== '—' && s !== '-')
      .slice(0, max)
    return items.length ? items : undefined
  }
  const extraMeta = (m: Record<string, unknown> | undefined) => {
    if (!m) return undefined
    const res: Record<string, string> = {}
    for (const [k, v] of Object.entries(m)) {
      if (v == null) continue
      const txt = Array.isArray(v) ? v.join(', ') : String(v).trim()
      if (txt && txt !== '—') res[k] = cleanImportText(txt)
    }
    return Object.keys(res).length ? res : undefined
  }

  for (const [kindKey, rows] of Object.entries(sheets)) {
    for (const row of rows) {
      const m = row.metadata
      const name = cleanImportText(row.name)
      if (!name) continue
      if (kindKey === 'monster_type') {
        const hpMax = parseIntFloorSafe(metaStr(m, 'hp')) ?? 40
        const manaMax = parseIntFloorSafe(metaStr(m, 'mana')) ?? 0
        const baseXp = parseIntFloorSafe(metaStr(m, 'baseXp'))
        const phase2Posture = cleanImportText(metaStr(m, 'phase2Posture'))
        const phase2TriggerText = cleanImportText(metaStr(m, 'phase2TriggerText') || metaStr(m, 'gatilho_fase_2'))
        const phase2Abilities = splitList(metaStr(m, 'phase2Abilities') || metaStr(m, 'habilidades_fase_2'), 12)
        const phase2Resistances = cleanImportText(metaStr(m, 'phase2Resistances') || metaStr(m, 'resistencias_fase_2'))
        const phase2HpBonus = parseIntFloorSafe(metaStr(m, 'phase2HpBonus') || metaStr(m, 'hp_fase_2'))
        const phasesRaw = metaStr(m, 'phases')
        const phasesCount = phasesRaw.includes('2') || (phase2Posture && phase2Posture !== '—') ? 2 : 1
        const threatNorm = normalizeThreatLevelWithLabel(metaStr(m, 'danger') || metaStr(m, 'type') || row.groupName || '')
        const threatLevel = threatNorm.internal
        const threatLevelLabel = threatNorm.originalLabel
        const creatureType = cleanImportText(metaStr(m, 'category') || row.groupName || 'Monstro')
        const explicitTier = metaStr(m, 'bestiaryTier').toLowerCase()
        const bestiaryTier =
          explicitTier === 'known' || explicitTier === 'conhecido'
            ? 'known'
            : explicitTier === 'rumors' || explicitTier === 'rumores'
              ? 'rumors'
              : 'classified'
        const monsterExtra = {
          ...(extraMeta(m) ?? {}),
          ...(threatLevelLabel ? { threatLevelLabel } : {}),
        }
        out.push({
          kind: 'monster',
          name,
          description: cleanImportText(row.description) || `${creatureType} de ameaça ${threatLevelLabel}`,
          classification: 'monster',
          bestiaryTier,
          creatureType,
          threatLevel,
          threatLevelLabel,
          hpMax,
          manaMax,
          statsText: `HP ${hpMax} · Mana ${manaMax} · Tipo ${creatureType}`,
          creatureStats: {
            for: Math.max(1, Math.min(10, parseIntFloorSafe(metaStr(m, 'statFor')) ?? 3)),
            des: Math.max(1, Math.min(10, parseIntFloorSafe(metaStr(m, 'statDes')) ?? 2)),
            vig: Math.max(1, Math.min(10, parseIntFloorSafe(metaStr(m, 'statVig')) ?? 3)),
            int: Math.max(1, Math.min(10, parseIntFloorSafe(metaStr(m, 'statInt')) ?? 2)),
            sab: Math.max(1, Math.min(10, parseIntFloorSafe(metaStr(m, 'statSab')) ?? 2)),
            car: Math.max(1, Math.min(10, parseIntFloorSafe(metaStr(m, 'statCar')) ?? 1)),
          },
          weapons: splitList(metaStr(m, 'weapons'), 5),
          abilities: splitList(metaStr(m, 'abilities'), 20),
          lootTable: splitList(metaStr(m, 'loot'), 30),
          passiveTraits: splitList(metaStr(m, 'passiveTraits'), 12),
          ...(baseXp !== undefined ? { baseXp } : {}),
          creatureSize: cleanImportText(metaStr(m, 'size')) || undefined,
          creatureSpeed: cleanImportText(metaStr(m, 'speed')) || undefined,
          creatureSenses: cleanImportText(metaStr(m, 'senses')) || undefined,
          defenseNote: cleanImportText(metaStr(m, 'defenseNote')) || undefined,
          primaryAttackName: cleanImportText(metaStr(m, 'primaryAttackName')) || undefined,
          primaryAttackDesc: cleanImportText(metaStr(m, 'primaryAttackDesc')) || undefined,
          secondaryAttackName: cleanImportText(metaStr(m, 'secondaryAttackName')) || undefined,
          secondaryAttackDesc: cleanImportText(metaStr(m, 'secondaryAttackDesc')) || undefined,
          sceneTrigger: cleanImportText(metaStr(m, 'sceneTrigger')) || undefined,
          signs: cleanImportText(metaStr(m, 'signs')) || undefined,
          weaknesses: cleanImportText(metaStr(m, 'weaknesses')) || undefined,
          resistances: cleanImportText(metaStr(m, 'resistances')) || undefined,
          phasesCount,
          phase2Name: phase2Posture || undefined,
          ...(phase2TriggerText ? { phase2TriggerText } : {}),
          ...(phase2Abilities ? { phase2Abilities } : {}),
          ...(phase2Resistances ? { phase2Resistances } : {}),
          ...(phase2HpBonus !== undefined && phase2HpBonus > 0 ? { phase2HpBonus } : {}),
          regionText: cleanImportText(metaStr(m, 'region')) || undefined,
          habitatText: cleanImportText(metaStr(m, 'habitat')) || undefined,
          originText: cleanImportText(metaStr(m, 'origin')) || undefined,
          suggestedClass: cleanImportText(metaStr(m, 'suggestedClass')) || undefined,
          extraMetadata: Object.keys(monsterExtra).length ? monsterExtra : undefined,
        })
      } else if (kindKey === 'material') {
        const coins = parseCoinsSafe(metaStr(m, 'price'))
        const category = cleanImportText(metaStr(m, 'category') || row.groupName || 'Material')
        const rawRarity = metaStr(m, 'rarity')
        const rarityMeta = normalizeRarityWithOriginal(rawRarity)
        const baseExtra = extraMeta(m) ?? {}
        if (rawRarity) baseExtra.originalRarity = rarityMeta.originalLabel
        out.push({
          kind: 'equipment',
          name,
          description: cleanImportText(metaStr(m, 'rawDescription') || row.description || 'Material de ofício'),
          shopCategory: 'materials',
          equipmentType: category || 'Material',
          rarity: rarityMeta.internal,
          weightKg: parseWeightKgSafe(metaStr(m, 'weight')) ?? 0.5,
          craftName: cleanImportText(metaStr(m, 'craft') || metaStr(m, 'application')) || undefined,
          originText: cleanImportText(metaStr(m, 'origin') || metaStr(m, 'acquisition')) || undefined,
          regionText: cleanImportText(metaStr(m, 'region')) || undefined,
          habitatText: cleanImportText(metaStr(m, 'location')) || undefined,
          stockTotal: parseIntFloorSafe(metaStr(m, 'stock')) ?? 10,
          ...coins,
          extraMetadata: Object.keys(baseExtra).length ? baseExtra : undefined,
        })
      } else if (kindKey === 'equipment_type' || kindKey === 'grimoire' || kindKey === 'magic' || kindKey === 'relic') {
        const cat = cleanImportText(metaStr(m, 'category') || row.groupName || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const typeStr = cleanImportText(metaStr(m, 'type'))
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const classifStr = cleanImportText(metaStr(m, 'classification') || metaStr(m, 'classificacao'))
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const coins = parseCoinsSafe(metaStr(m, 'price'))
        const hasPrice = Boolean(coins.priceGold || coins.priceSilver || coins.priceCopper)
        const healHp = parseIntFloorSafe(metaStr(m, 'healHp'))
        const healMana = parseIntFloorSafe(metaStr(m, 'healMana'))
        const healBlood = parseIntFloorSafe(metaStr(m, 'healBlood'))
        const mods = parseAttributeModsSafe(metaStr(m, 'attribute'))
        const rawRarity = metaStr(m, 'rarity')
        const rarityMeta = normalizeRarityWithOriginal(rawRarity)
        const baseExtra = extraMeta(m) ?? {}
        if (rawRarity) baseExtra.originalRarity = rarityMeta.originalLabel

        const explicitGrim =
          classifStr.includes('grimorio') || classifStr.includes('grimoire') || classifStr.includes('ritual') || classifStr === 'magia'
        const explicitRelic = classifStr.includes('reliquia') || classifStr.includes('relic')
        const explicitAmulet = classifStr.includes('amuleto') || classifStr.includes('amulet')

        const isRelic = explicitRelic || (!explicitGrim && !explicitAmulet && (kindKey === 'relic' || cat.includes('reliquia')))
        const isAmulet = explicitAmulet || (!explicitGrim && !explicitRelic && (cat.includes('amuleto') || typeStr.includes('amuleto')))
        const isGrim =
          explicitGrim ||
          (!explicitRelic &&
            !explicitAmulet &&
            (kindKey === 'grimoire' ||
              kindKey === 'magic' ||
              cat === 'magia' ||
              cat.includes('grimorio') ||
              typeStr.includes('runa') ||
              typeStr.includes('grimorio')))
        const isFood =
          cat.includes('aliment') ||
          cat.includes('provis') ||
          cat.includes('racao') ||
          cat.includes('comida') ||
          cat.includes('sustento') ||
          typeStr.includes('aliment') ||
          typeStr.includes('provis')
        const isExplicitEquip =
          cat.includes('arma') ||
          cat.includes('armadura') ||
          cat.includes('escudo') ||
          cat.includes('elmo') ||
          cat.includes('bota') ||
          cat.includes('greva') ||
          cat.includes('manopla') ||
          cat.includes('manto') ||
          cat.includes('capa') ||
          cat.includes('veste') ||
          cat.includes('equipamento') ||
          typeStr.includes('arma') ||
          typeStr.includes('armadura') ||
          typeStr.includes('escudo')
        const isCons =
          !isGrim &&
          !isRelic &&
          !isAmulet &&
          !isExplicitEquip &&
          (isFood ||
            cat.includes('pocao') ||
            cat.includes('veneno') ||
            cat.includes('elixir') ||
            cat.includes('unguento') ||
            cat.includes('antidoto') ||
            cat.includes('consumiv') ||
            typeStr.includes('pocao') ||
            typeStr.includes('consumiv') ||
            (healHp ?? 0) > 0 ||
            (healMana ?? 0) > 0 ||
            (healBlood ?? 0) > 0)
        const isMaterial = cat === 'material' || cat === 'materiais'

        const kind = isGrim || isRelic || isAmulet ? 'archive' : isFood || isCons ? 'consumable' : 'equipment'
        const shopCategory =
          kind === 'archive' ? undefined : isFood ? 'food' : isCons ? 'consumables' : isMaterial ? 'materials' : 'gear'
        const archiveCategory = isRelic ? 'relics' : isAmulet ? 'chronicles' : isGrim ? 'rituals' : undefined
        const classification = isRelic ? 'relic' : isAmulet ? 'amulet' : isGrim ? 'grimoire' : undefined

        out.push({
          kind,
          name,
          description: cleanImportText(row.description) || cleanImportText(metaStr(m, 'role')) || name,
          ...(shopCategory ? { shopCategory } : {}),
          ...(archiveCategory ? { archiveCategory } : {}),
          ...(classification ? { classification } : {}),
          ...(kind === 'consumable' ? { consumableKind: isFood ? 'food' : 'daily' } : {}),
          equipmentType: cleanImportText(metaStr(m, 'type') || metaStr(m, 'category') || row.groupName || '') || undefined,
          ...(isGrim ? { magicType: cleanImportText(metaStr(m, 'magicType') || metaStr(m, 'type')) || undefined } : {}),
          ...(isGrim ? { cooldownText: cleanImportText(metaStr(m, 'cooldown')) || undefined } : {}),
          ...(isRelic || isAmulet ? { relicAmuletType: cleanImportText(metaStr(m, 'relicAmuletType') || metaStr(m, 'type')) || undefined } : {}),
          rarity: rarityMeta.internal,
          weightKg: parseWeightKgSafe(metaStr(m, 'weight')) ?? 0.5,
          ...(mods ? { attributeMods: mods } : {}),
          ...(mods && isFood ? { bonusAttribute: mods[0]!.attr, bonusValue: mods[0]!.value } : {}),
          ...(healHp && healHp > 0 ? { healHp } : {}),
          ...(healMana && healMana > 0 ? { healMana } : {}),
          ...(healBlood && healBlood > 0 ? { healBlood } : {}),
          craftName: cleanImportText(metaStr(m, 'craft')) || undefined,
          restrictionText: cleanImportText(metaStr(m, 'restriction')) || undefined,
          handsText: cleanImportText(metaStr(m, 'hands')) || undefined,
          sizeText: cleanImportText(metaStr(m, 'size')) || undefined,
          storageText: cleanImportText(metaStr(m, 'storage')) || undefined,
          evolutionText: cleanImportText(metaStr(m, 'evolution')) || undefined,
          materialsText: cleanImportText(metaStr(m, 'materials')) || undefined,
          suggestedClass: cleanImportText(metaStr(m, 'suggestedClass') || row.className) || undefined,
          roleText: cleanImportText(metaStr(m, 'role')) || undefined,
          stockTotal: kind === 'archive' ? undefined : (parseIntFloorSafe(metaStr(m, 'stock')) ?? (hasPrice ? 10 : 0)),
          ...coins,
          extraMetadata: Object.keys(baseExtra).length ? baseExtra : undefined,
        })
      } else if (kindKey === 'npc' && metaStr(m, 'npcSection') !== 'arquetipo') {
        out.push({
          kind: 'npc',
          name,
          description: cleanImportText(row.description) || 'Personagem da crônica',
          archiveCategory: 'chronicles',
          location: cleanImportText(metaStr(m, 'location')) || undefined,
          roleText: cleanImportText(metaStr(m, 'role')) || undefined,
          regionText: cleanImportText(metaStr(m, 'region')) || undefined,
          suggestedClass: cleanImportText(metaStr(m, 'suggestedClass') || row.className) || undefined,
          secretNote: cleanImportText(metaStr(m, 'secret')) || undefined,
          hiddenAffiliation: cleanImportText(metaStr(m, 'organization')) || undefined,
          extraMetadata: extraMeta(m),
        })
      }
    }
  }
  return out
}
