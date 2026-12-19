// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { api } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import { resolveResourceProfile } from '../../frontend/src/lib/characterSheetKind'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function wrap(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const VAMP_CHAR: ProfileCharacterSummary = {
  id: 'char-vamp-5b',
  name: 'Camilo Brujah',
  species: 'Vampiro',
  clan: 'Brujah',
  characterClass: 'Cavaleiro',
  level: 2,
  isPrimary: true,
  hp: { current: 14, max: 14 },
  blood: { current: 8, max: 10 },
  will: { current: 4, max: 5 },
  xp: { current: 20, toNext: 150, total: 70 },
  balanceStats: { forca: 3, destreza: 2, vigor: 3, raciocinio: 2, percepcao: 2, prontidao: 1, inteligencia: 2, oficios: 1 },
  identity: {
    house: null,
    nature: null,
    demeanor: null,
    concept: null,
    residence: null,
    craftName: 'Ferreiro',
    patrons: [],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
  inventory: [],
  createdSkills: [],
  effects: [],
  history: [],
  wallet: { gold: 3, silver: 2, bronze: 18, bloodCoins: 1, sealedContracts: 2, faeFavors: 0 },
}

describe('Fase 5B — Mesa ao Vivo, NPCs, Agenda, Iniciativa, Condições, Reservas e Mortos (Seções 13–15)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      rules: {
        version: 1,
        maxLevel: 10,
        subclassLevel: 5,
        secondarySubclassLevel: 8,
        startingXp: 0,
        shopBudgetCopper: 0,
        initiativeRule: 'by_class',
        combatTurnOrderMode: 'alternate_1_1',
        defaultTimeZone: 'America/Sao_Paulo',
        clanWeaponLinks: [],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      attributes: [{ id: 'a1', kind: 'attribute', itemKey: 'percepcao', name: 'Percepção', description: '', className: '', faithPath: '' }],
      aptitudes: [{ id: 'ap1', kind: 'aptitude', itemKey: 'prontidao', name: 'Prontidão', description: '', className: '', faithPath: '' }],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [
        { id: 'c1', kind: 'condition', itemKey: 'envenenado', name: 'Envenenado', description: 'Sofre dano de veneno.', groupName: 'Ferimentos', className: '', faithPath: '' },
        { id: 'c2', kind: 'condition', itemKey: 'caido', name: 'Caído', description: 'Prostrado no chão.', groupName: 'Posição', className: '', faithPath: '' },
        { id: 'c3', kind: 'condition', itemKey: 'item_quebrado', name: 'Item quebrado', description: 'Equipamento danificado.', groupName: 'Inventário', className: '', faithPath: '' },
        { id: 'c4', kind: 'condition', itemKey: 'hostil', name: 'Hostil', description: 'Atitude hostil.', groupName: 'Atitude', className: '', faithPath: '' },
      ],
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('14: characterSheetKind remove Sangue de Licantropo/Garou e habilita Vontade no Humano', () => {
    const wolf = resolveResourceProfile('Outras espécies · Licantropo', 'Berserker')
    expect(wolf.showBlood).toBe(false)

    const garou = resolveResourceProfile('Garou', 'Cavaleiro')
    expect(garou.showBlood).toBe(false)

    const human = resolveResourceProfile('Humano', 'Cavaleiro')
    expect(human.showBlood).toBe(false)
    expect(human.showWill).toBe(true)

    const vamp = resolveResourceProfile('Vampiro', 'Cavaleiro')
    expect(vamp.showBlood).toBe(true)
  })

  it('13 & 13.3: PlayerSessionWorkbench exibe todos poderes vampíricos (incl. Determinação Inabalável), botão único de iniciativa, Testes rápidos e sem botões duplicados no rodapé', async () => {
    const { PlayerSessionWorkbench } = await import('../../frontend/src/components/session/PlayerSessionWorkbench')
    useAuthStore.setState({
      session: { email: 'jog@ci.local', displayName: 'Jogadora', role: 'player', accessToken: 'tok' } as never,
    })
    vi.spyOn(api, 'getScheduledSessions').mockResolvedValue([
      {
        id: 'sess-5b',
        title: 'Sessão 5B',
        chronicleName: 'Valdombra',
        scheduledAt: '2026-12-01T18:00:00.000Z',
        status: 'open',
        activeDurationMs: 0,
        hasConfirmedPresence: true,
        presence: [{ email: 'jog@ci.local', displayName: 'Jogadora', confirmedAt: '2026-12-01T17:00:00.000Z' }],
        seats: [{ email: 'jog@ci.local', displayName: 'Jogadora', characterId: VAMP_CHAR.id, characterName: VAMP_CHAR.name, joinedAt: '2026-12-01T18:00:00.000Z' }],
        mySeat: { email: 'jog@ci.local', displayName: 'Jogadora', characterId: VAMP_CHAR.id, characterName: VAMP_CHAR.name, joinedAt: '2026-12-01T18:00:00.000Z' },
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
      accountMetrics: { characters: 1, sessions: 1, chronicles: 1, totalXp: 70 },
      lineageStats: { charactersCreated: 1, sessionsParticipated: 1, hoursPlayed: 1, chronicleWins: 0, xpAccumulated: 70, favoriteClass: 'Cavaleiro' },
      characters: [VAMP_CHAR],
    })
    vi.spyOn(api, 'getSessionLiveState').mockResolvedValue({
      threats: [],
      liveBrief: {
        narrativeSummary: 'Resumo antigo',
        theaterPublishedText: 'Cena publicada na ponte de Valdombra.',
        restMode: false,
        round: 1,
        activeTurnIndex: 0,
        initiativeOrder: [],
        missions: [],
        npcMissions: [
          {
            id: 'm-1',
            npcName: 'Capitã Isolde',
            title: 'Vigiar a torre',
            description: 'Mantenha a vigília até o amanhecer.',
            status: 'offered',
            offeredAt: '2026-12-01T18:05:00.000Z',
          },
        ],
        sceneNpcs: [],
        partyTreasury: {
          gold: 0,
          silver: 0,
          copper: 0,
          bloodCoins: 0,
          sealedContracts: 0,
          items: [],
          contracts: [],
        },
        chronicleAmbience: { environment: 'Interior urbano', climate: 'Névoa', moon: 'Minguante', atmosphere: 'Tenso' },
      },
      myBag: { rewards: [] },
      actions: [{ id: 'a1', sessionId: 'sess-5b', actorName: 'Camilo Brujah', kind: 'declaration', summary: 'Observou a ponte', createdAt: '2026-12-01T18:10:00.000Z' }],
      rolls: [],
      myEffects: [],
    } as never)
    vi.spyOn(api, 'playerD5Rights').mockResolvedValue({ rights: [] })
    vi.spyOn(api, 'getFerreiro').mockResolvedValue({ level: 2, commerce: [], auctions: [] })
    vi.spyOn(api, 'getActiveWallet').mockResolvedValue({ gold: 0, silver: 0, copper: 40 })

    wrap(<PlayerSessionWorkbench sessionId="sess-5b" />)

    // Todos os poderes vampíricos aparecem (sem corte .slice(0, 2))
    expect(await screen.findByRole('button', { name: /Determinação Inabalável/i })).toBeInTheDocument()
    // Teatro da mente exibe texto publicado
    expect(screen.getByText('Cena publicada na ponte de Valdombra.')).toBeInTheDocument()
    // Missão de NPC oferecida com botão Aceitar missão
    expect(screen.getByRole('button', { name: /Aceitar missão/i })).toBeInTheDocument()
    // Testes rápidos sem botão duplicado de iniciativa
    expect(screen.getByText('Testes rápidos')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /iniciativa/i })).toHaveLength(1)
    // Sem botões duplicados de Mercado / Inventário e Bancada no rodapé (existem 1 vez no topo)
    expect(screen.getAllByRole('button', { name: /^Mercado$/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Glossário$/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Ferreiro$/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Leilão$/i })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Abrir Ferreiro$/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Abrir Leilão$/i })).toBeNull()
    expect(screen.getByText(/Consulta fora de combate: role uma reserva de d10 para Prontidão ou Ofício/i)).toBeInTheDocument()
    expect(screen.getByText(/Narração compartilhada da cena publicada pelo narrador/i)).toBeInTheDocument()
    expect(screen.getByText(/Saldo pessoal para contribuir: 3 ouro · 2 prata · 18 bronze/i)).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum item depositado no cofre/i)).toBeNull()
    expect(screen.queryByText(/Itens antigos · redistribuição do cofre/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Inventário$/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('17.3: Tesouro vazio não exibe bloco de itens e narrador pode conceder contratos selados ou registrar contrato de NPC', async () => {
    const { PartyTreasuryPanel } = await import('../../frontend/src/components/session/PartyTreasuryPanel')
    const adjustSpy = vi.spyOn(api, 'adminAdjustPartyTreasury').mockResolvedValue({
      treasury: {
        gold: 0,
        silver: 0,
        copper: 0,
        bloodCoins: 0,
        sealedContracts: 0,
        items: [],
        contracts: [],
      },
      handout: {} as never,
      summary: 'Ação registrada',
    })

    wrap(
      <PartyTreasuryPanel
        sessionId="sess-treasury"
        treasury={{ gold: 0, silver: 0, copper: 0, bloodCoins: 0, sealedContracts: 0, items: [], contracts: [] }}
        seats={[
          {
            email: 'jog@ci.local',
            displayName: 'Jogadora',
            characterId: 'char-treasury',
            characterName: 'Camilo Brujah',
            joinedAt: '2026-12-01T18:00:00.000Z',
          },
        ]}
        mode="admin"
        live
      />,
    )

    expect(screen.queryByText(/Nenhum item depositado no cofre/i)).toBeNull()
    expect(screen.queryByText(/Itens antigos · redistribuição do cofre/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Conceder selados' }))
    await waitFor(() =>
      expect(adjustSpy).toHaveBeenNthCalledWith(1, 'sess-treasury', {
        issueSealedContracts: { toCharacterId: 'char-treasury', amount: 1 },
      }),
    )

    fireEvent.change(screen.getByLabelText('Nome do NPC do contrato'), { target: { value: 'Dona Amália' } })
    fireEvent.change(screen.getByLabelText('Tipo de NPC do contrato'), { target: { value: 'Informante' } })
    fireEvent.change(screen.getByLabelText('Tipo de contrato do NPC'), { target: { value: 'Busca' } })
    fireEvent.change(screen.getByLabelText('Descrição do contrato de NPC'), {
      target: { value: 'Recuperar uma carta no cais.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar contrato do NPC' }))
    await waitFor(() =>
      expect(adjustSpy).toHaveBeenNthCalledWith(2, 'sess-treasury', {
        createContract: {
          characterId: 'char-treasury',
          npcName: 'Dona Amália',
          npcType: 'Informante',
          contractType: 'Busca',
          description: 'Recuperar uma carta no cais.',
        },
      }),
    )
  })

  it('17.3: destino de espólio do encontro é o inventário de um personagem, nunca o Tesouro do Grupo', async () => {
    const { CloseEncounterModal } = await import('../../frontend/src/components/admin/CloseEncounterModal')
    wrap(
      <CloseEncounterModal
        open
        session={
          {
            id: 'sess-loot',
            title: 'Sessão',
            scheduledAt: '2026-12-01T18:00:00.000Z',
            status: 'open',
            seats: [
              {
                email: 'jog@ci.local',
                displayName: 'Jogadora',
                characterId: 'char-loot',
                characterName: 'Camilo Brujah',
                joinedAt: '2026-12-01T18:00:00.000Z',
              },
            ],
            createdAt: '2026-12-01T18:00:00.000Z',
          } as never
        }
        threats={
          [
            {
              id: 'dead-threat',
              name: 'Fera',
              hpCurrent: 0,
              hpMax: 10,
              threatLevel: 1,
              baseXp: 10,
              lootItems: ['Presa rara'],
            },
          ] as never
        }
        onClose={vi.fn()}
      />,
    )

    const destination = screen.getByRole('combobox', { name: 'Destino do espólio Presa rara' })
    expect(destination).toHaveValue('char-loot')
    expect(screen.queryByRole('option', { name: 'Tesouro do Grupo' })).toBeNull()
  })

  it('13.2, 13.4 & 17.2: AdminMesaWorkbench não duplica o link Início, filtra condições incompatíveis e abre prévia da próxima sessão', async () => {
    const { AdminMesaWorkbench } = await import('../../frontend/src/components/admin/AdminMesaWorkbench')
    useAuthStore.setState({
      session: { email: 'mestre@ci.local', displayName: 'Mestre', role: 'narrator', accessToken: 'tok-m' } as never,
    })
    vi.spyOn(api, 'adminGetMesaHandout').mockResolvedValue({
      id: 'h-5b',
      title: 'Sessão 5B',
      status: 'pending_close',
      narrativeSummary: '',
      narratorWhisper: '',
      scheduledSessionId: 'sess-adm-5b',
      npcIds: [],
      monstersSlain: [],
      participants: [{ displayName: 'Jogadora', characterName: VAMP_CHAR.name, rewards: [] }],
      missions: [],
      npcMissions: [],
      sceneThreats: [],
      sceneNpcs: [],
      chronicleAmbience: { environment: 'Interior urbano', climate: 'Névoa', moon: 'Minguante', atmosphere: 'Tenso' },
      restMode: true,
      round: 1,
      activeTurnIndex: 0,
      initiativeOrder: [],
      publishedToPlayers: false,
      createdAt: '2026-12-01T18:00:00.000Z',
    })
    vi.spyOn(api, 'adminGetSessionActions').mockResolvedValue([])
    vi.spyOn(api, 'adminListSeatedConditions').mockResolvedValue([
      { characterId: VAMP_CHAR.id, characterName: VAMP_CHAR.name, displayName: 'Jogadora', email: 'jog@ci.local', effects: [] },
    ])
    vi.spyOn(api, 'adminListUndoStack').mockResolvedValue([])
    vi.spyOn(api, 'adminListEntities').mockResolvedValue([])
    vi.spyOn(api, 'adminListAuctions').mockResolvedValue([])
    const createSessSpy = vi.spyOn(api, 'adminCreateScheduledSession')

    wrap(
      <AdminMesaWorkbench
        session={{
          id: 'sess-adm-5b',
          title: 'Sessão 5B',
          chronicleName: 'Valdombra',
          scheduledAt: '2026-12-01T18:00:00.000Z',
          status: 'open',
          narratorEmail: 'mestre@ci.local',
          accessCode: 'XYZ123',
          activeDurationMs: 0,
          presence: [],
          seats: [{ email: 'jog@ci.local', displayName: 'Jogadora', characterId: VAMP_CHAR.id, characterName: VAMP_CHAR.name, joinedAt: '2026-12-01T18:00:00.000Z' }],
          createdAt: '2026-12-01T18:00:00.000Z',
        }}
        actNumber={1}
      />,
    )

    // O painel da mesa não repete o link "Início" (Seção 17.2)
    await screen.findByText(/Condições em cena — Personagens/i)
    expect(screen.queryByRole('link', { name: /^Início$/i })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Creditar Renda de Ofício$/i })).toHaveLength(1)

    // Condições inválidas (Item quebrado / Hostil) NÃO aparecem no seletor de PJs; dano só aparece ao escolher Envenenado
    const condSelect = screen.getByLabelText('Condição compatível')
    expect(condSelect.textContent).not.toContain('Item quebrado')
    expect(condSelect.textContent).not.toContain('Hostil')
    expect(condSelect.textContent).toContain('Envenenado')
    expect(screen.queryByText(/Dano recorrente por turno inteiro/i)).toBeNull()
    fireEvent.change(condSelect, { target: { value: 'envenenado' } })
    expect(screen.getByText(/Dano recorrente por turno inteiro/i)).toBeInTheDocument()

    // Marcar próxima sessão abre prévia; cancelar NÃO chama API
    fireEvent.click(screen.getByRole('button', { name: /Marcar próxima sessão/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar$/i }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(createSessSpy).not.toHaveBeenCalled()
  })

  it('15: PlayerCharactersPage separa aba Mortos em modo leitura e oculta ações de personagem ativo', async () => {
    const PlayerCharactersPage = (await import('../../frontend/src/pages/user/PlayerCharactersPage')).default
    const deadChar: ProfileCharacterSummary = {
      ...VAMP_CHAR,
      id: 'char-dead-1',
      name: 'Sir Caído',
      deceased: true,
      deathDate: '2026-12-10T20:00:00.000Z',
      successorCharacterName: 'Camilo Brujah',
      inheritanceSummary: 'Transferiu 27 Bronze e 3 itens.',
      isPrimary: false,
      hp: { current: 0, max: 14 },
    }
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
      accountMetrics: { characters: 2, sessions: 1, chronicles: 1, totalXp: 70 },
      lineageStats: { charactersCreated: 2, sessionsParticipated: 1, hoursPlayed: 1, chronicleWins: 0, xpAccumulated: 70, favoriteClass: 'Cavaleiro' },
      characters: [VAMP_CHAR, deadChar],
    })

    wrap(<PlayerCharactersPage />)
    expect(await screen.findByText('Camilo Brujah')).toBeInTheDocument()
    expect(screen.queryByText('Sir Caído')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Mortos · 1/i }))
    expect(await screen.findByText('Sir Caído')).toBeInTheDocument()
    expect(screen.getByText(/Morto · Somente leitura/i)).toBeInTheDocument()
    expect(screen.getByText(/Transferiu 27 Bronze e 3 itens/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Definir como principal/i })).toBeNull()
  })
})
