import characterPrintCss from './characterPrint.css?raw'
import { resolveSheetKind } from '../../lib/characterSheetKind'
import type { ProfileCharacterSummary } from '../../types/profile'

export type SheetPrintTheme = 'white' | 'beige' | 'dark'

export function resolvePrintSpeciesBanner(character: ProfileCharacterSummary): string {
  const kind = resolveSheetKind(character.species)
  if (kind === 'vampire') return 'VAMPÍRICO'
  if (kind === 'mortal') return 'MORTAL'
  const explicit = (character.identity?.otherSpeciesType || character.species || '').trim()
  if (!explicit || /^outras?\s+ra[çc]as?$/i.test(explicit)) return 'ESPÉCIE'
  return explicit.toLocaleUpperCase('pt-BR')
}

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
  '/Impressão_A4/star-light.png',
  '/Impressão_A4/divider.png',
  '/Impressão_A4/divider-light.png',
  '/Impressão_A4/crest.png',
  '/Impressão_A4/crest-light.png',
] as const

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | void> {
  return Promise.race([
    promise,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, ms)
    }),
  ])
}

function waitForImageElement(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) {
    if (typeof img.decode === 'function') {
      return img.decode().catch(() => undefined)
    }
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    const done = () => {
      img.removeEventListener('load', done)
      img.removeEventListener('error', done)
      resolve()
    }
    img.addEventListener('load', done, { once: true })
    img.addEventListener('error', done, { once: true })
    if (img.complete) done()
  })
}

function preloadAssetUrl(src: string): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve()
  return new Promise<void>((resolve) => {
    const img = new Image()
    img.onload = () => resolve()
    img.onerror = () => resolve()
    img.src = src
  })
}

/**
 * Aguarda fontes web, imagens da ficha e ornamentos do tema ativo antes de imprimir ou gerar PDF (Seção 16).
 */
export async function waitForPrintAssets(
  sheetContainer: HTMLElement | null,
  theme: SheetPrintTheme = 'white',
): Promise<void> {
  const tasks: Promise<unknown>[] = []

  const fontSet = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts
  if (fontSet?.ready) {
    tasks.push(withTimeout(fontSet.ready.catch(() => undefined), 2500))
  }

  const themeAssets =
    theme === 'dark'
      ? ['/Impressão_A4/frame-light.png', '/Impressão_A4/star-light.png', '/Impressão_A4/divider-light.png', '/Impressão_A4/crest-light.png']
      : ['/Impressão_A4/frame.png', '/Impressão_A4/star.png', '/Impressão_A4/divider.png', '/Impressão_A4/crest.png']

  for (const asset of themeAssets) {
    tasks.push(withTimeout(preloadAssetUrl(asset), 2000))
  }

  if (sheetContainer) {
    const imgs = Array.from(sheetContainer.querySelectorAll('img'))
    for (const img of imgs) {
      tasks.push(withTimeout(waitForImageElement(img), 2000))
    }
  }

  await Promise.all(tasks)

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => resolve())
      })
    })
  }
}

/**
 * Renderiza cada folha A4 em um PDF e inicia o download do arquivo.
 */
export async function exportCharacterSheetPdf(
  sheetContainer: HTMLElement | null,
  options: { characterName: string; theme: SheetPrintTheme },
): Promise<string> {
  if (!sheetContainer) {
    throw new Error('Modelo da ficha não encontrado na tela.')
  }

  const sheetRoot = sheetContainer.querySelector('.gothic-sheet')
  if (!sheetRoot) {
    throw new Error('Modelo da ficha A4 não encontrado.')
  }

  const filename = `ficha-${slugifySheetName(options.characterName)}-${options.theme}.pdf`
  const cloned = sheetRoot.cloneNode(true) as HTMLElement
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.tabIndex = -1
  Object.assign(iframe.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: '210mm',
    height: '297mm',
    opacity: '0',
    border: '0',
    pointerEvents: 'none',
  })
  document.body.appendChild(iframe)
  try {
    await waitForPrintAssets(sheetContainer, options.theme)

    const loaded = new Promise<void>((resolve, reject) => {
      iframe.addEventListener('load', () => resolve(), { once: true })
      iframe.addEventListener('error', () => reject(new Error('Não foi possível preparar a ficha para o PDF.')), {
        once: true,
      })
    })
    const pageBg = options.theme === 'dark' ? '#141311' : options.theme === 'beige' ? '#f0e2c4' : '#fbfbf8'
    iframe.srcdoc = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
${characterPrintCss}
html, body {
  box-sizing: border-box;
  width: 210mm;
  margin: 0;
  padding: 0;
  background: ${pageBg};
}
#pdf-root {
  width: 210mm;
}
#pdf-root .gothic-page {
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  min-height: 297mm;
  overflow: hidden;
  break-after: page;
}
#pdf-root .gothic-page:last-child {
  break-after: auto;
}
  </style>
</head>
<body class="sheet-theme-${options.theme}">
  <main id="pdf-root">${cloned.outerHTML}</main>
</body>
</html>`
    await loaded

    const frameDocument = iframe.contentDocument
    const pdfRoot = frameDocument?.getElementById('pdf-root')
    if (!frameDocument || !pdfRoot) {
      throw new Error('Não foi possível montar as páginas da ficha para o PDF.')
    }

    await waitForPrintAssets(pdfRoot, options.theme)
    if (frameDocument.fonts?.ready) {
      await frameDocument.fonts.ready
    }
    const pages = Array.from(pdfRoot.querySelectorAll<HTMLElement>('.gothic-page'))
    if (pages.length === 0) {
      throw new Error('A ficha não possui páginas para exportar.')
    }

    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ])
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    for (const [index, page] of pages.entries()) {
      const canvas = await html2canvas(page, {
        backgroundColor: pageBg,
        scale: 2,
        useCORS: true,
        allowTaint: false,
        logging: false,
        imageTimeout: 15000,
        windowWidth: Math.ceil(page.getBoundingClientRect().width),
        windowHeight: Math.ceil(page.getBoundingClientRect().height),
      })
      if (canvas.width === 0 || canvas.height === 0) {
        throw new Error(`Não foi possível renderizar a folha ${index + 1} da ficha.`)
      }
      if (index > 0) {
        pdf.addPage('a4', 'portrait')
      }
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, 297, undefined, 'FAST')
    }

    const blob = pdf.output('blob')
    if (blob.size === 0) {
      throw new Error('O arquivo PDF gerado está vazio.')
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } finally {
    iframe.remove()
  }

  return filename
}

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
