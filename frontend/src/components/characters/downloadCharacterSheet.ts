import characterPrintCss from './characterPrint.css?raw'

export type SheetPrintTheme = 'white' | 'beige' | 'dark'

function slugifySheetName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'personagem'
  )
}

async function fetchAsDataUrl(src: string): Promise<string | null> {
  if (!src || src.startsWith('data:')) return src || null
  try {
    const absUrl = new URL(src, window.location.origin).href
    const response = await fetch(absUrl)
    if (!response.ok) return null
    const blob = await response.blob()
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

const SHEET_ORNAMENT_PATHS = [
  '/Impressão_A4/frame.png',
  '/Impressão_A4/frame-light.png',
  '/Impressão_A4/star.png',
  '/Impressão_A4/divider.png',
] as const

export async function downloadCharacterSheetFile(
  sheetContainer: HTMLElement | null,
  options: { characterName: string; theme: SheetPrintTheme },
): Promise<string> {
  if (!sheetContainer) {
    throw new Error('Modelo da ficha não encontrado na tela.')
  }
  const sheetRoot = (sheetContainer.querySelector('.gothic-sheet') as HTMLElement | null) ?? sheetContainer
  const cloned = sheetRoot.cloneNode(true) as HTMLElement

  const ornamentMap = new Map<string, string>()
  await Promise.all(
    SHEET_ORNAMENT_PATHS.map(async (path) => {
      const encoded = await fetchAsDataUrl(path)
      if (encoded) ornamentMap.set(path, encoded)
    }),
  )

  const imgs = Array.from(cloned.querySelectorAll('img'))
  await Promise.all(
    imgs.map(async (img) => {
      const rawSrc = img.getAttribute('src') ?? ''
      if (!rawSrc) return
      const cached = ornamentMap.get(rawSrc)
      if (cached) {
        img.setAttribute('src', cached)
        return
      }
      const inlined = await fetchAsDataUrl(rawSrc)
      if (inlined) {
        img.setAttribute('src', inlined)
      } else if (rawSrc.startsWith('/')) {
        img.setAttribute('src', new URL(rawSrc, window.location.origin).href)
      }
    }),
  )

  let embeddedCss = characterPrintCss
  for (const [path, dataUrl] of ornamentMap.entries()) {
    embeddedCss = embeddedCss.split(`url('${path}')`).join(`url('${dataUrl}')`)
    embeddedCss = embeddedCss.split(`url("${path}")`).join(`url("${dataUrl}")`)
  }

  const pageBg = options.theme === 'dark' ? '#0c0c0f' : options.theme === 'beige' ? '#2c241b' : '#e5e5e5'
  const safeTitle = options.characterName.replace(/[<>&"]/g, '') || 'Personagem'
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Ficha · ${safeTitle} · As Crônicas de Beladona</title>
  <style>
${embeddedCss}
html, body {
  margin: 0;
  padding: 0;
  background: ${pageBg};
}
.download-sheet-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 20px 12px;
}
.download-sheet-wrap .gothic-page {
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
}
@media print {
  html, body { background: transparent !important; }
  .download-sheet-wrap { display: block; padding: 0; gap: 0; }
  .download-sheet-wrap .gothic-page { box-shadow: none; }
}
  </style>
</head>
<body class="sheet-theme-${options.theme}">
  <main class="download-sheet-wrap">
    ${cloned.outerHTML}
  </main>
</body>
</html>`

  const filename = `ficha-${slugifySheetName(options.characterName)}-${options.theme}.html`
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}


function escapePdfText(input: string): string {
  const normalized = input
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
  let out = ''
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i)
    const ch = code >= 32 && code <= 255 ? normalized[i]! : '?'
    if (ch === '\\' || ch === '(' || ch === ')') out += `\\${ch}`
    else out += ch
  }
  return out
}

function wrapPdfLines(text: string, maxChars = 84): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if (!cur) cur = w
    else if (cur.length + 1 + w.length <= maxChars) cur += ` ${w}`
    else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  return lines
}

function buildSimplePdfBytes(title: string, sections: Array<{ heading: string; rows: string[] }>): Uint8Array {
  const lines: Array<{ text: string; bold: boolean; size: number }> = [
    { text: title, bold: true, size: 15 },
    { text: `Gerado em ${new Date().toLocaleString('pt-BR')} - As Cronicas de Beladona (Valdombra 1242)`, bold: false, size: 9 },
    { text: '', bold: false, size: 8 },
  ]
  for (const sec of sections) {
    lines.push({ text: sec.heading.toUpperCase(), bold: true, size: 11 })
    for (const row of sec.rows) {
      for (const wrapped of wrapPdfLines(row, 88)) {
        lines.push({ text: wrapped, bold: false, size: 9.5 })
      }
    }
    lines.push({ text: '', bold: false, size: 6 })
  }

  const pages: Array<Array<{ text: string; bold: boolean; size: number; y: number }>> = []
  let currentPage: Array<{ text: string; bold: boolean; size: number; y: number }> = []
  let y = 800
  for (const line of lines) {
    const step = line.size + 4
    if (y - step < 48) {
      pages.push(currentPage)
      currentPage = []
      y = 800
    }
    currentPage.push({ ...line, y })
    y -= step
  }
  if (currentPage.length > 0) pages.push(currentPage)

  const objects: string[] = []
  objects.push('<< /Type /Catalog /Pages 2 0 R >>')
  const pageObjNums: number[] = []
  const contentObjNums: number[] = []
  let nextNum = 5
  for (let i = 0; i < pages.length; i += 1) {
    pageObjNums.push(nextNum++)
    contentObjNums.push(nextNum++)
  }
  objects.push(`<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')

  for (let i = 0; i < pages.length; i += 1) {
    const pageNum = pageObjNums[i]!
    const contentNum = contentObjNums[i]!
    const cmds = ['BT']
    for (const item of pages[i]!) {
      if (!item.text) continue
      const font = item.bold ? '/F2' : '/F1'
      cmds.push(`${font} ${item.size} Tf 1 0 0 1 42 ${item.y} Tm (${escapePdfText(item.text)}) Tj`)
    }
    cmds.push('ET')
    const stream = cmds.join('\n')
    objects[pageNum - 1] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>`
    objects[contentNum - 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  }

  const chunks: string[] = ['%PDF-1.4\n']
  const offsets: number[] = [0]
  let cursor = chunks[0]!.length
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(cursor)
    const objStr = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`
    chunks.push(objStr)
    cursor += objStr.length
  }
  const xrefPos = cursor
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`]
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]!).padStart(10, '0')} 00000 n \n`)
  }
  chunks.push(xrefLines.join(''))
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`)

  const text = chunks.join('')
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i += 1) {
    bytes[i] = text.charCodeAt(i) & 0xff
  }
  return bytes
}

/**
 * Etapa 4.4: Gera e baixa um arquivo PDF limpo e imprimível com identidade, reservas,
 * atributos, aptidões, especializações de ofício (nível e mentor), equipamentos e grimório.
 */
export function downloadCharacterSheetPdf(
  character: import('../../types/profile').ProfileCharacterSummary,
): string {
  const stats = character.balanceStats ?? {}
  const idn = character.identity
  const craftSpecs = idn?.craftSpecializations ?? []
  const masteryLabels = ['Iniciante', 'Aprendiz', 'Oficial', 'Especialista', 'Mestre', 'Grao-Mestre']

  const attrs = [
    ['Forca', stats.forca ?? 1],
    ['Destreza', stats.destreza ?? 1],
    ['Vigor', stats.vigor ?? 1],
    ['Carisma', stats.carisma ?? 1],
    ['Manipulacao', stats.manipulacao ?? 1],
    ['Aparencia', stats.aparencia ?? 1],
    ['Percepcao', stats.percepcao ?? 1],
    ['Inteligencia', stats.inteligencia ?? 1],
    ['Raciocinio', stats.raciocinio ?? 1],
  ].map(([label, val]) => `${label}: ${val}`)

  const aptEntries = Object.entries(stats)
    .filter(
      ([k, v]) =>
        v > 0 &&
        !['forca', 'destreza', 'vigor', 'carisma', 'manipulacao', 'aparencia', 'percepcao', 'inteligencia', 'raciocinio'].includes(k),
    )
    .map(([k, v]) => `${k}: ${v}`)

  const craftRows =
    craftSpecs.length > 0
      ? craftSpecs.map((s) => {
          const lvl = Math.max(0, Math.min(5, Math.floor(s.specialtyLevel ?? 0)))
          const title = masteryLabels[lvl] ?? 'Iniciante'
          const mentor = s.lastMentorName ? ` | Mentor: ${s.lastMentorName}` : ''
          const pts = Math.floor(s.knowledgePoints ?? 0)
          return `${s.craftName} (${s.oficioOrigemId}) - Nv. ${lvl} (${title}) | Conhecimento: ${pts} pts${mentor}`
        })
      : [idn?.craftName || 'Nenhum oficio registrado.']

  const inventoryItems = character.inventory ?? []
  const weaponAndGearRows =
    inventoryItems.length > 0
      ? inventoryItems.map(
          (i) =>
            `${i.name} [${i.category} / ${i.rarity}]${i.equipped ? ' (Equipado)' : ''}${
              i.durability ? ` | Durab. ${i.durability.current}/${i.durability.max}` : ''
            }${i.quantity && i.quantity > 1 ? ` x${i.quantity}` : ''}`,
        )
      : ['Inventario vazio.']

  const createdSkillsList = character.createdSkills ?? []
  const skillRows =
    createdSkillsList.length > 0
      ? createdSkillsList.map(
          (sk) => `${sk.name} (${sk.die}${sk.attribute ? ` + ${sk.attribute}` : ''}): ${sk.howItWorks || 'Sem descricao.'}`,
        )
      : ['Nenhuma habilidade/magia criada na ficha.']

  const reservesRows = [
    `HP: ${character.hp.current}/${character.hp.max}${character.vitals?.hpDie ? ` (Dado ${character.vitals.hpDie})` : ''}`,
    character.mana
      ? `Mana/Glamour: ${character.mana.current}/${character.mana.max}${character.vitals?.manaDie ? ` (Dado ${character.vitals.manaDie})` : ''}`
      : null,
    character.blood ? `Sangue: ${character.blood.current}/${character.blood.max}` : null,
    character.will ? `Forca de Vontade: ${character.will.current}/${character.will.max}` : null,
    `CA: ${character.vitals?.caValue ?? character.vitals?.caBaseRoll ?? 10}`,
    `Nivel: ${character.level} | XP: ${character.xp?.current ?? 0}/${character.xp?.toNext ?? 100}`,
  ].filter(Boolean) as string[]

  const pdfBytes = buildSimplePdfBytes(`Ficha de Personagem - ${character.name}`, [
    {
      heading: 'Identidade',
      rows: [
        `Nome: ${character.name} | Especie: ${character.species}${character.clan ? ` | Linhagem/Cla: ${character.clan}` : ''}`,
        `Classe: ${character.characterClass ?? 'Sem classe'}${character.subclass ? ` | Subclasse: ${character.subclass}` : ''}`,
        `Fe: ${idn?.faith || '-'} | Conceito: ${idn?.concept || '-'} | Natureza: ${idn?.nature || '-'} | Conduta: ${idn?.demeanor || '-'}`,
      ],
    },
    { heading: 'Reservas e Combate', rows: reservesRows },
    { heading: 'Atributos', rows: [attrs.slice(0, 3).join(' | '), attrs.slice(3, 6).join(' | '), attrs.slice(6, 9).join(' | ')] },
    { heading: 'Aptidoes e Competencias', rows: [aptEntries.length > 0 ? aptEntries.join(' | ') : 'Sem pontos registrados.'] },
    { heading: 'Especializacoes de Oficio (Nivel e Mentor)', rows: craftRows },
    { heading: 'Armas, Equipamentos e Inventario', rows: weaponAndGearRows },
    { heading: 'Grimorio e Habilidades', rows: skillRows },
  ])

  const filename = `ficha-${slugifySheetName(character.name)}.pdf`
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  return filename
}
