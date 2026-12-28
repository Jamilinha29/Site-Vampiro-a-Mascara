#!/usr/bin/env node
/**
 * R35: Verificação real em Chromium da ficha A4 Valdombra 1242 (Branca, Bege e Dark).
 * Valida tanto a ficha padrão completa de 2 páginas quanto a paginação com continuação/overflow (Folha 3+):
 *   - cabeçalho %PDF- válido
 *   - contagem física exata de páginas (/Type /Page)
 *   - ausência de imagens quebradas após decode
 *   - ausência de sobreposição entre .g-body e .g-crest-footer (nem vazamento vertical do corpo)
 * Trata ausência de Chromium de forma graciosa (SKIP com código 0, exceto com --require-browser).
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')
const require = createRequire(import.meta.url)

function findChromium() {
  const configured = (process.env.CHROMIUM_PATH || process.env.CHROME_BIN || '').trim()
  if (configured) {
    if (existsSync(configured)) return configured
    console.warn(`[verify:pdf] Aviso: CHROMIUM_PATH/CHROME_BIN aponta para caminho inexistente: ${configured}`)
  }

  let candidates = []
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || ''
    candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      ...(localAppData
        ? [
            path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
            path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          ]
        : []),
    ]
  } else if (process.platform === 'darwin') {
    candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]
  } else {
    candidates = [
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
    ]
  }

  return candidates.find((c) => existsSync(c)) ?? null
}

function countPdfPages(pdfBuffer) {
  const latin = pdfBuffer.toString('latin1')
  const matches = latin.match(/\/Type\s*\/Page\b(?!s)/g)
  return matches ? matches.length : 0
}

function loadThemeOrnaments(theme) {
  const frameFile = theme === 'dark' ? 'frame-light.png' : 'frame.png'
  const crestFile = theme === 'dark' ? 'crest-light.png' : 'crest.png'
  const ornamentDir = path.resolve(ROOT, 'frontend', 'public', 'Impressão_A4')
  return {
    frameUri: `data:image/png;base64,${readFileSync(path.join(ornamentDir, frameFile)).toString('base64')}`,
    crestUri: `data:image/png;base64,${readFileSync(path.join(ornamentDir, crestFile)).toString('base64')}`,
  }
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function renderStatRows(items, max) {
  return items
    .map(
      ([label, val]) =>
        `<div class="g-stat"><span class="g-stat-name">${label}</span><span class="g-stat-val">${val}<span class="g-stat-max"> / ${max}</span></span></div>`,
    )
    .join('')
}

function renderPageFrame({ frameUri, crestUri, pageNumber, totalPages, footerTitle, bodyHtml }) {
  return `
    <section class="gothic-page" data-page="${pageNumber}">
      <img class="g-page-frame" src="${frameUri}" alt="" />
      <div class="g-frame">
        <header class="g-topbar">
          <span class="g-topbar-left">VALDOMBRA</span>
          <span class="g-topbar-center"><span class="g-diamond">◆</span><span>AS CRÔNICAS DE BELADONA</span><span class="g-diamond">◆</span></span>
          <span class="g-topbar-right">1242</span>
        </header>
        <div class="g-body">${bodyHtml}</div>
        <footer class="g-crest-footer">
          <div class="g-footer-left">
            <span class="g-footer-title">${footerTitle}</span>
            <span class="g-page-stamp">Emitida em 23/12/2026 21:00</span>
          </div>
          <img class="g-crest-img" src="${crestUri}" alt="" />
          <span class="g-page-meta">FOLHA ${pad2(pageNumber)} / ${pad2(totalPages)}</span>
        </footer>
      </div>
    </section>`
}

function buildCorePagesHtml({ frameUri, crestUri, totalPages }) {
  const page1Body = `
    <section class="g-top-identity">
      <div class="g-portrait"><div class="g-portrait-inner"><span>RETRATO</span></div></div>
      <div class="g-id-grid">
        <div class="g-id-row g-id-row--top">
          <div class="g-id-cell g-id-cell--name"><span class="g-field-label">PERSONAGEM</span><span class="g-field-val">Elvaris Val'Mour</span></div>
          <div class="g-id-cell"><span class="g-field-label">NÍVEL</span><span class="g-field-val">2 <span class="g-vital-denom">/ 20</span></span></div>
          <div class="g-id-cell"><span class="g-field-label">XP ATUAL / META</span><span class="g-field-val g-num-pair g-num-pair--xp"><span class="g-hand-slot g-hand-slot--xp"></span><span class="g-vital-denom">/</span><span class="g-hand-slot g-hand-slot--xp"></span></span></div>
        </div>
        <div class="g-id-row g-id-row--mid">
          <div class="g-id-cell"><span class="g-field-label">ESPÉCIE</span><span class="g-field-val">Vampiro</span></div>
          <div class="g-id-cell"><span class="g-field-label">ORIGEM</span><span class="g-field-val">Brujah</span></div>
          <div class="g-id-cell"><span class="g-field-label">CLASSE</span><span class="g-field-val">Cavaleiro</span></div>
        </div>
        <div class="g-id-row g-id-row--bot">
          <div class="g-id-cell"><span class="g-field-label">JOGADOR</span><span class="g-field-val">Teste E2E</span></div>
          <div class="g-id-cell"><span class="g-field-label">NATUREZA</span><span class="g-field-val">Bravo</span></div>
          <div class="g-id-cell"><span class="g-field-label">COMPORTAMENTO</span><span class="g-field-val">Defensor</span></div>
        </div>
      </div>
    </section>

    <section class="g-vitals-bar">
      <div class="g-vital-cell"><span class="g-field-label">VITALIDADE (HP)</span><div class="g-vital-num"><span>14</span><span class="g-vital-denom">/ 20</span></div></div>
      <div class="g-vital-cell"><span class="g-field-label">DEFESA (CA)</span><div class="g-vital-num"><span>12</span><span class="g-vital-denom">CA</span></div></div>
      <div class="g-vital-cell"><span class="g-field-label">FORÇA DE VONTADE</span><div class="g-vital-num"><span>4</span><span class="g-vital-denom">/ 5</span></div></div>
      <div class="g-vital-cell"><span class="g-field-label">HUMANIDADE</span><div class="g-vital-num"><span>7</span><span class="g-vital-denom">/ 10</span></div></div>
      <div class="g-vital-cell"><span class="g-field-label">SANGUE</span><div class="g-vital-num"><span>8</span><span class="g-vital-denom">/ 10</span></div></div>
    </section>

    <section class="g-section-wrap">
      <h2 class="g-band"><span>ATRIBUTOS</span></h2>
      <div class="g-cols-3">
        <div>
          <h3 class="g-col-heading">Físicos</h3>
          ${renderStatRows([['Força', 3], ['Destreza', 2], ['Vigor', 3]], 6)}
        </div>
        <div>
          <h3 class="g-col-heading">Sociais</h3>
          ${renderStatRows([['Carisma', 2], ['Manipulação', 1], ['Aparência', 2]], 6)}
        </div>
        <div>
          <h3 class="g-col-heading">Mentais</h3>
          ${renderStatRows([['Percepção', 2], ['Inteligência', 2], ['Raciocínio', 2]], 6)}
        </div>
      </div>
    </section>

    <section class="g-section-wrap">
      <h2 class="g-band"><span>APTIDÕES</span></h2>
      <div class="g-cols-3">
        <div>
          <h3 class="g-col-heading">Talentos</h3>
          ${renderStatRows([
            ['Prontidão', 2], ['Esportes', 2], ['Briga', 3], ['Esquiva', 2], ['Empatia', 1],
            ['Expressão', 1], ['Intimidação', 2], ['Liderança', 1], ['Manha', 1], ['Lábia', 0],
          ], 5)}
        </div>
        <div>
          <h3 class="g-col-heading">Perícias</h3>
          ${renderStatRows([
            ['Empatia c/ Animais', 1], ['Arqueirismo', 0], ['Ofícios', 1], ['Etiqueta', 1], ['Herbalismo', 0],
            ['Armas Brancas', 3], ['Performance', 0], ['Cavalgar', 2], ['Furtividade', 1], ['Sobrevivência', 1],
          ], 5)}
        </div>
        <div>
          <h3 class="g-col-heading">Conhecimentos</h3>
          ${renderStatRows([
            ['Acadêmicos', 1], ['Investigação', 2], ['Direito', 0], ['Linguística', 1], ['Medicina', 1],
            ['Ocultismo', 1], ['Política', 1], ['Ciências', 0], ['Senescalia', 1], ['Teologia', 1],
            ['Idioma: Latim', ''],
          ], 5)}
        </div>
      </div>
    </section>

    <section class="g-section-wrap">
      <h2 class="g-band"><span>TRAÇOS DE ESPÉCIE</span></h2>
      <div class="g-traits-box">
        <div class="g-traits-row-3">
          <div class="g-inline-field"><span class="g-field-label">LINHAGEM OU CLÃ</span><p class="g-inline-text">Brujah</p></div>
          <div class="g-inline-field"><span class="g-field-label">FORMA ATUAL</span><p class="g-inline-text">Neófito</p></div>
          <div class="g-inline-field"><span class="g-field-label">GRAU</span><p class="g-inline-text">1 / 4</p></div>
        </div>
        <div class="g-traits-row-2">
          <div class="g-inline-field"><span class="g-field-label">TRAÇO</span><p class="g-inline-text">Grau 1 · Sangue Fervoroso</p></div>
          <div class="g-inline-field"><span class="g-field-label">ATAQUE E DANO / DOM</span><p class="g-inline-text">Golpe de Vanguarda: +1 em testes de impacto corporal</p></div>
        </div>
        <div class="g-traits-row-2">
          <div class="g-inline-field"><span class="g-field-label">EFEITO</span><p class="g-inline-text">Impulso físico imediato em cenas de combate e confronto direto.</p></div>
          <div class="g-inline-field"><span class="g-field-label">CONDIÇÕES</span><p class="g-inline-text"></p></div>
        </div>
      </div>
    </section>

    <section class="g-section-wrap" style="flex: 1 1 auto">
      <h2 class="g-band"><span>HABILIDADES INICIAIS</span></h2>
      <div class="g-init-skills">
        <div class="g-init-skill-card">
          <div class="g-inline-field"><span class="g-field-label">NOME</span><p class="g-inline-text" style="font-weight:700">Estocada de Valdombra</p></div>
          <div class="g-init-skill-meta">
            <div class="g-inline-field"><span class="g-field-label">TESTE</span><p class="g-inline-text">1d20 + Força +3</p></div>
            <div class="g-inline-field"><span class="g-field-label">CUSTO / USO</span><p class="g-inline-text">Sangue 1</p></div>
          </div>
          <div class="g-inline-field" style="border-bottom:0;flex:1 1 auto">
            <span class="g-field-label">EFEITO</span>
            <p class="g-init-skill-effect">Avança em linha reta desferindo estocada precisa contra a guarda do inimigo.</p>
          </div>
        </div>
        <div class="g-init-skill-card">
          <div class="g-inline-field"><span class="g-field-label">NOME</span><p class="g-inline-text" style="font-weight:700"></p></div>
          <div class="g-init-skill-meta">
            <div class="g-inline-field"><span class="g-field-label">TESTE</span><p class="g-inline-text"></p></div>
            <div class="g-inline-field"><span class="g-field-label">CUSTO / USO</span><p class="g-inline-text"></p></div>
          </div>
          <div class="g-inline-field" style="border-bottom:0;flex:1 1 auto">
            <span class="g-field-label">EFEITO</span>
            <div class="g-write-lines"><div class="g-write-line"></div><div class="g-write-line"></div></div>
          </div>
        </div>
      </div>
    </section>`

  const evoRows = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]
    .map((lvl, idx) => {
      if (idx === 0) {
        return `<tr><td class="g-evo-lvl">${pad2(lvl)}</td><td><strong>Postura da Abadia</strong> — Mantém guarda fechada contra investidas noturnas.</td><td class="g-evo-test">1d20 + Vigor +3</td><td class="g-evo-cost">Sangue 1</td></tr>`
      }
      return `<tr><td class="g-evo-lvl">${pad2(lvl)}</td><td></td><td class="g-evo-test"></td><td class="g-evo-cost"></td></tr>`
    })
    .join('')

  const invRows = [
    '<tr><td>Espada Curta Brujah</td><td class="g-col-qty">1</td><td>Equipado · 1 mão · Durab. 10/10</td></tr>',
    ...Array.from({ length: 11 }, () => '<tr class="g-table-blank"><td></td><td class="g-col-qty"></td><td></td></tr>'),
  ].join('')

  const page2Body = `
    <section class="g-section-wrap">
      <div class="g-evo-header">
        <div>
          <h2 class="g-evo-title">Evolução de habilidades</h2>
          <p class="g-evo-hint">Registre técnicas adquiridas nos níveis pares. Poderes de itens ou do narrador não consomem vagas.</p>
        </div>
        <div class="g-id-cell"><span class="g-field-label">PERSONAGEM</span><span class="g-field-val">Elvaris Val'Mour</span></div>
        <div class="g-id-cell"><span class="g-field-label">OPORTUNIDADES</span><span class="g-field-val">1 <span class="g-vital-denom">/ 10</span></span></div>
      </div>
      <table class="g-table g-table--evo" style="margin-top:1.2mm">
        <thead><tr><th>NV.</th><th>HABILIDADE &amp; EFEITO</th><th>TESTE</th><th>CUSTO / USO</th></tr></thead>
        <tbody>${evoRows}</tbody>
      </table>
    </section>

    <section class="g-mid-3">
      <div class="g-box">
        <h3>ANTECEDENTES</h3>
        <div class="g-box-body">
          ${renderStatRows([
            ['Recursos', 1], ['Refúgio', 2], ['Domínio', 0], ['Aliados', 1], ['Contatos', 1],
            ['Influência', 0], ['Reputação', 1], ['Mentor', 1], ['Séquito', 0],
          ], 5)}
        </div>
      </div>
      <div class="g-box">
        <h3>VÍNCULOS &amp; VIRTUDES</h3>
        <div class="g-box-body">
          <div class="g-inline-field"><span class="g-field-label">FACÇÃO</span><p class="g-inline-text">Corte de Beladona</p></div>
          <div class="g-inline-field"><span class="g-field-label">POSIÇÃO</span><p class="g-inline-text">Escudeiro Noturno</p></div>
          <div class="g-inline-field"><span class="g-field-label">SENHOR</span><p class="g-inline-text">Lorde Cassian</p></div>
          <div class="g-inline-field"><span class="g-field-label">RELIGIÃO</span><p class="g-inline-text">Via da Humanidade</p></div>
          <p class="g-subhead">VIRTUDES</p>
          ${renderStatRows([['Consciência', 3], ['Autocontrole', 2], ['Coragem', 4]], 5)}
        </div>
      </div>
      <div class="g-box">
        <h3>OFÍCIOS &amp; ESPECIALIDADES</h3>
        <div class="g-box-body">
          <div class="g-inline-field g-inline-field--craft"><span class="g-field-label">OFÍCIO 1</span><span class="g-inline-text g-craft-name">Forja</span><span class="g-craft-lvl"><span class="g-vital-denom">Nv.</span><span>1</span></span></div>
          <div class="g-inline-field g-inline-field--craft"><span class="g-field-label">OFÍCIO 2</span><span class="g-inline-text g-craft-name"></span><span class="g-craft-lvl"><span class="g-vital-denom">Nv.</span><span class="g-hand-slot g-hand-slot--craft"></span></span></div>
          <p class="g-subhead">ESPECIALIDADES</p>
          <div class="g-spec-item" data-spec-density="compact"><p class="g-inline-text g-spec-head"><strong>Armas Brancas:</strong> Espadas Curtas</p><p class="g-spec-desc">Concede foco adicional em estocadas curtas e guarda ravina.</p></div>
          <div class="g-write-lines"><div class="g-write-line"></div></div>
        </div>
      </div>
    </section>

    <section class="g-bottom-2">
      <div class="g-box">
        <h3>INVENTÁRIO E MOEDAS</h3>
        <div class="g-box-body">
          <div class="g-coins">
            <div class="g-coin"><strong>Ouro:</strong><span></span></div>
            <div class="g-coin"><strong>Prata:</strong><span></span></div>
            <div class="g-coin"><strong>Bronze:</strong><span></span></div>
          </div>
          <table class="g-table">
            <thead><tr><th style="width:44%">ITEM</th><th style="width:13%">QTD.</th><th>DETALHES</th></tr></thead>
            <tbody>${invRows}</tbody>
          </table>
        </div>
      </div>
      <div class="g-box">
        <h3>HISTÓRIA &amp; DÍVIDAS</h3>
        <div class="g-box-body">
          <div class="g-inline-field"><span class="g-field-label">PASSADO</span><p class="g-inline-text">Sobrevivente do cerco da Abadia de Valdombra em 1242.</p></div>
          <div class="g-inline-field"><span class="g-field-label">OBJETIVO</span><p class="g-inline-text">Descobrir quem tocou o sino na noite do eclipse.</p></div>
          <div class="g-inline-field"><span class="g-field-label">MEDO / FRAQUEZA</span><p class="g-inline-text">Fogo sagrado e traição de aliados.</p></div>
          <div class="g-inline-field"><span class="g-field-label">RESIDÊNCIA / LEMA</span><p class="g-inline-text">Torre Cinzenta · "Nem a cinza esquece."</p></div>
          <div class="g-inline-field"><span class="g-field-label">SEGREDO / RELAÇÃO COM SENHOR</span><p class="g-inline-text">Guarda o selo partido de Cassian.</p></div>
          <p class="g-subhead">DÍVIDAS E FAVORES</p>
          <table class="g-table">
            <thead><tr><th style="width:32%">PESSOA</th><th>ACORDO</th><th style="width:24%">SITUAÇÃO</th></tr></thead>
            <tbody>
              <tr><td>Irmã Helena</td><td>Passagem pela cripta</td><td>Em aberto</td></tr>
              <tr class="g-table-blank"><td></td><td></td><td></td></tr>
              <tr class="g-table-blank"><td></td><td></td><td></td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>`

  return (
    renderPageFrame({
      frameUri,
      crestUri,
      pageNumber: 1,
      totalPages,
      footerTitle: 'PERSONAGEM · AÇÕES EM CENA',
      bodyHtml: page1Body,
    }) +
    renderPageFrame({
      frameUri,
      crestUri,
      pageNumber: 2,
      totalPages,
      footerTitle: 'EVOLUÇÃO · VÍNCULOS E HISTÓRIA',
      bodyHtml: page2Body,
    })
  )
}

function buildSampleTwoPageMarkup(theme) {
  const { frameUri, crestUri } = loadThemeOrnaments(theme)
  return `<div class="gothic-sheet" data-theme="${theme}" data-pages="2" data-character-id="verify-pdf-2p">${buildCorePagesHtml({ frameUri, crestUri, totalPages: 2 })}</div>`
}

function buildSampleContinuationMarkup(theme) {
  const { frameUri, crestUri } = loadThemeOrnaments(theme)
  const totalPages = 4

  const longDesc =
    'Técnica ancestral forjada nos claustros de Valdombra para sustentar a linha de frente contra horrores noturnos sem quebrar a disciplina da corte.'
  const longEffect =
    'Ao ativar no início do turno, concede vantagem tática contra investidas e permite contra-ataque imediato ao custo de 1 ponto de Sangue por cena.'

  const skillsCards = Array.from({ length: 4 }, (_, i) => `
    <article class="g-entry">
      <div class="g-entry-head">
        <strong>Disciplina Completa ${i + 1} — Eco do Sino</strong>
        <span>1d20 + Força +3 · Sangue 1 · Usos 2/2</span>
      </div>
      <p class="g-entry-copy"><strong>Descrição:</strong> ${longDesc}</p>
      <p class="g-entry-copy"><strong>Efeito:</strong> ${longEffect}</p>
    </article>`).join('')

  const page3Body = `
    <div class="g-cont-stack">
      <h2 class="g-band"><span>HABILIDADES COMPLETAS</span></h2>
      ${skillsCards}
    </div>`

  const overflowInvRows = Array.from({ length: 14 }, (_, i) => `
    <tr>
      <td>Relíquia da Abadia #${pad2(i + 9)}</td>
      <td style="text-align:center">${(i % 3) + 1}</td>
      <td>Incomum · Durab. 12/12 · Selo catalogado na expedição de Valdombra</td>
    </tr>`).join('')

  const page4Body = `
    <div class="g-cont-stack">
      <h2 class="g-band"><span>INVENTÁRIO · CONTINUAÇÃO</span></h2>
      <table class="g-table">
        <thead><tr><th style="width:42%">ITEM</th><th style="width:12%">QTD.</th><th>DETALHES</th></tr></thead>
        <tbody>${overflowInvRows}</tbody>
      </table>
    </div>`

  return `
    <div class="gothic-sheet" data-theme="${theme}" data-pages="${totalPages}" data-character-id="verify-pdf-cont">
      ${buildCorePagesHtml({ frameUri, crestUri, totalPages })}
      ${renderPageFrame({
        frameUri,
        crestUri,
        pageNumber: 3,
        totalPages,
        footerTitle: 'HABILIDADES · CONTINUAÇÃO 1',
        bodyHtml: page3Body,
      })}
      ${renderPageFrame({
        frameUri,
        crestUri,
        pageNumber: 4,
        totalPages,
        footerTitle: 'INVENTÁRIO · CONTINUAÇÃO 1',
        bodyHtml: page4Body,
      })}
    </div>`
}

function buildHtmlDocument(theme, css, markup) {
  const bg = theme === 'dark' ? '#141311' : theme === 'beige' ? '#f0e2c4' : '#ffffff'
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <style>${css}
    @page { size: A4 portrait; margin: 0; }
    html, body { box-sizing: border-box; width: 210mm; margin: 0; padding: 0; background: ${bg}; }
    #pdf-root, #pdf-root * { box-sizing: border-box; }
    #pdf-root { width: 210mm; margin: 0 auto; padding: 0; }
    #pdf-root .gothic-sheet { width: 210mm; margin: 0 auto; padding: 0; }
    #pdf-root .gothic-page {
      position: relative;
      isolation: isolate;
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
<body class="sheet-theme-${theme}"><main id="pdf-root">${markup}</main></body>
</html>`
}

async function verifyScenario(browser, css, { theme, label, expectedPages, markup }) {
  const page = await browser.newPage()
  try {
    await page.setJavaScriptEnabled(false)
    await page.emulateMediaType('print')
    await page.setContent(buildHtmlDocument(theme, css, markup), { waitUntil: 'load', timeout: 25_000 })

    const metrics = await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        Array.from(document.images, (img) => img.decode().catch(() => undefined)),
      )
      const pages = Array.from(document.querySelectorAll('.gothic-page'))
      const pageReports = pages.map((p, idx) => {
        const bodyEl = p.querySelector('.g-body')
        const footerEl = p.querySelector('.g-crest-footer')
        const bodyRect = bodyEl?.getBoundingClientRect()
        const footerRect = footerEl?.getBoundingClientRect()
        const footerOverlap = Boolean(bodyRect && footerRect && bodyRect.bottom > footerRect.top + 1)
        const bodyOverflowPx = bodyEl ? Math.max(0, Math.round(bodyEl.scrollHeight - bodyEl.clientHeight)) : 0
        return { page: idx + 1, footerOverlap, bodyOverflowPx }
      })
      const brokenImages = Array.from(document.images).filter(
        (img) => !img.complete || img.naturalWidth === 0,
      ).length
      return { domPages: pages.length, pageReports, brokenImages }
    })

    const pdf = Buffer.from(
      await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
      }),
    )

    const physicalPages = countPdfPages(pdf)
    if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new Error(`[verify:pdf] ${label} (${theme}) não gerou cabeçalho %PDF- válido.`)
    }
    if (metrics.domPages !== expectedPages) {
      throw new Error(
        `[verify:pdf] ${label} (${theme}) renderizou ${metrics.domPages} páginas DOM (esperado: ${expectedPages}).`,
      )
    }
    if (physicalPages !== expectedPages) {
      throw new Error(
        `[verify:pdf] ${label} (${theme}) gerou ${physicalPages} páginas físicas (esperado: ${expectedPages}).`,
      )
    }
    if (metrics.brokenImages > 0) {
      throw new Error(`[verify:pdf] ${label} (${theme}) possui ${metrics.brokenImages} imagem(ns) quebrada(s).`)
    }
    const overlapping = metrics.pageReports.filter((r) => r.footerOverlap)
    if (overlapping.length > 0) {
      throw new Error(
        `[verify:pdf] ${label} (${theme}) detectou sobreposição entre .g-body e .g-crest-footer na(s) folha(s): ${overlapping.map((r) => r.page).join(', ')}.`,
      )
    }
    const maxOverflowPx = Math.max(0, ...metrics.pageReports.map((r) => r.bodyOverflowPx))
    const overflowPages = metrics.pageReports.filter((r) => r.bodyOverflowPx > 4)
    if (overflowPages.length > 0) {
      throw new Error(
        `[verify:pdf] ${label} (${theme}) detectou estouro interno de conteúdo em .g-body na(s) folha(s): ${overflowPages.map((r) => `Folha ${r.page} (+${r.bodyOverflowPx}px)`).join(', ')}.`,
      )
    }
    console.log(
      `[verify:pdf] OK cenário=${label} · tema=${theme} · páginas_físicas=${physicalPages}/${expectedPages} · bytes=${pdf.length} · sobreposição=0 · overflow_max=${maxOverflowPx}px`,
    )
  } finally {
    await page.close()
  }
}

async function main() {
  const requireBrowser = process.argv.includes('--require-browser')
  const executablePath = findChromium()
  if (!executablePath) {
    const msg = '[verify:pdf] SKIP: Nenhum binário Chrome/Edge/Chromium encontrado neste ambiente.'
    if (requireBrowser) {
      console.error(`${msg} (--require-browser ativo)`)
      process.exit(1)
    }
    console.log(msg)
    process.exit(0)
  }

  let puppeteer
  try {
    puppeteer = require('puppeteer-core')
  } catch (err) {
    const msg = `[verify:pdf] SKIP: puppeteer-core indisponível (${err instanceof Error ? err.message : err}).`
    if (requireBrowser) {
      console.error(msg)
      process.exit(1)
    }
    console.log(msg)
    process.exit(0)
  }

  const css = readFileSync(
    path.resolve(ROOT, 'frontend/src/components/characters/characterPrint.css'),
    'utf8',
  )
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  })

  try {
    for (const theme of ['white', 'beige', 'dark']) {
      await verifyScenario(browser, css, {
        theme,
        label: 'padrao-2p',
        expectedPages: 2,
        markup: buildSampleTwoPageMarkup(theme),
      })
      await verifyScenario(browser, css, {
        theme,
        label: 'continuacao-4p',
        expectedPages: 4,
        markup: buildSampleContinuationMarkup(theme),
      })
    }
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
