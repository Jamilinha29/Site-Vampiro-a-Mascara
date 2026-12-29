/**
 * Zero-dependency visual spreadsheet parser supporting CSV/TSV (comma, semicolon, tab)
 * and OOXML Excel workbooks (.xlsx) using native Web Streams DecompressionStream + DOMParser.
 */

function parseDelimitedText(text: string): Array<Record<string, unknown>> {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const semicolonCount = (firstLine.match(/;/g) ?? []).length
  const commaCount = (firstLine.match(/,/g) ?? []).length
  const tabCount = (firstLine.match(/\t/g) ?? []).length
  const delimiter = tabCount > Math.max(semicolonCount, commaCount) ? '\t' : semicolonCount > commaCount ? ';' : ','

  const matrix: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++
      row.push(field.trim())
      if (row.some((cell) => cell.length > 0)) matrix.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field.trim())
      if (row.some((cell) => cell.length > 0)) matrix.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  row.push(field.trim())
  if (row.some((cell) => cell.length > 0)) matrix.push(row)

  return matrixToObjects(matrix)
}

function matrixToObjects(matrix: string[][]): Array<Record<string, unknown>> {
  if (matrix.length < 2) return []
  const headers = matrix[0]!.map((h, idx) => h.trim() || `coluna_${idx + 1}`)
  const out: Array<Record<string, unknown>> = []
  for (let r = 1; r < matrix.length; r++) {
    const values = matrix[r]!
    if (!values.some((v) => v.trim().length > 0)) continue
    const obj: Record<string, unknown> = {}
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]!] = values[c] ?? ''
    }
    out.push(obj)
  }
  return out
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase()
  let idx = 0
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return Math.max(0, idx - 1)
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Navegador sem suporte a descompressão nativa de planilhas .xlsx. Salve como CSV e tente novamente.')
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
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

function tagsByLocalName(root: Document | Element, localName: string): Element[] {
  const byNs = typeof root.getElementsByTagNameNS === 'function' ? Array.from(root.getElementsByTagNameNS('*', localName)) : []
  if (byNs.length > 0) return byNs
  return Array.from(root.getElementsByTagName(localName))
}

async function extractZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const decoder = new TextDecoder('utf-8')
  const files = new Map<string, Uint8Array>()

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1
  for (let i = Math.max(0, bytes.length - 65557); i <= bytes.length - 22; i++) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Arquivo .xlsx inválido ou corrompido.')
  }
  const cdCount = view.getUint16(eocdOffset + 10, true)
  let cdOffset = view.getUint32(eocdOffset + 16, true)

  for (let i = 0; i < cdCount; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break
    const method = view.getUint16(cdOffset + 10, true)
    const compSize = view.getUint32(cdOffset + 20, true)
    const nameLen = view.getUint16(cdOffset + 28, true)
    const extraLen = view.getUint16(cdOffset + 30, true)
    const commentLen = view.getUint16(cdOffset + 32, true)
    const localHeaderOffset = view.getUint32(cdOffset + 42, true)
    const entryName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen)).replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
    cdOffset += 46 + nameLen + extraLen + commentLen

    if (
      entryName === 'xl/sharedstrings.xml' ||
      entryName === 'xl/worksheets/sheet1.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(entryName)
    ) {
      if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue
      const lhNameLen = view.getUint16(localHeaderOffset + 26, true)
      const lhExtraLen = view.getUint16(localHeaderOffset + 28, true)
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen
      const slice = bytes.slice(dataStart, dataStart + compSize)
      if (method === 0) {
        files.set(entryName, slice)
      } else if (method === 8) {
        files.set(entryName, await inflateRaw(slice))
      }
    }
  }
  return files
}

async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<Array<Record<string, unknown>>> {
  const entries = await extractZipEntries(buffer)
  const decoder = new TextDecoder('utf-8')
  const parser = new DOMParser()

  const sharedStrings: string[] = []
  const sharedBytes = entries.get('xl/sharedstrings.xml')
  if (sharedBytes) {
    const doc = parser.parseFromString(decoder.decode(sharedBytes), 'application/xml')
    const sis = tagsByLocalName(doc, 'si')
    for (const si of sis) {
      const ts = tagsByLocalName(si, 't').map((el) => el.textContent ?? '')
      sharedStrings.push(ts.join(''))
    }
  }

  const sheetEntry =
    entries.get('xl/worksheets/sheet1.xml') ??
    Array.from(entries.entries()).find(([k]) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))?.[1]
  if (!sheetEntry) return []

  const sheetDoc = parser.parseFromString(decoder.decode(sheetEntry), 'application/xml')
  const rowEls = tagsByLocalName(sheetDoc, 'row')
  const matrix: string[][] = []

  for (const rowEl of rowEls) {
    const cells = tagsByLocalName(rowEl, 'c')
    const rowArr: string[] = []
    for (const cell of cells) {
      const ref = cell.getAttribute('r') ?? ''
      const colIdx = ref ? colRefToIndex(ref) : rowArr.length
      const type = cell.getAttribute('t') ?? ''
      let value = ''
      if (type === 's') {
        const idx = Number(tagsByLocalName(cell, 'v')[0]?.textContent ?? '')
        value = Number.isFinite(idx) ? (sharedStrings[idx] ?? '') : ''
      } else if (type === 'inlineStr') {
        value = tagsByLocalName(cell, 't')
          .map((t) => t.textContent ?? '')
          .join('')
      } else {
        value = tagsByLocalName(cell, 'v')[0]?.textContent ?? ''
      }
      while (rowArr.length <= colIdx) rowArr.push('')
      rowArr[colIdx] = value.trim()
    }
    if (rowArr.some((v) => v.length > 0)) matrix.push(rowArr)
  }

  return matrixToObjects(matrix)
}

export async function parseSpreadsheetFile(file: File): Promise<Array<Record<string, unknown>>> {
  const lower = file.name.toLowerCase()
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
  if (isZip || lower.endsWith('.xlsx')) {
    return parseXlsxBuffer(buffer)
  }
  const text = new TextDecoder('utf-8').decode(bytes)
  return parseDelimitedText(text)
}
