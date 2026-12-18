// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { api } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function wrap(ui: React.ReactNode, initialRoute = '/user') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const CHAR_PRIMARY_OFFLINE: ProfileCharacterSummary = {
  id: 'c-primary-off',
  name: 'Aldric Offline',
  species: 'Mortal',
  characterClass: 'Cavaleiro',
  level: 1,
  isPrimary: true,
  isActiveInTable: false,
  activeTable: null,
  hp: { current: 12, max: 12 },
  balanceStats: { forca: 3, destreza: 2, vigor: 1, humanidade: 10, consciencia: 3, autocontrole: 1, coragem: 2 },
  identity: {
    patrons: [],
    socialRank: 'Civil',
    craftFamilies: ['Metalurgia e Armamento'],
    craftSpecializations: [
      {
        oficioOrigemId: 'Metalurgia e Armamento',
        craftKey: 'ferreiro',
        craftName: 'Ferreiro',
        competenceKey: 'oficios',
        role: 'primary',
        specialtyLevel: 0,
        knowledgePoints: 0,
      },
    ],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
  inventory: [
    {
      id: 'sw-1',
      name: 'Espada Quebrada',
      category: 'weapon',
      rarity: 'comum',
      weightKg: 1.5,
      durability: { current: 2, max: 5 },
      status: 'ok',
    },
  ],
  createdSkills: [],
}

describe('Auditoria Integral — UI de Status Real na Mesa, Gavetas In-Session, Bancada com Material, Bloqueio e Sem Imagem', () => {
  beforeEach(() => {
    useAuthStore.setState({
      session: {
        accessToken: 'tok-ui',
        userId: 'u-ui',
        email: 'jogadora@ci.local',
        displayName: 'Jogadora UI',
        role: 'player',
      },
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('PlayerCharactersPage separa Principal de Ativo na mesa e Inscrito na mesa', async () => {
    const PlayerCharactersPage = (await import('../../frontend/src/pages/user/PlayerCharactersPage')).default
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u-ui',
      email: 'jogadora@ci.local',
      displayName: 'Jogadora UI',
      handle: '@jog_ui',
      role: 'player',
      memberSince: '2026-01-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: { visibility: 'court', notifySessions: true, notifyChronicle: true },
      accountMetrics: { characters: 3, sessions: 1, chronicles: 1, totalXp: 0 },
      lineageStats: { charactersCreated: 3, sessionsParticipated: 1, hoursPlayed: 1, chronicleWins: 0, xpAccumulated: 0, favoriteClass: 'Cavaleiro' },
      characters: [
        CHAR_PRIMARY_OFFLINE,
        {
          ...CHAR_PRIMARY_OFFLINE,
          id: 'c-sched',
          name: 'Lyra Inscrita',
          isPrimary: false,
          isActiveInTable: false,
          activeTable: { sessionId: 's-1', title: 'Catedral Sombria', status: 'scheduled' },
        },
        {
          ...CHAR_PRIMARY_OFFLINE,
          id: 'c-open',
          name: 'Dante na Mesa',
          isPrimary: false,
          isActiveInTable: true,
          activeTable: { sessionId: 's-2', title: 'Cerco da Aurora', status: 'open' },
        },
      ] as never,
    })

    wrap(<PlayerCharactersPage />, '/user/characters')
    expect(await screen.findByText('Aldric Offline')).toBeInTheDocument()
    expect(screen.queryByText(/^Ativo na mesa$/i)).toBeNull()
    expect(screen.getByText('Principal')).toBeInTheDocument()
    expect(screen.getByText(/Inscrito na mesa — Catedral Sombria/i)).toBeInTheDocument()
    expect(screen.getByText(/Ativo na mesa — Cerco da Aurora/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Definir como principal/i }).length).toBeGreaterThanOrEqual(1)
  })

  it('CharacterSheetPanel trava todos os pontos após criação e mantém Humanidade e Virtudes somente leitura', async () => {
    const { CharacterSheetPanel } = await import('../../frontend/src/components/characters/CharacterSheetPanel')
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [],
      classProfiles: [],
      rules: { maxLevel: 10, subclassLevel: 5, secondarySubclassLevel: 7, startingXp: 0, allowLevelZero: true, initiativeRule: 'by_class', enabledOptionalGroups: [] },
    } as never)

    wrap(<CharacterSheetPanel character={{ ...CHAR_PRIMARY_OFFLINE, approval: 'draft' }} />)
    expect(await screen.findByRole('heading', { name: 'Ofícios e Especialidades' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Força: 3 de 5' })).toBeDisabled()
    // Cavaleiro usa rótulo canônico Convicção/Instinto/Coragem (Seção 12)
    expect(screen.getByRole('button', { name: 'Convicção: 3 de 5' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Humanidade: 10 de 10' })).toBeDisabled()
    expect(screen.getAllByTitle(/Travado na ficha/i).length).toBeGreaterThanOrEqual(2)
  })

  it('CraftWorkbenchPanel oculta receitas de outro ofício, bloqueia sem material compatível na bolsa e explica CD', async () => {
    const { CraftWorkbenchPanel } = await import('../../frontend/src/components/characters/CraftWorkbenchPanel')
    wrap(<CraftWorkbenchPanel character={CHAR_PRIMARY_OFFLINE} onCharacterUpdated={vi.fn()} />)

    // Receita de Metalurgia aparece, enquanto Chá de Herbalismo fica oculto (não é da trilha)
    expect(await screen.findByText(/Pequeno Reparo em Item Comum/i)).toBeInTheDocument()
    expect(screen.queryByText(/Chá ou Cataplasma de Planta Comum/i)).toBeNull()
    expect(screen.getAllByTitle(/Classe de Dificuldade — valor mínimo necessário no teste/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/Material necessário ausente na bolsa/i).length).toBeGreaterThanOrEqual(1)
    const missingBtns = screen.getAllByRole('button', { name: 'Material necessário ausente na bolsa' })
    expect(missingBtns.length).toBeGreaterThanOrEqual(1)
    expect(missingBtns.every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
  })

  it('SessionInGameDrawers permite abrir Mercado e Glossário dentro da sessão sem sair da mesa', async () => {
    const { SessionInGameDrawers } = await import('../../frontend/src/components/session/SessionInGameDrawers')
    vi.spyOn(api, 'getShopContent').mockResolvedValue([
      {
        id: 'food-1',
        kind: 'consumable',
        shopCategory: 'food',
        name: 'Caldo Quente',
        description: 'Alimento de vigília.',
        visibility: 'published',
        rarity: 'comum',
        priceGold: 0,
        priceSilver: 0,
        priceCopper: 10,
        healHp: 3,
        stockTotal: 4,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ])
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 1, copper: 0, bronze: 0 })
    vi.spyOn(api, 'getShopStock').mockResolvedValue({ remaining: 4, ownedByYou: 0 })

    wrap(
      <SessionInGameDrawers
        openTab="shop"
        sessionId="sess-open-1"
        character={CHAR_PRIMARY_OFFLINE}
        playerName="Jogadora UI"
        onSelectTab={vi.fn()}
        onClose={vi.fn()}
        onCharacterUpdated={vi.fn()}
      />,
      '/user/sessions/sess-open-1/table',
    )

    expect(await screen.findByText('Caldo Quente')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Alimentação' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Materiais' })).toBeInTheDocument()
  })

  it('AdminGlossaryEditor exibe filtro Sem Imagem e botão Enviar Imagem nos itens sem foto', async () => {
    useAuthStore.setState({
      session: {
        accessToken: 'tok-adm',
        userId: 'u-adm',
        email: 'admin@ci.local',
        displayName: 'Narrador',
        role: 'admin',
      },
    })
    const { AdminGlossaryEditor } = await import('../../frontend/src/components/admin/AdminGlossaryEditor')
    vi.spyOn(api, 'adminListEntities').mockImplementation(async (kind?: string) =>
      kind === 'archive'
        ? [
            {
              id: 'ent-sem-foto',
              kind: 'archive',
              classification: 'grimoire',
              name: 'Tomo das Cinzas',
              description: 'Grimório antigo.',
              visibility: 'published',
              imageUrl: null,
              rarity: 'comum',
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ]
        : [],
    )
    vi.spyOn(api, 'listReferenceCatalog').mockResolvedValue([])

    wrap(<AdminGlossaryEditor />, '/admin/catalog')
    expect(await screen.findByText('Tomo das Cinzas')).toBeInTheDocument()
    const semImgBtn = screen.getByRole('button', { name: /Sem Imagem/i })
    fireEvent.click(semImgBtn)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Enviar Imagem' })).toBeInTheDocument()
    })
  })
})
