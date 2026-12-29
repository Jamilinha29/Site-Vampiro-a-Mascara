import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NpcCareModal } from '../../frontend/src/components/admin/NpcCareModal'
import { PhasedCombatNarratorPanel } from '../../frontend/src/components/admin/PhasedCombatNarratorPanel'
import { CreatedSkillsPanel } from '../../frontend/src/components/characters/CreatedSkillsPanel'
import { PendingRewardsBanner } from '../../frontend/src/components/characters/PendingRewardsBanner'
import { SpeciesTraitsPanel } from '../../frontend/src/components/characters/SpeciesTraitsPanel'
import { PhasedCombatPlayerBar } from '../../frontend/src/components/session/PhasedCombatPlayerBar'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { api } from '../../frontend/src/services/api'
import type { PhasedCombatState, SceneThreat } from '../../frontend/src/types/sessionsAndCatalog'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const CHAR_WITH_REWARDS: ProfileCharacterSummary = {
  id: 'char-f2-1',
  name: 'Selene',
  species: 'Vampiro',
  clan: 'Tremere',
  characterClass: 'Arcanista',
  level: 10,
  isPrimary: true,
  hp: { current: 22, max: 22 },
  blood: { current: 10, max: 12 },
  mana: { current: 14, max: 14 },
  will: { current: 6, max: 6 },
  xp: { current: 100, toNext: 1550 },
  balanceStats: { forca: 2, destreza: 2, vigor: 3, inteligencia: 4, raciocinio: 3, carisma: 2, ocultismo: 2 },
  pendingRewards: {
    attributePoints: 1,
    aptitudePoints: 2,
    pendingPrimarySubclass: true,
    pendingSecondarySubclass: true,
  },
  unlockedSpeciesTraitTiers: [1, 2],
  createdSkills: [
    { id: 'sk-1', name: 'Lança Sanguínea', die: '1d8', attribute: 'inteligencia', attributeMod: 4, howItWorks: 'Perfura o alvo.', origin: 'player' },
    { id: 'sk-2', name: 'Escudo de Névoa', die: '1d6', attribute: 'raciocinio', attributeMod: 3, howItWorks: 'Protege contra golpes.', origin: 'player' },
  ],
  inventory: [],
}

describe('Funcionalidades 2 — Etapa 6 UI: Limite de Habilidades, Recompensas, Traços de Espécie, Combate em Fases e Atendimento NPC', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('CreatedSkillsPanel exibe contador Habilidades: X / 2 no Nv 0, trava botão ao atingir limite e exibe modo (legado)', () => {
    const onChange = vi.fn()
    const baseSkill = (id: string, name: string) => ({
      id,
      name,
      die: '1d8',
      attribute: 'forca',
      attributeMod: 1,
      howItWorks: 'Golpe.',
      origin: 'player' as const,
    })
    const { rerender } = wrap(
      <CreatedSkillsPanel
        characterLevel={0}
        skills={[baseSkill('a1', 'Golpe 1'), baseSkill('a2', 'Golpe 2')]}
        onChange={onChange}
      />,
    )

    expect(screen.getByText(/Habilidades:\s*2 de 2/i)).toBeTruthy()
    const createBtn = screen.getByRole('button', { name: /Criar Habilidade/i }) as HTMLButtonElement
    expect(createBtn.disabled).toBe(true)

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MemoryRouter>
            <CreatedSkillsPanel
              characterLevel={0}
              skills={[baseSkill('a1', 'Golpe 1'), baseSkill('a2', 'Golpe 2'), baseSkill('a3', 'Golpe 3')]}
              onChange={onChange}
            />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    )
    expect(screen.getByText(/3 de 2 — legado/i)).toBeTruthy()
    expect(screen.getByText('Golpe 3')).toBeTruthy()
  })

  it('PendingRewardsBanner exibe botões visuais para Atributo, Aptidão e Subclasses e envia spendCharacterPendingReward', async () => {
    const spendSpy = vi.spyOn(api, 'spendCharacterPendingReward').mockResolvedValue({
      ...CHAR_WITH_REWARDS,
      balanceStats: { ...CHAR_WITH_REWARDS.balanceStats, vigor: 4 },
      pendingRewards: { ...CHAR_WITH_REWARDS.pendingRewards!, attributePoints: 0 },
    })

    wrap(<PendingRewardsBanner character={CHAR_WITH_REWARDS} onOpenSkillsTab={vi.fn()} />)

    expect(screen.getAllByText(/Habilidades · 2 de 7/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: /Escolher 1ª Subclasse — Nível 5/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Escolher 2ª Subclasse — Nível 10/i })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /\+1 Atributo/i }))
    fireEvent.click(screen.getByRole('button', { name: /Aplicar \+1 em Vigor/i }))

    await waitFor(() => {
      expect(spendSpy).toHaveBeenCalledWith('char-f2-1', { kind: 'attribute', attributeKey: 'vigor' })
    })
  })

  it('SpeciesTraitsPanel exibe os 4 graus (Nv 1, 7, 14, 18) e a linha de progressão oficial de 0 a 20', () => {
    wrap(
      <SpeciesTraitsPanel
        character={{
          ...CHAR_WITH_REWARDS,
          level: 14,
          unlockedSpeciesTraitTiers: [1, 2, 3],
        }}
      />,
    )

    expect(screen.getByText(/Grau 1 · Nível 1/i)).toBeTruthy()
    expect(screen.getByText(/Grau 2 · Nível 7/i)).toBeTruthy()
    expect(screen.getByText(/Grau 3 · Nível 14/i)).toBeTruthy()
    expect(screen.getByText(/Grau 4 · Nível 18/i)).toBeTruthy()
    expect(screen.getByText(/Despertar do Sangue/i)).toBeTruthy()
    expect(screen.getByText(/Linha de Progressão Oficial — Nível 0 ao 20/i)).toBeTruthy()
  })

  it('PhasedCombatPlayerBar exibe barra fixa, estado Aguardando reação, Rolar Dano metade inteira e Concluir minha vez', () => {
    const threat: SceneThreat = {
      id: 'th-boss',
      name: 'Senhor das Cinzas',
      hpCurrent: 70,
      hpMax: 80,
      manaCurrent: 10,
      manaMax: 10,
      ca: 13,
      threatLevel: 'boss',
      hasPhase2: true,
      activePhase: 1,
    }
    const baseCombat: PhasedCombatState = {
      active: true,
      round: 1,
      phase: 'players_phase',
      playerOrder: [
        { characterId: 'char-f2-1', characterName: 'Selene', displayName: 'Jogadora', done: false },
        { characterId: 'char-f2-2', characterName: 'Dante', displayName: 'Aliado', done: false },
      ],
      activePlayerIndex: 0,
      threatReactions: { 'th-boss': { current: 2, max: 3, tier: 'boss' } },
      pendingAttack: {
        id: 'atk-1',
        attackerCharacterId: 'char-f2-1',
        attackerName: 'Selene',
        targetThreatId: 'th-boss',
        targetThreatName: 'Senhor das Cinzas',
        weaponName: 'Espada',
        hitRoll: 15,
        hitBonus: 2,
        hitTotal: 17,
        targetCa: 13,
        status: 'awaiting_reaction',
        createdAt: '2026-01-01T18:00:00.000Z',
      },
      threatAttacksLog: [],
      updatedAt: '2026-01-01T18:00:00.000Z',
    }

    const { rerender } = wrap(
      <PhasedCombatPlayerBar
        sessionId="sess-1"
        phasedCombat={baseCombat}
        threats={[threat]}
        myCharacter={CHAR_WITH_REWARDS}
        partyConditions={[]}
      />,
    )

    expect(screen.getByText(/Round 1/i)).toBeTruthy()
    expect(screen.getByText(/Aguardando reação do oponente/i)).toBeTruthy()
    expect(screen.getByText(/Reações do Oponente: 2 de 3/i)).toBeTruthy()

    const readyCombat: PhasedCombatState = {
      ...baseCombat,
      pendingAttack: {
        ...baseCombat.pendingAttack!,
        status: 'ready_for_damage',
        reactionDecision: 'defend',
        damageHalf: true,
      },
    }
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MemoryRouter>
            <PhasedCombatPlayerBar
              sessionId="sess-1"
              phasedCombat={readyCombat}
              threats={[threat]}
              myCharacter={CHAR_WITH_REWARDS}
              partyConditions={[]}
            />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    )

    expect(screen.getByText(/metade inteira/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Rolar Dano/i })).toBeTruthy()

    const doneAttackCombat: PhasedCombatState = {
      ...baseCombat,
      pendingAttack: { ...baseCombat.pendingAttack!, status: 'resolved', summary: 'Dano aplicado.' },
    }
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MemoryRouter>
            <PhasedCombatPlayerBar
              sessionId="sess-1"
              phasedCombat={doneAttackCombat}
              threats={[threat]}
              myCharacter={CHAR_WITH_REWARDS}
              partyConditions={[]}
            />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    )
    expect(screen.getByRole('button', { name: /Concluir minha vez/i })).toBeTruthy()
  })

  it('PhasedCombatNarratorPanel trava reações com 0/N e NpcCareModal exibe NPCs especialistas sem JSON', () => {
    const threat: SceneThreat = {
      id: 'th-1',
      name: 'Vampiro Ancião',
      hpCurrent: 50,
      hpMax: 50,
      manaCurrent: 8,
      manaMax: 8,
      ca: 13,
      threatLevel: 'elite',
    }
    const combatNoReactions: PhasedCombatState = {
      active: true,
      round: 2,
      phase: 'players_phase',
      playerOrder: [{ characterId: 'c1', characterName: 'Aldric', displayName: 'P1', done: false }],
      activePlayerIndex: 0,
      threatReactions: { 'th-1': { current: 0, max: 2, tier: 'elite' } },
      pendingAttack: {
        id: 'atk-2',
        attackerCharacterId: 'c1',
        attackerName: 'Aldric',
        targetThreatId: 'th-1',
        targetThreatName: 'Vampiro Ancião',
        weaponName: 'Machado',
        hitRoll: 16,
        hitBonus: 2,
        hitTotal: 18,
        targetCa: 13,
        status: 'awaiting_reaction',
        createdAt: '2026-01-01T18:00:00.000Z',
      },
      threatAttacksLog: [],
      updatedAt: '2026-01-01T18:00:00.000Z',
    }

    wrap(
      <>
        <PhasedCombatNarratorPanel
          sessionId="sess-1"
          phasedCombat={combatNoReactions}
          threats={[threat]}
          seats={[{ characterId: 'c1', characterName: 'Aldric', displayName: 'P1', email: 'p1@ci.local', joinedAt: '2026-01-01T18:00:00.000Z' }]}
        />
        <NpcCareModal
          open
          sessionId="sess-1"
          seatedRows={[
            {
              characterId: 'c1',
              characterName: 'Aldric',
              displayName: 'P1',
              species: 'Humano',
              hp: { current: 12, max: 20 },
              effects: [{ id: 'ef-1', conditionKey: 'amaldicoado', name: 'Amaldiçoado', persistent: true }],
            },
          ]}
          onClose={vi.fn()}
          onDone={vi.fn()}
        />
      </>,
    )

    expect(screen.getByText(/Ataque Recebido/i)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Desviar/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Defender/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Rebater/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Aceitar Golpe/i }) as HTMLButtonElement).disabled).toBe(false)

    // NpcCareModal exibe atendimento visual sem JSON
    expect(screen.getByText(/Atendimento e Purificação por NPC/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Confirmar Atendimento/i })).toBeTruthy()
  })
})
