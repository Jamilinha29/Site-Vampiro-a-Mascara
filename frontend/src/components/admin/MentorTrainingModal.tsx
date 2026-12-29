import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ScheduledSession } from '../../types/sessionsAndCatalog'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { NAMED_CRAFT_MENTORS, isMentorNpcEntity } from '../../lib/rpgRulesEngine'
import { useToast } from '../ui/useToast'

type Props = {
  open: boolean
  session: ScheduledSession
  onClose: () => void
  onTrained?: (summary: string) => void
}

export function MentorTrainingModal(props: Props) {
  if (!props.open) return null
  return <MentorTrainingModalBody {...props} />
}

function MentorTrainingModalBody({ session, onClose, onTrained }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(true, onClose, dialogRef)
  const seats = useMemo(() => (session.seats ?? []).filter((s) => !s.leftAt), [session.seats])

  const { data: npcs = [] } = useQuery({
    queryKey: adminQueryKeys.entities('npc'),
    queryFn: () => api.adminListEntities('npc'),
  })

  const mentorOptions = useMemo(() => {
    const out: Array<{ id: string; name: string; subtitle: string }> = []
    const seen = new Set<string>()
    for (const npc of npcs) {
      if (!isMentorNpcEntity(npc)) continue
      const k = npc.name.trim().toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({
        id: npc.id,
        name: npc.name,
        subtitle: npc.mentorSpecialties?.join(', ') || 'NPC Mentor do Acervo',
      })
    }
    for (const preset of NAMED_CRAFT_MENTORS) {
      const k = preset.name.trim().toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({
        id: preset.id,
        name: preset.name,
        subtitle: `${preset.specialtyHint} (${preset.family})`,
      })
    }
    for (const npc of npcs) {
      const k = npc.name.trim().toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({
        id: npc.id,
        name: npc.name,
        subtitle: 'NPC da Crônica',
      })
    }
    return out
  }, [npcs])

  const [characterId, setCharacterId] = useState<string>(() => seats[0]?.characterId ?? '')
  const [craftKey, setCraftKey] = useState('')
  const [mentorId, setMentorId] = useState<string>(() => mentorOptions[0]?.id ?? 'mentor-borin')
  const [action, setAction] = useState<'knowledge' | 'level_up' | 'unlock_recipe'>('level_up')
  const [knowledgeDelta, setKnowledgeDelta] = useState(2)
  const [recipeName, setRecipeName] = useState('')
  const [costCoin, setCostCoin] = useState<'gold' | 'silver' | 'copper'>('silver')
  const [costAmount, setCostAmount] = useState(0)

  const selectedMentor = mentorOptions.find((m) => m.id === mentorId) ?? mentorOptions[0]

  const trainMutation = useMutation({
    mutationFn: () => {
      if (!characterId) throw new Error('Selecione o personagem.')
      if (!selectedMentor) throw new Error('Selecione o NPC Mentor.')
      return api.adminTrainWithMentor(session.id, {
        characterId,
        craftKey: craftKey.trim() || undefined,
        mentorNpcId: selectedMentor.id,
        mentorName: selectedMentor.name,
        action,
        knowledgeDelta: Math.max(1, Math.floor(knowledgeDelta)),
        recipeKey:
          action === 'unlock_recipe'
            ? recipeName
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
            : undefined,
        recipeName: action === 'unlock_recipe' ? recipeName.trim() : undefined,
        costCoin: costAmount > 0 ? costCoin : undefined,
        costAmount: costAmount > 0 ? Math.floor(costAmount) : undefined,
      })
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: adminQueryKeys.playerCharacters })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', session.id] })
      void qc.invalidateQueries({ queryKey: ['session-live-state', session.id] })
      void qc.invalidateQueries({ queryKey: ['me-profile'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      push(res.summary, 'success')
      onTrained?.(res.summary)
      onClose()
    },
    onError: (err: Error) => push(err.message || 'Falha ao registrar treino.', 'error'),
  })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mentor-train-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="mesa-panel max-h-[90dvh] w-full max-w-xl space-y-4 overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-secondary">Maestria de Ofício · Nível 0 a 5</p>
            <h2 id="mentor-train-title" className="font-serif text-xl text-on-surface">
              Registrar Treino com Mentor
            </h2>
          </div>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs uppercase text-on-surface-variant">
            Personagem
            <select
              className="input-feudal mt-1 w-full text-xs normal-case"
              value={characterId}
              onChange={(e) => setCharacterId(e.target.value)}
            >
              <option value="">Selecionar personagem…</option>
              {seats.map((s) => (
                <option key={s.characterId} value={s.characterId}>
                  {s.characterName} ({s.displayName})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs uppercase text-on-surface-variant">
            Especialidade (vazio = Principal)
            <input
              className="input-feudal mt-1 w-full text-xs normal-case"
              placeholder="Ex: Ferreiro, Herbalista, Alquimista…"
              value={craftKey}
              onChange={(e) => setCraftKey(e.target.value)}
            />
          </label>
        </div>

        <label className="block text-xs uppercase text-on-surface-variant">
          NPC Mentor da especialidade
          <select
            className="input-feudal mt-1 w-full text-xs normal-case"
            value={mentorId}
            onChange={(e) => setMentorId(e.target.value)}
          >
            {mentorOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {m.subtitle}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ['level_up', 'Subir Nível', 'Promove Nv.0→5 validando o nível mínimo do personagem.'],
              ['knowledge', 'Conhecimento', 'Concede pontos práticos de estudo com o mentor.'],
              ['unlock_recipe', 'Receita Secreta', 'Desbloqueia uma receita exclusiva do mentor.'],
            ] as const
          ).map(([id, label, desc]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAction(id)}
              className={`rounded-lg border p-2.5 text-left transition ${
                action === id
                  ? 'border-secondary bg-secondary/15 text-on-surface'
                  : 'border-outline-variant/40 bg-surface-container-low/40 text-on-surface-variant'
              }`}
            >
              <p className="font-serif text-xs font-semibold text-on-surface">{label}</p>
              <p className="mt-0.5 text-[10px] leading-snug">{desc}</p>
            </button>
          ))}
        </div>

        {action === 'knowledge' ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Pontos de conhecimento (inteiro)
            <input
              type="number"
              min={1}
              max={20}
              className="input-feudal mt-1 w-32 pl-2 text-xs normal-case"
              value={knowledgeDelta}
              onChange={(e) => setKnowledgeDelta(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
            />
          </label>
        ) : null}

        {action === 'unlock_recipe' ? (
          <label className="block text-xs uppercase text-on-surface-variant">
            Nome da receita secreta
            <input
              className="input-feudal mt-1 w-full text-xs normal-case"
              placeholder="Ex: Têmpera de Aço Negro, Destilação de Beladona Pura…"
              value={recipeName}
              onChange={(e) => setRecipeName(e.target.value)}
            />
          </label>
        ) : null}

        <div className="space-y-1.5 rounded border border-outline-variant/35 bg-surface-container-low/40 p-3">
          <div className="grid grid-cols-2 items-end gap-3">
            <label className="block min-w-0 text-[11px] uppercase text-on-surface-variant">
              Valor
              <input
                type="number"
                min={0}
                max={10000}
                className="input-feudal mt-1 w-full pl-2 text-xs normal-case"
                value={costAmount}
                onChange={(e) => setCostAmount(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              />
            </label>
            <label className="block min-w-0 text-[11px] uppercase text-on-surface-variant">
              Moeda
              <select
                className="input-feudal mt-1 w-full text-xs normal-case"
                value={costCoin}
                onChange={(e) => setCostCoin(e.target.value as 'gold' | 'silver' | 'copper')}
              >
                <option value="copper">Bronze</option>
                <option value="silver">Prata</option>
                <option value="gold">Ouro</option>
              </select>
            </label>
          </div>
          <p className="text-[11px] text-on-surface-variant">
            Custo opcional de instrução. Informe 0 para treino gratuito.
          </p>
        </div>

        <div className="flex justify-end gap-2 border-t border-outline-variant/30 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={
              !characterId ||
              (action === 'unlock_recipe' && !recipeName.trim()) ||
              trainMutation.isPending
            }
            onClick={() => trainMutation.mutate()}
          >
            {trainMutation.isPending ? 'Registrando…' : 'Confirmar treino'}
          </button>
        </div>
      </div>
    </div>
  )
}
