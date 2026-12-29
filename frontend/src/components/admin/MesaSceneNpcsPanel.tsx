import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ChronicleEntity, NpcMissionOffer, SceneNpc, SessionHandout } from '../../types/sessionsAndCatalog'
import {
  CRAFT_DISCOUNT_BASE_PERCENT,
  CRAFT_DISCOUNT_ELIGIBLE_FAMILIES,
  CRAFT_DISCOUNT_MAX_PERCENT,
  NPC_AFFINITY_LABELS,
  type NpcAttitude,
  type NpcCombatAlignment,
  type NpcNarrativeRole,
} from '../../lib/rpgRulesEngine'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { CreatureCombatSheetModal } from './CreatureCombatSheetModal'

type Props = {
  sessionId: string
  live: boolean
  npcs: SceneNpc[]
  npcMissions?: NpcMissionOffer[]
  layout?: 'embedded' | 'standalone'
}

export function MesaSceneNpcsPanel({ sessionId, live, npcs, npcMissions = [], layout = 'embedded' }: Props) {
  const qc = useQueryClient()
  const [pickId, setPickId] = useState('')
  const [inspectEntity, setInspectEntity] = useState<ChronicleEntity | null>(null)
  const [missionNpcId, setMissionNpcId] = useState<string | null>(null)
  const [missionTitle, setMissionTitle] = useState('')
  const [missionDesc, setMissionDesc] = useState('')
  const [missionRewardSummary, setMissionRewardSummary] = useState('')
  const [missionRewardXp, setMissionRewardXp] = useState('')
  const [missionRewardBronze, setMissionRewardBronze] = useState('')
  const [missionDiscountFamily, setMissionDiscountFamily] = useState('')
  const [missionDiscountBase, setMissionDiscountBase] = useState(String(CRAFT_DISCOUNT_BASE_PERCENT))
  const [missionDiscountAffinity, setMissionDiscountAffinity] = useState('0')

  const { data: entities = [] } = useQuery({
    queryKey: adminQueryKeys.entities('npc'),
    queryFn: () => api.adminListEntities('npc'),
  })

  const publishedNpcs = entities.filter((e) => e.visibility === 'published')

  const invalidate = (handout: SessionHandout) => {
    qc.setQueryData(adminQueryKeys.mesaHandout(sessionId), handout)
    void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
    void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    void qc.invalidateQueries({ queryKey: ['session-live-brief', sessionId] })
  }

  const addNpc = useMutation({
    mutationFn: () => api.adminAddSceneNpc(sessionId, pickId),
    onSuccess: (handout) => {
      setPickId('')
      invalidate(handout)
    },
  })

  const removeNpc = useMutation({
    mutationFn: (npcId: string) => api.adminRemoveSceneNpc(sessionId, npcId),
    onSuccess: invalidate,
  })

  const updateNpcRole = useMutation({
    mutationFn: (vars: {
      npcId: string
      patch: {
        narrativeRole?: NpcNarrativeRole
        attitude?: NpcAttitude
        combatAlignment?: NpcCombatAlignment | null
      }
    }) => api.adminUpdateSceneNpcRole(sessionId, vars.npcId, vars.patch),
    onSuccess: (res) => invalidate(res.handout),
  })

  const offerMission = useMutation({
    mutationFn: (npc: SceneNpc) =>
      api.adminOfferNpcMission(sessionId, {
        npcId: npc.id,
        npcName: npc.name,
        title: missionTitle.trim(),
        description: missionDesc.trim(),
        rewardSummary: missionRewardSummary.trim() || undefined,
        rewardXp: missionRewardXp.trim() ? Number(missionRewardXp) : undefined,
        rewardBronze: missionRewardBronze.trim() ? Number(missionRewardBronze) : undefined,
        ...(missionDiscountFamily
          ? {
              rewardDiscountFamily: missionDiscountFamily,
              rewardDiscountBasePercent: Math.max(
                CRAFT_DISCOUNT_BASE_PERCENT,
                Math.min(CRAFT_DISCOUNT_MAX_PERCENT, Number(missionDiscountBase) || CRAFT_DISCOUNT_BASE_PERCENT),
              ),
              rewardDiscountAffinity: Math.max(0, Math.min(3, Number(missionDiscountAffinity) || 0)),
            }
          : {}),
      }),
    onSuccess: (res) => {
      setMissionNpcId(null)
      setMissionTitle('')
      setMissionDesc('')
      setMissionRewardSummary('')
      setMissionRewardXp('')
      setMissionRewardBronze('')
      setMissionDiscountFamily('')
      setMissionDiscountBase(String(CRAFT_DISCOUNT_BASE_PERCENT))
      setMissionDiscountAffinity('0')
      invalidate(res.handout)
    },
  })

  const completeMission = useMutation({
    mutationFn: (missionId: string) => api.adminCompleteNpcMission(sessionId, missionId),
    onSuccess: (res) => {
      invalidate(res.handout)
      void qc.invalidateQueries({ queryKey: ['me-profile'] })
    },
  })

  return (
    <div className={`space-y-4 ${layout === 'embedded' ? 'border-t border-outline-variant/30 pt-4' : ''}`}>
      <h3 className="font-label-sm text-xs text-secondary uppercase">NPCs em cena</h3>

      {live ? (
        <div className="inline-form-row sm:items-end">
          <label className="min-w-0 flex-1 text-xs uppercase text-on-surface-variant">
            Acervo de NPCs
            <select
              className="input-feudal mt-1 w-full py-2 text-sm normal-case"
              value={pickId}
              onChange={(e) => setPickId(e.target.value)}
            >
              <option value="">Selecionar NPC…</option>
              {publishedNpcs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                  {n.roleText ? ` · ${n.roleText}` : ''}
                  {n.lifeStatus === 'dead' ? ' · Morto' : ''}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn-secondary shrink-0 whitespace-nowrap text-xs sm:self-end"
            disabled={!pickId || addNpc.isPending}
            onClick={() => addNpc.mutate()}
          >
            Colocar em cena
          </button>
        </div>
      ) : null}

      {addNpc.isError ? <p className="text-xs text-primary">{(addNpc.error as Error).message}</p> : null}
      {removeNpc.isError ? <p className="text-xs text-primary">{(removeNpc.error as Error).message}</p> : null}
      {updateNpcRole.isError ? <p className="text-xs text-primary">{(updateNpcRole.error as Error).message}</p> : null}
      {offerMission.isError ? <p className="text-xs text-primary">{(offerMission.error as Error).message}</p> : null}

      {npcs.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Nenhum NPC ativo na cena.</p>
      ) : (
        <ul className="space-y-3">
          {npcs.map((n) => {
            const fullEntity = entities.find((e) => e.id === n.entityId) ?? null
            const role: NpcNarrativeRole = n.narrativeRole ?? 'social'
            const attitude: NpcAttitude = n.attitude ?? 'indiferente'
            return (
              <li key={n.id} className="rounded border border-outline-variant/40 bg-surface-container-lowest/40 p-3 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-serif text-base text-on-surface">{n.name}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {fullEntity ? (
                      <button
                        type="button"
                        className="btn-secondary text-xs"
                        onClick={() => setInspectEntity(fullEntity)}
                      >
                        Ficha de dados
                      </button>
                    ) : null}
                    {live && (role === 'quest_giver' || role === 'social') ? (
                      <button
                        type="button"
                        className="btn-secondary text-xs"
                        onClick={() => setMissionNpcId(missionNpcId === n.id ? null : n.id)}
                      >
                        {missionNpcId === n.id ? 'Fechar missão' : 'Oferecer missão'}
                      </button>
                    ) : null}
                    {live ? (
                      <button
                        type="button"
                        className="text-xs text-on-surface-variant hover:text-primary"
                        disabled={removeNpc.isPending}
                        onClick={() => removeNpc.mutate(n.id)}
                      >
                        Remover
                      </button>
                    ) : null}
                  </div>
                </div>
                {n.description ? (
                  <p className="text-xs leading-relaxed text-on-surface-variant">{n.description}</p>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="text-[10px] uppercase text-on-surface-variant">
                    Função narrativa
                    <select
                      aria-label={`Função narrativa de ${n.name}`}
                      className="input-feudal mt-0.5 w-full py-1 text-xs normal-case"
                      value={role}
                      disabled={!live || updateNpcRole.isPending}
                      onChange={(e) =>
                        updateNpcRole.mutate({
                          npcId: n.id,
                          patch: { narrativeRole: e.target.value as NpcNarrativeRole },
                        })
                      }
                    >
                      <option value="social">Somente conversa</option>
                      <option value="quest_giver">Doador de missão</option>
                      <option value="combatant">Combatente</option>
                    </select>
                  </label>
                  <label className="text-[10px] uppercase text-on-surface-variant">
                    Atitude em cena
                    <select
                      aria-label={`Atitude de ${n.name}`}
                      className="input-feudal mt-0.5 w-full py-1 text-xs normal-case"
                      value={attitude}
                      disabled={!live || updateNpcRole.isPending}
                      onChange={(e) =>
                        updateNpcRole.mutate({
                          npcId: n.id,
                          patch: { attitude: e.target.value as NpcAttitude },
                        })
                      }
                    >
                      <option value="amigavel">Amigável</option>
                      <option value="indiferente">Indiferente</option>
                      <option value="hostil">Hostil (sem combate automático)</option>
                    </select>
                  </label>
                  {role === 'combatant' ? (
                    <label className="text-[10px] uppercase text-on-surface-variant">
                      Alinhamento de combate
                      <select
                        aria-label={`Alinhamento de ${n.name}`}
                        className="input-feudal mt-0.5 w-full py-1 text-xs normal-case"
                        value={n.combatAlignment ?? 'enemy'}
                        disabled={!live || updateNpcRole.isPending}
                        onChange={(e) =>
                          updateNpcRole.mutate({
                            npcId: n.id,
                            patch: { combatAlignment: e.target.value as NpcCombatAlignment },
                          })
                        }
                      >
                        <option value="enemy">Adversário</option>
                        <option value="ally">Aliado</option>
                        <option value="neutral">Neutro</option>
                      </select>
                    </label>
                  ) : (
                    <div className="flex items-end text-[11px] text-on-surface-variant">
                      Fora de combate, XP e D5.
                    </div>
                  )}
                </div>

                {missionNpcId === n.id && live ? (
                  <form
                    className="space-y-2 rounded border border-secondary/40 bg-secondary/5 p-2.5 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!missionTitle.trim() || !missionDesc.trim()) return
                      offerMission.mutate(n)
                    }}
                  >
                    <p className="font-semibold text-secondary">Nova missão de {n.name}</p>
                    <input
                      aria-label="Título da missão do NPC"
                      className="input-feudal w-full py-1.5 text-xs normal-case"
                      placeholder="Título da missão"
                      value={missionTitle}
                      onChange={(e) => setMissionTitle(e.target.value)}
                    />
                    <textarea
                      aria-label="Descrição da missão do NPC"
                      className="input-feudal min-h-14 w-full py-1.5 text-xs normal-case"
                      placeholder="Objetivo, contexto e condições de conclusão…"
                      value={missionDesc}
                      onChange={(e) => setMissionDesc(e.target.value)}
                    />
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        aria-label="Resumo da recompensa"
                        className="input-feudal py-1 text-xs normal-case"
                        placeholder="Resumo recompensa"
                        value={missionRewardSummary}
                        onChange={(e) => setMissionRewardSummary(e.target.value)}
                      />
                      <input
                        aria-label="XP da missão"
                        type="number"
                        min={0}
                        className="input-feudal py-1 text-xs"
                        placeholder="XP opcional"
                        value={missionRewardXp}
                        onChange={(e) => setMissionRewardXp(e.target.value)}
                      />
                      <input
                        aria-label="Bronze da missão"
                        type="number"
                        min={0}
                        className="input-feudal py-1 text-xs"
                        placeholder="Bronze opcional"
                        value={missionRewardBronze}
                        onChange={(e) => setMissionRewardBronze(e.target.value)}
                      />
                    </div>
                    <div className="grid gap-2 border-t border-outline-variant/25 pt-2 sm:grid-cols-3">
                      <label className="text-[10px] uppercase text-on-surface-variant sm:col-span-1">
                        Desconto comercial (opcional)
                        <select
                          aria-label="Família com desconto comercial"
                          className="input-feudal mt-0.5 w-full py-1 text-xs normal-case"
                          value={missionDiscountFamily}
                          onChange={(e) => setMissionDiscountFamily(e.target.value)}
                        >
                          <option value="">Nenhum desconto</option>
                          {CRAFT_DISCOUNT_ELIGIBLE_FAMILIES.map((fam) => (
                            <option key={fam} value={fam}>
                              {fam}
                            </option>
                          ))}
                        </select>
                      </label>
                      {missionDiscountFamily ? (
                        <>
                          <label className="text-[10px] uppercase text-on-surface-variant">
                            % Base ({CRAFT_DISCOUNT_BASE_PERCENT}–{CRAFT_DISCOUNT_MAX_PERCENT}%)
                            <input
                              aria-label="Percentual base do desconto"
                              type="number"
                              min={CRAFT_DISCOUNT_BASE_PERCENT}
                              max={CRAFT_DISCOUNT_MAX_PERCENT}
                              className="input-feudal mt-0.5 w-full py-1 text-xs"
                              value={missionDiscountBase}
                              onChange={(e) => setMissionDiscountBase(e.target.value)}
                            />
                          </label>
                          <label className="text-[10px] uppercase text-on-surface-variant">
                            Afinidade NPC
                            <select
                              aria-label="Afinidade inicial ou bônus do NPC"
                              className="input-feudal mt-0.5 w-full py-1 text-xs normal-case"
                              value={missionDiscountAffinity}
                              onChange={(e) => setMissionDiscountAffinity(e.target.value)}
                            >
                              {NPC_AFFINITY_LABELS.map((lbl, idx) => (
                                <option key={lbl} value={String(idx)}>
                                  Nv. {idx} · {lbl}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      ) : (
                        <div className="flex items-end text-[10px] text-on-surface-variant sm:col-span-2">
                          Libera desconto progressivo (−5% até −15% com afinidade e maestria do ofício).
                        </div>
                      )}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" className="btn-secondary text-xs" onClick={() => setMissionNpcId(null)}>
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="btn-primary text-xs"
                        disabled={!missionTitle.trim() || !missionDesc.trim() || offerMission.isPending}
                      >
                        {offerMission.isPending ? 'Enviando…' : 'Oferecer aos jogadores'}
                      </button>
                    </div>
                  </form>
                ) : null}

                {(n.conditions ?? []).length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {(n.conditions ?? []).map((cond) => (
                      <span
                        key={cond.id}
                        className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                        title={cond.effectText || cond.name}
                      >
                        {cond.name}
                        {cond.remainingTurns != null ? ` · ${cond.remainingTurns}t` : ''}
                      </span>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {npcMissions.length > 0 ? (
        <div className="space-y-2 border-t border-outline-variant/30 pt-3">
          <p className="font-label-sm text-[10px] tracking-wider text-secondary uppercase">
            Missões de NPC ativas ({npcMissions.length})
          </p>
          <ul className="space-y-2 text-xs">
            {npcMissions.map((m) => (
              <li key={m.id} className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-serif font-semibold text-on-surface">{m.title}</span>
                    <span className="ml-2 text-[11px] text-on-surface-variant">({m.npcName})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-secondary/40 px-1.5 py-0.5 text-[10px] text-secondary">
                      {m.status === 'completed'
                        ? 'Concluída'
                        : m.status === 'accepted'
                          ? `Aceita (${m.acceptedByCharacterIds?.length ?? 0})`
                          : m.status === 'declined'
                            ? 'Recusada'
                            : 'Oferecida'}
                    </span>
                    {live && m.status !== 'completed' ? (
                      <button
                        type="button"
                        className="btn-primary px-2 py-0.5 text-[11px]"
                        disabled={completeMission.isPending}
                        onClick={() => completeMission.mutate(m.id)}
                      >
                        Concluir e premiar
                      </button>
                    ) : null}
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-on-surface-variant">{m.description}</p>
                {m.rewardDiscountFamily ? (
                  <p className="mt-1 text-[10px] font-medium text-success">
                    Desconto comercial: {m.rewardDiscountFamily} (base −{m.rewardDiscountBasePercent ?? CRAFT_DISCOUNT_BASE_PERCENT}%
                    {m.rewardDiscountAffinity ? ` · afinidade +${m.rewardDiscountAffinity}` : ''}, escala até −{CRAFT_DISCOUNT_MAX_PERCENT}%)
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <CreatureCombatSheetModal entity={inspectEntity} onClose={() => setInspectEntity(null)} />
    </div>
  )
}
