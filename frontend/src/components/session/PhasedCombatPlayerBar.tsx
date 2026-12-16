import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import {
  describeConditionCurePaths,
  isPersistentCondition,
  itemCanRemoveCondition,
  skillCanRemoveCondition,
} from '../../lib/valdombraRules'
import type {
  PartyConditionSeat,
  PhasedCombatState,
  SceneThreat,
} from '../../types/chronicle'
import type { ProfileCharacterSummary } from '../../types/profile'
import { useToast } from '../ui/useToast'

type Props = {
  sessionId: string
  phasedCombat: PhasedCombatState | null | undefined
  threats: SceneThreat[]
  myCharacter: ProfileCharacterSummary | null | undefined
  partyConditions: PartyConditionSeat[]
  disabled?: boolean
}

export function PhasedCombatPlayerBar({
  sessionId,
  phasedCombat,
  threats,
  myCharacter,
  partyConditions,
  disabled,
}: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [selectedThreatId, setSelectedThreatId] = useState('')
  const [hitRollInput, setHitRollInput] = useState(14)
  const [damageInput, setDamageInput] = useState(8)
  const [busy, setBusy] = useState(false)
  const [treatTarget, setTreatTarget] = useState<PartyConditionSeat | null>(null)

  const companionsWithPersistent = partyConditions.filter((seat) =>
    seat.effects.some((eff) => isPersistentCondition(eff)),
  )

  const active = Boolean(phasedCombat?.active)
  const activeSlot = active ? phasedCombat!.playerOrder[phasedCombat!.activePlayerIndex] : null
  const isMyTurn = Boolean(
    active &&
      phasedCombat!.phase === 'players_phase' &&
      myCharacter &&
      activeSlot?.characterId === myCharacter.id,
  )
  const pendingAttack = phasedCombat?.pendingAttack ?? null
  const isMyPendingAttack = Boolean(
    pendingAttack && myCharacter && pendingAttack.attackerCharacterId === myCharacter.id,
  )

  const targetThreatId = selectedThreatId || threats[0]?.id || ''
  const targetReactions = targetThreatId ? phasedCombat?.threatReactions[targetThreatId] : null
  const firstReactionEntry = active ? Object.values(phasedCombat!.threatReactions)[0] : null
  const shownReactions = targetReactions ?? firstReactionEntry

  const equippedWeapon = myCharacter?.inventory?.find((i) => i.category === 'weapon' && i.equipped)
  const hitBonus = Math.trunc(myCharacter?.balanceStats?.forca ?? myCharacter?.balanceStats?.destreza ?? 0)

  async function handleAttackRoll() {
    if (!targetThreatId || busy) return
    setBusy(true)
    try {
      await api.playerSubmitAttackRoll(sessionId, {
        targetThreatId,
        weaponName: equippedWeapon?.name || 'Ataque com Arma',
        weaponType: equippedWeapon?.weaponType ?? null,
        hitRoll: Math.trunc(hitRollInput),
        hitAttribute: equippedWeapon?.attackAttribute || 'Força',
        hitBonus,
      })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      push('Acerto enviado! Aguardando reação do oponente…', 'info')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível rolar acerto.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleDamageRoll() {
    if (busy) return
    setBusy(true)
    try {
      const res = await api.playerRollCombatDamage(sessionId, {
        rawDamage: Math.max(0, Math.trunc(damageInput)),
      })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      push(`Dano aplicado: ${res.finalDamage} HP!`, 'success')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível aplicar dano.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleEndTurn() {
    if (busy) return
    setBusy(true)
    try {
      const res = await api.playerEndCombatTurn(sessionId)
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      push(
        res.roundCompleted
          ? `Round encerrado! Iniciando Round ${res.phasedCombat.round}.`
          : 'Sua vez foi concluída.',
        'success',
      )
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível concluir a vez.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!active && companionsWithPersistent.length === 0) return null

  return (
    <div className="space-y-3">
      {active && phasedCombat ? (
        <section
          aria-label="Combate por Rounds em Fases"
          className="rounded-lg border border-primary/50 bg-surface-container-high/80 p-4 shadow-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-serif text-sm font-semibold text-on-surface">
              Round {phasedCombat.round} •{' '}
              {phasedCombat.phase === 'threat_phase'
                ? 'Fase da Ameaça (Turno do Monstro / NPC)'
                : `Fase dos Jogadores (${phasedCombat.activePlayerIndex + 1}/${Math.max(1, phasedCombat.playerOrder.length)}) • Vez de ${activeSlot?.characterName ?? '—'}`}
              {shownReactions
                ? ` • Reações do Oponente: ${shownReactions.current}/${shownReactions.max}`
                : ''}
            </p>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                isMyTurn
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-surface-container text-on-surface-variant'
              }`}
            >
              {isMyTurn ? 'Sua vez!' : 'Aguardando'}
            </span>
          </div>

          {isMyPendingAttack && pendingAttack?.status === 'awaiting_reaction' ? (
            <p className="mt-2 rounded border border-secondary/40 bg-secondary/10 px-3 py-2 text-xs text-secondary">
              Aguardando reação do oponente... (Acerto {pendingAttack.hitTotal} contra {pendingAttack.targetThreatName})
            </p>
          ) : null}

          {isMyPendingAttack && pendingAttack?.status === 'ready_for_damage' ? (
            <div className="mt-3 flex flex-wrap items-end gap-2 rounded border border-emerald-500/40 bg-emerald-500/10 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-emerald-300">
                  Reação resolvida! {pendingAttack.summary}
                </p>
                {pendingAttack.damageHalf ? (
                  <p className="text-[11px] text-secondary">
                    O oponente defendeu: o dano final será reduzido pela metade inteira.
                  </p>
                ) : null}
              </div>
              <label className="text-[11px] text-on-surface-variant">
                Dano rolado
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="input-feudal mt-1 w-20 text-xs"
                  value={damageInput}
                  onChange={(e) => setDamageInput(Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
                />
              </label>
              <button
                type="button"
                className="btn-primary text-xs"
                disabled={busy || disabled}
                onClick={() => void handleDamageRoll()}
              >
                Rolar Dano
              </button>
            </div>
          ) : null}

          {isMyPendingAttack && (pendingAttack?.status === 'negated' || pendingAttack?.status === 'resolved') ? (
            <p className="mt-2 rounded border border-outline-variant/40 bg-surface px-3 py-2 text-xs text-on-surface">
              {pendingAttack.summary}
            </p>
          ) : null}

          {isMyTurn && (!pendingAttack || pendingAttack.status === 'resolved' || pendingAttack.status === 'negated') ? (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              {threats.length > 0 ? (
                <>
                  <label className="text-[11px] text-on-surface-variant">
                    Alvo
                    <select
                      className="input-feudal mt-1 text-xs normal-case"
                      value={targetThreatId}
                      onChange={(e) => setSelectedThreatId(e.target.value)}
                    >
                      {threats.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} (HP {t.hpCurrent}/{t.hpMax})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] text-on-surface-variant">
                    Dado 1d20 (+{hitBonus})
                    <input
                      type="number"
                      min={1}
                      max={20}
                      step={1}
                      className="input-feudal mt-1 w-20 text-xs"
                      value={hitRollInput}
                      onChange={(e) => setHitRollInput(Math.max(1, Math.min(20, Math.trunc(Number(e.target.value) || 1))))}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-primary text-xs"
                    disabled={busy || disabled}
                    onClick={() => void handleAttackRoll()}
                  >
                    Rolar Acerto ({equippedWeapon?.name || 'Arma'})
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="btn-secondary text-xs"
                disabled={busy || disabled}
                onClick={() => void handleEndTurn()}
              >
                Concluir minha vez
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {companionsWithPersistent.length > 0 ? (
        <section
          aria-label="Condições persistentes no grupo"
          className="rounded-lg border border-outline-variant/45 bg-surface-container-low/60 p-3"
        >
          <p className="font-label-sm text-[10px] text-secondary uppercase">
            Cuidados no Grupo · Condições Persistentes
          </p>
          <ul className="mt-2 space-y-2">
            {companionsWithPersistent.map((seat) => (
              <li
                key={seat.characterId}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/30 bg-surface px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-on-surface">{seat.characterName}: </span>
                  <span className="text-primary">
                    {seat.effects
                      .filter((e) => isPersistentCondition(e))
                      .map((e) => e.name)
                      .join(', ')}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-secondary px-2.5 py-1 text-[11px]"
                  disabled={disabled}
                  onClick={() => setTreatTarget(seat)}
                >
                  {seat.isMe ? 'Usar Consumível' : 'Tratar Aliado'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {treatTarget && myCharacter ? (
        <TreatAllyModal
          sessionId={sessionId}
          target={treatTarget}
          myCharacter={myCharacter}
          onClose={() => setTreatTarget(null)}
        />
      ) : null}
    </div>
  )
}

function TreatAllyModal({
  sessionId,
  target,
  myCharacter,
  onClose,
}: {
  sessionId: string
  target: PartyConditionSeat
  myCharacter: ProfileCharacterSummary
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const persistentEffects = target.effects.filter((e) => isPersistentCondition(e))
  const [conditionId, setConditionId] = useState(persistentEffects[0]?.id ?? '')
  const [method, setMethod] = useState<'ally_skill' | 'consumable'>(target.isMe ? 'consumable' : 'ally_skill')
  const [skillId, setSkillId] = useState('')
  const [itemId, setItemId] = useState('')
  const [busy, setBusy] = useState(false)

  const selectedCondition = persistentEffects.find((e) => e.id === conditionId) ?? persistentEffects[0]
  const compatibleSkills = selectedCondition
    ? (myCharacter.createdSkills ?? []).filter((sk) => skillCanRemoveCondition(sk, selectedCondition))
    : []
  const compatibleItems = selectedCondition
    ? (myCharacter.inventory ?? []).filter((it) => itemCanRemoveCondition(it, selectedCondition))
    : []

  const chosenSkillId = skillId || compatibleSkills[0]?.id || ''
  const chosenItemId = itemId || compatibleItems[0]?.id || ''

  async function handleConfirm() {
    if (!selectedCondition || busy) return
    setBusy(true)
    try {
      const res = await api.playerTreatAlly(sessionId, {
        targetCharacterId: target.characterId,
        conditionId: selectedCondition.id,
        method,
        ...(method === 'ally_skill' ? { skillId: chosenSkillId } : { itemId: chosenItemId }),
      })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push(
        `Condição removida de ${target.characterName} (${res.usedSkillName || res.consumedItemName || method}).`,
        'success',
      )
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível tratar a condição.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="card-surface w-full max-w-md space-y-4 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Condições Persistentes</p>
            <h2 className="font-serif text-lg text-on-surface">
              {target.isMe ? 'Usar Consumível Curativo' : `Tratar Aliado · ${target.characterName}`}
            </h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <label className="block text-xs uppercase text-on-surface-variant">
          Condição persistente
          <select
            className="input-feudal mt-1 w-full normal-case"
            value={conditionId}
            onChange={(e) => setConditionId(e.target.value)}
          >
            {persistentEffects.map((eff) => (
              <option key={eff.id} value={eff.id}>
                {eff.name}
              </option>
            ))}
          </select>
        </label>

        {selectedCondition ? (
          <p className="text-[11px] text-on-surface-variant">
            {describeConditionCurePaths(selectedCondition)}
          </p>
        ) : null}

        {!target.isMe ? (
          <div className="flex gap-2">
            <button
              type="button"
              className={`tab-feudal flex-1 text-xs ${method === 'ally_skill' ? 'tab-feudal--active' : ''}`}
              onClick={() => setMethod('ally_skill')}
            >
              Habilidade ({compatibleSkills.length})
            </button>
            <button
              type="button"
              className={`tab-feudal flex-1 text-xs ${method === 'consumable' ? 'tab-feudal--active' : ''}`}
              onClick={() => setMethod('consumable')}
            >
              Consumível ({compatibleItems.length})
            </button>
          </div>
        ) : null}

        {method === 'ally_skill' ? (
          compatibleSkills.length > 0 ? (
            <label className="block text-xs uppercase text-on-surface-variant">
              Habilidade compatível
              <select
                className="input-feudal mt-1 w-full normal-case"
                value={chosenSkillId}
                onChange={(e) => setSkillId(e.target.value)}
              >
                {compatibleSkills.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.name} {sk.manaCost ? `(Mana ${sk.manaCost})` : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-xs text-primary">
              Nenhuma habilidade compatível encontrada na sua ficha para esta condição.
            </p>
          )
        ) : compatibleItems.length > 0 ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Item consumível no inventário
            <select
              className="input-feudal mt-1 w-full normal-case"
              value={chosenItemId}
              onChange={(e) => setItemId(e.target.value)}
            >
              {compatibleItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} {it.quantity && it.quantity > 1 ? `(x${it.quantity})` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-xs text-primary">
            Nenhum consumível compatível no inventário. Recorra a um aliado ou atendimento de NPC especialista.
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={busy || (method === 'ally_skill' ? !chosenSkillId : !chosenItemId)}
            onClick={() => void handleConfirm()}
          >
            {busy ? 'Aplicando…' : 'Confirmar Tratamento'}
          </button>
        </div>
      </div>
    </div>
  )
}
