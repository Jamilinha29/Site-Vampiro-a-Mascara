import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer, { type Browser } from 'puppeteer-core'

export type CharacterSheetPdfInput = {
  theme: 'white' | 'beige' | 'dark'
  markup: string
  css: string
}

type PdfRenderer = (input: CharacterSheetPdfInput) => Promise<Buffer>

let testRenderer: PdfRenderer | null = null

export function setCharacterSheetPdfRendererForTests(renderer: PdfRenderer | null): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('O renderer de teste só pode ser configurado no ambiente de testes.')
  }
  testRenderer = renderer
}

const ORNAMENT_FILES = [
  'frame.png',
  'frame-light.png',
  'star.png',
  'star-light.png',
  'divider.png',
  'divider-light.png',
  'crest.png',
  'crest-light.png',
] as const

const ornamentCache = new Map<string, string>()

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url))

function findOrnamentsDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'frontend', 'public', 'Impressão_A4'),
    path.resolve(process.cwd(), '..', 'frontend', 'public', 'Impressão_A4'),
    path.resolve(process.cwd(), 'frontend', 'dist', 'Impressão_A4'),
    path.resolve(process.cwd(), 'public', 'Impressão_A4'),
    path.resolve(process.cwd(), 'backend', 'dist', 'assets', 'Impressão_A4'),
    path.resolve(MODULE_DIR, '..', 'assets', 'Impressão_A4'),
    path.resolve(MODULE_DIR, '..', '..', '..', 'frontend', 'public', 'Impressão_A4'),
    path.resolve(MODULE_DIR, '..', '..', '..', 'frontend', 'dist', 'Impressão_A4'),
  ]
  for (const dir of candidates) {
    if (existsSync(dir)) return dir
  }
  return null
}

function getOrnamentDataUri(fileName: string): string | null {
  const cached = ornamentCache.get(fileName)
  if (cached) return cached
  const dir = findOrnamentsDir()
  if (!dir) return null
  const fullPath = path.join(dir, fileName)
  if (!existsSync(fullPath)) return null
  try {
    const buf = readFileSync(fullPath)
    const uri = `data:image/png;base64,${buf.toString('base64')}`
    ornamentCache.set(fileName, uri)
    return uri
  } catch {
    return null
  }
}

/**
 * R16: Resolve caminhos locais de ornamentos (`/Impressão_A4/*.png`) no servidor a partir do disco
 * (cache em memória), eliminando o envio repetido de base64 por folha no corpo HTTP do cliente.
 */
export function resolveServerSheetOrnaments(markup: string, css: string): { markup: string; css: string } {
  let nextMarkup = markup
  let nextCss = css
  for (const file of ORNAMENT_FILES) {
    const rawPath = `/Impressão_A4/${file}`
    const encodedPath = `/Impress%C3%A3o_A4/${file}`
    const encodedPathLower = `/Impress%c3%a3o_A4/${file}`
    const hasInMarkup =
      nextMarkup.includes(rawPath) || nextMarkup.includes(encodedPath) || nextMarkup.includes(encodedPathLower)
    const hasInCss =
      nextCss.includes(rawPath) || nextCss.includes(encodedPath) || nextCss.includes(encodedPathLower)
    if (!hasInMarkup && !hasInCss) {
      continue
    }
    const dataUri = getOrnamentDataUri(file)
    if (!dataUri) continue
    if (hasInMarkup) {
      nextMarkup = nextMarkup
        .split(rawPath)
        .join(dataUri)
        .split(encodedPath)
        .join(dataUri)
        .split(encodedPathLower)
        .join(dataUri)
    }
    if (hasInCss) {
      nextCss = nextCss
        .split(rawPath)
        .join(dataUri)
        .split(encodedPath)
        .join(dataUri)
        .split(encodedPathLower)
        .join(dataUri)
    }
  }
  return { markup: nextMarkup, css: nextCss }
}

function findSystemChromium(): string | null {
  const configured = process.env.CHROMIUM_PATH ?? process.env.CHROME_BIN
  if (configured && existsSync(configured)) return configured
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

async function launchBrowser(): Promise<Browser> {
  if (process.env.VERCEL) {
    const chromium = (await import('@sparticuz/chromium')).default
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    })
  }

  const executablePath = findSystemChromium()
  if (!executablePath) {
    throw new Error('Chromium não está instalado. Configure CHROMIUM_PATH para gerar o PDF.')
  }
  const sandboxFallbackArgs = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  if (process.platform === 'win32') {
    try {
      return await puppeteer.launch({ executablePath, args: [], headless: true })
    } catch {
      return puppeteer.launch({ executablePath, args: sandboxFallbackArgs, headless: true })
    }
  }
  return puppeteer.launch({
    executablePath,
    args: sandboxFallbackArgs,
    headless: true,
  })
}

function createDocument({ theme, markup, css }: CharacterSheetPdfInput): string {
  const resolved = resolveServerSheetOrnaments(markup, css)
  const background = theme === 'dark' ? '#141311' : theme === 'beige' ? '#f0e2c4' : '#ffffff'
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
${resolved.css}
@page { size: A4 portrait; margin: 0; }
html, body { box-sizing: border-box; width: 210mm; margin: 0; padding: 0; background: ${background}; }
#pdf-root, #pdf-root * { box-sizing: border-box; }
#pdf-root { width: 210mm; margin: 0 auto; padding: 0; }
#pdf-root .gothic-sheet { width: 210mm; margin: 0 auto; padding: 0; }
#pdf-root .gothic-page {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  min-height: 297mm;
  margin: 0;
  padding: 0;
  break-after: page;
  page-break-after: always;
  break-inside: avoid-page;
  overflow: hidden;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
#pdf-root .gothic-page:last-child { break-after: auto; page-break-after: auto; }
  </style>
</head>
<body class="sheet-theme-${theme}">
  <main id="pdf-root">${resolved.markup}</main>
</body>
</html>`
}

async function renderWithChromium(input: CharacterSheetPdfInput): Promise<Buffer> {
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage()
    await page.setJavaScriptEnabled(false)
    await page.emulateMediaType('print')
    await page.setContent(createDocument(input), { waitUntil: 'load', timeout: 25_000 })
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        Array.from(document.images, (image) =>
          image.decode().catch(() => {
            if (!image.complete || image.naturalWidth === 0) {
              const source = image.currentSrc || image.src
              throw new Error(
                `Não foi possível carregar uma imagem da ficha: ${image.alt || source.slice(0, 64) || 'ornamento'}.`,
              )
            }
          }),
        ),
      )
    })
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    })
    if (pdf.length === 0 || Buffer.from(pdf.subarray(0, 5)).toString() !== '%PDF-') {
      throw new Error('Chromium não gerou um PDF válido para a ficha.')
    }
    return Buffer.from(pdf)
  } finally {
    await browser.close()
  }
}

export function renderCharacterSheetPdf(input: CharacterSheetPdfInput): Promise<Buffer> {
  return testRenderer ? testRenderer(input) : renderWithChromium(input)
}
