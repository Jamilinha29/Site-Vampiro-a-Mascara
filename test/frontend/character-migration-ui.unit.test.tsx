// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { MigrationPendingBanner } from '../../frontend/src/components/characters/MigrationPendingBanner'
import AdminProfilePage from '../../frontend/src/pages/admin/AdminProfilePage'
import { api } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('Migrador Automático — UI do Banner T07 e Botão em Lote ADM', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('T07: exibe banner visual de pendências para ficha migrada (incluindo rascunho) e permite escolher ofícios e vincular tipo de arma', async () => {
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      crafts: [
        {
          id: 'c1',
          kind: 'craft',
          name: 'Ferreiro',
          itemKey: 'ferreiro',
          groupName: 'Metalurgia e Armamento',
          description: 'Forja de armas e ferramentas',
          className: '',
          faithPath: '',
          sortOrder: 1,
          updatedAt: new Date().toISOString(),
        },
      ],
      resources: [],
      conditions: [],
      classProfiles: [],
      rules: {
        version: 1,
        minLevel: 0,
        maxLevel: 10,
        subclassLevel: 5,
        secondarySubclassLevel: 7,
        allowLevelZero: true,
        startingXp: 0,
        era: 'fantasia_medieval',
        enabledGroups: [],
        shopBudgetCopper: 0,
        initiativeRule: 'by_class',
      },
      screens: [],
    } as never)

    const resolveSpy = vi.spyOn(api, 'resolveCharacterMigration').mockResolvedValue({
      character: {
        id: 'char-draft-1',
        name: 'Aldric',
        species: 'Mortal',
        level: 5,
        hp: { current: 14, max: 14 },
        approval: 'draft',
        pendingMigrationChoices: {},
        inventory: [],
        createdSkills: [],
      },
      initialToolAdded: 'Martelo de Ferreiro',
    })

    const char: ProfileCharacterSummary = {
      id: 'char-draft-1',
      name: 'Aldric',
      species: 'Mortal',
      level: 5,
      characterClass: 'Cavaleiro',
      approval: 'draft',
      hp: { current: 14, max: 14 },
      mana: { current: 6, max: 6 },
      balanceStats: { forca: 3, vigor: 2 },
      createdSkills: [
        {
          id: 'sk-1',
          name: 'Estocada Rápida',
          die: '1d8',
          attribute: 'destreza',
          attributeMod: 2,
          howItWorks: 'Ataque perfurante com espada.',
        },
      ],
      pendingMigrationChoices: {
        needsProfessions: true,
        skillsMissingWeaponType: ['sk-1'],
        needsSubclass: true,
      },
    }

    renderWithProviders(<MigrationPendingBanner character={char} />)

    expect(
      screen.getByText(/Sua ficha foi atualizada automaticamente — complete as escolhas novas abaixo sem perder nada/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/Rascunho \/ revisão preservado/i)).toBeInTheDocument()

    // Abre modal de Ofícios e confirma
    fireEvent.click(screen.getByRole('button', { name: /Escolher Ofícios e Especializações/i }))
    fireEvent.click(screen.getByRole('button', { name: /Metalurgia e Armamento/i }))
    fireEvent.click(screen.getByRole('button', { name: /Confirmar Ofícios/i }))

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith(
        'char-draft-1',
        expect.objectContaining({ craftFamilies: ['Metalurgia e Armamento'] }),
      )
    })

    // Abre modal de Tipo de Arma e dispensa habilidade como não-arma
    fireEvent.click(screen.getByRole('button', { name: /Vincular Tipo de Arma \(1\)/i }))
    expect(screen.getByText('Estocada Rápida')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/Não é habilidade de dano de arma/i))
    fireEvent.click(screen.getByRole('button', { name: /Salvar vínculos/i }))

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith('char-draft-1', {
        skillWeaponTypes: [{ skillId: 'sk-1', weaponType: null, isWeaponDamageSkill: false }],
      })
    })
  })

  it('T07: oculta o banner permanentemente quando não existem pendências de migração', () => {
    const cleanChar: ProfileCharacterSummary = {
      id: 'char-clean',
      name: 'Selene',
      species: 'Vampiro',
      level: 3,
      hp: { current: 14, max: 14 },
      pendingMigrationChoices: {},
    }
    renderWithProviders(<MigrationPendingBanner character={cleanChar} />)
    expect(
      screen.queryByRole('region', { name: /Atualização automática da ficha/i }),
    ).not.toBeInTheDocument()
  })

  it('ADM/Narrador: botão Atualizar Fichas Antigas da Campanha executa migração em lote e exibe resumo visual sem JSON', async () => {
    useAuthStore.setState({
      session: {
        accessToken: 'tok',
        userId: 'u-gm',
        email: 'mestre@ci.local',
        displayName: 'Mestre',
        role: 'narrator',
      } as never,
    })

    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u-gm',
      email: 'mestre@ci.local',
      displayName: 'Mestre',
      handle: '@mestre',
      role: 'narrator',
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
      accountMetrics: { characters: 0, sessions: 0, chronicles: 0, totalXp: 0 },
      lineageStats: {
        charactersCreated: 0,
        sessionsParticipated: 0,
        hoursPlayed: 0,
        chronicleWins: 0,
        xpAccumulated: 0,
        favoriteClass: null,
      },
      characters: [],
    })
    vi.spyOn(api, 'adminMesaActivityStats').mockResolvedValue({
      month: { hoursActive: 4, actsClosed: 1 },
    } as never)
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([])
    vi.spyOn(api, 'adminListCharacterReviews').mockResolvedValue([])
    vi.spyOn(api, 'adminListNotices').mockResolvedValue([])
    vi.spyOn(api, 'adminListAchievements').mockResolvedValue([])
    vi.spyOn(api, 'getFriends').mockResolvedValue({ friends: [], incoming: [], outgoing: [] } as never)

    const migrateSpy = vi.spyOn(api, 'adminMigrateLegacyCharacters').mockResolvedValue({
      schemaVersion: 2,
      totalScanned: 15,
      updated: 12,
      draftsUpdated: 4,
      alreadyUpToDate: 3,
      errors: 0,
    })

    renderWithProviders(<AdminProfilePage />)

    const btn = await screen.findByRole('button', { name: /Atualizar Fichas Antigas da Campanha/i })
    fireEvent.click(btn)

    await waitFor(() => {
      expect(migrateSpy).toHaveBeenCalledTimes(1)
      expect(screen.getByText(/Resultado: 12 fichas atualizadas com sucesso/i)).toBeInTheDocument()
      expect(screen.getAllByText(/4 em rascunho ou revisão/i).length).toBeGreaterThanOrEqual(1)
      expect(screen.getAllByText(/0 erros/i).length).toBeGreaterThanOrEqual(1)
    })
  })
})
