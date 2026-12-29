import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { api, type CompendiumPayload } from '../../frontend/src/services/api'
import { OFFICIAL_CLASS_PROFILES } from '../../frontend/src/lib/rpgRulesEngine'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

const COMPENDIUM_MOCK: CompendiumPayload = {
  attributes: [
    { id: 'a1', kind: 'attribute', itemKey: 'forca', name: 'Força', groupName: 'Físico', description: '', className: '', faithPath: '', sortOrder: 0 },
    { id: 'a2', kind: 'attribute', itemKey: 'destreza', name: 'Destreza', groupName: 'Físico', description: '', className: '', faithPath: '', sortOrder: 1 },
    { id: 'a3', kind: 'attribute', itemKey: 'vigor', name: 'Vigor', groupName: 'Físico', description: '', className: '', faithPath: '', sortOrder: 2 },
    { id: 'a4', kind: 'attribute', itemKey: 'percepcao', name: 'Percepção', groupName: 'Mental', description: '', className: '', faithPath: '', sortOrder: 3 },
    { id: 'a5', kind: 'attribute', itemKey: 'inteligencia', name: 'Inteligência', groupName: 'Mental', description: '', className: '', faithPath: '', sortOrder: 4 },
    { id: 'a6', kind: 'attribute', itemKey: 'raciocinio', name: 'Raciocínio', groupName: 'Mental', description: '', className: '', faithPath: '', sortOrder: 5 },
  ],
  aptitudes: [
    { id: 'ap1', kind: 'aptitude', itemKey: 'prontidao', name: 'Prontidão', groupName: 'Talentos', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 0 },
    { id: 'ap2', kind: 'aptitude', itemKey: 'oficios', name: 'Ofícios', groupName: 'Perícias', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 1 },
    { id: 'ap3', kind: 'aptitude', itemKey: 'medicina', name: 'Medicina', groupName: 'Conhecimentos', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 2 },
  ],
  abilities: [],
  crafts: [
    { id: 'c1', kind: 'craft', itemKey: 'ferreiro', name: 'Ferreiro', groupName: 'Metalurgia e Armamento', parentKey: 'oficios', description: '', className: '', faithPath: '', sortOrder: 0 },
    { id: 'c2', kind: 'craft', itemKey: 'herbalista', name: 'Herbalista', groupName: 'Saúde e Herbalismo', parentKey: 'medicina', description: '', className: '', faithPath: '', sortOrder: 1 },
  ],
  resources: [],
  conditions: [],
  screens: [],
  classProfiles: [...OFFICIAL_CLASS_PROFILES],
  rules: {
    maxLevel: 10,
    subclassLevel: 5,
    secondarySubclassLevel: 7,
    startingXp: 0,
    allowLevelZero: true,
    initiativeRule: 'by_class',
  },
}

const SAMPLE_CHAR: ProfileCharacterSummary = {
  id: 'ch-stage4',
  name: 'Elena de Valdombra',
  species: 'Mortais',
  characterClass: 'Duelista',
  level: 2,
  isPrimary: true,
  hp: { current: 12, max: 12 },
  mana: { current: 7, max: 7 },
  xp: { current: 10, toNext: 150 },
  vitals: {
    hpDie: '1d10',
    hpRoll: 9,
    manaDie: '1d6',
    manaRoll: 5,
    caDie: '1d8',
    caBaseRoll: 7,
    caValue: 10,
    locked: true,
  },
  balanceStats: { forca: 2, destreza: 4, vigor: 3, inteligencia: 2, raciocinio: 2, oficios: 1, medicina: 1, prontidao: 1 },
  identity: {
    chronicleName: 'Beladona',
    craftKey: 'ferreiro',
    craftName: 'Ferreiro',
    craftFamilies: ['Metalurgia e Armamento', 'Saúde e Herbalismo'],
    craftSpecializations: [
      { oficioOrigemId: 'Metalurgia e Armamento', craftKey: 'ferreiro', craftName: 'Ferreiro', competenceKey: 'oficios', role: 'primary' },
      { oficioOrigemId: 'Saúde e Herbalismo', craftKey: 'herbalista', craftName: 'Herbalista', competenceKey: 'medicina', role: 'secondary' },
    ],
    craftDiscountGrants: [
      {
        id: 'grant-ui-herbs',
        family: 'Saúde e Herbalismo',
        npcName: 'Boticária Helga',
        missionTitle: 'Colheita Noturna',
        basePercent: 9,
        npcAffinity: 3,
        missionsCompleted: 3,
        grantedAt: '2026-12-20T20:00:00.000Z',
      },
    ],
    specialties: { medicina: ['Cirurgia de Campo'] },
    editCounts: {},
  },
  inventory: [
    {
      id: 'inv-armor',
      name: 'Cota de Malha Rara',
      category: 'armor',
      slot: 'torso',
      rarity: 'raro',
      weightKg: 6,
      equipped: true,
      status: 'ok',
    },
    {
      id: 'inv-sword',
      name: 'Espada Longa de Ferro',
      category: 'weapon',
      slot: 'hands',
      rarity: 'comum',
      weightKg: 2,
      equipped: false,
      status: 'ok',
    },
  ],
}

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Valdombra 1242 — Etapa 4 Frontend (T07 a T12)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getCompendium').mockResolvedValue(COMPENDIUM_MOCK)
    useAuthStore.setState({
      session: {
        email: 'jog@ci.local',
        displayName: 'Jogadora',
        role: 'player',
        accessToken: 'tok',
      } as never,
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('T07/T08: exibe tooltips dos dados da classe, Ofícios e Especialidades, Renda de Ofício, selos +1/+2 e rolagem direta', async () => {
    const { CharacterResourceBars } = await import('../../frontend/src/components/characters/CharacterResourceBars')
    const { CharacterSheetPanel } = await import('../../frontend/src/components/characters/CharacterSheetPanel')

    wrap(
      <>
        <CharacterResourceBars character={SAMPLE_CHAR} />
        <CharacterSheetPanel character={SAMPLE_CHAR} allowLiveRolls />
      </>,
    )

    // Barras exibem dados da classe e tooltips; classe marcial não mágica oculta Mana
    expect(await screen.findByText(/HP · 1d10/i)).toBeInTheDocument()
    expect(screen.queryByRole('progressbar', { name: 'Mana' })).toBeNull()
    expect(screen.getByText(/CA · 1d8/i)).toBeInTheDocument()
    expect(screen.getAllByTitle(/CA Base: 3 · Itens defensivos equipados: \+3 · Total: 6/i).length).toBeGreaterThanOrEqual(1)

    // Identidade exibe Ofícios e Especialidades e Iniciativa por classe
    expect(screen.getByText('Ofícios e Especialidades')).toBeInTheDocument()
    expect(screen.getAllByText(/Ferreiro/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/Herbalista/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/1d20 \+ Destreza \+ 2 · \+6/i)).toBeInTheDocument()

    // Renda de Ofício exibida em Antecedentes
    expect(screen.getByText(/Renda de Ofício: 15 a 30 Bronze/i)).toBeInTheDocument()

    // Selos +1 Ofício e +2 Especialidade e rolagem direta
    expect(screen.getAllByText('+1 Ofício').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('+2 Especialidade')).toBeInTheDocument()

    const rollBtn = screen.getByRole('button', { name: 'Rolar Medicina' })
    fireEvent.click(rollBtn)
    expect(await screen.findByText(/Medicina:.*\+1 Ofício.*\+2 Especialidade/i)).toBeInTheDocument()
  })

  it('T09/T10: Inventário mostra CA calculada + bônus defensivo derivado e Loja aplica desconto visual de 15%', async () => {
    const { CharacterInventoryPanel } = await import('../../frontend/src/components/characters/CharacterInventoryPanel')
    const ShopPage = (await import('../../frontend/src/pages/user/ShopPage')).default

    wrap(
      <CharacterInventoryPanel
        character={SAMPLE_CHAR}
        onChangeInventory={vi.fn().mockResolvedValue(undefined)}
      />,
    )
    expect(screen.getByText(/CA 6 — base 3 · \+3/i)).toBeInTheDocument()
    expect(screen.getByText('+3 CA')).toBeInTheDocument()
    expect(screen.getAllByText('Reparo · Ofício')).toHaveLength(2)
    cleanup()

    vi.spyOn(api, 'getSavedFilters').mockResolvedValue({})
    vi.spyOn(api, 'saveFilters').mockResolvedValue({})
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u1',
      email: 'jog@ci.local',
      displayName: 'Jogadora',
      handle: '@jog',
      role: 'player',
      memberSince: '2026-11-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: { visibility: 'court', notifySessions: true, notifyChronicle: true },
      accountMetrics: { characters: 1, sessions: 0, chronicles: 0, totalXp: 10 },
      lineageStats: { charactersCreated: 1, sessionsParticipated: 0, hoursPlayed: 0, chronicleWins: 0, xpAccumulated: 10, favoriteClass: 'Duelista' },
      characters: [SAMPLE_CHAR],
    })
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 17 })
    vi.spyOn(api, 'getShopContent').mockResolvedValue([
      {
        id: 'herb-1',
        kind: 'consumable',
        shopCategory: 'consumables',
        name: 'Ervas Curativas',
        description: 'Insumos frescos de herbalismo.',
        visibility: 'published',
        rarity: 'comum',
        priceGold: 0,
        priceSilver: 0,
        priceCopper: 20,
        stockTotal: 5,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ])
    vi.spyOn(api, 'getShopStock').mockResolvedValue({
      remaining: 5,
      ownedByYou: 0,
      requiredLevel: 1,
      openSeatCount: 1,
      openSessionId: 'sess-1',
      openSessionTitle: 'Feira',
      seatedCharacterId: SAMPLE_CHAR.id,
      seatedCharacterName: SAMPLE_CHAR.name,
      seatedCharacterLevel: 2,
      restMode: false,
      discountPercent: 15,
      discountCraftName: 'Herbalista',
      discountFamily: 'Saúde e Herbalismo',
      discountedPriceGold: 0,
      discountedPriceSilver: 0,
      discountedPriceCopper: 17,
    })

    wrap(<ShopPage />)
    expect(await screen.findByText(/−15% Ofício/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Ver detalhes/i }))
    expect((await screen.findAllByText(/17 bronze/i)).length).toBeGreaterThanOrEqual(1)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Confirmar compra/i })).not.toBeDisabled()
    })
  })

  it('T11: Mesa do Jogador oferece botão Rolar Iniciativa (por classe) e selo +1 Ofício no rolador', async () => {
    const { PlayerSessionWorkbench } = await import('../../frontend/src/components/session/PlayerSessionWorkbench')
    const combatInitSpy = vi.spyOn(api, 'rollPlayerCombatInitiative').mockResolvedValue({
      entry: {
        id: SAMPLE_CHAR.id,
        side: 'player',
        kind: 'pc',
        label: SAMPLE_CHAR.name,
        subtitle: 'Jogadora',
        roll: 15,
        attributeKey: 'destreza',
        attributeLabel: 'Destreza',
        attributeValue: 4,
        classBonus: 2,
        conditionMod: 0,
        modifier: 6,
        total: 21,
        formula: '1d20 + Destreza + 2',
        raciocinio: 2,
        destreza: 4,
      },
      display: {
        badge: 'Iniciativa 21',
        preview: '1d20 + 4 (Destreza) + 2 (classe)',
        breakdown: '15 + 4 + 2 = 21',
      },
      initiativeRound: {
        roundId: 'rnd-1',
        ruleMode: 'by_class',
        turnOrderMode: 'alternate_1_1',
        entries: [],
        orderedIds: [SAMPLE_CHAR.id],
        updatedAt: '2026-12-20T21:00:00.000Z',
      },
      initiativeOrder: [SAMPLE_CHAR.name],
    })
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([
      {
        id: 'sess-live',
        title: 'Sessão 01',
        chronicleName: 'Valdombra',
        scheduledAt: '2026-12-01T18:00:00.000Z',
        status: 'open',
        activeDurationMs: 0,
        hasConfirmedPresence: true,
        presence: [
          {
            email: 'jog@ci.local',
            displayName: 'Jogadora',
            confirmedAt: '2026-12-01T17:00:00.000Z',
          },
        ],
        seats: [
          {
            email: 'jog@ci.local',
            displayName: 'Jogadora',
            characterId: SAMPLE_CHAR.id,
            characterName: SAMPLE_CHAR.name,
            joinedAt: '2026-12-01T18:00:00.000Z',
          },
        ],
        mySeat: {
          email: 'jog@ci.local',
          displayName: 'Jogadora',
          characterId: SAMPLE_CHAR.id,
          characterName: SAMPLE_CHAR.name,
          joinedAt: '2026-12-01T18:00:00.000Z',
        },
        createdAt: '2026-12-01T18:00:00.000Z',
      } as never,
    ])
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u1',
      email: 'jog@ci.local',
      displayName: 'Jogadora',
      handle: '@jog',
      role: 'player',
      memberSince: '2026-11-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: { visibility: 'court', notifySessions: true, notifyChronicle: true },
      accountMetrics: { characters: 1, sessions: 1, chronicles: 1, totalXp: 10 },
      lineageStats: { charactersCreated: 1, sessionsParticipated: 1, hoursPlayed: 1, chronicleWins: 0, xpAccumulated: 10, favoriteClass: 'Duelista' },
      characters: [SAMPLE_CHAR],
    })
    vi.spyOn(api, 'getSessionLiveState').mockResolvedValue({
      threats: [],
      liveBrief: {
        id: 'h-1',
        title: 'Valdombra',
        status: 'pending_close',
        narrativeSummary: 'Névoa densa.',
        restMode: false,
        round: 1,
        activeTurnIndex: 0,
        initiativeOrder: [],
        missions: [],
        sceneNpcs: [],
        chronicleAmbience: { environment: 'Interior urbano', climate: 'Névoa', moon: 'Minguante', atmosphere: 'Tenso' },
      },
      myBag: { rewards: [], inventoryCount: 2 },
      actions: [],
      rolls: [],
      myEffects: [],
    } as never)
    vi.spyOn(api, 'getFerreiro').mockResolvedValue({ level: 2, commerce: [], auctions: [] })
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 0 })

    wrap(<PlayerSessionWorkbench sessionId="sess-live" />)

    const initBtn = await screen.findByRole('button', { name: /Rolar minha iniciativa/i })
    expect(screen.getByText(/1d20 \+ 4 \(Destreza\) \+ 2 \(classe\)/i)).toBeInTheDocument()
    fireEvent.click(initBtn)

    await waitFor(() => expect(combatInitSpy).toHaveBeenCalledWith('sess-live', { characterId: SAMPLE_CHAR.id }))

    // Botão rápido de ofício com rótulo Testar Ofício e selo +1 Ofício
    expect(screen.getByRole('button', { name: /Testar Ofício · Ferreiro/i })).toBeInTheDocument()
  })

  it('T12: Mesa do Narrador oferece Rolar adversários e Creditar Renda de Ofício no modo descanso', async () => {
    const { AdminMesaWorkbench } = await import('../../frontend/src/components/admin/AdminMesaWorkbench')
    useAuthStore.setState({
      session: {
        email: 'mestre@ci.local',
        displayName: 'Mestre',
        role: 'narrator',
        accessToken: 'tok-m',
      } as never,
    })

    const mockHandout = {
      id: 'h-admin',
      title: 'Sessão 01',
      status: 'pending_close' as const,
      narrativeSummary: 'Intervalo na taverna.',
      narratorWhisper: '',
      scheduledSessionId: 'sess-adm',
      npcIds: [],
      monstersSlain: [],
      participants: [{ displayName: 'Jogadora', characterName: SAMPLE_CHAR.name, rewards: [] }],
      missions: [],
      sceneThreats: [],
      sceneNpcs: [],
      chronicleAmbience: { environment: 'Interior urbano', climate: 'Névoa', moon: 'Minguante', atmosphere: 'Calmo' },
      restMode: true,
      round: 1,
      activeTurnIndex: 0,
      initiativeOrder: [],
      publishedToPlayers: false,
      createdAt: '2026-12-01T18:00:00.000Z',
    }
    vi.spyOn(api, 'adminGetMesaHandout').mockResolvedValue(mockHandout)
    vi.spyOn(api, 'adminGetSessionActions').mockResolvedValue([])
    vi.spyOn(api, 'adminListSeatedConditions').mockResolvedValue([])
    vi.spyOn(api, 'adminListEntities').mockResolvedValue([])
    vi.spyOn(api, 'adminListAuctions').mockResolvedValue([])

    const rollInitSpy = vi.spyOn(api, 'adminRollEnemiesInitiative').mockResolvedValue({
      mode: 'by_class',
      turnOrderMode: 'alternate_1_1',
      entries: [
        {
          id: SAMPLE_CHAR.id,
          side: 'player',
          kind: 'pc',
          label: SAMPLE_CHAR.name,
          subtitle: 'Jogadora',
          roll: 14,
          attributeKey: 'destreza',
          attributeLabel: 'Destreza',
          attributeValue: 4,
          classBonus: 2,
          conditionMod: 0,
          modifier: 6,
          total: 20,
          formula: '1d20 + Destreza + 2',
          raciocinio: 2,
          destreza: 4,
        },
      ],
      initiativeRound: {
        roundId: 'rnd-adm',
        ruleMode: 'by_class',
        turnOrderMode: 'alternate_1_1',
        entries: [],
        orderedIds: [SAMPLE_CHAR.id],
        updatedAt: '2026-12-01T18:00:00.000Z',
      },
      initiativeOrder: [SAMPLE_CHAR.name],
      handout: { ...mockHandout, initiativeOrder: [SAMPLE_CHAR.name] },
    })
    const grantIncomeSpy = vi.spyOn(api, 'adminGrantCraftIncome').mockResolvedValue({
      credited: [
        {
          characterId: SAMPLE_CHAR.id,
          characterName: SAMPLE_CHAR.name,
          displayName: 'Jogadora',
          family: 'Metalurgia e Armamento',
          amount: 22,
          coin: 'copper',
          label: 'Renda de Ofício (Metalurgia e Armamento): +22 bronze',
        },
      ],
      skipped: [],
    })

    wrap(
      <AdminMesaWorkbench
        session={{
          id: 'sess-adm',
          title: 'Sessão 01',
          chronicleName: 'Valdombra',
          scheduledAt: '2026-12-01T18:00:00.000Z',
          status: 'open',
          narratorEmail: 'mestre@ci.local',
          accessCode: 'ABC123',
          activeDurationMs: 0,
          presence: [],
          seats: [
            {
              email: 'jog@ci.local',
              displayName: 'Jogadora',
              characterId: SAMPLE_CHAR.id,
              characterName: SAMPLE_CHAR.name,
              joinedAt: '2026-12-01T18:00:00.000Z',
            },
          ],
          createdAt: '2026-12-01T18:00:00.000Z',
        }}
        actNumber={1}
      />,
    )

    const rollSceneBtn = await screen.findByRole('button', { name: /Rolar adversários/i })
    fireEvent.click(rollSceneBtn)
    await waitFor(() =>
      expect(rollInitSpy).toHaveBeenCalledWith('sess-adm', { mode: 'by_class', turnOrderMode: 'alternate_1_1' }),
    )

    const incomeButtons = screen.getAllByRole('button', { name: /Creditar Renda de Ofício/i })
    expect(incomeButtons).toHaveLength(1)
    fireEvent.click(incomeButtons[0]!)
    await waitFor(() => expect(grantIncomeSpy).toHaveBeenCalledWith('sess-adm', expect.objectContaining({ operationId: expect.any(String) })))
  })
})
