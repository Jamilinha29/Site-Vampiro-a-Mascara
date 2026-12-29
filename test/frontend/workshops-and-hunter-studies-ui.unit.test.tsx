// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { api } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import { useCharacterWizardStore } from '../../frontend/src/stores/characterWizardStore'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function wrap(ui: React.ReactElement, route = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const ARMEIRO_CHAR: ProfileCharacterSummary = {
  id: 'char-armeiro',
  name: 'Garrick Ferreiro',
  species: 'Mortal',
  characterClass: 'Guerreiro',
  level: 2,
  isPrimary: true,
  hp: { current: 12, max: 12 },
  balanceStats: { forca: 2, destreza: 2, vigor: 2 },
  identity: {
    patrons: [],
    craftKey: 'armeiro',
    craftName: 'Armeiro',
    craftFamilies: ['Metalurgia e Armamento'],
    craftSpecializations: [
      {
        oficioOrigemId: 'Metalurgia e Armamento',
        craftKey: 'armeiro',
        craftName: 'Armeiro',
        role: 'primary',
        specialtyLevel: 2,
        knowledgePoints: 5,
      },
    ],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
  inventory: [{ id: 'h-1', name: 'Martelo de Ferreiro', category: 'other', rarity: 'comum', weightKg: 1 }],
}

const FERREIRO_ALQ_CHAR: ProfileCharacterSummary = {
  ...ARMEIRO_CHAR,
  id: 'char-ferreiro',
  name: 'Helena da Forja',
  identity: {
    patrons: [],
    craftKey: 'ferreiro',
    craftName: 'Ferreiro',
    craftFamilies: ['Metalurgia e Armamento', 'Sobrenatural e Oculto'],
    craftSpecializations: [
      {
        oficioOrigemId: 'Metalurgia e Armamento',
        craftKey: 'ferreiro',
        craftName: 'Ferreiro',
        role: 'primary',
        specialtyLevel: 2,
        knowledgePoints: 4,
      },
      {
        oficioOrigemId: 'Sobrenatural e Oculto',
        craftKey: 'alquimista',
        craftName: 'Alquimista',
        role: 'secondary',
        specialtyLevel: 1,
        knowledgePoints: 1,
      },
    ],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
}

describe('Fase 4 UI — Ferreiro, Ofícios, Filtro de Ordens e Estudos', () => {
  beforeEach(() => {
    useAuthStore.setState({
      session: {
        accessToken: 'tok-p4',
        userId: 'u-p4',
        email: 'jog@ci.local',
        displayName: 'Jogadora',
        role: 'player',
      },
    })
    useCharacterWizardStore.getState().reset()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('FerreiroPanel mostra Comércio, Encomendar, Pedidos, Reparar, Leilão e exibe Acessar sua ferraria somente para ferreiro exato', async () => {
    const { FerreiroPanel } = await import('../../frontend/src/components/session/BlacksmithAndAuctionPanel')
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 2, silver: 10, copper: 0 })
    vi.spyOn(api, 'getFerreiro').mockResolvedValue({
      level: 2,
      canAccessOwnForge: false,
      blacksmithNpcs: [],
      recipes: [],
      orders: [],
      commerce: [],
      auctions: [],
    })

    // Armeiro NÃO vê Acessar sua ferraria
    wrap(<FerreiroPanel sessionId="s-1" character={ARMEIRO_CHAR} characterLevel={2} isLive />)
    expect(await screen.findByRole('button', { name: 'Encomendar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pedidos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reparar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leilão' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Acessar sua ferraria/i })).toBeNull()
    cleanup()

    // Ferreiro exato VÊ Acessar sua ferraria
    vi.spyOn(api, 'getFerreiro').mockResolvedValue({
      level: 2,
      canAccessOwnForge: true,
      blacksmithSpec: FERREIRO_ALQ_CHAR.identity!.craftSpecializations![0],
      blacksmithNpcs: [],
      recipes: [],
      orders: [],
      commerce: [],
      auctions: [],
    })
    wrap(<FerreiroPanel sessionId="s-1" character={FERREIRO_ALQ_CHAR} characterLevel={2} isLive />)
    expect(await screen.findByRole('button', { name: /Acessar sua ferraria/i })).toBeInTheDocument()
  })

  it('LineageStepPage filtra MortalOrderPicker por metadata.race excluindo ordens não humanas', async () => {
    const LineageStepPage = (await import('../../frontend/src/pages/characters/LineageStepPage')).default
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [],
      screens: [],
      rules: { version: 1, maxLevel: 10, subclassLevel: 5, startingXp: 0, shopBudgetCopper: 0, updatedAt: '' },
    })
    vi.spyOn(api, 'listReferenceCatalog').mockImplementation(async (kind) =>
      kind === 'mortal_order'
        ? [
            {
              id: 'ord-1',
              kind: 'mortal_order',
              itemKey: 'ordem_exorcistas',
              name: 'Ordem dos Exorcistas',
              description: 'Caça demônios.',
              className: '',
              faithPath: '',
              sortOrder: 0,
              metadata: { race: 'Humano', prey: 'Demônios' },
            },
            {
              id: 'ord-2',
              kind: 'mortal_order',
              itemKey: 'clube_lupino',
              name: 'Alcateia da Lua',
              description: 'Apenas lupinos.',
              className: '',
              faithPath: '',
              sortOrder: 1,
              metadata: { race: 'Lupino', prey: 'Vampiros' },
            },
          ]
        : [],
    )

    useCharacterWizardStore.getState().setSpecies('mortal')
    wrap(<LineageStepPage />, '/user/characters/new/lineage')

    expect(await screen.findByText('Ordem dos Exorcistas')).toBeInTheDocument()
    expect(screen.queryByText('Alcateia da Lua')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Ordem dos Exorcistas/i }))
    expect(useCharacterWizardStore.getState().hunterOrderKey).toBe('ordem_exorcistas')
    expect(useCharacterWizardStore.getState().hunterOrderName).toBe('Ordem dos Exorcistas')
  })

  it('HunterStudiesPanel exibe modo leitura na ficha e modo envio ao vivo na mesa, e PendingRewardsBanner lista pending_review sem criar ponto solto', async () => {
    const { HunterStudiesPanel } = await import('../../frontend/src/components/session/HunterStudiesPanel')
    const { PendingRewardsBanner } = await import('../../frontend/src/components/characters/PendingRewardsBanner')

    vi.spyOn(api, 'getCharacterStudies').mockResolvedValue({
      characterId: FERREIRO_ALQ_CHAR.id,
      characterName: FERREIRO_ALQ_CHAR.name,
      order: {
        orderKey: 'ordem_exorcistas',
        orderName: 'Ordem dos Exorcistas',
        preyApproved: true,
        sourcePreyText: 'Demônios',
      },
      allowedTargets: [{ targetKind: 'monster', targetId: 'm1', targetLabel: 'Íncubo' }],
      definitions: [
        {
          id: 'def-1',
          orderKey: 'ordem_exorcistas',
          targetKind: 'monster',
          targetId: 'm1',
          targetLabel: 'Íncubo',
          updatedAt: '2026-12-18T00:00:00.000Z',
          stages: [
            {
              milestoneId: 'marco_1',
              title: 'Rastros',
              acceptedSources: ['tomo', 'rastros'],
              requirementText: 'Analisar cinzas.',
              pointsAmount: 1,
              relatedAptitudeKey: 'investigacao',
              fallbackAttributeKey: 'raciocinio',
              revealFields: ['signs'],
            },
          ],
        },
      ],
      entries: [],
      studyGrants: [],
      canSubmitLive: true,
    })

    // Somente leitura na ficha
    wrap(<HunterStudiesPanel character={FERREIRO_ALQ_CHAR} readOnly />)
    expect(await screen.findByText(/Modo somente leitura na ficha/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Registrar evidência/i })).toBeNull()
    cleanup()

    // Ao vivo na mesa
    wrap(<HunterStudiesPanel character={FERREIRO_ALQ_CHAR} sessionId="sess-1" />)
    expect(await screen.findByRole('button', { name: /Registrar evidência/i })).toBeInTheDocument()
    cleanup()

    // PendingRewardsBanner mostra revisão pendente em Pendências sem botão de ponto solto
    wrap(
      <PendingRewardsBanner
        character={{
          ...FERREIRO_ALQ_CHAR,
          studyGrants: [
            {
              id: 'g1',
              grantKey: 'k1',
              studyId: 'def-1',
              milestoneId: 'marco_1',
              orderKey: 'ordem_exorcistas',
              targetLabel: 'Íncubo',
              targetKind: 'aptitude',
              targetKey: 'investigacao',
              beforeValue: 5,
              delta: 0,
              afterValue: 5,
              status: 'pending_review',
              reason: 'Teto máximo atingido',
              approvedBy: 'mestre@ci.local',
              approvedAt: '2026-12-18T00:00:00.000Z',
            },
          ],
        }}
        onOpenSkillsTab={vi.fn()}
      />,
    )
    expect(screen.getByText(/Estudo pendente de revisão do narrador/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /\+1 Aptidão/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /\+1 Atributo/i })).toBeNull()
  })

  it('PlayerSessionWorkbench coloca Ferreiro e Leilão lado a lado no topo e exibe atalhos de Ofícios apenas dos ofícios possuídos', async () => {
    const { PlayerSessionWorkbench } = await import('../../frontend/src/components/session/PlayerSessionWorkbench')
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [],
      screens: [],
      rules: { version: 1, maxLevel: 10, subclassLevel: 5, startingXp: 0, shopBudgetCopper: 0, updatedAt: '' },
    })
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([
      {
        id: 'sess-p4',
        title: 'Mesa Fase 4',
        chronicleName: 'Valdombra',
        scheduledAt: '2026-12-01T18:00:00.000Z',
        status: 'open',
        activeDurationMs: 0,
        hasConfirmedPresence: true,
        presence: [{ email: 'jog@ci.local', displayName: 'Jogadora', confirmedAt: '2026-12-01T17:00:00.000Z' }],
        seats: [
          {
            email: 'jog@ci.local',
            displayName: 'Jogadora',
            characterId: FERREIRO_ALQ_CHAR.id,
            characterName: FERREIRO_ALQ_CHAR.name,
            joinedAt: '2026-12-01T18:00:00.000Z',
          },
        ],
        mySeat: {
          email: 'jog@ci.local',
          displayName: 'Jogadora',
          characterId: FERREIRO_ALQ_CHAR.id,
          characterName: FERREIRO_ALQ_CHAR.name,
          joinedAt: '2026-12-01T18:00:00.000Z',
        },
        createdAt: '2026-12-01T18:00:00.000Z',
      } as never,
    ])
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u-p4',
      email: 'jog@ci.local',
      displayName: 'Jogadora',
      handle: '@jog',
      role: 'player',
      memberSince: '2026-11-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: { visibility: 'court', notifySessions: true, notifyChronicle: true },
      accountMetrics: { characters: 1, sessions: 1, chronicles: 1, totalXp: 0 },
      lineageStats: { charactersCreated: 1, sessionsParticipated: 1, hoursPlayed: 1, chronicleWins: 0, xpAccumulated: 0, favoriteClass: 'Guerreiro' },
      characters: [FERREIRO_ALQ_CHAR],
    })
    vi.spyOn(api, 'getSessionLiveState').mockResolvedValue({
      threats: [],
      liveBrief: {
        narrativeSummary: 'Forja acesa.',
        restMode: false,
        round: 1,
        activeTurnIndex: 0,
        initiativeOrder: [],
        missions: [],
        sceneNpcs: [],
        chronicleAmbience: { environment: 'Interior urbano', climate: 'Névoa', moon: 'Minguante', atmosphere: 'Tenso' },
      },
      myBag: { rewards: [] },
      actions: [],
      rolls: [],
      myEffects: [],
    } as never)
    vi.spyOn(api, 'playerD5Rights').mockResolvedValue({ rights: [] })
    vi.spyOn(api, 'getFerreiro').mockResolvedValue({
      level: 2,
      canAccessOwnForge: true,
      blacksmithNpcs: [],
      recipes: [],
      orders: [],
      commerce: [],
      auctions: [],
    })
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 0 })

    wrap(<PlayerSessionWorkbench sessionId="sess-p4" />)

    // Ferreiro e Leilão presentes no topo
    const ferreiroBtns = await screen.findAllByRole('button', { name: /^Ferreiro$/i })
    const leilaoBtns = screen.getAllByRole('button', { name: /^Leilão$/i })
    expect(ferreiroBtns.length).toBeGreaterThanOrEqual(1)
    expect(leilaoBtns.length).toBeGreaterThanOrEqual(1)

    // Atalhos de Ofícios mostram apenas os possuídos (Ferreiro + Alquimista) e ocultam outros (Herbário/Cozinha)
    expect((await screen.findAllByRole('button', { name: /Acessar sua ferraria/i })).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByRole('button', { name: /Acessar seu laboratório/i }).length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByRole('button', { name: /Acessar seu herbário/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Acessar sua cozinha/i })).toBeNull()
  })
})
