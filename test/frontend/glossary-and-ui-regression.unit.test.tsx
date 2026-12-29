// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionRealtimeStatus } from '../../frontend/src/hooks/useSessionRealtime'

const { realtimeState } = vi.hoisted(() => ({
  realtimeState: {
    status: 'idle' as SessionRealtimeStatus,
    reconnectCount: 0,
  },
}))

vi.mock('../../frontend/src/hooks/useSessionRealtime', () => ({
  useSessionRealtime: () => realtimeState,
}))

import { AdminMesaWorkbench } from '../../frontend/src/components/admin/AdminMesaWorkbench'
import { GrimoireRitualsPanel } from '../../frontend/src/components/characters/GrimoireRitualsPanel'
import { PartyTreasuryPanel } from '../../frontend/src/components/session/PartyTreasuryPanel'
import { PlayerSessionWorkbench } from '../../frontend/src/components/session/PlayerSessionWorkbench'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import AuthPortalPage from '../../frontend/src/features/auth/AuthPortalPage'
import AdminProfilePage from '../../frontend/src/pages/admin/AdminProfilePage'
import AdminReferencePage from '../../frontend/src/pages/admin/AdminCompendiumPage'
import CodexHelpPage from '../../frontend/src/pages/public/CodexHelpPage'
import ArchivePage from '../../frontend/src/pages/user/GlossaryAndBestiaryPage'
import DownloadsPage from '../../frontend/src/pages/user/DownloadsPage'
import ProfilePage from '../../frontend/src/pages/user/ProfilePage'
import { api, type CompendiumPayload } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import type { ProfileCharacterSummary, UserProfile } from '../../frontend/src/types/profile'

function wrap(ui: React.ReactNode, initialEntries: string[] = ['/']) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location-probe">{`${loc.pathname}${loc.search}`}</output>
}

const CHAR_PRIMARY: ProfileCharacterSummary = {
  id: 'char-elvaris',
  name: "Elvaris Val'Mour",
  species: 'Mortal',
  clan: 'Casa Val’Mour',
  characterClass: 'Elementalista',
  level: 5,
  isPrimary: true,
  hp: { current: 18, max: 20 },
  mana: { current: 12, max: 14 },
  will: { current: 4, max: 5 },
  xp: { current: 35, toNext: 100, total: 85 },
  wallet: { gold: 1, silver: 2, bronze: 40, bloodCoins: 0, sealedContracts: 0 },
  balanceStats: { forca: 2, destreza: 3, vigor: 2, raciocinio: 3, inteligencia: 4 },
  identity: {
    patrons: [],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
  inventory: [],
  createdSkills: [],
}

const CHAR_SECOND: ProfileCharacterSummary = {
  ...CHAR_PRIMARY,
  id: 'char-selene',
  name: 'Selene da Abadia',
  isPrimary: false,
  level: 3,
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    userId: 'u-rev-1',
    email: 'elvaris.privado@beladona.test',
    displayName: 'Elvaris Jogador',
    handle: '@elvaris',
    publicId: 'BLD-7741',
    role: 'player',
    memberSince: '2026-11-01T00:00:00.000Z',
    avatarUrl: null,
    bannerUrl: null,
    badges: [],
    preferences: {
      fiefOrigin: 'Valdombra',
      narrativePreference: 'Mistério gótico',
      bio: 'Guardião do sino da abadia.',
      visibility: 'court',
      notifySessions: true,
      notifyChronicle: true,
      courtTitle: 'Acólito',
      chronicleSlogan: null,
      archiveFocus: null,
      defaultRpgTitle: null,
    },
    accountMetrics: { characters: 2, sessions: 3, chronicles: 1, totalXp: 85 },
    lineageStats: {
      charactersCreated: 2,
      sessionsParticipated: 3,
      hoursPlayed: 9,
      chronicleWins: 1,
      xpAccumulated: 85,
      favoriteClass: 'Elementalista',
    },
    characters: [CHAR_PRIMARY, CHAR_SECOND],
    ...overrides,
  }
}

const MOCK_COMPENDIUM: CompendiumPayload = {
  attributes: [
    {
      id: 'a-forca',
      kind: 'attribute',
      itemKey: 'forca',
      name: 'Força',
      groupName: 'Físico',
      status: 'approved',
      description: 'Potência física.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
    {
      id: 'a-destreza',
      kind: 'attribute',
      itemKey: 'destreza',
      name: 'Destreza',
      groupName: 'Físico',
      status: 'approved',
      description: 'Agilidade e precisão.',
      className: '',
      faithPath: '',
      sortOrder: 1,
    },
  ],
  aptitudes: [
    {
      id: 'apt-armas',
      kind: 'aptitude',
      itemKey: 'armasBrancas',
      name: 'Armas Brancas',
      groupName: 'Combate',
      status: 'approved',
      description: 'Combate corpo a corpo.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
  ],
  abilities: [
    {
      id: 'ab-indep',
      kind: 'ability',
      itemKey: 'esquiva_rapida',
      name: 'Esquiva Rápida',
      groupName: 'Combate',
      status: 'approved',
      description: 'Habilidade independente sem aptidão pai.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
    {
      id: 'ab-child',
      kind: 'ability',
      itemKey: 'espada_longa',
      parentKey: 'armasBrancas',
      name: 'Espada Longa',
      groupName: 'Especialidade',
      status: 'specialty',
      description: 'Especialidade vinculada à aptidão Armas Brancas.',
      className: '',
      faithPath: '',
      sortOrder: 1,
    },
  ],
  readySkills: [
    {
      id: 'rs-1',
      kind: 'ready_skill',
      itemKey: 'corte_preciso',
      name: 'Corte Preciso',
      groupName: 'Marcial',
      status: 'approved',
      description: 'Modelo pronto de ataque.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
  ],
  crafts: [
    {
      id: 'cr-1',
      kind: 'craft',
      itemKey: 'ferreiro',
      name: 'Ferreiro',
      groupName: 'Forja e Metalurgia',
      status: 'approved',
      description: 'Forja de lâminas e armaduras.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
  ],
  resources: [
    {
      id: 'res-1',
      kind: 'resource',
      itemKey: 'hp',
      name: 'Vitalidade (HP)',
      groupName: 'Vitais',
      status: 'approved',
      description: 'Integridade física.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
  ],
  conditions: [
    {
      id: 'cond-1',
      kind: 'condition',
      itemKey: 'sangrando',
      name: 'Sangrando',
      groupName: 'Combate',
      status: 'approved',
      description: 'Perde vitalidade a cada turno.',
      className: '',
      faithPath: '',
      sortOrder: 0,
    },
  ],
  classProfiles: [],
  rules: {
    version: 1,
    maxLevel: 20,
    subclassLevel: 5,
    secondarySubclassLevel: 10,
    era: 'fantasia_medieval',
    allowEpochDependent: false,
    allowLevelZero: true,
    initiativeRule: 'by_class',
    enabledOptionalGroups: [],
  },
}

describe('Revisão Integral — Regressões de CSS, Glossário, Telas ADM, Mesa ao Vivo, Downloads, Auth, Perfil e Códice', () => {
  beforeEach(() => {
    realtimeState.status = 'idle'
    realtimeState.reconnectCount = 0
    useAuthStore.setState({
      session: {
        accessToken: 'tok-rev',
        userId: 'u-rev-1',
        email: 'elvaris.privado@beladona.test',
        displayName: 'Elvaris Jogador',
        role: 'player',
      },
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('CSS: index.css define .mesa-paineis-independentes (align-items: start) e .inline-form-row em linha única no desktop', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'frontend/src/index.css'), 'utf8')
    expect(css).toMatch(/\.mesa-paineis-independentes\s*\{[\s\S]*grid-auto-rows:\s*auto;[\s\S]*align-items:\s*start;/)
    expect(css).toMatch(/\.inline-form-row\s*\{[\s\S]*display:\s*flex;/)
    expect(css).toMatch(/@media\s*\(min-width:\s*1024px\)\s*\{[\s\S]*\.inline-form-row\s*\{[\s\S]*flex-wrap:\s*nowrap;/)
  })

  it('ArchivePage (Glossário): quebra as 7 abas principais, oculta/limpa Raridade em Regras & Compêndio sem zerar resultados e exige escolha explícita de personagem', async () => {
    const ritualEntity = {
      id: 'rit-1',
      kind: 'archive' as const,
      classification: 'grimoire' as const,
      name: 'Rito do Sino Sombrio',
      description: 'Invoca o eco da abadia.',
      visibility: 'published' as const,
      rarity: 'comum' as const,
      magicType: 'Taumaturgia',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    }
    vi.spyOn(api, 'getSavedFilters').mockResolvedValue({})
    vi.spyOn(api, 'saveFilters').mockResolvedValue({})
    vi.spyOn(api, 'getArchiveContent').mockImplementation(async (cat) => (cat === 'rituals' ? [ritualEntity] : []))
    vi.spyOn(api, 'getBestiaryContent').mockResolvedValue([])
    vi.spyOn(api, 'getCompendium').mockResolvedValue(MOCK_COMPENDIUM)
    vi.spyOn(api, 'getMeProfile').mockResolvedValue(makeProfile())
    const linkSpy = vi.spyOn(api, 'linkArchiveEntityToCharacter').mockResolvedValue({
      character: CHAR_SECOND,
      skill: { id: 'sk-new', name: ritualEntity.name },
    } as never)

    wrap(<ArchivePage />)

    expect(await screen.findByText('Rito do Sino Sombrio')).toBeInTheDocument()

    // 7 abas principais com flex-wrap (sem overflow-x-auto / flex-nowrap)
    const compendiumTab = screen.getByRole('button', { name: /Regras & Compêndio · 8/i })
    const tabBar = compendiumTab.parentElement!
    expect(tabBar.className).toContain('flex-wrap')
    expect(tabBar.className).not.toContain('flex-nowrap')
    expect(within(tabBar).getAllByRole('button')).toHaveLength(7)

    // Seleciona Raridade: Proibido (zera o tomo comum), depois alterna para Regras & Compêndio
    const raritySelect = screen.getByLabelText('Filtrar por raridade')
    fireEvent.change(raritySelect, { target: { value: 'proibido' } })
    expect(screen.queryByText('Rito do Sino Sombrio')).toBeNull()
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument()

    fireEvent.click(compendiumTab)
    // Em Regras & Compêndio, seletor de raridade fica oculto e resultados NÃO são zerados por "Proibido"
    expect(screen.queryByLabelText('Filtrar por raridade')).toBeNull()
    expect(await screen.findByText('Esquiva Rápida')).toBeInTheDocument()
    // Contagem coerente sem dupla contagem da especialidade filha (Habilidades (1), não 2)
    expect(screen.getByRole('button', { name: 'Habilidades (1)' })).toBeInTheDocument()
    expect(screen.queryByText('Espada Longa')).toBeNull()

    // Bestiário também mantém raridade oculta
    fireEvent.click(screen.getByRole('button', { name: /Bestiário · 0/i }))
    expect(screen.queryByLabelText('Filtrar por raridade')).toBeNull()

    // Voltando para Grimório, a raridade incompatível foi limpa automaticamente para 'all'
    fireEvent.click(screen.getByRole('button', { name: /^Grimório · 1$/i }))
    expect((screen.getByLabelText('Filtrar por raridade') as HTMLSelectElement).value).toBe('all')
    expect(await screen.findByText('Rito do Sino Sombrio')).toBeInTheDocument()

    // Vincular à ficha exige seleção explícita quando há 2+ fichas vivas
    fireEvent.click(screen.getByRole('button', { name: /Ver detalhes/i }))
    const linkButton = screen.getByRole('button', { name: /Vincular à ficha/i })
    expect(linkButton).toBeDisabled()

    const charSelect = screen.getByLabelText(/Vincular em qual personagem/i)
    fireEvent.change(charSelect, { target: { value: CHAR_SECOND.id } })
    expect(linkButton).not.toBeDisabled()

    fireEvent.click(linkButton)
    await waitFor(() => expect(linkSpy).toHaveBeenCalledWith(CHAR_SECOND.id, ritualEntity.id))
  })

  it('AdminReferencePage posiciona Gestão antes de Origens, mantém scroll próprio na sidebar e preserva os 20 catálogos oficiais', async () => {
    vi.spyOn(api, 'adminListReference').mockResolvedValue([])

    const { container } = wrap(<AdminReferencePage />)
    const aside = screen.getByLabelText('Categorias do compêndio')
    const nav = within(aside).getByRole('navigation')

    expect(aside.className).toContain('lg:max-h-[calc(100dvh-5rem)]')
    expect(nav.className).toContain('overflow-y-auto')
    expect(nav.className).toContain('overscroll-contain')

    expect(within(aside).getByText('Catálogos — 20')).toBeInTheDocument()
    for (const groupTitle of ['Gestão', 'Origens', 'Personagem', 'Regras', 'Mundo', 'Produção']) {
      expect(within(aside).getByText(groupTitle)).toBeInTheDocument()
    }

    const utilityLabels = ['Conferir destinos', 'Armas de Clã', 'Receitas de Ofícios']
    const expectedKinds = [
      'Religiões',
      'Caçadores',
      'Monstros',
      'Equipamentos',
      'Grimório',
      'Subclasses',
      'Atributos',
      'Aptidões',
      'Habilidades e Especialidades',
      'Habilidades Prontas',
      'Ofícios',
      'Recursos',
      'Condições',
      'Materiais',
      'NPCs',
      'Raças',
      'Clãs Vampíricos',
      'Bloodlines',
      'Contos e Mitos',
      'Regras de XP',
    ]
    const navButtons = within(aside).getAllByRole('button')
    expect(navButtons).toHaveLength(utilityLabels.length + expectedKinds.length)
    // Os 3 botões de gestão ficam logo no início da sidebar, antes de Origens (Raças)
    expect(navButtons.slice(0, 4).map((btn) => btn.getAttribute('aria-label'))).toEqual([
      'Conferir destinos',
      'Armas de Clã',
      'Receitas de Ofícios',
      'Raças',
    ])
    for (const label of [...utilityLabels, ...expectedKinds]) {
      expect(within(aside).getByRole('button', { name: label })).toBeInTheDocument()
    }
    expect(container.querySelector('.mesa-paineis-independentes')).not.toBeNull()

    // Clicar em Conferir destinos mantém a sidebar aberta e puxa o painel de conteúdo para o início
    const contentPanel = container.querySelector('.scroll-mt-20') as HTMLDivElement | null
    expect(contentPanel).not.toBeNull()
    const scrollIntoViewSpy = vi.fn()
    if (contentPanel) {
      contentPanel.scrollIntoView = scrollIntoViewSpy
      vi.spyOn(contentPanel, 'getBoundingClientRect').mockReturnValue({
        top: -240,
        bottom: 600,
        left: 0,
        right: 800,
        width: 800,
        height: 840,
        x: 0,
        y: -240,
        toJSON: () => ({}),
      })
    }

    fireEvent.click(within(aside).getByRole('button', { name: 'Conferir destinos' }))
    expect(await screen.findByRole('heading', { name: 'Destinos dos registros já importados' })).toBeInTheDocument()
    expect(screen.getByLabelText('Categorias do compêndio')).toBeInTheDocument()
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })

    // Voltar para um catálogo restaura "Novo item" e puxa novamente para o topo do conteúdo
    fireEvent.click(within(aside).getByRole('button', { name: 'Materiais' }))
    expect(await screen.findByRole('heading', { name: 'Novo item' })).toBeInTheDocument()
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(2)
  })

  it('PartyTreasuryPanel renderiza controles de transferência e barra de selados do narrador com .inline-form-row', () => {
    const seats = [
      {
        email: 'elvaris.privado@beladona.test',
        displayName: 'Elvaris Jogador',
        characterId: CHAR_PRIMARY.id,
        characterName: CHAR_PRIMARY.name,
        joinedAt: '2026-12-20T18:00:00.000Z',
      },
    ]
    const treasury = {
      gold: 2,
      silver: 10,
      copper: 30,
      bloodCoins: 0,
      sealedContracts: 1,
      items: [],
      contracts: [],
    }

    const { container } = wrap(
      <PartyTreasuryPanel
        sessionId="sess-tr-1"
        treasury={treasury}
        seats={seats}
        mode="admin"
        live
      />,
    )

    const inlineRows = container.querySelectorAll('.inline-form-row')
    expect(inlineRows.length).toBe(2)

    const transferRow = inlineRows[0] as HTMLElement
    expect(within(transferRow).getByLabelText('Direção da transferência')).toBeInTheDocument()
    expect(within(transferRow).getByLabelText('Moeda da transferência')).toBeInTheDocument()
    expect(within(transferRow).getByLabelText('Quantidade inteira de moedas')).toBeInTheDocument()
    expect(within(transferRow).getByRole('button', { name: 'Transferir moedas' })).toBeInTheDocument()

    const contractRow = inlineRows[1] as HTMLElement
    expect(within(contractRow).getByLabelText('Personagem que recebe contratos selados')).toBeInTheDocument()
    expect(within(contractRow).getByRole('button', { name: 'Conceder selados' })).toBeInTheDocument()
  })

  it('PlayerSessionWorkbench aplica .mesa-paineis-independentes, .inline-form-row, banner SSE reconnecting e bloqueia sala virtual em sessão presencial (inclusive staff)', async () => {
    realtimeState.status = 'reconnecting'
    realtimeState.reconnectCount = 1

    vi.spyOn(api, 'getCompendium').mockResolvedValue(MOCK_COMPENDIUM)
    vi.spyOn(api, 'getMeProfile').mockResolvedValue(makeProfile())
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([
      {
        id: 'sess-online-rev',
        title: 'Mesa Online Valdombra',
        chronicleName: 'Valdombra 1242',
        scheduledAt: '2026-12-01T18:00:00.000Z',
        status: 'open',
        modalidade: 'online',
        listing: 'public',
        narratorEmail: 'mestre@beladona.test',
        narratorName: 'Narrador',
        accessCode: 'LIVE99',
        activeDurationMs: 0,
        presence: [{ email: 'elvaris.privado@beladona.test', displayName: 'Elvaris Jogador', confirmedAt: '2026-12-01T17:00:00.000Z', isMe: true }],
        seats: [
          {
            email: 'elvaris.privado@beladona.test',
            displayName: 'Elvaris Jogador',
            characterId: CHAR_PRIMARY.id,
            characterName: CHAR_PRIMARY.name,
            joinedAt: '2026-12-01T18:00:00.000Z',
          },
        ],
        mySeat: {
          email: 'elvaris.privado@beladona.test',
          displayName: 'Elvaris Jogador',
          characterId: CHAR_PRIMARY.id,
          characterName: CHAR_PRIMARY.name,
          joinedAt: '2026-12-01T18:00:00.000Z',
        },
        createdAt: '2026-12-01T17:00:00.000Z',
      },
      {
        id: 'sess-presencial-rev',
        title: 'O Sino da Abadia',
        chronicleName: 'Valdombra 1242',
        scheduledAt: '2026-12-01T18:00:00.000Z',
        status: 'scheduled',
        modalidade: 'presencial',
        listing: 'private',
        narratorEmail: 'mestre@beladona.test',
        narratorName: 'Narrador',
        accessCode: '',
        activeDurationMs: 0,
        presence: [],
        seats: [],
        createdAt: '2026-12-01T17:00:00.000Z',
      },
    ] as never)
    vi.spyOn(api, 'getSessionLiveState').mockResolvedValue({
      threats: [],
      liveBrief: {
        id: 'hb-1',
        title: 'Mesa Online Valdombra',
        status: 'pending_close',
        narrativeSummary: 'Névoa na ponte.',
        theaterPublishedText: 'Névoa na ponte.',
        round: 1,
        activeTurnIndex: 0,
        initiativeOrder: [CHAR_PRIMARY.name],
        restMode: false,
        sceneNpcs: [],
        missions: [],
        npcMissions: [],
        partyTreasury: { gold: 0, silver: 0, copper: 0, bloodCoins: 0, sealedContracts: 0, items: [], contracts: [] },
        chronicleAmbience: { environment: 'Abadia', climate: 'Névoa', moon: 'Cheia', atmosphere: 'Sombrio' },
      },
      myBag: { rewards: [] },
      actions: [],
      rolls: [],
      myEffects: [],
    } as never)
    vi.spyOn(api, 'playerD5Rights').mockResolvedValue({ rights: [] })
    vi.spyOn(api, 'getCharacterGrimoire').mockResolvedValue({ accessible: true, entries: [] } as never)

    const { container } = wrap(<PlayerSessionWorkbench sessionId="sess-online-rev" />)

    expect(await screen.findByText('Névoa na ponte.')).toBeInTheDocument()
    expect(container.querySelectorAll('.mesa-paineis-independentes').length).toBeGreaterThanOrEqual(2)
    expect(container.querySelectorAll('.inline-form-row').length).toBeGreaterThanOrEqual(2)

    const reconnectBanner = screen.getByRole('status')
    expect(reconnectBanner.textContent).toMatch(/Reconectando sincronização em tempo real da mesa/i)

    cleanup()

    // Mesmo para staff (admin), sessão presencial bloqueia sala virtual com aviso explícito
    useAuthStore.setState({
      session: {
        accessToken: 'tok-adm',
        userId: 'adm-1',
        email: 'admin@beladona.test',
        displayName: 'Admin',
        role: 'admin',
      },
    })
    wrap(<PlayerSessionWorkbench sessionId="sess-presencial-rev" />)

    expect(await screen.findByRole('heading', { name: /Sessão presencial — sem mesa virtual/i })).toBeInTheDocument()
    expect(screen.getByText(/não abrem mesa virtual ao vivo/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Gerenciar em Sessões ADM/i })).toHaveAttribute('href', '/admin/sessions')
    expect(screen.queryByRole('heading', { name: 'Sessão ao vivo' })).toBeNull()
  })

  it('AdminMesaWorkbench aplica .mesa-paineis-independentes, diferencia Pausar mesa vs Aplicar Descanso e exibe banner SSE reconnecting', async () => {
    realtimeState.status = 'reconnecting'
    realtimeState.reconnectCount = 2
    useAuthStore.setState({
      session: {
        accessToken: 'tok-gm',
        userId: 'gm-1',
        email: 'mestre@beladona.test',
        displayName: 'Narrador',
        role: 'narrator',
      },
    })

    vi.spyOn(api, 'adminGetMesaHandout').mockResolvedValue({
      id: 'h-adm-rev',
      title: 'Mesa do Conclave',
      status: 'pending_close',
      narrativeSummary: '',
      narratorWhisper: '',
      scheduledSessionId: 'sess-adm-rev',
      npcIds: [],
      monstersSlain: [],
      participants: [{ displayName: 'Elvaris Jogador', characterName: CHAR_PRIMARY.name, rewards: [] }],
      missions: [],
      npcMissions: [],
      sceneThreats: [],
      sceneNpcs: [],
      chronicleAmbience: { environment: 'Claustro', climate: 'Chuva', moon: 'Nova', atmosphere: 'Tenso' },
      restMode: false,
      round: 1,
      activeTurnIndex: 0,
      initiativeOrder: [],
      publishedToPlayers: false,
      createdAt: '2026-12-20T18:00:00.000Z',
    })
    vi.spyOn(api, 'adminGetSessionActions').mockResolvedValue([])
    vi.spyOn(api, 'adminListSeatedConditions').mockResolvedValue([])
    vi.spyOn(api, 'adminListUndoStack').mockResolvedValue([])
    vi.spyOn(api, 'adminListEntities').mockResolvedValue([])
    vi.spyOn(api, 'adminListAuctions').mockResolvedValue([])

    const { container } = wrap(
      <AdminMesaWorkbench
        session={{
          id: 'sess-adm-rev',
          title: 'Mesa do Conclave',
          chronicleName: 'Valdombra 1242',
          scheduledAt: '2026-12-20T18:00:00.000Z',
          status: 'open',
          modalidade: 'online',
          narratorEmail: 'mestre@beladona.test',
          accessCode: 'CONC12',
          activeDurationMs: 0,
          presence: [],
          seats: [],
          createdAt: '2026-12-20T18:00:00.000Z',
        }}
        actNumber={1}
      />,
    )

    expect(await screen.findByRole('button', { name: /Pausar mesa \(Modo descanso\)/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Aplicar Descanso \(Recuperação\)/i })).toBeInTheDocument()
    expect(container.querySelectorAll('.mesa-paineis-independentes').length).toBeGreaterThanOrEqual(3)
    expect(screen.getByRole('status').textContent).toMatch(/Reconectando sincronização em tempo real com os jogadores/i)
  })

  it('GrimoireRitualsPanel pagina 6 ritos por página em modo compacto com contador e alternador Ver todos', async () => {
    const eightRituals = Array.from({ length: 8 }, (_, idx) => ({
      id: `spell-${idx + 1}`,
      kind: 'grimoire',
      itemKey: `spell_${idx + 1}`,
      name: `Encanto Elemental #${idx + 1}`,
      groupName: 'Elemental',
      description: `Descrição do rito #${idx + 1}.`,
      magicType: 'Elemental',
      metadata: { rarity: 'comum', magicType: 'Elemental' },
    }))
    vi.spyOn(api, 'getCharacterGrimoire').mockResolvedValue({
      accessible: true,
      entries: eightRituals,
    } as never)

    wrap(<GrimoireRitualsPanel character={CHAR_PRIMARY} sessionId="sess-1" compact />)

    expect(await screen.findByText('Mostrando 1–6 de 8 rito(s) no filtro')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Lista de ritos do grimório' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }))
    expect(screen.getByText('Mostrando 7–8 de 8 rito(s) no filtro')).toBeInTheDocument()
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Ver todos (8)' }))
    expect(screen.getByText('Mostrando 1–8 de 8 rito(s) no filtro')).toBeInTheDocument()
    expect(within(list).getAllByRole('listitem')).toHaveLength(8)
    expect(screen.getByRole('button', { name: 'Voltar para páginas (6)' })).toBeInTheDocument()
  })

  it('DownloadsPage isola falhas por pasta com retry independente e usa Promise.allSettled em Renovar links', async () => {
    let rulesFail = true
    let handoutsFail = false
    const calls: string[] = []

    vi.spyOn(api, 'getDownloadsContent').mockImplementation(async (category) => {
      calls.push(category)
      if (category === 'rules') {
        if (rulesFail) throw new Error('Falha temporária no Compêndio')
        return {
          handouts: [],
          files: [
            {
              id: 'book-malk',
              kind: 'download',
              name: 'Livro do Clã Malkavian',
              description: 'Tomo oficial',
              visibility: 'published',
              downloadCategory: 'rules',
              clan: 'Malkavian',
              fileName: 'malkavian.pdf',
              fileUrl: 'https://cdn.example.org/malkavian.pdf',
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
        }
      }
      if (category === 'sheets') {
        return {
          handouts: [],
          files: [
            {
              id: 'sheet-vamp',
              kind: 'download',
              name: 'Ficha Vampiro Isolada',
              description: 'PDF A4',
              visibility: 'published',
              downloadCategory: 'sheets',
              sheetType: 'Vampiro',
              fileName: 'vampiro.pdf',
              fileUrl: 'https://cdn.example.org/vampiro.pdf',
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
        }
      }
      if (handoutsFail) throw new Error('Falha temporária em Acontecimentos')
      return {
        files: [],
        handouts: [
          {
            id: 'h-abadia',
            title: 'Ato I — O Sino da Abadia',
            chronicleName: 'Ato I — O Sino da Abadia',
            status: 'closed',
            narrativeSummary: 'O sino tocou à meia-noite.',
            narratorWhisper: '',
            npcIds: [],
            monstersSlain: [],
            participants: [],
            missions: [],
            publishedToPlayers: true,
            createdAt: '2026-12-20T00:00:00.000Z',
            closedAt: '2026-12-20T22:00:00.000Z',
          },
        ],
      }
    })

    wrap(<DownloadsPage />)

    // As duas pastas saudáveis carregam mesmo com erro em Compêndio
    expect(await screen.findByText('Ficha Vampiro Isolada')).toBeInTheDocument()
    expect(await screen.findByText('Ato I — O Sino da Abadia')).toBeInTheDocument()
    expect(await screen.findByText('Não foi possível carregar os arquivos do Compêndio.')).toBeInTheDocument()

    // Retry isolado refaz APENAS a pasta 'rules'
    rulesFail = false
    calls.length = 0
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Livro do Clã Malkavian')).toBeInTheDocument()
    expect(calls).toEqual(['rules'])

    // Renovar links usa Promise.allSettled e reporta falha parcial sem travar as demais pastas
    handoutsFail = true
    fireEvent.click(screen.getByRole('button', { name: /Renovar links/i }))
    expect(
      await screen.findByText(/Falha ao atualizar: Acontecimentos Passados\. As demais pastas foram renovadas\./i),
    ).toBeInTheDocument()
  })

  it('AuthPortalPage sincroniza a URL real entre /auth/login e /auth/register preservando query string ao alternar abas', async () => {
    wrap(
      <>
        <LocationProbe />
        <Routes>
          <Route path="/auth/login" element={<AuthPortalPage mode="login" />} />
          <Route path="/auth/register" element={<AuthPortalPage mode="register" />} />
        </Routes>
      </>,
      ['/auth/login?next=%2Fuser%2Farchive'],
    )

    expect(screen.getByTestId('location-probe')).toHaveTextContent('/auth/login?next=%2Fuser%2Farchive')
    expect(screen.getByRole('heading', { name: 'Boas-vindas à sua crônica' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Criar conta/i }))
    expect(await screen.findByRole('heading', { name: 'Criar conta' })).toBeInTheDocument()
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/auth/register?next=%2Fuser%2Farchive')

    fireEvent.click(screen.getByRole('button', { name: /^.*Entrar$/i }))
    expect(await screen.findByRole('heading', { name: 'Boas-vindas à sua crônica' })).toBeInTheDocument()
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/auth/login?next=%2Fuser%2Farchive')
  })

  it('ProfilePage (?preview=visitor) oculta e-mail e dados privados e simula visibilidade Corte vs Visitante externo', async () => {
    vi.spyOn(api, 'getMeProfile').mockResolvedValue(makeProfile())

    wrap(
      <Routes>
        <Route path="/user/profile" element={<ProfilePage />} />
      </Routes>,
      ['/user/profile?preview=visitor'],
    )

    expect(await screen.findByText('Prévia como visitante')).toBeInTheDocument()
    // Visibilidade "Corte": visitante externo vê bloqueio e nenhum dado privado/e-mail
    expect(screen.getByRole('heading', { name: 'Perfil reservado' })).toBeInTheDocument()
    expect(screen.queryByText(/elvaris\.privado@beladona\.test/i)).toBeNull()
    expect(screen.queryByText(/Dados pessoais e feudais/i)).toBeNull()

    // Alternando para "Membro da corte / amigo", exibe projeção pública mas CONTINUA ocultando e-mail
    fireEvent.click(screen.getByRole('button', { name: 'Membro da corte / amigo' }))
    expect(await screen.findByRole('heading', { name: 'Elvaris Jogador' })).toBeInTheDocument()
    expect(screen.getByText('Guardião do sino da abadia.')).toBeInTheDocument()
    expect(screen.getByText("Elvaris Val'Mour")).toBeInTheDocument()
    expect(screen.queryByText(/elvaris\.privado@beladona\.test/i)).toBeNull()
  })

  it('CodexHelpPage exibe limites dinâmicos sincronizados com o compêndio (Nível 20, Subclasse II nível 10 e 6 pontos de atributo)', async () => {
    vi.spyOn(api, 'getCompendium').mockResolvedValue(MOCK_COMPENDIUM)

    wrap(<CodexHelpPage />)

    expect(await screen.findByText('Nível 0 ao 20')).toBeInTheDocument()
    expect(screen.getByText(/Subclasse I no nível 5 · Subclasse II no 10/i)).toBeInTheDocument()
    expect(screen.getByText('6 pontos livres')).toBeInTheDocument()
    expect(screen.getAllByText(/nível 0 ao 20/i).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Subclasse II no nível 10/i)).toBeInTheDocument()
    expect(screen.getByText(/6 pontos livres entre os 9 atributos/i)).toBeInTheDocument()
  })

  it('AdminProfilePage (R22) bloqueia restauração de ponto legado incompleto e detalha incluídos/excluídos no ConfirmDialog', async () => {
    useAuthStore.setState({
      session: {
        accessToken: 'tok-adm',
        userId: 'adm-1',
        email: 'admin@beladona.test',
        displayName: 'Admin',
        role: 'admin',
      },
    })
    vi.spyOn(api, 'getMeProfile').mockResolvedValue(makeProfile({ role: 'admin', email: 'admin@beladona.test', characters: [] }))
    vi.spyOn(api, 'adminMesaActivityStats').mockResolvedValue({
      month: { hoursActive: 2, actsClosed: 1 },
      totalSessions: 1,
    } as never)
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([])
    vi.spyOn(api, 'adminListCharacterReviews').mockResolvedValue([])
    vi.spyOn(api, 'adminListNotices').mockResolvedValue([])
    vi.spyOn(api, 'adminListAchievements').mockResolvedValue([])
    vi.spyOn(api, 'adminListRestorePoints').mockResolvedValue([
      {
        id: 'rp-ok',
        name: 'Ponto Completo R22',
        createdAt: '2026-12-22T20:00:00.000Z',
        operatorEmail: 'admin@beladona.test',
        economicCoherent: true,
        counts: { profiles: 2, characters: 3, sessions: 1, wallets: 2, workshopOrders: 1 },
        coverage: {
          included: ['Perfis, fichas, estoque da loja e pedidos da oficina'],
          excluded: ['Arquivos binários no Storage e identidades do Supabase Auth'],
        },
      },
      {
        id: 'rp-legacy',
        name: 'Ponto Legado R22',
        createdAt: '2026-01-10T10:00:00.000Z',
        operatorEmail: 'admin@beladona.test',
        economicCoherent: false,
        counts: { profiles: 1, characters: 1, sessions: 0, wallets: 1 },
      },
    ])

    wrap(<AdminProfilePage />)

    const legacyRow = (await screen.findByText('Ponto Legado R22')).closest('tr')!
    expect(within(legacyRow).getByText('Legado incompleto')).toBeInTheDocument()
    expect(within(legacyRow).getByRole('button', { name: 'Restaurar' })).toBeDisabled()

    const completeRow = screen.getByText('Ponto Completo R22').closest('tr')!
    const restoreBtn = within(completeRow).getByRole('button', { name: 'Restaurar' })
    expect(restoreBtn).not.toBeDisabled()
    fireEvent.click(restoreBtn)

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/estoque da loja e pedidos da oficina/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/Arquivos binários no Storage e identidades do Supabase Auth/i)).toBeInTheDocument()
  })
})
