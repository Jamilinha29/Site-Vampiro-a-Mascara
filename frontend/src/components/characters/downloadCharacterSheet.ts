import characterPrintCss from './characterPrint.css?raw'
import { resolveSheetKind } from '../../lib/characterSheetKind'
import { api } from '../../services/api'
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

export function formatSheetEmissionStamp(timeZone?: string | null, date = new Date()): string {
  try {
    return date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    })
  } catch {
    return date.toLocaleString('pt-BR')
  }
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

function isLocalSheetOrnamentPath(src: string): boolean {
  const trimmed = src.trim()
  return (
    trimmed.startsWith('/Impressão_A4/') ||
    trimmed.startsWith('/Impress%C3%A3o_A4/')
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
 * R29: Garante que todas as páginas clonadas exibam o carimbo de emissão logo na 1ª exportação,
 * sem depender de re-render assíncrono do React state antes do clique.
 */
function ensureEmissionStampInClone(cloned: HTMLElement, stamp: string): void {
  const text = `Emitida em ${stamp}`
  const footers = Array.from(cloned.querySelectorAll('.g-crest-footer'))
  for (const footer of footers) {
    const existing = footer.querySelector('.g-page-stamp')
    if (existing) {
      existing.textContent = text
      continue
    }
    const leftGroup = footer.querySelector('.g-footer-left')
    const span = document.createElement('span')
    span.className = 'g-page-stamp'
    span.textContent = text
    if (leftGroup) {
      leftGroup.appendChild(span)
    } else {
      footer.prepend(span)
    }
  }
}

export async function exportCharacterSheetPdf(
  sheetContainer: HTMLElement | null,
  options: {
    characterId: string
    characterName: string
    theme: SheetPrintTheme
    stamp?: string | null
    timeZone?: string | null
  },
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
  cloned.dataset.characterId = options.characterId
  cloned.dataset.theme = options.theme

  // R29: Sempre grava o carimbo de emissão na primeira exportação
  const effectiveStamp = (options.stamp ?? '').trim() || formatSheetEmissionStamp(options.timeZone)
  ensureEmissionStampInClone(cloned, effectiveStamp)

  // R16: NÃO embute base64 repetido dos ornamentos locais (`/Impressão_A4/*.png`) no corpo HTTP!
  // O backend resolve e deduplica esses ornamentos direto do disco com cache em memória.
  // Apenas imagens externas/retrato do personagem são convertidas uma única vez quando necessário.
  const fetchedCache = new Map<string, string>()
  await Promise.all(
    Array.from(cloned.querySelectorAll('img')).map(async (image) => {
      const source = (image.getAttribute('src') ?? '').trim()
      if (!source) throw new Error('Uma imagem da ficha está sem endereço.')
      if (isLocalSheetOrnamentPath(source)) {
        // Mantém caminho leve (/Impressão_A4/...) para o servidor resolver em memória
        return
      }
      if (source.startsWith('data:')) {
        if (source.length > 1_500_000) {
          throw new Error('O retrato da ficha excede o limite de tamanho permitido para PDF.')
        }
        return
      }
      let dataUrl = fetchedCache.get(source) ?? null
      if (!dataUrl) {
        dataUrl = await fetchAsDataUrl(source)
        if (!dataUrl) {
          throw new Error(`Não foi possível preparar a imagem "${image.alt || 'da ficha'}" para o PDF.`)
        }
        if (dataUrl.length > 1_500_000) {
          throw new Error('O retrato da ficha é grande demais para ser incluído no PDF.')
        }
        fetchedCache.set(source, dataUrl)
      }
      image.setAttribute('src', dataUrl)
    }),
  )

  const markup = cloned.outerHTML
  const payloadBytes = new Blob([markup, characterPrintCss]).size
  if (payloadBytes > 2_300_000) {
    throw new Error(
      'O conteúdo da ficha excedeu o limite técnico de envio para PDF. Reduza o tamanho do retrato e tente novamente.',
    )
  }

  const blob = await api.downloadCharacterSheetPdf(options.characterId, {
    theme: options.theme,
    markup,
    css: characterPrintCss,
  })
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
  return filename
}

export async function downloadCharacterSheetFile(
  sheetContainer: HTMLElement | null,
  options: { characterName: string; theme: SheetPrintTheme; stamp?: string | null; timeZone?: string | null },
): Promise<string> {
  if (!sheetContainer) {
    throw new Error('Modelo da ficha não encontrado na tela.')
  }
  const sheetRoot = (sheetContainer.querySelector('.gothic-sheet') as HTMLElement | null) ?? sheetContainer
  const cloned = sheetRoot.cloneNode(true) as HTMLElement
  const effectiveStamp = (options.stamp ?? '').trim() || formatSheetEmissionStamp(options.timeZone)
  ensureEmissionStampInClone(cloned, effectiveStamp)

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
