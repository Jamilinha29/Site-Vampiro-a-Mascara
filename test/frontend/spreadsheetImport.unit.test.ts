import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { parseXlsxWorkbook, sheetNameToReferenceKind } from '../../frontend/src/lib/spreadsheetImport'

/** Constrói um ZIP válido (.xlsx) com entradas comprimidas em deflate-raw (method=8). */
function buildDeflatedZip(entries: Array<{ name: string; content: string }>): ArrayBuffer {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const rawBytes = encoder.encode(entry.content)
    const compBytes = new Uint8Array(deflateRawSync(rawBytes))

    const lh = new Uint8Array(30 + nameBytes.length)
    const lhView = new DataView(lh.buffer)
    lhView.setUint32(0, 0x04034b50, true)
    lhView.setUint16(4, 20, true)
    lhView.setUint16(8, 8, true) // deflate
    lhView.setUint32(18, compBytes.length, true)
    lhView.setUint32(22, rawBytes.length, true)
    lhView.setUint16(26, nameBytes.length, true)
    lh.set(nameBytes, 30)

    localParts.push(lh, compBytes)

    const cd = new Uint8Array(46 + nameBytes.length)
    const cdView = new DataView(cd.buffer)
    cdView.setUint32(0, 0x02014b50, true)
    cdView.setUint16(4, 20, true)
    cdView.setUint16(6, 20, true)
    cdView.setUint16(10, 8, true) // deflate
    cdView.setUint32(20, compBytes.length, true)
    cdView.setUint32(24, rawBytes.length, true)
    cdView.setUint16(28, nameBytes.length, true)
    cdView.setUint32(42, offset, true)
    cd.set(nameBytes, 46)
    centralParts.push(cd)

    offset += lh.length + compBytes.length
  }

  const cdSize = centralParts.reduce((acc, p) => acc + p.length, 0)
  const eocd = new Uint8Array(22)
  const eocdView = new DataView(eocd.buffer)
  eocdView.setUint32(0, 0x06054b50, true)
  eocdView.setUint16(8, entries.length, true)
  eocdView.setUint16(10, entries.length, true)
  eocdView.setUint32(12, cdSize, true)
  eocdView.setUint32(16, offset, true)

  const total = offset + cdSize + eocd.length
  const out = new Uint8Array(total)
  let ptr = 0
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, ptr)
    ptr += p.length
  }
  return out.buffer
}

describe('spreadsheetImport — leitura de XLSX grande (>128 KB) sem deadlock no DecompressionStream', () => {
  it('descomprime e lê workbook multi-aba com XML > 128 KB e tags com prefixo namespace sem travar', async () => {
    const sharedStrings: string[] = ['Nome', 'Categoria', 'Descrição']
    const rowXmlParts: string[] = [
      '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="C1" t="s"><x:v>2</x:v></x:c></x:row>',
    ]

    // Gera 900 equipamentos (> 130 KB de XML descomprimido — mais de 2x o buffer 64 KB do DecompressionStream)
    for (let i = 1; i <= 900; i += 1) {
      const nameIdx = sharedStrings.length
      sharedStrings.push(`Espada Valdombra ${i}`)
      const catIdx = sharedStrings.length
      sharedStrings.push('Armas')
      const descIdx = sharedStrings.length
      sharedStrings.push(`Lâmina medieval forjada em Valdombra número ${i} com descrição extensa para ultrapassar 128KB no stream XML.`)
      const r = i + 1
      rowXmlParts.push(
        `<x:row r="${r}"><x:c r="A${r}" t="s"><x:v>${nameIdx}</x:v></x:c><x:c r="B${r}" t="s"><x:v>${catIdx}</x:v></x:c><x:c r="C${r}" t="s"><x:v>${descIdx}</x:v></x:c></x:row>`,
      )
    }

    const sharedXml = `<?xml version="1.0" encoding="UTF-8"?><x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sharedStrings
      .map((s) => `<x:si><x:t>${s}</x:t></x:si>`)
      .join('')}</x:sst>`
    expect(sharedXml.length).toBeGreaterThan(128_000)

    const sheet1Xml = `<?xml version="1.0" encoding="UTF-8"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>${rowXmlParts.join('')}</x:sheetData></x:worksheet>`
    expect(sheet1Xml.length).toBeGreaterThan(128_000)

    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?><x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><x:sheets><x:sheet name="⚔️ Equipamentos (v13)" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>`
    const relsXml = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet1.xml"/></Relationships>`

    const xlsxBuffer = buildDeflatedZip([
      { name: 'xl/SharedStrings.xml', content: sharedXml },
      { name: 'xl/workbook.xml', content: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', content: relsXml },
      { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
    ])

    const result = await parseXlsxWorkbook(xlsxBuffer)
    expect(result.detectedSheetNames).toEqual(['⚔️ Equipamentos (v13)'])
    expect(result.sheets.equipment_type).toHaveLength(900)
    expect(result.sheets.equipment_type[0]?.name).toBe('Espada Valdombra 1')
    expect(result.sheets.equipment_type[899]?.name).toBe('Espada Valdombra 900')
  })

  it('normaliza nomes de abas com emojis, numeração, & e parênteses', () => {
    expect(sheetNameToReferenceKind('⚔️ Equipamentos (v13)')).toBe('equipment_type')
    expect(sheetNameToReferenceKind('08 - Habilidades & Especialidades')).toBe('ability')
    expect(sheetNameToReferenceKind('Regras de XP (0-20)')).toBe('xp_rule')
  })
})
