// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CharacterPrintDialog,
  CharacterPrintSheet,
} from '../../frontend/src/components/characters/CharacterPrintSheet'
import { resolvePrintSpeciesBanner } from '../../frontend/src/components/characters/downloadCharacterSheet'
import { CloseEncounterModal } from '../../frontend/src/components/admin/CloseEncounterModal'
import { SessionInGameDrawers } from '../../frontend/src/components/session/SessionInGameDrawers'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import DashboardPage from '../../frontend/src/pages/user/DashboardPage'
import AdminDashboardPage from '../../frontend/src/pages/admin/AdminDashboardPage'
import { api } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'
import type { ScheduledSession } from '../../frontend/src/types/chronicle'

function makeCharacter(overrides: Partial<ProfileCharacterSummary> = {}): ProfileCharacterSummary {
  return {
    id: 'char-a4-1',
    name: 'Lorde Cassian',
    species: 'Vampiro',
    clan: 'Tremere',
    level: 5,
    characterClass: 'Mago',
    subclass: 'Taumaturgo',
    hp: { current: 24, max: 30 },
    mana: { current: 18, max: 20 },
    blood: { current: 7, max: 10 },
    will: { current: 4, max: 5 },
    vitals: { caValue: 14 },
    xp: { current: 35, toNext: 50, total: 185 },
    portraitUrl: null,
    balanceStats: { forca: 2, destreza: 3, raciocinio: 4, armasBrancas: 3, humanidade: 6, consciencia: 3 },
    identity: {
      chronicleName: 'Beladona',
      nature: 'Arquiteto',
      demeanor: 'Juiz',
      concept: 'Erudito de sangue',
      faith: 'Igreja',
      sire: 'Lord Valerius de Valdombra',
      extraLanguage: 'Latim Eclesiástico Antigo',
      specialties: { armasBrancas: ['Espadas Longas'] },
      patrons: [],
      editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
    },
    inventory: [
      { id: 'item-only-1', name: 'Adaga Ritual', category: 'equipment', rarity: 'comum', quantity: 1, weightKg: 0.4 },
    ],
    createdSkills: [],
    ...overrides,
  }
}

describe('Fase 6 — Ficha A4/PDF, CSS/Contraste, Acessibilidade de Modais e Botões dos Painéis', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('16 & 16.1: exibe espécies e valores registrados, mantém Conceito manual vazio e inclui brasão em todas as folhas', () => {
    const speciesCases: Array<{ species: string; otherSpeciesType?: string; expectedBanner: string }> = [
      { species: 'Vampiro', expectedBanner: 'VAMPÍRICO' },
      { species: 'Humano', expectedBanner: 'MORTAL' },
      { species: 'Licantropo', expectedBanner: 'LICANTROPO' },
      { species: 'Feérico', expectedBanner: 'FEÉRICO' },
      { species: 'Elfo', expectedBanner: 'ELFO' },
      { species: 'Outras Raças', otherSpeciesType: 'Anão', expectedBanner: 'ANÃO' },
    ]

    for (const sc of speciesCases) {
      const ch = makeCharacter({
        species: sc.species,
        identity: {
          ...makeCharacter().identity!,
          otherSpeciesType: sc.otherSpeciesType ?? null,
        },
      })
      expect(resolvePrintSpeciesBanner(ch)).toBe(sc.expectedBanner)
      expect(resolvePrintSpeciesBanner(ch)).not.toBe('OUTRAS RAÇAS')
    }

    const themes = ['white', 'beige', 'dark'] as const
    for (const theme of themes) {
      const { container } = render(
        <CharacterPrintSheet character={makeCharacter()} playerName="Jogador" theme={theme} />,
      )
      expect(screen.queryByText(/OUTRAS RAÇAS/i)).toBeNull()
      expect(screen.getByText('XP total')).toBeTruthy()
      expect(screen.getByText('Próximo nível')).toBeTruthy()
      const expectedValues: Record<string, string> = {
        Nível: '5',
        Conceito: '',
        CA: '14',
        HP: '24 de 30',
        'XP total': '185',
        'Próximo nível': '50',
      }
      for (const [label, expectedValue] of Object.entries(expectedValues)) {
        const line = Array.from(container.querySelectorAll('.g-id .g-line')).find(
          (item) => item.querySelector('.g-lab')?.textContent === label,
        )
        expect(line?.querySelector('.g-val')?.textContent).toBe(expectedValue)
      }
      expect(container.querySelectorAll('.g-coin span')).toHaveLength(3)
      const hpTrack = container.querySelector('.g-vitals > div .g-track')
      expect(hpTrack?.querySelector('.g-sq.on')).toBeTruthy()
      expect(hpTrack?.querySelector('em')?.textContent).toBe('24 de 30')
      expect(screen.queryByText('Lore e História')).toBeNull()
      expect(screen.queryByText(/Grimório/)).toBeNull()
      expect(screen.queryByText(/Nenhuma .*registrad/i)).toBeNull()
      expect(screen.queryByText(/Inventário vazio/i)).toBeNull()
      // Especialidade legível em vez de chave bruta "armasBrancas"
      expect(screen.getByText(/Armas Brancas: Espadas Longas/)).toBeTruthy()
      // Singular "1 item"
      expect(screen.queryByText('Inventário — 1 item')).toBeNull()
      // Linhas de escrita pautadas (Patrimônio e Lore) e uma linha livre no Inventário.
      expect(container.querySelectorAll('.g-write-line').length).toBeGreaterThanOrEqual(8)
      expect(container.querySelectorAll('tr.g-table-blank').length).toBeGreaterThanOrEqual(1)
      // Brasão no rodapé de CADA página
      const pages = container.querySelectorAll('.gothic-page')
      expect(pages.length).toBe(3)
      const crests = container.querySelectorAll('.g-crest-img')
      expect(crests.length).toBe(pages.length)
      const expectedCrestSrc = theme === 'dark' ? '/Impressão_A4/crest-light.png' : '/Impressão_A4/crest.png'
      for (const crest of crests) {
        expect(crest.getAttribute('src')).toBe(expectedCrestSrc)
      }
      cleanup()
    }
  })

  it('16 & 16.1: pagina dinamicamente o inventário e não inclui grimórios na ficha imprimível', () => {
    const fortyFiveItems = Array.from({ length: 45 }, (_, idx) => ({
      id: `inv-${idx + 1}`,
      name: `Relíquia de Teste #${idx + 1}`,
      category: 'equipment' as const,
      rarity: 'comum',
      quantity: 1,
      weightKg: 0.2,
    }))
    const { container } = render(
      <CharacterPrintSheet
        character={makeCharacter({ inventory: fortyFiveItems })}
        playerName="Jogador"
        theme="white"
      />,
    )

    const pages = container.querySelectorAll('.gothic-page')
    expect(pages.length).toBeGreaterThanOrEqual(4)
    // 45º item visível e cabeçalho de tabela repetido em páginas de continuação
    expect(screen.getByText('Relíquia de Teste #45')).toBeTruthy()
    expect(container.querySelectorAll('table.g-table thead').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText(/Grimório|Ritual Arcano/)).toBeNull()
    // Rodapé com brasão presente em todas as folhas
    expect(container.querySelectorAll('.g-crest-img').length).toBe(pages.length)
  })

  it('16.1 & 17: ToastProvider aplica no-print, characterPrint.css aplica display: flow-root em @media print e index.css define --color-danger e contraste #a1a0ab', () => {
    const { container } = render(
      <ToastProvider>
        <div>Conteúdo</div>
      </ToastProvider>,
    )
    const toastRegion = container.querySelector('[aria-live="polite"]')
    expect(toastRegion?.className).toContain('no-print')

    const printCss = fs.readFileSync(
      path.resolve(process.cwd(), 'frontend/src/components/characters/characterPrint.css'),
      'utf8',
    )
    expect(printCss).toMatch(/@media print[\s\S]*display:\s*flow-root/)
    expect(printCss).not.toMatch(/\.g-pair\s*\{[^}]*flex:\s*1\s+1\s+0/)

    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'frontend/src/index.css'), 'utf8')
    expect(indexCss).toContain('--color-danger:')
    expect(indexCss).toContain('--color-text-muted: #a1a0ab;')
    expect(indexCss).not.toContain('--color-text-muted: #6e6d78;')
    expect(indexCss).toContain('header:not(.gothic-sheet *)')
    expect(indexCss).toContain('footer:not(.gothic-sheet *)')
  })

  it('17.1: CloseEncounterModal, CharacterPrintDialog e SessionInGameDrawers prendem foco com Tab/Shift+Tab, fecham no Escape e devolvem foco ao acionador', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const trigger = document.createElement('button')
    trigger.textContent = 'Botão Acionador'
    document.body.appendChild(trigger)
    trigger.focus()

    const onClose = vi.fn()
    const fakeSession: ScheduledSession = {
      id: 'sess-acc-1',
      title: 'Mesa Teste',
      scheduledAt: new Date().toISOString(),
      status: 'open',
      accessCode: 'ABC123',
      seats: [],
      createdAt: new Date().toISOString(),
    }

    // 1) CloseEncounterModal
    const { unmount: unmountEnc } = render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <CloseEncounterModal open session={fakeSession} threats={[]} onClose={onClose} />
        </ToastProvider>
      </QueryClientProvider>,
    )
    const encDialog = screen.getByRole('dialog')
    expect(encDialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(encDialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    unmountEnc()
    expect(document.activeElement).toBe(trigger)

    // 2) CharacterPrintDialog
    const onClosePrint = vi.fn()
    const { unmount: unmountPrint } = render(
      <CharacterPrintDialog
        open
        theme="white"
        character={makeCharacter()}
        onTheme={vi.fn()}
        onDownload={vi.fn()}
        onClose={onClosePrint}
      />,
    )
    const printDialog = screen.getByRole('dialog')
    expect(printDialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClosePrint).toHaveBeenCalledTimes(1)
    unmountPrint()
    expect(document.activeElement).toBe(trigger)

    // 3) SessionInGameDrawers
    const onCloseDrawer = vi.fn()
    const { unmount: unmountDrawer } = render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SessionInGameDrawers
            openTab="sheet"
            sessionId="sess-acc-1"
            character={makeCharacter()}
            onSelectTab={vi.fn()}
            onClose={onCloseDrawer}
            onCharacterUpdated={vi.fn()}
          />
        </ToastProvider>
      </QueryClientProvider>,
    )
    const drawerDialog = screen.getByRole('dialog')
    expect(drawerDialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCloseDrawer).toHaveBeenCalledTimes(1)
    unmountDrawer()
    expect(document.activeElement).toBe(trigger)

    trigger.remove()
  })

  it('17.2: DashboardPage e AdminDashboardPage eliminam duplicatas de sessão e criação preservando destinos distintos', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    useAuthStore.setState({
      session: {
        email: 'jog@ci.local',
        displayName: 'Helena',
        role: 'player',
        accessToken: 'tok',
      } as never,
    })

    vi.spyOn(api, 'getMeDashboard').mockResolvedValue({
      activeChronicle: { name: 'Valdombra 1242', act: 'Ato I' },
      characters: [],
      nextSession: {
        id: 'sess-next-1',
        title: 'Sessão IV — Nevoeiro',
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
        status: 'scheduled',
        canEnterLive: false,
        hasConfirmedPresence: true,
        scheduledTimeReached: false,
        mySeat: null,
      },
    } as never)
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({ characters: [] } as never)
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 40 } as never)
    vi.spyOn(api, 'getWalletLedger').mockResolvedValue([] as never)
    vi.spyOn(api, 'getAchievementMural').mockResolvedValue([] as never)

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <DashboardPage />
        </QueryClientProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Sessão IV — Nevoeiro')).toBeTruthy()
    // Apenas 1 link para /user/sessions e sem bloco duplicado "Central de sessões"
    expect(screen.getAllByRole('link', { name: /Ver sessões/i })).toHaveLength(1)
    expect(screen.queryByText(/Central de sessões/i)).toBeNull()
    // Apenas 1 botão de criação de personagem (sem "Forjar primeiro personagem" + "Novo personagem" duplicados)
    expect(screen.getAllByRole('button', { name: /Criar novo personagem/i })).toHaveLength(1)
    expect(screen.queryByText(/Forjar primeiro personagem/i)).toBeNull()
    cleanup()

    // AdminDashboardPage
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([])
    vi.spyOn(api, 'adminListHandouts').mockResolvedValue([])
    vi.spyOn(api, 'adminSessionLineSeries').mockResolvedValue([])
    vi.spyOn(api, 'adminPlayerCharacterSeries').mockResolvedValue([])
    vi.spyOn(api, 'adminMesaActivityStats').mockResolvedValue({
      openMesas: 0,
      day: { hoursActive: 0, sessionsMarked: 0, actsClosed: 0 },
      week: { hoursActive: 0, sessionsMarked: 0, actsClosed: 0 },
      month: { hoursActive: 0, sessionsMarked: 0, actsClosed: 0 },
    })

    const qcAdmin = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <MemoryRouter>
        <QueryClientProvider client={qcAdmin}>
          <AdminDashboardPage />
        </QueryClientProvider>
      </MemoryRouter>,
    )

    const agendarLink = await screen.findByRole('link', { name: /Agendar mesa/i })
    expect(agendarLink.getAttribute('href')).toBe('/admin/sessions?action=new')
    const resumosLink = screen.getByRole('link', { name: /Resumos/i })
    expect(resumosLink.getAttribute('href')).toBe('/admin/sessions?tab=history')
    expect(screen.queryByText(/Ir para sessões/i)).toBeNull()
  })
})
