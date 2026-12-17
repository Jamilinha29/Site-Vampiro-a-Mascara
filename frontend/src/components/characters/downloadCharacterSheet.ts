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
