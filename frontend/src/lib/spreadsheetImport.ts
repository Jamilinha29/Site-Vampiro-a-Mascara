import type { ReferenceEntry } from '../services/api'

export type CompendiumKindId = 'attribute' | 'ability' | 'craft' | 'resource' | 'condition'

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

/** Parser CSV compatível com células multilinhas entre aspas e delimitador `,` ou `;`. */
export function parseMultilineCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  if (!clean.trim()) return []

  // Detecta delimitador fora de aspas na primeira linha lógica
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
}

function detectCompendiumHeaderKind(headers: string[]): CompendiumKindId | null {
  const norm = headers.map(normalizeHeader)
  if (norm.includes('chave') && norm.includes('atributo')) return 'attribute'
  if (norm.includes('chave') && norm.includes('habilidade')) return 'ability'
  if (norm.includes('chave') && norm.includes('oficio')) return 'craft'
  if (norm.includes('chave') && norm.includes('recurso')) return 'resource'
  if (norm.includes('chave') && norm.includes('condicao')) return 'condition'
  return null
}

function mapCompendiumRow(
  kind: CompendiumKindId,
  headers: string[],
  cells: string[],
): ParsedReferenceDraft | null {
  const norm = headers.map(normalizeHeader)
  const col = (...names: string[]) => {
    const idx = norm.findIndex((h) => names.includes(h))
    return idx >= 0 ? (cells[idx] ?? '').trim() : ''
  }

  const itemKey = col('chave', 'item_key', 'key')
  const name =
    kind === 'attribute'
      ? col('atributo', 'nome', 'name')
      : kind === 'ability'
        ? col('habilidade', 'nome', 'name')
        : kind === 'craft'
          ? col('oficio', 'nome', 'name')
          : kind === 'resource'
            ? col('recurso', 'nome', 'name')
            : col('condicao', 'nome', 'name')

  if (!name && !itemKey) return null

  const groupRaw = col('grupo', 'familia', 'group_name', 'group')
  const statusRaw = col('situacao', 'status')
  const eraRaw = col('ambientacao', 'era', 'epoca')
  const parentKey = col('habilidade-base', 'competencia', 'parent_key')
  const description = col(
    'o que mede',
    'uso em jogo',
    'como aparece em jogo',
    'uso ou regra',
    'efeito ou significado',
    'descricao',
    'description',
  )
  const screensRaw = col('telas', 'screens')
  const screens = screensRaw
    ? screensRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined

  const metadata: Record<string, unknown> = {}
  const example = col('exemplo na cronica', 'example')
  const scoreRange = col('pontuacao', 'score_range')
  const suggestedAttribute = col('atributo sugerido', 'suggested_attribute')
  const format = col('formato', 'format')
  const targetScope = col('aplicacao', 'alvo / aplicacao', 'target_scope')
  const removalRule = col('termino ou remocao', 'removal_rule')
  const codeBinding = col('vinculo no codigo', 'code_binding')
  if (example) metadata.example = example
  if (scoreRange) metadata.scoreRange = scoreRange
  if (suggestedAttribute) metadata.suggestedAttribute = suggestedAttribute
  if (format) metadata.format = format
  if (targetScope) metadata.targetScope = targetScope
  if (removalRule) metadata.removalRule = removalRule
  if (codeBinding) metadata.codeBinding = codeBinding
  if (screens?.length) metadata.screens = screens

  return {
    name,
    description,
    className: '',
    faithPath: '',
    itemKey: itemKey || undefined,
    groupName: normalizeSingleWordGroup(groupRaw),
    status: normalizeStatusValue(statusRaw),
    parentKey: parentKey || undefined,
    era: normalizeEraValue(eraRaw),
    metadata: Object.keys(metadata).length ? metadata : undefined,
  }
}

/**
 * Extrai múltiplas seções (ou aba única) de uma tabela de células vinda de CSV ou XLSX.
 */
export function extractCompendiumFromGrid(
  grid: string[][],
  fallbackSheetName?: string,
): ParsedWorkbookResult {
  const sheets: Record<string, ParsedReferenceDraft[]> = {}
  const rejections: Array<{ sheet: string; line: number; message: string }> = []

  let activeKind: CompendiumKindId | null = null
  let activeHeaders: string[] = []

  for (let i = 0; i < grid.length; i += 1) {
    const row = grid[i]
    const detected = detectCompendiumHeaderKind(row)
    if (detected) {
      activeKind = detected
      activeHeaders = row
      if (!sheets[detected]) sheets[detected] = []
      continue
    }
    if (!activeKind) continue
    // Ignora linhas de subtítulo/metatexto onde não há chave nem nome nas colunas mapeadas
    const keyIdx = activeHeaders.map(normalizeHeader).indexOf('chave')
    if (keyIdx >= 0 && !(row[keyIdx] ?? '').trim()) {
      continue
    }
    const mapped = mapCompendiumRow(activeKind, activeHeaders, row)
    if (!mapped) continue
    if (!mapped.name) {
      rejections.push({
        sheet: fallbackSheetName || activeKind,
        line: i + 1,
        message: `Chave "${mapped.itemKey ?? ''}" sem nome preenchido.`,
      })
      continue
    }
    sheets[activeKind].push(mapped)
  }

  return { sheets, rejections }
}

/** Lê linhas de CSV para uma aba específica (compatível com as 7 abas legadas e as 5 do Compêndio). */
export function parseSingleKindCsv(
  kind: string,
  extra: 'faith' | 'class' | 'compendium' | 'none',
  text: string,
): { rows: ParsedReferenceDraft[]; rejections: Array<{ line: number; message: string }> } {
  const table = parseMultilineCsv(text)
  if (!table.length) return { rows: [], rejections: [] }

  if (extra === 'compendium') {
    const multi = extractCompendiumFromGrid(table, kind)
    if (multi.sheets[kind]?.length) {
      return {
        rows: multi.sheets[kind],
        rejections: multi.rejections.map((r) => ({ line: r.line, message: r.message })),
      }
    }
    // Fallback para CSV simples de 2-5 colunas (chave, nome, grupo, descrição)
    const header = table[0].map(normalizeHeader)
    const hasHeader = header.some((c) => ['chave', 'key', 'item_key', 'nome', 'name', 'descricao'].includes(c))
    const start = hasHeader ? 1 : 0
    const rows: ParsedReferenceDraft[] = []
    const rejections: Array<{ line: number; message: string }> = []
    for (let i = start; i < table.length; i += 1) {
      const cells = table[i]
      const itemKey = hasHeader ? cells[header.findIndex((h) => ['chave', 'key', 'item_key'].includes(h))] ?? '' : cells[0] ?? ''
      const name = hasHeader
        ? cells[header.findIndex((h) => ['nome', 'name', 'tipo', 'atributo', 'habilidade', 'oficio', 'recurso', 'condicao'].includes(h))] ?? ''
        : cells[1] || cells[0] || ''
      const groupName = hasHeader ? cells[header.findIndex((h) => ['grupo', 'familia', 'group'].includes(h))] ?? '' : cells[2] ?? ''
      const description = hasHeader ? cells[header.findIndex((h) => ['descricao', 'description'].includes(h))] ?? '' : cells[3] ?? ''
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
        groupName: normalizeSingleWordGroup(groupName),
        status: 'approved',
        era: 'medieval',
      })
    }
    return { rows, rejections }
  }

  const header = table[0].map((cell) => cell.toLowerCase())
  const start = header.some((cell) => ['name', 'tipo', 'nome', 'class_name', 'classe'].includes(cell)) ? 1 : 0
  const index = (labels: string[]) => header.findIndex((cell) => labels.includes(cell))
  const nameAt =
    start === 0
      ? (extra === 'class' ? 1 : 0)
      : index(['name', 'nome', 'subclasse', 'tipo'])
  const descriptionAt = start === 0 ? (extra === 'class' ? 2 : 1) : index(['description', 'descricao', 'descrição'])
  const classAt = start === 0 ? (extra === 'class' ? 0 : -1) : index(['class_name', 'classe'])
  const pathAt = index(['faith_path', 'caminho', 'path'])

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
    const path = ((pathAt >= 0 ? cells[pathAt] : '') ?? '').toLowerCase()
    rows.push({
      name,
      description: ((descriptionAt >= 0 ? cells[descriptionAt] : '') ?? '').trim(),
      className,
      faithPath: path === 'luz' || path === 'trevas' ? path : '',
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
  const stream = new DecompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  await writer.write(compressed as unknown as BufferSource)
  await writer.close()
  const reader = stream.readable.getReader()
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
}

async function unzipXlsxEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  // Procura End of Central Directory (0x06054b50)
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
    if (view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compressedSize = view.getUint32(ptr + 20, true)
    const fileNameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localHeaderOffset = view.getUint32(ptr + 42, true)
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + fileNameLen))
    ptr += 46 + fileNameLen + extraLen + commentLen

    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue
    const localNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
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
  const rowNodes = Array.from(doc.getElementsByTagName('row'))
  const grid: string[][] = []
  for (const rowNode of rowNodes) {
    const cellNodes = Array.from(rowNode.getElementsByTagName('c'))
    const row: string[] = []
    for (const c of cellNodes) {
      const ref = c.getAttribute('r') ?? ''
      const colIdx = ref ? colLettersToIndex(ref) : row.length
      const type = c.getAttribute('t') ?? ''
      let val = ''
      if (type === 'inlineStr') {
        val = Array.from(c.getElementsByTagName('t'))
          .map((t) => t.textContent ?? '')
          .join('')
      } else {
        const vText = c.getElementsByTagName('v')[0]?.textContent ?? ''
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
  const sharedXml = entries.get('xl/sharedStrings.xml')
  const sharedStrings: string[] = []
  if (sharedXml) {
    const doc = new DOMParser().parseFromString(sharedXml, 'application/xml')
    const siNodes = Array.from(doc.getElementsByTagName('si'))
    for (const si of siNodes) {
      const text = Array.from(si.getElementsByTagName('t'))
        .map((t) => t.textContent ?? '')
        .join('')
      sharedStrings.push(text)
    }
  }

  const relsXml = entries.get('xl/_rels/workbook.xml.rels') ?? ''
  const relMap = new Map<string, string>()
  if (relsXml) {
    const relDoc = new DOMParser().parseFromString(relsXml, 'application/xml')
    for (const rel of Array.from(relDoc.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id') ?? ''
      const target = (rel.getAttribute('Target') ?? '').replace(/^\/+/, '')
      if (id && target) {
        relMap.set(id, target.startsWith('xl/') ? target : `xl/${target}`)
      }
    }
  }

  const workbookXml = entries.get('xl/workbook.xml') ?? ''
  const wbDoc = new DOMParser().parseFromString(workbookXml, 'application/xml')
  const sheetNodes = Array.from(wbDoc.getElementsByTagName('sheet'))

  const combinedSheets: Record<string, ParsedReferenceDraft[]> = {}
  const combinedRejections: Array<{ sheet: string; line: number; message: string }> = []

  for (let i = 0; i < sheetNodes.length; i += 1) {
    const node = sheetNodes[i]
    const sheetName = node.getAttribute('name') ?? `sheet${i + 1}`
    const rId = node.getAttribute('r:id') ?? node.getAttribute('id') ?? ''
    const path = relMap.get(rId) ?? `xl/worksheets/sheet${i + 1}.xml`
    const sheetXml = entries.get(path)
    if (!sheetXml) continue
    const grid = parseSheetXmlToGrid(sheetXml, sharedStrings)
    const extracted = extractCompendiumFromGrid(grid, sheetName)
    for (const [kindKey, list] of Object.entries(extracted.sheets)) {
      combinedSheets[kindKey] = [...(combinedSheets[kindKey] ?? []), ...list]
    }
    combinedRejections.push(...extracted.rejections)
  }

  return { sheets: combinedSheets, rejections: combinedRejections }
}

export function draftToReferencePayload(
  extra: 'faith' | 'class' | 'compendium' | 'none',
  draft: ParsedReferenceDraft,
  existingId?: string,
): Partial<ReferenceEntry> & { name: string } {
  const base: Partial<ReferenceEntry> & { name: string } = {
    ...(existingId ? { id: existingId } : {}),
    name: draft.name.trim(),
    description: draft.description,
    className: draft.className,
    faithPath: draft.faithPath,
  }
  if (extra === 'compendium') {
    return {
      ...base,
      ...(draft.itemKey ? { itemKey: draft.itemKey.trim() } : {}),
      ...(draft.groupName ? { groupName: normalizeSingleWordGroup(draft.groupName) } : {}),
      ...(draft.status ? { status: draft.status } : {}),
      ...(draft.parentKey ? { parentKey: draft.parentKey.trim() } : {}),
      ...(draft.era ? { era: draft.era } : {}),
      ...(draft.metadata ? { metadata: draft.metadata } : {}),
    }
  }
  return base
}
