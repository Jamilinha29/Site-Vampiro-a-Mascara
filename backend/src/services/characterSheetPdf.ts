import { existsSync } from 'node:fs'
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
  return puppeteer.launch({
    executablePath,
    args: process.platform === 'win32' ? [] : ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    headless: true,
  })
}

function createDocument({ theme, markup, css }: CharacterSheetPdfInput): string {
  const background = theme === 'dark' ? '#141311' : theme === 'beige' ? '#f0e2c4' : '#fbfbf8'
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
${css}
@page { size: A4 portrait; margin: 0; }
html, body { box-sizing: border-box; width: 210mm; margin: 0; padding: 0; background: ${background}; }
#pdf-root { width: 210mm; }
#pdf-root .gothic-page { box-sizing: border-box; width: 210mm; min-height: 297mm; break-after: page; page-break-after: always; }
#pdf-root .gothic-page:last-child { break-after: auto; page-break-after: auto; }
  </style>
</head>
<body class="sheet-theme-${theme}">
  <main id="pdf-root">${markup}</main>
</body>
</html>`
}

async function renderWithChromium(input: CharacterSheetPdfInput): Promise<Buffer> {
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage()
    await page.setJavaScriptEnabled(false)
    await page.emulateMediaType('print')
    await page.setContent(createDocument(input), { waitUntil: 'load', timeout: 20_000 })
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
