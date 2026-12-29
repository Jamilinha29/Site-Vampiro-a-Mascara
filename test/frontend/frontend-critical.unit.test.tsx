// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '../../frontend/src/lib/queryClient'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import { api, ApiError } from '../../frontend/src/services/api'
import { parseStatsLabel } from '../../frontend/src/lib/equipmentMods'
import {
  MAX_CHARACTER_LEVEL,
  MIN_CHARACTER_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
  normalizeProgression,
  xpRequiredToAdvance,
} from '../../frontend/src/lib/characterProgression'
import { ConfirmDialog } from '../../frontend/src/components/ui/ConfirmDialog'
import { CharacterInventoryPanel } from '../../frontend/src/components/characters/CharacterInventoryPanel'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { evaluateClientLiveGate } from '../../frontend/src/lib/sessionScheduleGate'
import { AdminShell } from '../../frontend/src/components/layout/AdminShell'
import HomePage from '../../frontend/src/pages/public/HomePage'
import DownloadsPage from '../../frontend/src/pages/user/DownloadsPage'
import AdminDownloadsPage from '../../frontend/src/pages/admin/AdminDownloadsPage'
import AdminCharactersPage from '../../frontend/src/pages/admin/AdminCharactersPage'
import AdminCharactersNewPage from '../../frontend/src/pages/admin/AdminNpcsAndMonstersPage'
import { AdminShopEditor } from '../../frontend/src/components/admin/AdminShopEditor'
import { NotificationBell } from '../../frontend/src/components/domain/NotificationBell'
import { RequireAuth, RequirePlayer } from '../../frontend/src/app/guards'
import { useCharacterWizardStore } from '../../frontend/src/stores/characterWizardStore'
import AuthPortalPage from '../../frontend/src/features/auth/AuthPortalPage'
import { mergeCharacterIntoProfileCache } from '../../frontend/src/components/characters/useCharacterPortraitEditor'
import { formatNotificationDateTime } from '../../frontend/src/lib/sessionScheduleGate'
import { playerQueryKeys } from '../../frontend/src/lib/queryKeys'
import { Route, Routes, useLocation } from 'react-router-dom'
import SessionsPage from '../../frontend/src/pages/user/SessionsPage'
import RecoverPage from '../../frontend/src/features/auth/RecoverPage'
import CodexHelpPage from '../../frontend/src/pages/public/CodexHelpPage'
import AdminReferencePage from '../../frontend/src/pages/admin/AdminCompendiumPage'
import AdminSessionsPage from '../../frontend/src/pages/admin/AdminSessionsPage'
import TermsPage from '../../frontend/src/pages/public/TermsPage'
import PrivacyPage from '../../frontend/src/pages/public/PrivacyPage'
import SettingsPage from '../../frontend/src/pages/user/SettingsPage'
import PlayerCharactersPage from '../../frontend/src/pages/user/PlayerCharactersPage'

describe('frontend auth storage, progression, API error contract & modals (T21-T33)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    queryClient.clear()
    useAuthStore.setState({ session: null, rememberSession: true })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('T21/T22: authStore honors rememberSession storage split and logout clears both storages + queryClient', () => {
    const sample = {
      accessToken: 'tok-1',
      refreshToken: 'ref-1',
      userId: 'u1',
      email: 'jog@ci.local',
      displayName: 'Jog',
      role: 'player' as const,
    }

    useAuthStore.getState().setSession(sample, false)
    expect(window.sessionStorage.getItem('beladona-auth')).toBeTruthy()
    expect(window.localStorage.getItem('beladona-auth')).toBeNull()

    useAuthStore.getState().setSession(sample, true)
    expect(window.localStorage.getItem('beladona-auth')).toBeTruthy()
    expect(window.sessionStorage.getItem('beladona-auth')).toBeNull()

    queryClient.setQueryData(['probe'], { ok: true })
    useAuthStore.getState().logout()
    expect(useAuthStore.getState().session).toBeNull()
    expect(window.localStorage.getItem('beladona-auth')).toBeNull()
    expect(window.sessionStorage.getItem('beladona-auth')).toBeNull()
    expect(queryClient.getQueryData(['probe'])).toBeUndefined()
  })

  it('T25: ApiError keeps HTTP status, error code, and details', () => {
    const err = new ApiError(409, 'Conflito', { code: 'CONFLICT', details: { revision: 4 } })
    expect(err).toBeInstanceOf(Error)
    expect(err.status).toBe(409)
    expect(err.code).toBe('CONFLICT')
    expect(err.details).toEqual({ revision: 4 })
  })

  it('T26-T29: progression contract aligns strictly to levels 0-20 with subclasses at 5 and 10', () => {
    expect(MIN_CHARACTER_LEVEL).toBe(0)
    expect(MAX_CHARACTER_LEVEL).toBe(20)
    expect(SUBCLASS_CHOICE_LEVEL).toBe(5)
    expect(SECOND_SUBCLASS_CHOICE_LEVEL).toBe(10)
    expect(xpRequiredToAdvance(0)).toBe(25)
    expect(xpRequiredToAdvance(20)).toBe(0)

    const lvl5 = normalizeProgression({
      level: 5,
      xp: { current: 10 },
      characterClass: 'Ocultista',
      subclass: null,
      secondarySubclass: null,
    })
    expect(lvl5.needsSubclassChoice).toBe(true)
    expect(lvl5.needsSecondarySubclassChoice).toBe(false)

    const lvl10 = normalizeProgression({
      level: 10,
      xp: { current: 10 },
      characterClass: 'Ocultista',
      subclass: 'Taumaturgo',
      secondarySubclass: null,
    })
    expect(lvl10.needsSubclassChoice).toBe(false)
    expect(lvl10.needsSecondarySubclassChoice).toBe(true)
  })

  it('T31: ConfirmDialog closes on Escape key and invokes confirm/cancel actions', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        open
        title="Confirmar ação"
        description="Deseja prosseguir?"
        confirmLabel="Confirmar"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('T32/T33: CharacterInventoryPanel inspect modal opens on click and closes on Escape', () => {
    render(
      <MemoryRouter>
        <CharacterInventoryPanel
          character={{
            id: 'c1',
            name: 'Dante',
            species: 'Vampiro',
            level: 3,
            hp: { current: 15, max: 15 },
            inventory: [
              {
                id: 'i1',
                name: 'Lâmina Prateada',
                description: 'Forjada no conclave.',
                category: 'weapon',
                rarity: 'raro',
                weightKg: 2.5,
                statsLabel: '+2 ataque',
              },
            ],
          }}
          onChangeInventory={async () => { }}
        />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Inspecionar' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeInTheDocument()
    expect(within(dialog).getByText('Forjada no conclave.')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('parseStatsLabel uses word boundaries so furtividade does not match vida/HP and strips duration notes', () => {
    const parsed = parseStatsLabel('+10 mana, +2 defesa (3 turnos), +1 furtividade')
    expect(parsed.hp).toBe(0)
    expect(parsed.mana).toBe(10)
    expect(parsed.defense).toBe(2)
    expect(parsed.skills.furtividade).toBe(1)
  })

  it('authStore clears in-memory session when another tab removes beladona-auth from localStorage', () => {
    useAuthStore.getState().setSession(
      {
        accessToken: 'tok-tab',
        refreshToken: 'ref-tab',
        userId: 'u-tab',
        email: 'tab@ci.local',
        displayName: 'Tab',
        role: 'player',
      },
      true,
    )
    expect(useAuthStore.getState().session?.userId).toBe('u-tab')

    window.localStorage.removeItem('beladona-auth')
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'beladona-auth',
        oldValue: '{}',
        newValue: null,
        storageArea: window.localStorage,
      }),
    )
    expect(useAuthStore.getState().session).toBeNull()
  })

  it('api.register throws ApiError(202) when backend replies with PENDING_CONFIRMATION', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'PENDING_CONFIRMATION', message: 'Confirme o e-mail antes de entrar.' },
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    await expect(
      api.register({ email: 'novo@ci.local', password: 'Password123!', displayName: 'Novo' }),
    ).rejects.toMatchObject({
      status: 202,
      code: 'PENDING_CONFIRMATION',
    })
  })

  it('CharacterInventoryPanel handles items with missing weightKg gracefully without crashing', () => {
    render(
      <MemoryRouter>
        <CharacterInventoryPanel
          character={{
            id: 'c2',
            name: 'Selene',
            species: 'Mortal',
            level: 1,
            hp: { current: 10, max: 10 },
            inventory: [
              {
                id: 'i-no-weight',
                name: 'Anel Antigo',
                description: 'Peso legado ausente.',
                category: 'trinket',
                rarity: 'incomum',
                weightKg: undefined as unknown as number,
              },
            ],
          }}
          onChangeInventory={async () => { }}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Anel Antigo')).toBeInTheDocument()
    expect(screen.getByText('0.0 kg')).toBeInTheDocument()
  })

  it('evaluateClientLiveGate only opens live for confirmed participants once scheduled time arrives', () => {
    const now = Date.parse('2026-11-27T20:00:00.000Z')
    const future = '2026-11-27T21:00:00.000Z'
    const due = '2026-11-27T20:00:00.000Z'

    expect(
      evaluateClientLiveGate(
        { status: 'open', scheduledAt: due, hasConfirmedPresence: false, presence: [] },
        'jog@ci.local',
        now,
      ),
    ).toMatchObject({ canEnterLive: false, reason: 'presence_required' })

    expect(
      evaluateClientLiveGate(
        { status: 'open', scheduledAt: future, hasConfirmedPresence: true, presence: [] },
        'jog@ci.local',
        now,
      ),
    ).toMatchObject({ canEnterLive: false, reason: 'before_schedule' })

    expect(
      evaluateClientLiveGate(
        { status: 'scheduled', scheduledAt: due, hasConfirmedPresence: true, presence: [] },
        'jog@ci.local',
        now,
      ),
    ).toMatchObject({ canEnterLive: false, reason: 'not_open' })

    expect(
      evaluateClientLiveGate(
        { status: 'open', scheduledAt: due, hasConfirmedPresence: true, presence: [] },
        'jog@ci.local',
        now,
      ),
    ).toMatchObject({ canEnterLive: true })
  })

  it('AdminShell renders grouped sidebar sections with original colors and centered profile card, and HomePage uses fluid containers', () => {
    useAuthStore.setState({
      session: {
        accessToken: 'tok-nar',
        userId: 'n1',
        email: 'mestre@ci.local',
        displayName: 'mestre',
        role: 'narrator',
      },
      rememberSession: true,
    })

    const { container: shellContainer } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin']}>
          <ToastProvider>
            <AdminShell />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByText('Painel principal')).toBeInTheDocument()
    expect(screen.getByText('Gestão da crônica')).toBeInTheDocument()
    expect(screen.getByText('Biblioteca')).toBeInTheDocument()
    expect(screen.getByText('Comunidade')).toBeInTheDocument()
    expect(screen.queryByText('Recursos')).toBeNull()
    expect(screen.getByText('Mestre de Mesa')).toBeInTheDocument()
    expect(screen.getByText('Compêndio')).toBeInTheDocument()
    expect(screen.getByText('Alianças')).toBeInTheDocument()
    expect(screen.getByText('Recompensas')).toBeInTheDocument()
    expect(screen.getByText('Mercado')).toBeInTheDocument()
    const aside = shellContainer.querySelector('aside')
    expect(aside?.className).toContain('border-outline-variant/30')
    expect(shellContainer.querySelector('svg')).toBeNull()

    const asideText = aside?.textContent ?? ''
    expect(asideText.indexOf('Gestão da crônica')).toBeLessThan(asideText.indexOf('Mercado'))
    expect(asideText.indexOf('Mercado')).toBeLessThan(asideText.indexOf('Biblioteca'))
    expect(asideText.indexOf('Suporte')).toBeLessThan(asideText.indexOf('Configurações'))
    expect(asideText.indexOf('Configurações')).toBeLessThan(asideText.indexOf('Sair'))

    cleanup()

    // Logged-in narrator on HomePage sees "Ir ao painel" + "Sair" and NEVER "Entrar / Cadastrar"
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    )
    const authedHeader = screen.getByRole('banner')
    expect(within(authedHeader).getByRole('link', { name: 'Ir ao painel' })).toHaveAttribute('href', '/admin')
    expect(within(authedHeader).getByRole('button', { name: 'Sair' })).toBeInTheDocument()
    expect(within(authedHeader).queryByRole('link', { name: 'Entrar ou Cadastrar' })).toBeNull()
    cleanup()

    // Logged-out visitor sees ONLY "Entrar / Cadastrar" and NEVER "Sair"
    useAuthStore.setState({ session: null })
    const { container: homeContainer } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    )
    expect(homeContainer.innerHTML).not.toContain('max-w-6xl')
    const headerBanner = screen.getByRole('banner')
    expect(headerBanner).toBeInTheDocument()
    const homeAuthLink = within(headerBanner).getByRole('link', { name: 'Entrar ou Cadastrar' })
    expect(homeAuthLink).toHaveAttribute('href', '/auth/login')
    expect(homeAuthLink.textContent?.trim()).toBe('Entrar ou Cadastrar')
    expect(within(headerBanner).queryByRole('button', { name: 'Sair' })).toBeNull()
    const desktopNav = within(headerBanner).getByRole('navigation', { name: 'Seções iniciais' })
    const navLinks = within(desktopNav).getAllByRole('link')
    expect(navLinks.map((link) => link.textContent?.trim())).toEqual([
      'Início',
      'Universo',
      'Recursos',
      'Primeiros passos',
    ])
    expect(navLinks.map((link) => link.getAttribute('href'))).toEqual([
      '#topo',
      '#universo',
      '#plataforma',
      '#jornada',
    ])
    expect(navLinks[0]).toHaveAttribute('aria-current', 'location')
    expect(navLinks[0].className).toContain('text-secondary')
    expect(navLinks[1].className).not.toContain('bg-surface-container-low/65')

    for (let i = 1; i < navLinks.length; i++) {
      fireEvent.click(navLinks[i])
      expect(navLinks[i]).toHaveAttribute('aria-current', 'location')
      expect(navLinks[i].className).toContain('text-secondary')
      expect(navLinks[i - 1]).not.toHaveAttribute('aria-current')
    }
    fireEvent.click(navLinks[0])
    expect(navLinks[0]).toHaveAttribute('aria-current', 'location')
    expect(navLinks[0].className).toContain('text-secondary')

    for (const sectionId of ['topo', 'jornada']) {
      const section = homeContainer.querySelector(`#${sectionId}`)
      expect(section).not.toBeNull()
      expect(section?.className).toContain('min-h-[calc(100svh-7.5rem)]')
      expect(section?.className).toContain('md:min-h-[calc(100svh-5rem)]')
    }

    const heroSection = homeContainer.querySelector<HTMLElement>('#topo')!
    expect(within(heroSection).getByRole('link', { name: /Forjar personagem/i })).toHaveAttribute('href', '/auth/login')
    expect(within(heroSection).getByRole('link', { name: /Consultar o códice/i })).toHaveAttribute('href', '/ajuda/codice')

    const universeSection = homeContainer.querySelector<HTMLElement>('#universo')
    expect(universeSection).not.toBeNull()
    expect(universeSection?.style.paddingBlock).toBe('clamp(4.5rem, 8vw, 7rem)')

    const resourcesSection = homeContainer.querySelector('#plataforma')
    expect(resourcesSection).not.toBeNull()
    expect(resourcesSection?.className).toContain('min-h-[calc(76svh-5rem)]')

    const carouselRegion = screen.getByRole('region', { name: 'Recursos da crônica' })
    expect(carouselRegion).toHaveAttribute('data-carousel-page', '0')
    const prevArrow = within(carouselRegion).getByRole('button', { name: 'Recursos anteriores' })
    const nextArrow = within(carouselRegion).getByRole('button', { name: 'Próximos recursos' })
    expect(prevArrow.className).toContain('home-carousel-arrow')
    expect(nextArrow.className).toContain('home-carousel-arrow')
    expect(prevArrow).toBeDisabled()
    expect(nextArrow).not.toBeDisabled()

    fireEvent.click(nextArrow)
    expect(carouselRegion).toHaveAttribute('data-carousel-page', '1')
    expect(prevArrow).not.toBeDisabled()
    expect(nextArrow).toBeDisabled()

    fireEvent.click(prevArrow)
    expect(carouselRegion).toHaveAttribute('data-carousel-page', '0')

    const resourceCards = Array.from(homeContainer.querySelectorAll<HTMLElement>('[data-resource-card="true"]'))
    expect(resourceCards).toHaveLength(6)
    for (const card of resourceCards) {
      expect(card).toHaveAttribute('tabindex', '0')
      expect(card).toHaveAttribute('data-touch-active', 'false')
      expect(card.className).toContain('home-resource-card')
      expect(card.querySelector('.home-resource-card__glow')).not.toBeNull()
      expect(card.querySelector('.home-resource-card__icon')).not.toBeNull()
    }

    // Primeiros passos cards inherit the exact same interactive highlight classes and touch toggle
    const stepCards = Array.from(homeContainer.querySelectorAll<HTMLElement>('[data-step-card="true"]'))
    expect(stepCards).toHaveLength(3)
    for (const card of stepCards) {
      expect(card).toHaveAttribute('tabindex', '0')
      expect(card).toHaveAttribute('data-touch-active', 'false')
      expect(card.className).toContain('home-resource-card')
      expect(card.querySelector('.home-resource-card__glow')).not.toBeNull()
      expect(card.querySelector('.home-resource-card__icon')).not.toBeNull()
    }

    // Keyboard Tab focus works across cards; mouse click does not pin touch state
    resourceCards[0].focus()
    expect(document.activeElement).toBe(resourceCards[0])
    stepCards[0].focus()
    expect(document.activeElement).toBe(stepCards[0])
    fireEvent.pointerDown(resourceCards[0], { pointerType: 'mouse', clientX: 20, clientY: 20 })
    fireEvent.pointerUp(resourceCards[0], { pointerType: 'mouse', clientX: 20, clientY: 20 })
    expect(resourceCards[0]).toHaveAttribute('data-touch-active', 'false')
    fireEvent.pointerDown(stepCards[0], { pointerType: 'mouse', clientX: 20, clientY: 20 })
    fireEvent.pointerUp(stepCards[0], { pointerType: 'mouse', clientX: 20, clientY: 20 })
    expect(stepCards[0]).toHaveAttribute('data-touch-active', 'false')

    // Touch scroll gesture (>= 10px) is ignored; tap fixes on 1st touch and removes on 2nd
    fireEvent.pointerDown(resourceCards[0], { pointerType: 'touch', clientX: 20, clientY: 20 })
    fireEvent.pointerUp(resourceCards[0], { pointerType: 'touch', clientX: 20, clientY: 55 })
    expect(resourceCards[0]).toHaveAttribute('data-touch-active', 'false')

    fireEvent.pointerDown(resourceCards[0], { pointerType: 'touch', clientX: 24, clientY: 24 })
    fireEvent.pointerUp(resourceCards[0], { pointerType: 'touch', clientX: 25, clientY: 25 })
    expect(resourceCards[0]).toHaveAttribute('data-touch-active', 'true')

    fireEvent.pointerDown(stepCards[1], { pointerType: 'touch', clientX: 24, clientY: 24 })
    fireEvent.pointerUp(stepCards[1], { pointerType: 'touch', clientX: 24, clientY: 24 })
    expect(resourceCards[0]).toHaveAttribute('data-touch-active', 'false')
    expect(stepCards[1]).toHaveAttribute('data-touch-active', 'true')

    fireEvent.pointerDown(stepCards[1], { pointerType: 'touch', clientX: 24, clientY: 24 })
    fireEvent.pointerUp(stepCards[1], { pointerType: 'touch', clientX: 24, clientY: 24 })
    expect(stepCards[1]).toHaveAttribute('data-touch-active', 'false')

    expect(screen.queryByText('Criar minha conta')).toBeNull()
    expect(screen.queryByText('Acervo')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Suporte de acesso' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Conclave' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Central de contato' })).toBeNull()
    expect(screen.queryByText('Projeto oficial')).toBeNull()
    expect(screen.queryByText('Mesa Segura')).toBeNull()
    expect(screen.queryByText(/@handle/i)).toBeNull()
    expect(screen.queryByText(/Código ID/i)).toBeNull()
    expect(screen.queryByText(/Uma crônica em constante construção/i)).toBeNull()
    expect(screen.queryByText(/Menos informações dispersas/i)).toBeNull()

    cleanup()

    render(
      <MemoryRouter>
        <CodexHelpPage />
      </MemoryRouter>,
    )
    const codexHeader = screen.getByRole('banner')
    expect(within(codexHeader).getByRole('link', { name: 'Voltar para a página inicial' })).toHaveAttribute('href', '/')
    expect(within(codexHeader).queryByText('Página inicial')).toBeNull()
    expect(within(codexHeader).queryByText('Suporte e contatos')).toBeNull()
    expect(within(codexHeader).queryByText('Entrar na crônica')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Códice de Beladona' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '4. Moedas, Mercado e Ferreiro' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '6. Alianças, conquistas e suporte' })).toBeInTheDocument()
    expect(screen.getByText('6 pontos livres')).toBeInTheDocument()
    expect(screen.getByText(/Baixar ficha/i)).toBeInTheDocument()
    expect(screen.getByText(/6 slots · 28 kg/i)).toBeInTheDocument()
    expect(screen.getByText(/Exemplo 3 · Torpor e Condições/i)).toBeInTheDocument()
    expect(screen.getByText(/Exibindo/i)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Termos/i })[0]).toHaveAttribute('href', '/termos')
    expect(screen.getAllByRole('link', { name: /Privacidade/i })[0]).toHaveAttribute('href', '/privacidade')
    expect(screen.queryByText(/@handle/i)).toBeNull()
    expect(screen.queryByText(/Código ID/i)).toBeNull()
  })

  it('AdminDownloadsPage and DownloadsPage separate species sheets from clan book PDFs in list mode', async () => {
    vi.spyOn(api, 'adminListEntities').mockResolvedValue([])
    vi.spyOn(api, 'getCatalogClans').mockResolvedValue([
      { id: 'c-ravnos', name: 'Ravnos', slug: 'ravnos' },
      { id: 'c-brujah', name: 'Brujah', slug: 'brujah' },
    ])

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminDownloadsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('button', { name: 'Acontecimentos Passados' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fichas oficiais imprimíveis' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Compêndio' })).toBeInTheDocument()

    cleanup()

    vi.spyOn(api, 'getDownloadsContent').mockImplementation(async (category) => {
      if (category === 'sheets') {
        return {
          handouts: [],
          files: [
            {
              id: 'sh-1',
              kind: 'download',
              name: 'Ficha Vampiro Oficial',
              description: 'Modelo padrão',
              visibility: 'published',
              downloadCategory: 'sheets',
              sheetType: 'Vampiro',
              fileName: 'ficha-vampiro.pdf',
              fileUrl: 'https://cdn.example.org/ficha-vampiro.pdf',
              createdAt: '2026-11-27T00:00:00Z',
              updatedAt: '2026-11-27T00:00:00Z',
            },
            {
              id: 'sh-2',
              kind: 'download',
              name: 'Ficha Mortal Oficial',
              description: 'Caçador e civil',
              visibility: 'published',
              downloadCategory: 'sheets',
              sheetType: 'Mortal',
              fileName: 'ficha-mortal.pdf',
              fileUrl: 'https://cdn.example.org/ficha-mortal.pdf',
              createdAt: '2026-11-27T00:00:00Z',
              updatedAt: '2026-11-27T00:00:00Z',
            },
          ],
        }
      }
      if (category === 'rules') {
        return {
          handouts: [],
          files: [
            {
              id: 'b1',
              kind: 'download',
              name: 'Livro Ravnos I',
              description: 'História do clã',
              visibility: 'published',
              downloadCategory: 'rules',
              clan: 'Ravnos',
              fileName: 'ravnos-1.pdf',
              fileUrl: 'https://cdn.example.org/ravnos-1.pdf',
              createdAt: '2026-11-27T00:00:00Z',
              updatedAt: '2026-11-27T00:00:00Z',
            },
            {
              id: 'b2',
              kind: 'download',
              name: 'Livro Ravnos II',
              description: 'Tradições',
              visibility: 'published',
              downloadCategory: 'rules',
              clan: 'Ravnos',
              fileName: 'ravnos-2.pdf',
              fileUrl: 'https://cdn.example.org/ravnos-2.pdf',
              createdAt: '2026-11-27T00:00:00Z',
              updatedAt: '2026-11-27T00:00:00Z',
            },
            {
              id: 'b3',
              kind: 'download',
              name: 'Livro Ravnos III',
              description: 'Quimerismo',
              visibility: 'published',
              downloadCategory: 'rules',
              clan: 'Ravnos',
              fileName: 'ravnos-3.pdf',
              fileUrl: 'https://cdn.example.org/ravnos-3.pdf',
              createdAt: '2026-11-27T00:00:00Z',
              updatedAt: '2026-11-27T00:00:00Z',
            },
          ],
        }
      }
      return { files: [], handouts: [] }
    })

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter>
            <DownloadsPage />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('heading', { name: 'Acontecimentos Passados' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Fichas oficiais imprimíveis' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Compêndio' })).toBeInTheDocument()

    expect(await screen.findByText('Ficha Vampiro Oficial')).toBeInTheDocument()
    const vampiroHeading = screen.getByRole('heading', { name: 'Vampiro' })
    const vampiroBlock = vampiroHeading.closest('article')!
    expect(within(vampiroBlock).getByText('Ficha Vampiro Oficial')).toBeInTheDocument()
    expect(within(vampiroBlock).getByRole('button', { name: /Baixar PDF/i })).toBeInTheDocument()

    expect(screen.getByRole('heading', { name: 'Mortal' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Outras espécies' })).toBeInTheDocument()

    const ravnosHeading = await screen.findByRole('heading', { name: 'Ravnos' })
    const ravnosBlock = ravnosHeading.closest('article')!
    expect(within(ravnosBlock).getByText('3 livros')).toBeInTheDocument()
    expect(within(ravnosBlock).getByText('Livro Ravnos I')).toBeInTheDocument()
    expect(within(ravnosBlock).getByText('Livro Ravnos II')).toBeInTheDocument()
    expect(within(ravnosBlock).getByText('Livro Ravnos III')).toBeInTheDocument()
    expect(within(ravnosBlock).getAllByRole('button', { name: /Baixar PDF/i })).toHaveLength(3)
  })

  it('SessionsPage hides default public/friend boxes and renders Privada/Pública badge beside Próxima sessão', async () => {
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([
      {
        id: 'sess-priv-1',
        title: 'Mesa Privada',
        chronicleName: 'mimi',
        scheduledAt: '2099-11-28T18:00:00.000Z',
        accessCode: '',
        listing: 'private',
        status: 'scheduled',
        activeDurationMs: 0,
        presence: [],
        seats: [],
        createdAt: '2026-11-28T00:00:00.000Z',
      },
    ])
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      id: 'p1',
      email: 'jog@ci.local',
      displayName: 'Jog',
      handle: '@jog',
      role: 'player',
      memberSince: '2026-01-01T00:00:00Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: {},
      accountMetrics: { characters: 0, sessions: 0, chronicles: 0, totalXp: 0 },
      lineageStats: {},
      characters: [],
    } as never)

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <SessionsPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Próxima sessão')).toBeInTheDocument()
    const nextHeader = screen.getByText('Próxima sessão').parentElement!
    expect(within(nextHeader).getByText('Privada')).toBeInTheDocument()
    expect(screen.queryByText('Abertas ao público')).toBeNull()
    expect(screen.queryByText('Mesas de amigos')).toBeNull()
    expect(screen.queryByText('Nenhuma mesa pública.')).toBeNull()

    const text = container.textContent ?? ''
    const searchIdx = text.indexOf('Procurar sessão')
    const privateIdx = text.indexOf('Mesa privada · código')
    expect(searchIdx).toBeGreaterThanOrEqual(0)
    expect(privateIdx).toBeGreaterThan(searchIdx)

    cleanup()
    queryClient.clear()
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([
      {
        id: 'sess-pub-1',
        title: 'Mesa Aberta',
        chronicleName: 'Beladona Aberta',
        scheduledAt: '2099-11-29T18:00:00.000Z',
        accessCode: '',
        listing: 'public',
        status: 'scheduled',
        activeDurationMs: 0,
        presence: [],
        seats: [],
        createdAt: '2026-11-28T00:00:00.000Z',
      },
    ])
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <SessionsPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Próxima sessão')).toBeInTheDocument()
    expect(within(screen.getByText('Próxima sessão').parentElement!).getByText('Pública')).toBeInTheDocument()
  })

  it('AdminCharactersPage moves abilities and weapons into a floating dice/combat sheet modal and AdminCharactersNewPage includes weapons input', async () => {
    vi.spyOn(api, 'adminListHandouts').mockResolvedValue([])
    vi.spyOn(api, 'adminListEntities').mockImplementation(async (kind) => {
      if (kind === 'npc') {
        return [
          {
            id: 'npc-1',
            kind: 'npc',
            name: 'Lady Carmilla',
            description: 'Conselheira da corte.',
            visibility: 'published',
            creatureType: 'Vampiro',
            threatLevel: 'perigoso',
            lifeStatus: 'alive',
            hpMax: 50,
            manaMax: 30,
            defense: 15,
            abilities: ['Dominação', 'Presença'],
            weapons: ['Adaga Prateada'],
            createdAt: '2026-11-28T00:00:00Z',
            updatedAt: '2026-11-28T00:00:00Z',
          },
        ]
      }
      if (kind === 'monster') {
        return [
          {
            id: 'mon-1',
            kind: 'monster',
            name: 'Cão Sombrio',
            description: 'Fera noturna.',
            visibility: 'published',
            creatureType: 'Bestas da noite',
            threatLevel: 'letal',
            lifeStatus: 'dead',
            hpMax: 80,
            manaMax: 10,
            defense: 14,
            abilities: ['Mordida Sombria'],
            weapons: ['Presas Sombrias'],
            primaryAttackName: 'Investida',
            createdAt: '2026-11-28T00:00:00Z',
            updatedAt: '2026-11-28T00:00:00Z',
          },
        ]
      }
      return []
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <AdminCharactersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Lady Carmilla')).toBeInTheDocument()
    expect(screen.getByText('Vivo · aguardando sessão')).toBeInTheDocument()
    expect(screen.getByText(/Classificação: Perigoso/i)).toBeInTheDocument()
    expect(screen.getAllByText('Defesa').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('Dominação')).not.toBeInTheDocument()
    expect(screen.queryByText('Presença')).not.toBeInTheDocument()
    expect(screen.queryByText('Mordida Sombria')).not.toBeInTheDocument()
    expect(screen.queryByText('Nenhuma habilidade registrada.')).not.toBeInTheDocument()

    expect(screen.getByText('Cão Sombrio')).toBeInTheDocument()
    expect(screen.getByText('Morto')).toBeInTheDocument()
    expect(screen.getByText(/Classificação: Letal/i)).toBeInTheDocument()

    const sheetButtons = screen.getAllByRole('button', { name: 'Ficha de dados' })
    expect(sheetButtons).toHaveLength(2)

    fireEvent.click(sheetButtons[0])
    const npcDialog = screen.getByRole('dialog', { name: /Lady Carmilla/i })
    expect(within(npcDialog).getByText('Dominação')).toBeInTheDocument()
    expect(within(npcDialog).getByText('Presença')).toBeInTheDocument()
    expect(within(npcDialog).getByText('Adaga Prateada')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Ficha de dados' })[1])
    const monDialog = screen.getByRole('dialog', { name: /Cão Sombrio/i })
    expect(within(monDialog).getByText('Mordida Sombria')).toBeInTheDocument()
    expect(within(monDialog).getByText('Presas Sombrias')).toBeInTheDocument()
    expect(within(monDialog).getByText('Investida')).toBeInTheDocument()

    cleanup()

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminCharactersNewPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getAllByText('Classificação').length).toBe(2)
    expect(screen.getAllByText('Estado na crônica').length).toBe(2)
    expect(screen.getAllByText('Defesa').length).toBe(2)
    expect(screen.getAllByText(/Habilidades/i).length).toBe(2)
    expect(screen.getAllByText(/Armas usadas/i).length).toBe(2)
    expect(screen.getAllByText(/Imagem ou ilustração/i).length).toBe(2)
  })

  it('RecoverPage renders the updated recovery block layout and handles email request and reset mode', async () => {
    const reqSpy = vi
      .spyOn(api, 'requestPasswordRecovery')
      .mockResolvedValue({ message: 'Instruções enviadas.' })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/recover']}>
          <ToastProvider>
            <RecoverPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('heading', { name: 'Recuperação de senha' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /As Crônicas de Beladona/i })).toHaveAttribute('href', '/')
    expect(
      screen.getByText('Informe seu e-mail para receber o link de redefinição de senha.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Se não encontrar o e-mail, verifique sua caixa de spam.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar para o login' })).toHaveAttribute('href', '/auth/login')

    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'valerius@corte.org' } })
    const submitBtn = screen.getByRole('button', { name: 'Enviar link' })
    fireEvent.submit(submitBtn.closest('form')!)

    expect(await screen.findByRole('button', { name: 'Link enviado' })).toBeDisabled()
    expect(reqSpy).toHaveBeenCalledWith('valerius@corte.org')

    cleanup()

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/recover?token_hash=hash-123']}>
          <ToastProvider>
            <RecoverPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('heading', { name: 'Redefinir senha' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nova senha')).toBeInTheDocument()
    expect(screen.getByLabelText('Confirmar nova senha')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar nova senha' })).toBeInTheDocument()
  })

  it('AdminReferencePage renders 18 v13 tabs (without redundant Magia/Relíquias), supports Equipamentos category filter and inline Editar/Excluir', async () => {
    const faithRows = [
      {
        id: 'faith-1',
        kind: 'faith',
        name: 'Catedral da Aurora',
        description: 'Luz antiga.',
        className: '',
        faithPath: 'luz' as const,
        sortOrder: 0,
      },
    ]
    const equipmentRows = [
      {
        id: 'eq-1',
        kind: 'equipment_type',
        name: 'Grimório de Sangue',
        description: 'Foco de magia taumatúrgica.',
        className: '',
        faithPath: '' as const,
        groupName: 'Magia',
        sortOrder: 0,
      },
      {
        id: 'eq-2',
        kind: 'equipment_type',
        name: 'Cálice de Prata',
        description: 'Relíquia antiga da corte.',
        className: '',
        faithPath: '' as const,
        groupName: 'Relíquia',
        sortOrder: 1,
      },
    ]

    vi.spyOn(api, 'adminListReference').mockImplementation(async (kind) =>
      kind === 'faith' ? faithRows : equipmentRows,
    )
    const addSpy = vi.spyOn(api, 'adminAddReference').mockResolvedValue({
      ...equipmentRows[0],
      description: 'Foco de magia taumatúrgica.',
    })
    const deleteSpy = vi.spyOn(api, 'adminDeleteReference').mockResolvedValue(undefined)

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AdminReferencePage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    // Sidebar mostra as 18 abas oficiais da v13 (sem abas redundantes Magia e Relíquias)
    expect(screen.getByRole('button', { name: 'Religiões' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Equipamentos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aptidões' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clãs Vampíricos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Regras de XP' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Magia' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Relíquias' })).toBeNull()

    expect(await screen.findByText('Catedral da Aurora')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    const dialog1 = screen.getByRole('dialog')
    fireEvent.click(within(dialog1).getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Item excluído.')).toBeInTheDocument()
    expect(deleteSpy).toHaveBeenCalledWith('faith', 'faith-1')

    fireEvent.click(screen.getByRole('button', { name: 'Equipamentos' }))
    expect(await screen.findByText('Grimório de Sangue')).toBeInTheDocument()
    expect(screen.getByText('Cálice de Prata')).toBeInTheDocument()

    // Filtro de categoria dentro de Equipamentos inclui Magia e Relíquia
    const categorySelect = screen.getByLabelText('Filtrar por categoria')
    fireEvent.change(categorySelect, { target: { value: 'Magia' } })
    expect(screen.getByText('Grimório de Sangue')).toBeInTheDocument()
    expect(screen.queryByText('Cálice de Prata')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Item atualizado.')).toBeInTheDocument()
    expect(addSpy).toHaveBeenCalledWith('equipment_type', {
      id: 'eq-1',
      name: 'Grimório de Sangue',
      description: 'Foco de magia taumatúrgica.',
      className: '',
      faithPath: '',
      groupName: 'Magia',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    const dialog2 = screen.getByRole('dialog')
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Item excluído.')).toBeInTheDocument()
    expect(deleteSpy).toHaveBeenCalledWith('equipment_type', 'eq-1')
  })

  it('AdminSessionsPage places active and closed session blocks side by side', async () => {
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([])
    vi.spyOn(api, 'adminListHandouts').mockResolvedValue([])

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <AdminSessionsPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const activeHeading = await screen.findByRole('heading', { name: 'Mesas em andamento' })
    const closedHeading = screen.getByRole('heading', { name: 'Mesas encerradas' })
    const gridContainer = activeHeading.closest('section')?.parentElement
    expect(gridContainer).toBe(closedHeading.closest('section')?.parentElement)
    expect(gridContainer?.className).toContain('lg:grid-cols-2')
  })

  it('AdminShopEditor renders Nome da Crônica and Mestres as select lists and submits selected table scopes', async () => {
    vi.spyOn(api, 'adminListEntities').mockResolvedValue([])
    vi.spyOn(api, 'adminShopLevels').mockResolvedValue({})
    vi.spyOn(api, 'adminListReference').mockResolvedValue([])
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([
      {
        id: 'sess-1',
        title: 'Mesa Ativa',
        chronicleName: 'Queda de Beladona',
        scheduledAt: '2026-11-29T20:00:00.000Z',
        accessCode: 'ABC123',
        status: 'open',
        activeDurationMs: 0,
        presence: [],
        seats: [],
        createdAt: '2026-11-28T00:00:00.000Z',
      },
    ])
    vi.spyOn(api, 'adminListMasters').mockResolvedValue([
      { email: 'valerius@corte.local', displayName: 'Mestre Valerius', role: 'narrator' },
    ])
    const createSpy = vi.spyOn(api, 'adminCreateEntity').mockResolvedValue({
      id: 'item-1',
      kind: 'equipment',
      name: 'Espada Lunar',
      description: '',
      visibility: 'draft',
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
    })
    vi.spyOn(api, 'adminSetShopLevel').mockResolvedValue({ entityId: 'item-1', requiredLevel: 1 })
    vi.spyOn(api, 'adminPublishEntity').mockResolvedValue({
      id: 'item-1',
      kind: 'equipment',
      name: 'Espada Lunar',
      description: '',
      visibility: 'published',
      createdAt: '2026-11-28T00:00:00.000Z',
      updatedAt: '2026-11-28T00:00:00.000Z',
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <AdminShopEditor />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const chronicleSelect = screen.getByLabelText('Nome da Crônica') as HTMLSelectElement
    const masterSelect = screen.getByLabelText('Mestres') as HTMLSelectElement
    expect(chronicleSelect.tagName).toBe('SELECT')
    expect(masterSelect.tagName).toBe('SELECT')

    expect(await screen.findByRole('option', { name: 'Queda de Beladona · mesa ativa' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Mestre Valerius · Narrador' })).toBeInTheDocument()
    expect(screen.queryByText(/apenas para exibir o item na mesa ativa; no mercado global ele não aparece/i)).toBeNull()

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Espada Lunar' } })
    fireEvent.change(chronicleSelect, { target: { value: 'Queda de Beladona' } })
    fireEvent.change(masterSelect, { target: { value: 'valerius@corte.local' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e publicar' }))

    await waitFor(() => expect(screen.getByLabelText('Nome')).toHaveValue(''))
    expect(chronicleSelect).toHaveValue('')
    expect(masterSelect).toHaveValue('')
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Espada Lunar',
        chronicleScope: 'Queda de Beladona',
        narratorScope: 'valerius@corte.local',
      }),
    )
  })

  it('HomePage routes private footer links to /auth/login when unauthenticated or expired and AuthPortalPage returns to requested destination', async () => {
    // 1) Unauthenticated HomePage routes private Área do Jogador links through /auth/login with state.from
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    )
    const privateFooterLinks = [
      screen.getByRole('link', { name: 'Painel do jogador' }),
      ...screen.getAllByRole('link', { name: /Forjar personagem/i }),
      screen.getByRole('link', { name: 'Sessões e mesas' }),
    ]
    expect(privateFooterLinks.length).toBeGreaterThanOrEqual(4)
    for (const link of privateFooterLinks) {
      expect(link).toHaveAttribute('href', '/auth/login')
    }

    cleanup()

    // 2) Expired session (Unix seconds in past, no refreshToken) cannot enter /user/friends directly
    useAuthStore.setState({
      session: {
        accessToken: 'expired-tok',
        expiresAt: Math.floor(Date.now() / 1000) - 120,
        userId: 'u-exp',
        email: 'exp@ci.local',
        displayName: 'Expirado',
        role: 'player',
      },
      rememberSession: true,
    })

    function LoginProbe() {
      const loc = useLocation()
      const from = (loc.state as { from?: string } | null)?.from ?? ''
      return <div data-testid="login-screen" data-from={from} />
    }

    render(
      <MemoryRouter initialEntries={['/user/friends']}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/user/friends" element={<div data-testid="friends-screen" />} />
          </Route>
          <Route path="/auth/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.queryByTestId('friends-screen')).toBeNull()
    expect(screen.getByTestId('login-screen')).toHaveAttribute('data-from', '/user/friends')

    cleanup()

    // 3) AuthPortalPage defaults remember=false and navigates to state.from after login
    vi.spyOn(api, 'login').mockResolvedValue({
      accessToken: 'fresh-tok',
      userId: 'u2',
      email: 'jog@ci.local',
      displayName: 'Jogador',
      role: 'player',
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[{ pathname: '/auth/login', state: { from: '/user/friends' } }]}>
          <ToastProvider>
            <Routes>
              <Route path="/auth/login" element={<AuthPortalPage mode="login" />} />
              <Route path="/user/friends" element={<div data-testid="friends-after-login" />} />
              <Route path="/user" element={<div data-testid="user-home" />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const rememberCheckbox = screen.getByLabelText('Lembrar sessão') as HTMLInputElement
    expect(rememberCheckbox.checked).toBe(false)

    fireEvent.change(screen.getByLabelText(/E-mail de acesso/i), { target: { value: 'jog@ci.local' } })
    fireEvent.change(screen.getByLabelText(/^Senha/i), { target: { value: 'senha1234' } })
    fireEvent.click(screen.getByRole('button', { name: /Entrar na crônica/i }))

    expect(await screen.findByTestId('friends-after-login')).toBeInTheDocument()
  })

  it('NotificationBell formats session scheduledAt locally so notice time matches Próxima sessão, and profile cache updates sheetRevision synchronously', async () => {
    const iso = '2026-11-28T18:00:00.000Z'
    vi.spyOn(api, 'getUnreadNotificationCount').mockResolvedValue({ count: 1 })
    vi.spyOn(api, 'getNotifications').mockResolvedValue([
      {
        id: 'session-1',
        kind: 'session',
        title: 'Sessão de RPG marcada',
        message: 'mimi · texto-desatualizado',
        createdAt: iso,
        href: '/user/sessions/1/table',
        unread: true,
        scheduledAt: iso,
        sessionLabel: 'mimi',
      },
    ])

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <NotificationBell />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /1 notificações não lidas/i }))
    const expectedLine = `mimi · ${formatNotificationDateTime(iso)}`
    expect(await screen.findByText(expectedLine)).toBeInTheDocument()

    // Profile cache sync prevents stale expectedRevision on consecutive character patches
    queryClient.setQueryData(playerQueryKeys.profile, {
      userId: 'u1',
      email: 'jog@ci.local',
      displayName: 'Jog',
      handle: '@jog',
      role: 'player',
      memberSince: iso,
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: { visibility: 'court', notifySessions: true, notifyChronicle: true },
      accountMetrics: { activeSessions: 0, unreadNotifications: 0 },
      lineageStats: { friendsCount: 0, completedActs: 0 },
      characters: [
        {
          id: 'ch-1',
          name: 'Aldric',
          species: 'Vampiro',
          level: 1,
          isPrimary: true,
          hp: { current: 10, max: 10 },
          sheetRevision: 4,
          xp: { current: 0, toNext: 50 },
          inventory: [],
        },
      ],
    })
    mergeCharacterIntoProfileCache(queryClient, {
      id: 'ch-1',
      name: 'Aldric',
      species: 'Vampiro',
      level: 1,
      isPrimary: true,
      hp: { current: 10, max: 10 },
      sheetRevision: 5,
      xp: { current: 0, toNext: 50 },
      inventory: [],
    })
    const cached = queryClient.getQueryData<{ characters: Array<{ sheetRevision?: number }> }>(playerQueryKeys.profile)
    expect(cached?.characters[0]?.sheetRevision).toBe(5)
  })

  it('Google OAuth button appears on register and login, AuthCallbackPage enforces stored adm flow and surfaces provider errors, and AppErrorBoundary resets on home link', async () => {
    const supabaseMod = await import('../../frontend/src/lib/supabaseBrowser')
    const { AuthCallbackPage } = await import('../../frontend/src/features/auth/AuthCallbackPage')
    const { AppErrorBoundary } = await import('../../frontend/src/components/ui/AppErrorBoundary')
    const { savePendingAuthFlow } = await import('../../frontend/src/lib/authRedirect')

    // 1) Configured Supabase client: register mode shows Google button, sends clean redirectTo, and saves flow
    const signInWithOAuth = vi.fn().mockResolvedValue({ data: { provider: 'google', url: 'https://accounts.google.com/o/oauth2/auth' }, error: null })
    const mockSbClient = {
      auth: { signInWithOAuth, signOut: vi.fn().mockResolvedValue({ error: null }) },
    } as never
    const sbSpy = vi.spyOn(supabaseMod, 'getSupabaseBrowser').mockReturnValue(mockSbClient)
    const sbLoadSpy = vi.spyOn(supabaseMod, 'loadSupabaseBrowser').mockResolvedValue(mockSbClient)

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/register']}>
          <ToastProvider>
            <AuthPortalPage mode="register" />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const googleBtns = screen.getAllByRole('button', { name: /Google/i })
    expect(googleBtns.length).toBeGreaterThanOrEqual(1)
    fireEvent.click(googleBtns[0]!)
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledTimes(1))
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    expect(window.sessionStorage.getItem('beladona-auth-flow')).toBe('player')
    cleanup()

    // 2) Missing/placeholder Supabase config: warns cleanly instead of crashing
    sbSpy.mockReturnValue(null)
    sbLoadSpy.mockResolvedValue(null)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/login']}>
          <ToastProvider>
            <AuthPortalPage mode="login" />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getAllByRole('button', { name: /Google/i })[0]!)
    expect(await screen.findByText(/Google não está configurada/i)).toBeInTheDocument()
    cleanup()

    // 3) AuthCallbackPage surfaces cancelled/provider errors cleanly without throwing
    const callbackClient = { auth: { signOut: vi.fn().mockResolvedValue({ error: null }) } } as never
    sbSpy.mockReturnValue(callbackClient)
    sbLoadSpy.mockResolvedValue(callbackClient)
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/callback?error=access_denied&error_description=User+denied']}>
          <Routes>
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/auth/login" element={<div />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText(/A autorização com o Google foi cancelada/i)).toBeInTheDocument()
    cleanup()
    sbSpy.mockRestore()
    sbLoadSpy.mockRestore()

    // 4) Pending adm flow persisted via authRedirect works without URL query string
    savePendingAuthFlow('adm')
    expect(window.sessionStorage.getItem('beladona-auth-flow')).toBe('adm')

    // 5) AppErrorBoundary resets when clicking "Voltar ao início"
    let shouldThrow = true
    function FragileChild() {
      if (shouldThrow) throw new Error('render boom')
      return <div data-testid="recovered-home">Início recuperado</div>
    }
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <MemoryRouter initialEntries={['/broken']}>
        <AppErrorBoundary>
          <Routes>
            <Route path="/broken" element={<FragileChild />} />
            <Route path="/" element={<div data-testid="home-target">Home ok</div>} />
          </Routes>
        </AppErrorBoundary>
      </MemoryRouter>,
    )
    expect(screen.getByText(/Falha no conclave/i)).toBeInTheDocument()
    shouldThrow = false
    fireEvent.click(screen.getByRole('link', { name: /Voltar ao início/i }))
    expect(await screen.findByTestId('home-target')).toBeInTheDocument()
    errSpy.mockRestore()
  })

  it('ShopPage enforces exact coin denominations matching backend debit and displays full gold/silver/copper balance', async () => {
    const ShopPage = (await import('../../frontend/src/pages/user/ShopPage')).default
    vi.spyOn(api, 'getSavedFilters').mockResolvedValue({})
    vi.spyOn(api, 'saveFilters').mockResolvedValue({})
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u1',
      email: 'jog@ci.local',
      displayName: 'Jog',
      handle: '@jog',
      role: 'player',
      memberSince: '2026-11-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: { visibility: 'court', notifySessions: true, notifyChronicle: true },
      accountMetrics: { activeSessions: 0, unreadNotifications: 0 },
      lineageStats: { friendsCount: 0, completedActs: 0 },
      characters: [{ id: 'ch-1', name: 'Aldric', species: 'Vampiro', level: 2, isPrimary: true, hp: { current: 10, max: 10 } }],
    })
    // 1 ouro = 500 prata; saldo zerado bloqueia compra com Faltam 5 prata
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 0, bronze: 0 })
    vi.spyOn(api, 'getShopContent').mockResolvedValue([
      {
        id: 'gear-1',
        kind: 'equipment',
        name: 'Espada de Prata',
        description: 'Exige 5 moedas de prata.',
        visibility: 'published',
        shopCategory: 'gear',
        rarity: 'raro',
        priceGold: 0,
        priceSilver: 5,
        priceCopper: 0,
        stockTotal: 3,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      },
    ])
    vi.spyOn(api, 'getShopStock').mockResolvedValue({ remaining: 3, ownedByYou: 0 })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <ShopPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Ver detalhes/i }))
    expect(await screen.findByText(/0 ouro · 0 prata · 0 bronze/i)).toBeInTheDocument()
    expect(screen.getByText(/Falta equivalente a 5 prata/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar compra/i })).toBeDisabled()
  })

  it('aligns register Google button with login sizing, renames wizard steps cleanly, remembers seated table entry, and shows XP on live session sheet', async () => {
    const { CharacterWizardLayout } = await import('../../frontend/src/pages/characters/CharacterWizardLayout')
    const { PlayerSessionWorkbench } = await import('../../frontend/src/components/session/PlayerSessionWorkbench')

    // 1) AuthPortalPage register keeps equal portal height/width grid and centered full-width Google button
    const { container: regContainer } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/register']}>
          <ToastProvider>
            <AuthPortalPage mode="register" />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const regGoogleBtn = screen.getByRole('button', { name: 'Google' })
    expect(regGoogleBtn.className).toContain('w-full')
    expect(regContainer.innerHTML).toContain('btn-auth-submit')
    expect(regContainer.innerHTML).toContain('lg:grid-cols-2')
    expect(regContainer.innerHTML).not.toContain('lg:min-h-')
    expect(regContainer.innerHTML).toContain('sm:grid-cols-2')
    expect(regContainer.innerHTML).toContain('sm:text-[11px]')
    const slider = regContainer.querySelector('[data-auth-slider]') as HTMLElement | null
    expect(slider).not.toBeNull()
    expect(slider?.className).toContain('slide-panel-transition')
    expect(slider?.style.transform).toBe('translate3d(-100%, 0px, 0px)')
    fireEvent.click(screen.getByRole('button', { name: /Entrar$/i }))
    expect(slider?.style.transform).toBe('translate3d(0%, 0px, 0px)')
    fireEvent.click(screen.getByRole('button', { name: /Criar conta/i }))
    expect(slider?.style.transform).toBe('translate3d(-100%, 0px, 0px)')
    cleanup()

    // 2) Wizard steps use single RPG names without dual "&" phrasing
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/lineage']}>
          <ToastProvider>
            <CharacterWizardLayout>
              <div>Conteúdo etapa</div>
            </CharacterWizardLayout>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByText('Linhagem')).toBeInTheDocument()
    expect(screen.getByText('Identidade')).toBeInTheDocument()
    expect(screen.getByText('Arquétipo')).toBeInTheDocument()
    expect(screen.getByText('Atributos')).toBeInTheDocument()
    expect(screen.getByText('Aptidões')).toBeInTheDocument()
    expect(screen.getByText('Consagração')).toBeInTheDocument()
    expect(screen.getByText(/Rascunho salvo (na conta|nesta aba)/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Salvar Rascunho/i })).toBeNull()
    expect(screen.queryByText(/Linhagem & Clã/i)).toBeNull()
    cleanup()

    // 3) Seated player re-entering via SessionsPage navigates directly without re-entering code & PlayerSessionWorkbench renders XP
    useAuthStore.setState({
      session: {
        accessToken: 'tok-live',
        userId: 'u-live',
        email: 'jog@ci.local',
        displayName: 'Aldric Player',
        role: 'player',
      },
      rememberSession: true,
    })
    const liveSession = {
      id: 'sess-live-xp',
      title: 'Vigília Eterna',
      scheduledAt: '2026-01-01T18:00:00.000Z',
      listing: 'private' as const,
      status: 'open' as const,
      activeDurationMs: 60_000,
      hasConfirmedPresence: true,
      hasUnlockedCode: true,
      scheduledTimeReached: true,
      canEnterLive: true,
      mySeat: {
        characterId: 'ch-xp',
        characterName: 'Aldric',
        joinedAt: '2026-01-01T18:05:00.000Z',
      },
      presence: [{ displayName: 'Aldric Player', confirmedAt: '2026-01-01T17:00:00.000Z', isMe: true }],
      seats: [
        {
          displayName: 'Aldric Player',
          characterId: 'ch-xp',
          characterName: 'Aldric',
          joinedAt: '2026-01-01T18:05:00.000Z',
          isMe: true,
        },
      ],
      createdAt: '2026-01-01T12:00:00.000Z',
    }
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([liveSession])
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u-live',
      email: 'jog@ci.local',
      displayName: 'Aldric Player',
      handle: '@aldric',
      role: 'player',
      memberSince: '2026-01-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: {
        fiefOrigin: null,
        narrativePreference: null,
        bio: null,
        visibility: 'court',
        notifySessions: true,
        notifyChronicle: true,
        courtTitle: null,
        chronicleSlogan: null,
        archiveFocus: null,
        defaultRpgTitle: null,
      },
      accountMetrics: { characters: 1, sessions: 1, chronicles: 1, totalXp: 75 },
      lineageStats: {
        charactersCreated: 1,
        sessionsParticipated: 1,
        hoursPlayed: 1,
        chronicleWins: 0,
        xpAccumulated: 75,
        favoriteClass: 'Cavaleiro',
      },
      characters: [
        {
          id: 'ch-xp',
          name: 'Aldric',
          species: 'Vampiro',
          clan: 'Ventrue',
          level: 2,
          isPrimary: true,
          hp: { current: 18, max: 20 },
          blood: { current: 8, max: 10 },
          will: { current: 5, max: 5 },
          xp: { current: 75, toNext: 100 },
        },
      ],
    })
    vi.spyOn(api, 'getSessionLiveState').mockResolvedValue({
      threats: [],
      liveBrief: {
        narrativeSummary: 'Névoa na ponte.',
        restMode: false,
        chronicleAmbience: {
          environment: 'Interior urbano',
          climate: 'Névoa espessa',
          moon: 'Lua minguante',
          atmosphere: 'Máscara rígida',
        },
        missions: [{ title: 'Proteger o relicário', priority: 'alta' }],
        sceneNpcs: [],
      },
      myBag: { rewards: [] },
      actions: [],
      rolls: [],
    })
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 0 })
    vi.spyOn(api, 'getFerreiro').mockResolvedValue({ level: 2, commerce: [], auctions: [] })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/sessions']}>
          <ToastProvider>
            <Routes>
              <Route path="/user/sessions" element={<SessionsPage />} />
              <Route path="/user/sessions/:sessionId/table" element={<PlayerSessionWorkbench sessionId="sess-live-xp" />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const backToTableButtons = await screen.findAllByRole('button', { name: 'Voltar à mesa' })
    expect(backToTableButtons.length).toBeGreaterThan(0)
    fireEvent.click(backToTableButtons[0]!)

    expect(await screen.findByText('Experiência · XP')).toBeInTheDocument()
    expect(screen.getByText('75 de 100')).toBeInTheDocument()
    expect(await screen.findByText('Proteger o relicário')).toBeInTheDocument()
    expect(screen.queryByText(/Objetivos e consequências sincronizam/i)).toBeNull()
  })

  it('allows narrators and admins to access /user/* routes via RequirePlayer', () => {
    useAuthStore.getState().setSession(
      {
        accessToken: 'tok-narrator',
        userId: 'n-staff',
        email: 'mestre@beladona.test',
        displayName: 'Mestre',
        role: 'narrator',
      },
      true,
    )

    render(
      <MemoryRouter initialEntries={['/user']}>
        <Routes>
          <Route element={<RequirePlayer />}>
            <Route path="/user" element={<div>Área do Jogador Liberada</div>} />
          </Route>
          <Route path="/admin" element={<div>Painel ADM</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Área do Jogador Liberada')).toBeInTheDocument()
  })

  it('sends playerId for @handles and email for e-mails in api.requestFriend', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ id: 'fr-1', status: 'pending' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await api.requestFriend('@ladybeladona')
    const firstCall = fetchSpy.mock.calls[0]
    expect(JSON.parse(String(firstCall?.[1]?.body))).toEqual({ playerId: '@ladybeladona' })

    await api.requestFriend('player@beladona.test')
    const secondCall = fetchSpy.mock.calls[1]
    expect(JSON.parse(String(secondCall?.[1]?.body))).toEqual({ email: 'player@beladona.test' })
  })

  it('resets character wizard state on logout and respects custom progression rules', () => {
    useCharacterWizardStore.setState({ name: 'Rascunho Confidencial' })
    expect(useCharacterWizardStore.getState().name).toBe('Rascunho Confidencial')

    useAuthStore.getState().logout()
    expect(useCharacterWizardStore.getState().name).toBe('')

    const custom = normalizeProgression(
      { level: 12, xp: { current: 40 }, characterClass: 'Ocultista', subclass: null },
      { maxLevel: 15, subclassLevel: 6, secondarySubclassLevel: 10 },
    )
    expect(custom.level).toBe(12)
    expect(custom.xp.toNext).toBeGreaterThan(0)
    expect(custom.needsSubclassChoice).toBe(true)
    expect(custom.needsSecondarySubclassChoice).toBe(true)
  })

  it('renders TermsPage (with Dark Pack notice), PrivacyPage (LGPD), unchecked terms default in AuthPortalPage, and LGPD controls in SettingsPage', async () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Termos de Uso' })).toBeInTheDocument()
    expect(screen.getAllByText(/Dark Pack/i).length).toBeGreaterThan(0)
    cleanup()

    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Política de Privacidade' })).toBeInTheDocument()
    expect(screen.getByText(/13\.709 de 2018/)).toBeInTheDocument()
    cleanup()

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/auth/register']}>
          <ToastProvider>
            <AuthPortalPage mode="register" />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(checkboxes[0]?.checked).toBe(false)
    expect(screen.getByRole('link', { name: 'Termos de Uso' })).toHaveAttribute('href', '/termos')
    expect(screen.getByRole('link', { name: 'Política de Privacidade' })).toHaveAttribute('href', '/privacidade')
    expect(screen.queryByText(/narrador@/)).toBeNull()
    cleanup()

    useAuthStore.getState().setSession(
      {
        accessToken: 'tok-lgpd',
        userId: 'u-lgpd',
        email: 'lgpd@beladona.test',
        displayName: 'Jogador LGPD',
        role: 'player',
      },
      false,
    )
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u-lgpd',
      email: 'lgpd@beladona.test',
      publicId: '1234567890',
      displayName: 'Jogador LGPD',
      handle: '@jogador_lgpd',
      role: 'player',
      memberSince: '2026-12-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: {
        fiefOrigin: null,
        narrativePreference: null,
        bio: null,
        visibility: 'private',
        notifySessions: true,
        notifyChronicle: true,
        courtTitle: null,
        chronicleSlogan: null,
        archiveFocus: null,
        defaultRpgTitle: null,
      },
      accountMetrics: { characters: null, sessions: null, chronicles: null, totalXp: null },
      lineageStats: {
        charactersCreated: null,
        sessionsParticipated: null,
        hoursPlayed: null,
        chronicleWins: null,
        xpAccumulated: null,
        favoriteClass: null,
      },
      characters: [],
    })
    const deleteSpy = vi.spyOn(api, 'deleteMyAccount').mockResolvedValue({
      ok: true,
      deletedAt: '2026-12-11T12:00:00.000Z',
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/settings']}>
          <SettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText(/Privacidade e dados pessoais — LGPD/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Baixar dados completos \(LGPD\)/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Baixar resumo \(TXT\)/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir minha conta' }))
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledTimes(1))
  })

  it('loadSupabaseBrowser falls back to /api/v1/auth/public-config when build-time Vite env is absent and rejects sb_secret_', async () => {
    const supabaseMod = await import('../../frontend/src/lib/supabaseBrowser')
    supabaseMod.resetSupabaseBrowserForTests()
    vi.stubEnv('VITE_API_URL', '')
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          supabaseUrl: 'https://beladona-test.supabase.co',
          supabaseAnonKey: 'sb_secret_test_invalid_browser',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rejected = await supabaseMod.loadSupabaseBrowser()
    expect(rejected).toBeNull()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          supabaseUrl: 'https://beladona-test.supabase.co',
          supabaseAnonKey: 'sb_publishable_runtime_ok_123456',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const loaded = await supabaseMod.loadSupabaseBrowser()
    expect(loaded).not.toBeNull()
    expect(supabaseMod.isSupabaseBrowserConfigured()).toBe(true)

    errSpy.mockRestore()
    fetchSpy.mockRestore()
    supabaseMod.resetSupabaseBrowserForTests()
    vi.unstubAllEnvs()
  })

  it('AuthCallbackPage verifies email token_hash flows, HomePage forwards root auth params, and Supabase email templates connect valid PNGs and routes', async () => {
    const { existsSync, readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const supabaseMod = await import('../../frontend/src/lib/supabaseBrowser')
    const { AuthCallbackPage } = await import('../../frontend/src/features/auth/AuthCallbackPage')

    // 1) HomePage forwards root auth params to /auth/recover and /auth/callback
    render(
      <MemoryRouter initialEntries={['/?token_hash=rec-root-1&type=recovery']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/auth/recover" element={<div data-testid="recover-target">Recover</div>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('recover-target')).toBeInTheDocument()
    cleanup()

    render(
      <MemoryRouter initialEntries={['/?token_hash=signup-root-1&type=signup']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/auth/callback" element={<div data-testid="callback-target">Callback</div>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('callback-target')).toBeInTheDocument()
    cleanup()

    // 2) AuthCallbackPage handles token_hash + type=signup via verifyOtp
    const verifyOtp = vi.fn().mockResolvedValue({ error: null })
    const getSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null })
    const mockSb = {
      auth: { verifyOtp, getSession, signOut: vi.fn().mockResolvedValue({ error: null }) },
    } as never
    const sbSpy = vi.spyOn(supabaseMod, 'getSupabaseBrowser').mockReturnValue(mockSb)
    const sbLoadSpy = vi.spyOn(supabaseMod, 'loadSupabaseBrowser').mockResolvedValue(mockSb)

    render(
      <MemoryRouter initialEntries={['/auth/callback?token_hash=tok-signup-99&type=signup']}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/auth/login" element={<div>Login</div>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText(/Conta confirmada com sucesso/i)).toBeInTheDocument()
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'tok-signup-99', type: 'signup' })
    cleanup()

    sbSpy.mockRestore()
    sbLoadSpy.mockRestore()

    // 3) All 6 Supabase email templates exist, reference existing /email/*.png files, and point to valid app routes
    const templates: Array<{ file: string; png: string; route: string }> = [
      { file: 'confirm-signup.html', png: 'confirm-signup.png', route: '/auth/callback?token_hash={{ .TokenHash }}&amp;type=signup' },
      { file: 'reset-password.html', png: 'reset-password.png', route: '/auth/recover?token_hash={{ .TokenHash }}&amp;type=recovery' },
      { file: 'magic-link.html', png: 'magic-link.png', route: '/auth/callback?token_hash={{ .TokenHash }}&amp;type=magiclink' },
      { file: 'change-email.html', png: 'change-email.png', route: '/auth/callback?token_hash={{ .TokenHash }}&amp;type=email_change' },
      { file: 'invite-user.html', png: 'invite-user.png', route: '/auth/callback?token_hash={{ .TokenHash }}&amp;type=invite' },
      { file: 'reauth.html', png: 'reauth.png', route: '/auth/login' },
    ]
    for (const tpl of templates) {
      const htmlPath = resolve(process.cwd(), 'supabase/templates', tpl.file)
      const imgPath = resolve(process.cwd(), 'frontend/public/email', tpl.png)
      expect(existsSync(htmlPath)).toBe(true)
      expect(existsSync(imgPath)).toBe(true)
      const html = readFileSync(htmlPath, 'utf8')
      expect(html).toContain('/email/logo-sm.png')
      expect(html).toContain(`/email/${tpl.png}`)
      expect(html).toContain(tpl.route)
    }
  })

  it('CharacterSheetPanel keeps Talentos, Perícias, Conhecimentos and Ofícios apart from Antecedentes', async () => {
    const { CharacterSheetPanel } = await import('../../frontend/src/components/characters/CharacterSheetPanel')
    const patchIdentity = vi.fn().mockResolvedValue(undefined)
    const changeStats = vi.fn().mockResolvedValue(undefined)

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <CharacterSheetPanel
            character={{
              id: 'char-sheet-1',
              name: 'Valerius',
              species: 'Vampiro',
              clan: 'Ventrue',
              level: 1,
              xp: 0,
              isPrimary: true,
              showOnHome: true,
              reviewStatus: 'draft',
              balanceStats: {
                forca: 3,
                manipulacao: 2,
                percepcao: 3,
                prontidao: 1,
                etiqueta: 1,
              },
              identity: {
                specialties: { etiqueta: ['Corte Real'] },
                editCounts: {},
              },
            } as never}
            onPatchIdentity={patchIdentity}
            onChangeSheetStats={changeStats}
          />
        </ToastProvider>
      </QueryClientProvider>,
    )

    expect(container.querySelector('details')).toBeNull()
    expect(container.querySelector('summary')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Talentos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Perícias' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Conhecimentos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ofícios e Especialidades' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Humanidade e Virtudes' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Antecedentes' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Patrimônio' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Habilidades' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Aptidões' })).toBeNull()
    expect(screen.queryByRole('heading', { name: /Habilidades próprias/i })).toBeNull()
    expect(screen.getByText('Humanidade')).toBeInTheDocument()
    expect(screen.getByText('Consciência')).toBeInTheDocument()
    expect(screen.queryByText('Trilha / Humanidade')).toBeNull()

    // Especialidade definida na criação da ficha é exibida em leitura — 1 de 2
    expect(screen.getByText('Corte Real')).toBeInTheDocument()
    expect(screen.getAllByText('1 de 2').length).toBeGreaterThanOrEqual(1)

    // No Wizard de criação, toggleSpecialty limita a escolha a 2 especialidades (máx. 1 por aptidão)
    const { useCharacterWizardStore } = await import('../../frontend/src/stores/characterWizardStore')
    useCharacterWizardStore.getState().reset()
    useCharacterWizardStore.getState().toggleSpecialty('prontidao', 'Emboscadas')
    useCharacterWizardStore.getState().toggleSpecialty('prontidao', 'Vigília Noturna') // bloqueada pela mesma aptidão
    useCharacterWizardStore.getState().toggleSpecialty('etiqueta', 'Corte Real')
    useCharacterWizardStore.getState().toggleSpecialty('medicina', 'Cirurgia de Campo') // bloqueada pelo teto 2
    const chosenAll = Object.values(useCharacterWizardStore.getState().specialties).flat()
    expect(chosenAll).toEqual(['Emboscadas', 'Corte Real'])
    useCharacterWizardStore.getState().reset()
  })

  it('PlayerCharactersPage renders full species resource bars (HP, Sangue/Mana, Vontade, CA, XP) inside each CharacterCard', async () => {
    const PlayerCharactersPage = (await import('../../frontend/src/pages/user/PlayerCharactersPage')).default
    const profileSpy = vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u-cards',
      publicId: '9988',
      handle: 'sharam9988',
      email: 'sharam@beladona.local',
      displayName: 'Sharam',
      role: 'player',
      visibility: 'private',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      memberSince: '2026-01-01T00:00:00.000Z',
      preferences: {
        fiefOrigin: null,
        narrativePreference: null,
        bio: null,
        notifySessions: true,
        notifyChronicle: true,
        courtTitle: null,
        chronicleSlogan: null,
        archiveFocus: null,
        defaultRpgTitle: null,
      },
      accountMetrics: { characters: 2, sessions: 0, chronicles: 0, totalXp: 0 },
      lineageStats: {
        charactersCreated: 2,
        sessionsParticipated: 0,
        hoursPlayed: 0,
        chronicleWins: 0,
        xpAccumulated: 0,
        favoriteClass: null,
      },
      characters: [
        {
          id: 'ch-vamp',
          name: 'SHARAM',
          species: 'Vampiros',
          clan: 'Malkavian',
          level: 1,
          xp: 15,
          isPrimary: true,
          showOnHome: true,
          hp: { current: 12, max: 12 },
          blood: { current: 9, max: 10 },
          will: { current: 4, max: 5 },
          inventory: [],
        },
        {
          id: 'ch-mortal',
          name: 'ALDRIC',
          species: 'Caçadores',
          characterClass: 'Elementalista',
          clan: null,
          level: 1,
          xp: 5,
          isPrimary: false,
          showOnHome: true,
          hp: { current: 10, max: 10 },
          mana: { current: 7, max: 8 },
          inventory: [],
        },
      ] as never,
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters']}>
          <ToastProvider>
            <PlayerCharactersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('SHARAM')).toBeInTheDocument()
    expect(screen.getAllByRole('progressbar', { name: 'HP' })).toHaveLength(2)
    expect(screen.getByRole('progressbar', { name: 'Sangue' })).toBeInTheDocument()
    expect(screen.getAllByRole('progressbar', { name: 'Vontade' })).toHaveLength(2)
    expect(screen.getByRole('progressbar', { name: 'Mana' })).toBeInTheDocument()
    expect(screen.getAllByRole('progressbar', { name: 'CA' })).toHaveLength(2)
    expect(screen.getAllByRole('progressbar', { name: 'XP' })).toHaveLength(2)

    profileSpy.mockRestore()
  })

  it('Design System 60-30-10 base components (FileDropzone, ToggleSwitch, EmptyState, CurrencyVault) and modern/naval cleanup work cleanly', async () => {
    const { FileDropzone } = await import('../../frontend/src/components/ui/FileDropzone')
    const { ToggleSwitch } = await import('../../frontend/src/components/ui/ToggleSwitch')
    const { EmptyState } = await import('../../frontend/src/components/ui/EmptyState')
    const { CurrencyVault } = await import('../../frontend/src/components/domain/CurrencyVault')
    const { ABILITY_GROUPS, defaultAbilities } = await import('../../frontend/src/stores/characterWizardStore')
    const AdminCampaignPage = (await import('../../frontend/src/pages/admin/AdminCampaignPage')).default

    // 1) Wizard defaults have zero modern abilities
    const allKeys = ABILITY_GROUPS.flatMap((g) => g.items.map((i) => i.key))
    for (const forbidden of ['computadores', 'armasFogo', 'conducao']) {
      expect(allKeys).not.toContain(forbidden)
      expect(Object.prototype.hasOwnProperty.call(defaultAbilities, forbidden)).toBe(false)
    }

    // 2) FileDropzone, ToggleSwitch, EmptyState
    const onFiles = vi.fn()
    const onToggle = vi.fn()
    render(
      <div>
        <FileDropzone label="Enviar pergaminho" hint="PDF até 2 MB" onFilesSelected={onFiles} />
        <ToggleSwitch checked={false} onChange={onToggle} label="Publicar ao salvar" />
        <EmptyState icon="history_edu" title="Nenhum registro" description="Crie o primeiro item." />
      </div>,
    )
    expect(screen.getByText('Enviar pergaminho')).toBeInTheDocument()
    const toggle = screen.getByRole('switch', { name: /Publicar ao salvar/i })
    fireEvent.click(toggle)
    expect(onToggle).toHaveBeenCalledWith(true)
    expect(screen.getByText('Nenhum registro')).toBeInTheDocument()
    cleanup()

    // 3) CurrencyVault renders 3 uniform geometric SVG coin emblems
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 4, silver: 12, copper: 7 })
    const { container: vaultContainer } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CurrencyVault variant="header" />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('12')).toBeInTheDocument()
    expect(vaultContainer.querySelectorAll('svg')).toHaveLength(3)
    cleanup()

    // 4) AdminCampaignPage omits modern campaign option and firearms/impressor checkbox
    useAuthStore.setState({
      session: {
        accessToken: 'tok-adm',
        userId: 'a1',
        email: 'adm@ci.local',
        displayName: 'Admin',
        role: 'admin',
      },
      rememberSession: true,
    })
    vi.spyOn(api, 'adminListBoard').mockResolvedValue([])
    vi.spyOn(api, 'adminGetRules').mockResolvedValue({
      maxLevel: 10,
      subclassLevel: 5,
      secondarySubclassLevel: 7,
      startingXp: 0,
      shopBudgetCopper: 0,
      version: 1,
      era: 'fantasia_medieval',
      allowEpochDependent: false,
      allowLevelZero: false,
      enabledOptionalGroups: ['Social'],
    })
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([])
    vi.spyOn(api, 'adminListSecrets').mockResolvedValue([])
    vi.spyOn(api, 'adminListEntities').mockResolvedValue([])
    vi.spyOn(api, 'adminListRegisteredPlayers').mockResolvedValue([])
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ToastProvider>
            <AdminCampaignPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('Regras da campanha')).toBeInTheDocument()
    expect(screen.queryByText(/Armas de Fogo/i)).toBeNull()
    expect(screen.queryByText(/Campanha moderna/i)).toBeNull()
    expect(screen.getByRole('switch', { name: /nível 0/i })).toBeInTheDocument()
  })

  it('Stage 4 wizard: enforces 6-point attribute cap, locked class virtues, clean playable races, independent vampire conditions, 14 archetypes, collapsible custom skills and clean review', async () => {
    const { useCharacterWizardStore, INITIAL_ATTRIBUTE_POINTS, initialVirtuesForClass } = await import(
      '../../frontend/src/stores/characterWizardStore'
    )
    const LineageStepPage = (await import('../../frontend/src/pages/characters/LineageStepPage')).default
    const IdentityStepPage = (await import('../../frontend/src/pages/characters/IdentityStepPage')).default
    const ArchetypeStepPage = (await import('../../frontend/src/pages/characters/ArchetypeStepPage')).default
    const { WIZARD_NATURES, WIZARD_DEMEANORS } = await import('../../frontend/src/lib/characterOptions')
    const AttributesStepPage = (await import('../../frontend/src/pages/characters/AttributesStepPage')).default
    const PowersStepPage = (await import('../../frontend/src/pages/characters/PowersStepPage')).default
    const ReviewStepPage = (await import('../../frontend/src/pages/characters/ReviewStepPage')).default

    // 1) Store pure rules: 6-point pool, automatic class virtues, locked setVirtue, independent lineageCondition
    useCharacterWizardStore.getState().reset()
    expect(INITIAL_ATTRIBUTE_POINTS).toBe(6)
    expect(initialVirtuesForClass('Assassino')).toEqual({ conscience: 0, selfControl: 0, courage: 2 })
    expect(initialVirtuesForClass('Caçador')).toEqual({ conscience: 0, selfControl: 0, courage: 2 })
    expect(initialVirtuesForClass('Ladino')).toEqual({ conscience: 0, selfControl: 0, courage: 2 })
    expect(initialVirtuesForClass('Cavaleiro')).toEqual({ conscience: 3, selfControl: 1, courage: 2 })
    expect(initialVirtuesForClass('Bardo')).toEqual({ conscience: 0, selfControl: 0, courage: 0 })

    useCharacterWizardStore.getState().setCharacterClass('Cavaleiro')
    expect(useCharacterWizardStore.getState().virtues).toEqual({ conscience: 3, selfControl: 1, courage: 2 })
    useCharacterWizardStore.getState().setVirtue('courage', 5)
    expect(useCharacterWizardStore.getState().virtues).toEqual({ conscience: 3, selfControl: 1, courage: 2 })
    useCharacterWizardStore.getState().setCharacterClass('Assassino')
    expect(useCharacterWizardStore.getState().virtues).toEqual({ conscience: 0, selfControl: 0, courage: 2 })

    useCharacterWizardStore.getState().setAttribute('forca', 4)
    useCharacterWizardStore.getState().setAttribute('destreza', 2)
    useCharacterWizardStore.getState().setAttribute('vigor', 1) // blocked because 4 + 2 = 6
    expect(useCharacterWizardStore.getState().attributes.vigor).toBe(0)
    useCharacterWizardStore.getState().setAttribute('destreza', 0)
    useCharacterWizardStore.getState().setAttribute('forca', 6) // single attribute can reach 6
    expect(useCharacterWizardStore.getState().attributes.forca).toBe(6)

    // Independent lineage condition never clears clan
    useCharacterWizardStore.getState().setSpecies('vampiro')
    useCharacterWizardStore.getState().setClan('clan-ventrue', 'Ventrue')
    useCharacterWizardStore.getState().setVampireStage('Recém-transformado')
    useCharacterWizardStore.getState().setLineageCondition('Traído')
    expect(useCharacterWizardStore.getState().clanName).toBe('Ventrue')
    expect(useCharacterWizardStore.getState().lineageCondition).toBe('Traído')

    // Other species social rank never defaults to "Fera de baixo escalão"
    useCharacterWizardStore.getState().setSpecies('outros')
    expect(useCharacterWizardStore.getState().socialRank).not.toMatch(/Fera de baixo/i)

    // 2) Step 1 Lineage: playable races only (Licantropo, Feérico, Elfo, Anão), no Fantasma / Espectro
    vi.spyOn(api, 'listReferenceCatalog').mockImplementation(async (kind: string) => {
      if (kind === 'race') return []
      if (kind === 'bloodline') {
        return [
          {
            id: 'bl-1',
            kind: 'bloodline',
            name: 'Gárgulas',
            description: 'Sentinelas de pedra',
            className: '',
            faithPath: '',
            groupName: 'Tremere',
            metadata: { parentClan: 'Tremere', disciplines: 'Potência, Fortitude, Visceratika' },
            sortOrder: 0,
          },
        ]
      }
      if (kind === 'mortal_order') {
        return [
          {
            id: 'ord-1',
            kind: 'mortal_order',
            name: 'Ordem do Alvorecer',
            description: 'Caçadores de vampiros',
            className: '',
            faithPath: '',
            metadata: { suggestedClass: 'Caçador', prey: 'Vampiros e Necromantes' },
            sortOrder: 0,
          },
        ]
      }
      return []
    })
    vi.spyOn(api, 'getCatalogClans').mockResolvedValue([
      {
        id: 'c-ventrue',
        name: 'Ventrue',
        slug: 'ventrue',
        groupName: 'Alto Clã',
        description: 'Senhores da Corte',
        metadata: { tier: 'Alto Clã', epithet: 'Os Patrícios', disciplines: 'Dominação, Fortitude, Presença', weakness: 'Paladar refinado' },
      },
      {
        id: 'c-nosferatu',
        name: 'Nosferatu',
        slug: 'nosferatu',
        groupName: 'Baixo Clã',
        description: 'Sombras subterrâneas',
        metadata: { tier: 'Baixo Clã', epithet: 'Os Ratos de Esgoto', disciplines: 'Animalismo, Ofuscação, Potência', weakness: 'Aparência 0' },
      },
    ])
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      rules: {
        version: 1,
        maxLevel: 20,
        subclassLevel: 5,
        startingXp: 0,
        shopBudgetCopper: 0,
        updatedAt: '',
        clanWeaponLinks: [
          {
            originType: 'playable_faction',
            clanKey: 'clã belmont',
            clanName: 'Clã Belmont',
            weaponEntityId: 'builtin-weapon:playable_faction:clã-belmont',
            weaponName: 'Besta de Patrulha das Marchas',
            weaponRarity: 'comum',
            active: true,
            builtIn: true,
          },
        ],
      },
      attributes: [],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [],
      screens: [],
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/lineage']}>
          <ToastProvider>
            <LineageStepPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByText('Licantropo')).toBeInTheDocument()
    expect(screen.getByText('Feérico')).toBeInTheDocument()
    expect(screen.getByText('Elfo')).toBeInTheDocument()
    expect(screen.getByText('Anão')).toBeInTheDocument()
    expect(screen.queryByText(/Fantasma/i)).toBeNull()
    const factionSelect = await screen.findByRole('combobox', { name: 'Facção ou clã jogável' })
    await screen.findByRole('option', { name: 'Clã Belmont' })
    fireEvent.change(factionSelect, { target: { value: 'Clã Belmont' } })
    expect(useCharacterWizardStore.getState().playableFactionName).toBe('Clã Belmont')

    // Switch to Vampiro: High/Low clan groups, clan detail card, collapsible Bloodlines, independent conditions
    fireEvent.click(screen.getByRole('button', { name: /Vampiros/i }))
    const ventrueBtn = await screen.findByRole('button', { name: /Ventrue/i })
    expect(screen.getByText(/Alto Clã · 1/i)).toBeInTheDocument()
    expect(screen.getByText(/Baixo Clã · 1/i)).toBeInTheDocument()
    fireEvent.click(ventrueBtn)
    expect(screen.getByText('Dominação, Fortitude, Presença')).toBeInTheDocument()
    expect(screen.getByText('Paladar refinado')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Sangue Fraco/i }))
    expect(useCharacterWizardStore.getState().clanName).toBe('Ventrue')
    expect(useCharacterWizardStore.getState().lineageCondition).toBe('Sangue Fraco')
    // Bloodlines collapsed by default, expands on click
    expect(screen.queryByText('Gárgulas')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Bloodlines — Opcional/i }))
    expect(await screen.findByText('Gárgulas')).toBeInTheDocument()

    // Switch to Caçadores: displays Ordem, Classe sugerida, Presas
    fireEvent.click(screen.getByRole('button', { name: /Caçadores/i }))
    expect(await screen.findByText('Ordem do Alvorecer')).toBeInTheDocument()
    expect(screen.getByText(/Vampiros e Necromantes/i)).toBeInTheDocument()
    cleanup()

    // 3) Step 2 Identity: 19 official classes, no "Conceito Primordial Sintético", no "Fera de baixo escalão"
    useCharacterWizardStore.getState().setFaithOrientation('verdadeira')
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/identity']}>
          <ToastProvider>
            <IdentityStepPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.queryByText(/Conceito Primordial Sintético/i)).toBeNull()
    expect(screen.queryByText(/Fera de baixo escalão/i)).toBeNull()
    expect(screen.getByRole('option', { name: 'Cavaleiro' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Runista' })).toBeInTheDocument()
    cleanup()

    // 4) Step 3 Archetype: 20 natures + 20 demeanors (Seção 12) + adaptive "Vínculo e Motivação"
    expect(WIZARD_NATURES).toHaveLength(20)
    expect(WIZARD_DEMEANORS).toHaveLength(20)
    useCharacterWizardStore.getState().setSpecies('mortal')
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/archetype']}>
          <ToastProvider>
            <ArchetypeStepPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByText('Vínculo e Motivação')).toBeInTheDocument()
    expect(screen.queryByText('Juramento de Sangue')).toBeNull()
    expect(screen.getByText(/Juramento e Alvo da Caçada/i)).toBeInTheDocument()
    cleanup()

    // 5) Step 4 Attributes: "Pontos restantes: X / 6", locked virtues, no "XP Inicial" card
    useCharacterWizardStore.getState().reset()
    useCharacterWizardStore.getState().setSpecies('vampiro')
    useCharacterWizardStore.getState().setCharacterClass('Cavaleiro')
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/attributes']}>
          <ToastProvider>
            <AttributesStepPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByText(/Pontos restantes: 6 de 6/i)).toBeInTheDocument()
    expect(screen.queryByText('XP Inicial')).toBeNull()
    const courageDot = screen.getByRole('button', { name: 'Coragem: 5 de 5' })
    expect(courageDot).toBeDisabled()
    cleanup()

    // 6) Step 5 Powers: custom skills collapsed behind "+ Adicionar habilidade personalizada"
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/powers']}>
          <ToastProvider>
            <PowersStepPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const openCustomBtn = screen.getByRole('button', { name: /Escolher ou criar habilidade/i })
    expect(openCustomBtn).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Adicionar habilidade$/i })).toBeNull()
    fireEvent.click(openCustomBtn)
    expect(screen.getByRole('button', { name: /Recolher/i })).toBeInTheDocument()
    cleanup()

    // 7) Step 6 Review: no duplicated EDIT_LINKS bar, hides empty "—" rows, retains XP Inicial
    useCharacterWizardStore.getState().reset()
    useCharacterWizardStore.getState().setSpecies('vampiro')
    useCharacterWizardStore.getState().setClan('c-ventrue', 'Ventrue')
    useCharacterWizardStore.getState().setIdentity({ name: 'Valerius' })
    useCharacterWizardStore.getState().setCharacterClass('Cavaleiro')
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/user/characters/new/review']}>
          <ToastProvider>
            <ReviewStepPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('link', { name: /Editar Linhagem/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /Editar Identidade/i })).toBeNull()
    expect(screen.queryByText('—')).toBeNull()
    expect(screen.getByText('XP Inicial')).toBeInTheDocument()
  })

  it('Stage 5 focused subclass chooser displays focused eligible subclasses first and hides other subclasses in a collapsible section with missing requirements', async () => {
    const { CharacterSheetPanel } = await import('../../frontend/src/components/characters/CharacterSheetPanel')
    const onSelectSubclass = vi.fn().mockResolvedValue(undefined)

    const subclassSpy = vi.spyOn(api, 'getCatalogSubclasses').mockResolvedValue([
      {
        name: 'Paladino Solar',
        className: 'Cavaleiro',
        type: 'Combate',
        role: 'Vanguarda sagrada',
        religion: 'Luz',
        focusAttributes: ['forca', 'vigor'],
        focusAttributeLabels: ['Força', 'Vigor'],
        requirements: 'Força 3 e Vigor 2',
        unlockLevel: 5,
        marco: 'Voto da Aurora na Catedral',
        specialization: 'Escudo Consagrado',
        skills: 'Golpe Radiante, Égide de Prata',
        description: 'Campeão sagrado da aurora.',
        matchedScore: 7,
        focused: true,
        eligible: true,
        religionEligible: true,
        missingRequirements: [],
      },
      {
        name: 'Cavaleiro da Peste',
        className: 'Cavaleiro',
        type: 'Combate',
        role: 'Corrupção',
        religion: 'Trevas',
        focusAttributes: ['forca', 'vigor'],
        focusAttributeLabels: ['Força', 'Vigor'],
        requirements: 'Força 3 e Vigor 2',
        unlockLevel: 5,
        marco: 'Juramento Profano',
        specialization: 'Lâmina Corrupta',
        skills: 'Aura Necrótica',
        description: 'Arauto profano das trevas.',
        matchedScore: 7,
        focused: false,
        eligible: false,
        religionEligible: false,
        missingRequirements: ['Requer Religião: Trevas'],
      },
      {
        name: 'Estrategista da Corte',
        className: 'Cavaleiro',
        type: 'Estratégia',
        role: 'Comando',
        religion: 'Qualquer',
        focusAttributes: ['inteligencia', 'carisma'],
        focusAttributeLabels: ['Inteligência', 'Carisma'],
        requirements: 'Inteligência 3 e Carisma 2',
        unlockLevel: 5,
        marco: 'Conselho de Guerra',
        specialization: 'Tática de Cerco',
        skills: 'Ordem Coordenada',
        description: 'Comandante tático.',
        matchedScore: 0,
        focused: false,
        eligible: false,
        religionEligible: true,
        missingRequirements: ['Inteligência 3 (atual: 0)', 'Carisma 2 (atual: 0)'],
      },
    ])

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <CharacterSheetPanel
            character={{
              id: 'char-sub-5',
              name: 'Sir Aldric',
              species: 'Caçadores',
              clan: 'Inquisidores',
              characterClass: 'Cavaleiro',
              level: 5,
              hp: { current: 30, max: 30 },
              balanceStats: { forca: 4, vigor: 3, destreza: 1 },
              identity: {
                faith: 'Luz · Catedral de Prata',
                patrons: [],
                editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
              },
              inventory: [],
              createdSkills: [],
              carryCapacityKg: 28,
            }}
            onSelectSubclass={onSelectSubclass}
          />
        </ToastProvider>
      </QueryClientProvider>,
    )

    // Focused list shown immediately with focus attributes, milestone, specialization and skills
    expect(await screen.findByText('Paladino Solar')).toBeInTheDocument()
    expect(screen.getByText(/Subclasses focadas para seus atributos · 1/i)).toBeInTheDocument()
    expect(screen.getByText(/Voto da Aurora na Catedral/i)).toBeInTheDocument()
    expect(screen.getByText(/Golpe Radiante, Égide de Prata/i)).toBeInTheDocument()
    expect(subclassSpy).toHaveBeenCalledWith('Cavaleiro', {
      faith: 'Luz · Catedral de Prata',
      level: 5,
      attributes: { forca: 4, vigor: 3, destreza: 1 },
    })

    // Other subclasses are collapsed by default
    expect(screen.queryByText('Cavaleiro da Peste')).toBeNull()
    expect(screen.queryByText('Estrategista da Corte')).toBeNull()

    // Expanding "Outras subclasses elegíveis da classe" reveals attribute requirements for compatible class/faith while keeping opposite religion hidden
    const expandBtn = screen.getByRole('button', { name: /Outras subclasses elegíveis da classe · 1/i })
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(expandBtn)
    expect(expandBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText('Cavaleiro da Peste')).toBeNull()
    expect(screen.getByText('Estrategista da Corte')).toBeInTheDocument()
    expect(screen.getByText('Inteligência 3 (atual: 0)')).toBeInTheDocument()

    // Selecting eligible focused subclass invokes onSelectSubclass
    fireEvent.click(screen.getByRole('button', { name: /Escolher para Subclasse I/i }))
    expect(onSelectSubclass).toHaveBeenCalledWith('primary', 'Paladino Solar')
  })

  it('PlayerCharactersPage surfaces API/DB errors with retry button and keeps Criar personagem link active', async () => {
    const noRetryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const profileSpy = vi
      .spyOn(api, 'getMeProfile')
      .mockRejectedValueOnce(new ApiError(503, 'Falha temporária de conexão com o banco.', 'PERSISTENCE_ERROR'))
      .mockResolvedValueOnce({
        userId: 'u-retry',
        email: 'retry@ci.local',
        publicId: '1000000001',
        displayName: 'Jogador Teste',
        handle: '@jogador_1001',
        role: 'player',
        memberSince: '2026-01-01T00:00:00.000Z',
        avatarUrl: null,
        bannerUrl: null,
        badges: [],
        preferences: {
          fiefOrigin: null,
          narrativePreference: null,
          bio: null,
          visibility: 'private',
          notifySessions: true,
          notifyChronicle: true,
          courtTitle: null,
          chronicleSlogan: null,
          archiveFocus: null,
          defaultRpgTitle: null,
        },
        accountMetrics: { characters: 1, sessions: null, chronicles: null, totalXp: 0 },
        lineageStats: {
          charactersCreated: 1,
          sessionsParticipated: null,
          hoursPlayed: null,
          chronicleWins: null,
          xpAccumulated: 0,
          favoriteClass: null,
        },
        characters: [
          {
            id: 'c-recovered',
            name: 'Valerio da Noite',
            species: 'Vampiros',
            clan: 'Toreador',
            level: 1,
            isPrimary: true,
            hp: { current: 10, max: 10 },
            blood: { current: 10, max: 10 },
            will: { current: 5, max: 5 },
          },
        ],
      })

    render(
      <QueryClientProvider client={noRetryClient}>
        <MemoryRouter initialEntries={['/user/characters']}>
          <ToastProvider>
            <PlayerCharactersPage />
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText(/Falha temporária de conexão com o banco/i)).toBeInTheDocument()
    const createLink = screen.getByRole('link', { name: /Criar personagem/i })
    expect(createLink).toHaveAttribute('href', '/user/characters/new/lineage')

    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }))
    expect(await screen.findByText('Valerio da Noite')).toBeInTheDocument()
    expect(profileSpy).toHaveBeenCalledTimes(2)
  })
})
