import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { BestiaryDetail } from '../../frontend/src/components/content/PlayerBestiaryExplorer'
import { CharacterSheetPanel } from '../../frontend/src/components/characters/CharacterSheetPanel'
import { CreatedSkillsPanel } from '../../frontend/src/components/characters/CreatedSkillsPanel'
import { PendingRewardsBanner } from '../../frontend/src/components/characters/PendingRewardsBanner'
import ArchetypeStepPage from '../../frontend/src/pages/characters/ArchetypeStepPage'
import ReviewStepPage from '../../frontend/src/pages/characters/ReviewStepPage'
import { canRaiseAbility } from '../../frontend/src/lib/characterAbilityRules'
import {
  WIZARD_DEMEANORS,
  WIZARD_NATURES,
  initialVirtuesForClass,
  resolvePlayableOtherRaces,
} from '../../frontend/src/lib/characterOptions'
import { workbookToEntityCandidates } from '../../frontend/src/lib/compendiumWorkbookParser'
import { useCharacterWizardStore } from '../../frontend/src/stores/characterWizardStore'
import { api } from '../../frontend/src/services/api'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function renderWithProviders(ui: React.ReactElement, route = '/') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Fase 5A — UI, Regras de Criação, Bestiário, Aptidões e Importação', () => {
  afterEach(() => {
    cleanup()
  })
  it('8.1 BestiaryDetail não fabrica atributos/passivas a partir de HP e exibe nível de perigo preservado', () => {
    renderWithProviders(
      <BestiaryDetail
        tier="known"
        entity={{
          id: 'm1',
          kind: 'monster',
          name: 'Dragão das Cinzas',
          description: 'Fera ancestral',
          visibility: 'published',
          hpMax: 150,
          threatLevel: 'cataclismico',
          threatLevelLabel: 'Calamidade',
        }}
      />,
    )
    expect(screen.getByText('Calamidade')).toBeInTheDocument()
    expect(screen.queryByText(/Resistência a cortes/i)).toBeNull()
    expect(screen.queryByText(/Sentidos aguçados/i)).toBeNull()
    expect(screen.queryByText(/absorção rígida/i)).toBeNull()
    expect(screen.getAllByText('Desconhecido').length).toBeGreaterThanOrEqual(3)
  })

  it('8.2 & 9 workbookToEntityCandidates preserva Classificação com preço, não converte Anti-Veneno em consumível e marca Moedas de Sangue Sob consulta', () => {
    const out = workbookToEntityCandidates({
      monster_type: [
        {
          name: 'Lorde Abissal',
          description: '',
          className: '',
          faithPath: '',
          metadata: { danger: 'Lendário', hp: '180', publishToPlayers: 'Sim' },
        },
      ],
      grimoire: [
        {
          name: 'Selo Rubro',
          description: 'Ritual',
          className: 'Necromante',
          faithPath: '',
          metadata: { classification: 'Grimório', price: '10 Prata' },
        },
      ],
      equipment_type: [
        {
          name: 'Cota Anti-Veneno',
          description: 'Armadura',
          className: '',
          faithPath: '',
          metadata: { category: 'Anti-Veneno', type: 'Armadura', price: '5 Moedas de Sangue' },
        },
      ],
    })
    const monster = out.find((e) => e.name === 'Lorde Abissal')
    expect(monster).toMatchObject({ kind: 'monster', bestiaryTier: 'classified', threatLevel: 'cataclismico', threatLevelLabel: 'Lendário' })
    expect(monster?.archiveCategory).toBeUndefined()

    const grim = out.find((e) => e.name === 'Selo Rubro')
    expect(grim).toMatchObject({ kind: 'archive', archiveCategory: 'rituals', classification: 'grimoire' })

    const armor = out.find((e) => e.name === 'Cota Anti-Veneno')
    expect(armor).toMatchObject({ kind: 'equipment', shopCategory: 'gear', consultationOnly: true, priceText: '5 Moedas de Sangue' })
    expect(armor?.priceCopper).toBeUndefined()
  })

  it('10 & 11 permite 3+3 em Aptidões, mostra 6 bolinhas para Força 6, Convicção/Instinto no Cavaleiro e envia chave oficial armasBrancas', async () => {
    // 3 em Armas Brancas + 3 em Esquiva sem trava por grupo nem limite de 1 ponto
    expect(
      canRaiseAbility({
        level: 0,
        category: 'Perícias',
        abilities: { esquiva: 3 },
        categoryKeys: [{ key: 'armasBrancas' }],
        abilityKey: 'armasBrancas',
        nextValue: 3,
        creationMode: true,
        allAbilityKeys: [{ key: 'armasBrancas' }, { key: 'esquiva' }],
      }),
    ).toBe(true)
    expect(
      canRaiseAbility({
        level: 0,
        category: 'Perícias',
        abilities: { esquiva: 3, armasBrancas: 3 },
        categoryKeys: [{ key: 'prontidao' }],
        abilityKey: 'prontidao',
        nextValue: 1,
        creationMode: true,
        allAbilityKeys: [{ key: 'armasBrancas' }, { key: 'esquiva' }, { key: 'prontidao' }],
      }),
    ).toBe(false)

    // Força 6 com 6 bolinhas + Convicção/Instinto para Cavaleiro
    const knight: ProfileCharacterSummary = {
      id: 'char-k',
      name: 'Sir Força',
      species: 'Mortal',
      characterClass: 'Cavaleiro',
      level: 1,
      hp: { current: 15, max: 15 },
      balanceStats: { forca: 6, consciencia: 3, autocontrole: 1, coragem: 2 },
      pendingRewards: { aptitudePoints: 1, attributePoints: 0, pendingPrimarySubclass: false, pendingSecondarySubclass: false },
    }
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      readySkills: [],
      crafts: [],
      resources: [],
      conditions: [],
      rules: { maxLevel: 10, subclassLevel: 5, secondarySubclassLevel: 10 },
    } as unknown as Awaited<ReturnType<typeof api.getCompendium>>)

    const spendSpy = vi.spyOn(api, 'spendCharacterPendingReward').mockResolvedValue(knight)

    renderWithProviders(
      <>
        <CharacterSheetPanel character={knight} />
        <PendingRewardsBanner character={knight} onOpenSkillsTab={() => undefined} />
      </>,
    )

    expect(screen.getByLabelText(/Força: 6 de 6/i)).toBeInTheDocument()
    expect(screen.getByText('Convicção')).toBeInTheDocument()
    expect(screen.getByText('Instinto')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /\+1 Aptidão/i }))
    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: 'armasBrancas' } })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar \+1 Aptidão/i }))
    await waitFor(() => expect(spendSpy).toHaveBeenCalledWith('char-k', { kind: 'aptitude', aptitudeKey: 'armasBrancas' }))
    spendSpy.mockRestore()
  })

  it('10 & 14 CreatedSkillsPanel não converte "1 Insumo compatível" em Mana, aceita Glamour e preserva custo 0', async () => {
    const onChange = vi.fn()
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [],
      rules: { maxLevel: 10, subclassLevel: 5, secondarySubclassLevel: 10 },
      readySkills: [
        {
          id: 'rs-1',
          kind: 'ready_skill',
          itemKey: 'pocao_rapida',
          name: 'Mistura Rápida',
          description: 'Prepara frasco',
          className: 'Alquimista',
          metadata: { indicatedClasses: 'Alquimista', usageCost: '1 Insumo compatível', die: 'D10', effect: 'Cura 3' },
        },
        {
          id: 'rs-2',
          kind: 'ready_skill',
          itemKey: 'encanto_glamour',
          name: 'Véu de Glamour',
          description: 'Ilusão feérica',
          className: 'Alquimista',
          metadata: { indicatedClasses: 'Alquimista', usageCost: '8 Glamour', die: 'D10', effect: 'Ilusão' },
        },
      ],
    } as unknown as Awaited<ReturnType<typeof api.getCompendium>>)

    renderWithProviders(
      <CreatedSkillsPanel
        skills={[]}
        onChange={onChange}
        characterLevel={1}
        species="Outras espécies · Feérico"
        characterClass="Alquimista"
      />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Escolher Habilidade Pronta/i }))
    fireEvent.click(screen.getByRole('button', { name: /Mistura Rápida/i }))
    fireEvent.click(screen.getByRole('button', { name: /Adicionar à ficha/i }))

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(onChange.mock.calls[0]![0][0].manaCost).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: /Escolher Habilidade Pronta/i }))
    fireEvent.click(screen.getByRole('button', { name: /Véu de Glamour/i }))
    fireEvent.click(screen.getByRole('button', { name: /Adicionar à ficha/i }))

    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2))
    expect(onChange.mock.calls[1]![0][0].manaCost).toBe(8)
  })

  it('12 Criação: bloqueia Hidra, não restaura padrão se catálogo desabilitar tudo, tem 20 Naturezas/20 Comportamentos, Objetivo e Confirmar ficha sem Juramento', () => {
    expect(WIZARD_NATURES).toHaveLength(20)
    expect(WIZARD_DEMEANORS).toHaveLength(20)
    expect(initialVirtuesForClass('Ladrão')).toEqual({ conscience: 0, selfControl: 0, courage: 2 })

    // Rejeita Hidra e aceita apenas raças jogáveis habilitadas
    const filtered = resolvePlayableOtherRaces([
      { id: 'r1', kind: 'race', name: 'Hidra', description: '', className: '', faithPath: '', metadata: { playable: 'Sim' } },
      { id: 'r2', kind: 'race', name: 'Elfo', description: '', className: '', faithPath: '', metadata: { playable: 'Sim' } },
    ])
    expect(filtered.map((r) => r.id)).toEqual(['elfo'])

    // Se catálogo desabilita todas, retorna vazio sem restaurar lista padrão
    const allDisabled = resolvePlayableOtherRaces([
      { id: 'r3', kind: 'race', name: 'Elfo', description: '', className: '', faithPath: '', metadata: { playable: 'Não' } },
      { id: 'r4', kind: 'race', name: 'Hidra', description: '', className: '', faithPath: '', metadata: { playable: 'Não' } },
    ])
    expect(allDisabled).toEqual([])

    useCharacterWizardStore.getState().reset()
    useCharacterWizardStore.setState({
      species: 'vampiro',
      lineageCondition: 'Caitiff',
      name: 'Sem Juramento',
      characterClass: 'Cavaleiro',
      ambition: 'Dominar o conselho',
    })

    const { unmount } = renderWithProviders(<ArchetypeStepPage />, '/user/characters/new/archetype')
    expect(screen.getAllByText(/20 arquétipos/i)).toHaveLength(2)
    expect(screen.getByText('Objetivo')).toBeInTheDocument()
    unmount()

    renderWithProviders(<ReviewStepPage />, '/user/characters/new/review')
    expect(screen.queryByText(/Juramento de lealdade/i)).toBeNull()
    expect(screen.getByText('Convicção')).toBeInTheDocument()
    expect(screen.getByText('Instinto')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar ficha/i })).toBeInTheDocument()
  })
})
