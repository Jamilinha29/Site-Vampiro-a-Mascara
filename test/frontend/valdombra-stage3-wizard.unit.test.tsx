import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { api, type CompendiumPayload } from '../../frontend/src/services/api'
import { useCharacterWizardStore } from '../../frontend/src/stores/characterWizardStore'
import { OFFICIAL_CLASS_PROFILES } from '../../frontend/src/lib/valdombraRules'

const MOCK_COMPENDIUM: CompendiumPayload = {
  attributes: [
    { id: 'a1', kind: 'attribute', itemKey: 'forca', name: 'Força', groupName: 'Físico', description: '', className: '', faithPath: '', sortOrder: 0 },
    { id: 'a2', kind: 'attribute', itemKey: 'destreza', name: 'Destreza', groupName: 'Físico', description: '', className: '', faithPath: '', sortOrder: 1 },
    { id: 'a3', kind: 'attribute', itemKey: 'vigor', name: 'Vigor', groupName: 'Físico', description: '', className: '', faithPath: '', sortOrder: 2 },
    { id: 'a4', kind: 'attribute', itemKey: 'carisma', name: 'Carisma', groupName: 'Social', description: '', className: '', faithPath: '', sortOrder: 3 },
    { id: 'a5', kind: 'attribute', itemKey: 'manipulacao', name: 'Manipulação', groupName: 'Social', description: '', className: '', faithPath: '', sortOrder: 4 },
    { id: 'a6', kind: 'attribute', itemKey: 'aparencia', name: 'Aparência', groupName: 'Social', description: '', className: '', faithPath: '', sortOrder: 5 },
    { id: 'a7', kind: 'attribute', itemKey: 'percepcao', name: 'Percepção', groupName: 'Mental', description: '', className: '', faithPath: '', sortOrder: 6 },
    { id: 'a8', kind: 'attribute', itemKey: 'inteligencia', name: 'Inteligência', groupName: 'Mental', description: '', className: '', faithPath: '', sortOrder: 7 },
    { id: 'a9', kind: 'attribute', itemKey: 'raciocinio', name: 'Raciocínio', groupName: 'Mental', description: '', className: '', faithPath: '', sortOrder: 8 },
  ],
  aptitudes: [
    { id: 'ap1', kind: 'aptitude', itemKey: 'prontidao', name: 'Prontidão', groupName: 'Talentos', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 0 },
    { id: 'ap2', kind: 'aptitude', itemKey: 'oficios', name: 'Ofícios', groupName: 'Perícias', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 1 },
    { id: 'ap3', kind: 'aptitude', itemKey: 'medicina', name: 'Medicina', groupName: 'Conhecimentos', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 2 },
    { id: 'ap4', kind: 'aptitude', itemKey: 'academicos', name: 'Acadêmicos', groupName: 'Conhecimentos', status: 'approved', description: '', className: '', faithPath: '', sortOrder: 3 },
  ],
  abilities: [
    { id: 's1', kind: 'ability', itemKey: 'prontidao_emboscadas', name: 'Emboscadas', parentKey: 'prontidao', groupName: 'Talentos', status: 'specialty', description: '', className: '', faithPath: '', sortOrder: 0 },
    { id: 's2', kind: 'ability', itemKey: 'prontidao_vigilia', name: 'Vigília Noturna', parentKey: 'prontidao', groupName: 'Talentos', status: 'specialty', description: '', className: '', faithPath: '', sortOrder: 1 },
    { id: 's3', kind: 'ability', itemKey: 'medicina_cirurgia', name: 'Cirurgia de Campo', parentKey: 'medicina', groupName: 'Conhecimentos', status: 'specialty', description: '', className: '', faithPath: '', sortOrder: 2 },
    { id: 's4', kind: 'ability', itemKey: 'medicina_venenos', name: 'Antídotos', parentKey: 'medicina', groupName: 'Conhecimentos', status: 'specialty', description: '', className: '', faithPath: '', sortOrder: 3 },
  ],
  crafts: [
    { id: 'c1', kind: 'craft', itemKey: 'ferreiro', name: 'Ferreiro', groupName: 'Metalurgia e Armamento', parentKey: 'oficios', description: 'Forja armas e ferramentas.', className: '', faithPath: '', sortOrder: 0 },
    { id: 'c2', kind: 'craft', itemKey: 'armeiro', name: 'Armeiro', groupName: 'Metalurgia e Armamento', parentKey: 'armasBrancas', description: 'Constrói armaduras.', className: '', faithPath: '', sortOrder: 1 },
    { id: 'c3', kind: 'craft', itemKey: 'herbalista', name: 'Herbalista', groupName: 'Saúde e Herbalismo', parentKey: 'medicina', description: 'Prepara ervas e cataplasmas.', className: '', faithPath: '', sortOrder: 2 },
    { id: 'c4', kind: 'craft', itemKey: 'cirurgiao', name: 'Cirurgião', groupName: 'Saúde e Herbalismo', parentKey: 'medicina', description: 'Sutura ferimentos.', className: '', faithPath: '', sortOrder: 3 },
    { id: 'c5', kind: 'craft', itemKey: 'escriba', name: 'Escriba', groupName: 'Erudição e Escrita', parentKey: 'academicos', description: 'Redige códices.', className: '', faithPath: '', sortOrder: 4 },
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

function renderWithProviders(ui: React.ReactElement, route: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Valdombra 1242 — Etapa 3: Wizard de Criação (T02, T04, T05, T06)', () => {
  beforeEach(() => {
    useCharacterWizardStore.getState().reset()
    vi.spyOn(api, 'getCompendium').mockResolvedValue(MOCK_COMPENDIUM)
    vi.spyOn(api, 'getCatalogCathedrals').mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    useCharacterWizardStore.getState().reset()
  })

  it('T02: exibe dados da classe e aplica trava imediata de 1 especialização por ofício (máx. 2) e aviso ao remover ofício', async () => {
    const IdentityStepPage = (await import('../../frontend/src/pages/characters/IdentityStepPage')).default
    useCharacterWizardStore.getState().setSpecies('mortal')
    renderWithProviders(<IdentityStepPage />, '/user/characters/new/identity')

    // Seleciona classe Duelista (não mágica oculta Mana) e depois Clérigo (mágica exibe Mana 1d10)
    const classSelect = screen.getByLabelText(/Classe/i)
    fireEvent.change(classSelect, { target: { value: 'Duelista' } })
    expect(await screen.findByText(/Dados da Classe/i)).toBeInTheDocument()
    expect(screen.getByText('1d10')).toBeInTheDocument()
    expect(screen.queryByText('1d6')).toBeNull()
    expect(screen.getByText('1d8')).toBeInTheDocument()
    expect(screen.getByText('1d20 + Destreza + 2')).toBeInTheDocument()

    fireEvent.change(classSelect, { target: { value: 'Clérigo' } })
    expect(screen.getByText('1d10')).toBeInTheDocument()

    // Escolhe 2 famílias de ofício
    const metalBtn = await screen.findByRole('button', { name: /Metalurgia e Armamento/i })
    const healthBtn = screen.getByRole('button', { name: /Saúde e Herbalismo/i })
    fireEvent.click(metalBtn)
    fireEvent.click(healthBtn)

    expect(screen.getByText(/Especializações selecionadas: 0 de 2/i)).toBeInTheDocument()

    // Seleciona Ferreiro em Metalurgia -> Armeiro (mesma família) fica imediatamente bloqueado
    const ferreiroBtn = await screen.findByRole('button', { name: /Ferreiro/i })
    const armeiroBtn = screen.getByRole('button', { name: /Armeiro/i })
    fireEvent.click(ferreiroBtn)

    expect(screen.getByText(/Especializações selecionadas: 1 de 2/i)).toBeInTheDocument()
    expect(armeiroBtn).toBeDisabled()
    expect(
      screen.getByText(/Limite de 1 especialização neste ofício atingido/i),
    ).toBeInTheDocument()

    // Seleciona 2ª especialização em Saúde e Herbalismo (Herbalista) -> Cirurgião bloqueia e total = 2 de 2
    const herbalistaBtn = screen.getByRole('button', { name: /Herbalista/i })
    const cirurgiaoBtn = screen.getByRole('button', { name: /Cirurgião/i })
    expect(herbalistaBtn).not.toBeDisabled()
    fireEvent.click(herbalistaBtn)

    expect(screen.getByText(/Especializações selecionadas: 2 de 2/i)).toBeInTheDocument()
    expect(cirurgiaoBtn).toBeDisabled()

    // Card de benefícios mostra ferramenta inicial e renda do Ofício Principal (Metalurgia -> Ferramentas de ferreiro, 15 a 30 Bronze)
    expect(screen.getByText('Ferramentas de ferreiro')).toBeInTheDocument()
    expect(screen.getAllByText(/15 a 30 Bronze/i).length).toBeGreaterThanOrEqual(2)

    // Remover o ofício Metalurgia limpa automaticamente Ferreiro e exibe alerta visual
    fireEvent.click(metalBtn)
    expect(screen.getByRole('alert')).toHaveTextContent(/Ferreiro.*removida automaticamente/i)
    expect(screen.getByText(/Especializações selecionadas: 1 de 2/i)).toBeInTheDocument()
  })

  it('T04: usa rolagem única travada do servidor para HP, Mana e CA Base e recalcula totais ao alterar Vigor e Raciocínio', async () => {
    const AttributesStepPage = (await import('../../frontend/src/pages/characters/AttributesStepPage')).default
    vi.spyOn(api, 'creationRoll').mockImplementation(async ({ target }) => {
      if (target === 'hp') {
        return { draftRollToken: 'tok-1', hpRoll: 6, manaRoll: null, caBaseRoll: null, hpMax: 6, manaMax: null, caBase: null, usesMana: true }
      }
      if (target === 'mana') {
        return { draftRollToken: 'tok-1', hpRoll: 6, manaRoll: 7, caBaseRoll: null, hpMax: 6, manaMax: 7, caBase: null, usesMana: true }
      }
      return { draftRollToken: 'tok-1', hpRoll: 6, manaRoll: 7, caBaseRoll: 6, hpMax: 6, manaMax: 7, caBase: 3, usesMana: true }
    })
    useCharacterWizardStore.getState().setSpecies('mortal')
    useCharacterWizardStore.getState().setCharacterClass('Clérigo') // Fé e Ritos -> HP 1d8 + Vigor, Mana 1d10 + Raciocínio, CA 1d8
    renderWithProviders(<AttributesStepPage />, '/user/characters/new/attributes')

    const rollHpBtn = await screen.findByRole('button', { name: /Rolar HP/i })
    const rollManaBtn = screen.getByRole('button', { name: /Rolar Mana/i })
    const rollCaBtn = screen.getByRole('button', { name: /Rolar CA Base/i })

    fireEvent.click(rollHpBtn)
    await waitFor(() => expect(useCharacterWizardStore.getState().hpRoll).toBe(6))
    fireEvent.click(rollManaBtn)
    await waitFor(() => expect(useCharacterWizardStore.getState().manaRoll).toBe(7))
    fireEvent.click(rollCaBtn)
    await waitFor(() => expect(useCharacterWizardStore.getState().caBaseRoll).toBe(6))

    expect(useCharacterWizardStore.getState().hpRolledLocked).toBe(true)
    expect(useCharacterWizardStore.getState().manaRolledLocked).toBe(true)
    expect(useCharacterWizardStore.getState().caRolledLocked).toBe(true)
    expect(screen.getAllByText('Rolado — Travado')).toHaveLength(3)
    expect(screen.getAllByRole('button', { name: 'Travado' })).toHaveLength(3)

    // Alterar Vigor para 2 e Raciocínio para 3 mantém o dado puro inalterado e recalcula os totais
    fireEvent.click(screen.getByRole('button', { name: 'Vigor: 2 de 6' }))
    fireEvent.click(screen.getByRole('button', { name: 'Raciocínio: 3 de 6' }))

    expect(useCharacterWizardStore.getState().hpRoll).toBe(6)
    expect(useCharacterWizardStore.getState().manaRoll).toBe(7)
    expect(screen.getAllByText('8').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('10').length).toBeGreaterThanOrEqual(1)
  })

  it('T05: destaca competências de ofício com selo +1 Ofício e aplica trava de 1 especialidade por aptidão (máx. 2)', async () => {
    const PowersStepPage = (await import('../../frontend/src/pages/characters/PowersStepPage')).default
    useCharacterWizardStore.getState().setSpecies('mortal')
    useCharacterWizardStore.getState().toggleCraftSpecialization({
      oficioOrigemId: 'Metalurgia e Armamento',
      craftKey: 'ferreiro',
      craftName: 'Ferreiro',
      competenceKey: 'oficios',
    })
    useCharacterWizardStore.getState().toggleCraftSpecialization({
      oficioOrigemId: 'Saúde e Herbalismo',
      craftKey: 'herbalista',
      craftName: 'Herbalista',
      competenceKey: 'medicina',
    })
    useCharacterWizardStore.getState().setAbility('prontidao', 1)
    useCharacterWizardStore.getState().setAbility('medicina', 1)

    renderWithProviders(<PowersStepPage />, '/user/characters/new/powers')

    // Escolhe 1 especialidade em Prontidão -> irmã Vigília Noturna fica bloqueada imediatamente
    const emboscadasBtn = await screen.findByRole('button', { name: 'Emboscadas' })
    const vigiliaBtn = screen.getByRole('button', { name: 'Vigília Noturna' })
    fireEvent.click(emboscadasBtn)
    expect(vigiliaBtn).toBeDisabled()

    // Selo +1 Ofício visível nas competências vinculadas após carregar o compêndio
    const craftBadges = await screen.findAllByText('+1 Ofício')
    expect(craftBadges.length).toBeGreaterThanOrEqual(2)

    // Escolhe 2ª especialidade em Medicina -> Antídotos fica bloqueada (2/2)
    const cirurgiaBtn = screen.getByRole('button', { name: 'Cirurgia de Campo' })
    const antidotosBtn = screen.getByRole('button', { name: 'Antídotos' })
    expect(cirurgiaBtn).not.toBeDisabled()
    fireEvent.click(cirurgiaBtn)
    expect(antidotosBtn).toBeDisabled()
    expect(screen.getByText('2 de 2 escolhidas')).toBeInTheDocument()

    // Zerar Prontidão remove Emboscadas automaticamente com alerta visual
    fireEvent.click(screen.getByRole('button', { name: 'Prontidão: 1 de 1' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/Emboscadas.*removida automaticamente/i)
    expect(screen.getByText('1 de 2 escolhidas')).toBeInTheDocument()
  })

  it('T06: exibe valores finais, ofícios, especializações, ferramenta inicial e envia payload completo ao concluir', async () => {
    const ReviewStepPage = (await import('../../frontend/src/pages/characters/ReviewStepPage')).default
    const createSpy = vi.spyOn(api, 'createCharacter').mockResolvedValue({
      id: 'char-created-1',
      name: 'Bram de Valdombra',
      species: 'Caçadores',
      level: 1,
      isPrimary: true,
      hp: { current: 13, max: 13 },
    })

    const s = useCharacterWizardStore.getState()
    s.setSpecies('mortal')
    s.setClan('ord-1', 'Inquisidores')
    s.setIdentity({ name: 'Bram de Valdombra' })
    s.setCharacterClass('Elementalista')
    s.setAttribute('vigor', 3)
    s.setAttribute('inteligencia', 2)
    s.setVitals({
      hpRoll: 6,
      manaRoll: 8,
      caBaseRoll: 6,
      hpRolledLocked: true,
      manaRolledLocked: true,
      caRolledLocked: true,
      draftRollToken: 'tok-review-1',
    })
    s.toggleCraftSpecialization({
      oficioOrigemId: 'Metalurgia e Armamento',
      craftKey: 'ferreiro',
      craftName: 'Ferreiro',
      competenceKey: 'oficios',
    })
    s.setOathAccepted(true)

    renderWithProviders(<ReviewStepPage />, '/user/characters/new/review')

    expect(await screen.findByText(/9 — 6 \+ 3 Vigor · 1d6/i)).toBeInTheDocument()
    expect(screen.getByText(/10 — 8 \+ 2 Inteligência · 1d12/i)).toBeInTheDocument()
    expect(screen.getByText(/3 — metade inteira do dado 6 · 1d6/i)).toBeInTheDocument()
    expect(screen.getByText(/Ferramentas de ferreiro/i)).toBeInTheDocument()
    expect(screen.getByText(/15 a 30 Bronze/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Concluir Personagem/i }))

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1))
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        hp: { current: 9, max: 9 },
        mana: { current: 10, max: 10 },
        draftRollToken: 'tok-review-1',
        vitals: expect.objectContaining({
          hpDie: '1d6',
          hpRoll: 6,
          manaDie: '1d12',
          manaRoll: 8,
          caDie: '1d6',
          caBaseRoll: 6,
          caValue: 3,
        }),
        identityPatch: expect.objectContaining({
          craftFamilies: ['Metalurgia e Armamento'],
          craftSpecializations: [
            expect.objectContaining({
              oficioOrigemId: 'Metalurgia e Armamento',
              craftKey: 'ferreiro',
              craftName: 'Ferreiro',
              competenceKey: 'oficios',
              role: 'primary',
            }),
          ],
        }),
      }),
    )
  })
})
