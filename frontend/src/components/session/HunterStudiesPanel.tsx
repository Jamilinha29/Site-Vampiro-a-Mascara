import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type HunterStudyDefinition, type HunterStudyEntry } from '../../services/api'
import {
  HUNTER_STUDY_SOURCE_LABELS,
  type HunterStudySourceType,
} from '../../lib/valdombraRules'
import type { ProfileCharacterSummary } from '../../types/profile'
import { useToast } from '../ui/useToast'

type Props = {
  character: ProfileCharacterSummary
  sessionId?: string
  readOnly?: boolean
  onCharacterUpdated?: (updated: ProfileCharacterSummary) => void
}

const ENTRY_STATUS_META: Record<HunterStudyEntry['status'], { label: string; tone: string }> = {
  in_progress: { label: 'Em estudo', tone: 'border-outline-variant/50 text-on-surface-variant' },
  submitted: { label: 'Enviado ao narrador', tone: 'border-secondary/60 bg-secondary/10 text-secondary' },
  needs_revision: { label: 'Complementação solicitada', tone: 'border-warning/60 bg-warning/15 text-warning' },
  approved: { label: 'Aprovado', tone: 'border-success/60 bg-success/15 text-success' },
  rejected: { label: 'Rejeitado', tone: 'border-primary/60 bg-primary/10 text-primary' },
}

export function HunterStudiesPanel({ character, sessionId, readOnly = false }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [activeStageKey, setActiveStageKey] = useState<string | null>(null)
  const [sourceType, setSourceType] = useState<HunterStudySourceType>('tomo')
  const [note, setNote] = useState('')

  const { data, isLoading, isError } = useQuery({
    queryKey: ['character-studies', character.id, sessionId ?? 'readonly'],
    queryFn: () => api.getCharacterStudies(character.id, sessionId),
  })

  const canSubmit = Boolean(sessionId && !readOnly && data?.canSubmitLive)

  const recordEvidence = useMutation({
    mutationFn: (payload: {
      studyId: string
      milestoneId: string
      sourceType: HunterStudySourceType
      note: string
      submitToNarrator: boolean
    }) => {
      if (!sessionId) throw new Error('Sessão ativa necessária para registrar estudos.')
      return api.recordHunterStudyEvidence(sessionId, {
        characterId: character.id,
        ...payload,
      })
    },
    onSuccess: (_res, vars) => {
      setNote('')
      setActiveStageKey(null)
      push(
        vars.submitToNarrator
          ? 'Evidência registrada e enviada ao narrador para avaliação.'
          : 'Evidência registrada no seu caderno de estudos.',
        'success',
      )
      void qc.invalidateQueries({ queryKey: ['character-studies', character.id] })
      if (sessionId) void qc.invalidateQueries({ queryKey: ['admin-hunter-studies', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const submitStudy = useMutation({
    mutationFn: (entryId: string) => {
      if (!sessionId) throw new Error('Sessão ativa necessária para enviar ao narrador.')
      return api.submitHunterStudy(sessionId, entryId, { characterId: character.id })
    },
    onSuccess: () => {
      push('Estudo enviado ao narrador para avaliação.', 'success')
      void qc.invalidateQueries({ queryKey: ['character-studies', character.id] })
      if (sessionId) void qc.invalidateQueries({ queryKey: ['admin-hunter-studies', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  if (isLoading) {
    return <p className="text-xs text-on-surface-variant">Abrindo caderno de estudos…</p>
  }

  if (isError || !data) {
    return (
      <p className="rounded border border-outline-variant/40 p-3 text-xs text-on-surface-variant">
        Não foi possível carregar o caderno de estudos neste momento.
      </p>
    )
  }

  const entryByKey = new Map<string, HunterStudyEntry>()
  for (const e of data.entries) {
    entryByKey.set(`${e.studyId}:${e.milestoneId}`, e)
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-outline-variant/45 bg-surface-container-low p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-label-sm text-[10px] tracking-widest text-secondary uppercase">
              Estudos de Caçador · Caderno Individual
            </p>
            <h3 className="font-serif text-base text-on-surface">
              {data.order ? data.order.orderName : 'Sem ordem de caçadores vinculada'}
            </h3>
          </div>
          {data.order ? (
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                data.order.preyApproved
                  ? 'border-success/50 bg-success/10 text-success'
                  : 'border-warning/50 bg-warning/10 text-warning'
              }`}
            >
              {data.order.preyApproved ? 'Presas autorizadas' : 'Aguardando aprovação de presas'}
            </span>
          ) : null}
        </div>
        {data.order?.sourcePreyText ? (
          <p className="mt-1 text-[11px] text-on-surface-variant">
            Presas declaradas da ordem: <strong className="text-on-surface">{data.order.sourcePreyText}</strong>
          </p>
        ) : null}
        {!canSubmit ? (
          <p className="mt-2 rounded border border-outline-variant/35 bg-surface-container-lowest/50 px-2.5 py-1.5 text-[11px] text-on-surface-variant">
            Modo somente leitura na ficha. Para registrar evidências de estudo e enviar ao narrador, use{' '}
            <strong>Mesa → Bestiário → Estudos</strong> durante a sessão ao vivo.
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-on-surface-variant">
            Abrir uma ficha do Bestiário não concede pontos automaticamente — registre evidências de jogo (tomos, rastros, observação, relatos ou mentoria) e envie ao narrador.
          </p>
        )}
      </div>

      {!data.order && data.entries.length === 0 && data.studyGrants.length === 0 ? (
        <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-4 text-xs text-on-surface-variant">
          Este personagem não pertence a uma ordem de caçadores mortais configurada para estudos de presas.
        </p>
      ) : null}

      {data.allowedTargets.length > 0 ? (
        <div className="rounded-lg border border-outline-variant/40 bg-surface-container-low/40 p-3 text-xs">
          <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
            Alvos autorizados para sua ordem ({data.allowedTargets.length})
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {data.allowedTargets.map((t) => (
              <li
                key={`${t.targetKind}:${t.targetId}`}
                className="rounded border border-outline-variant/40 bg-surface-container-lowest/60 px-2 py-0.5 text-[11px] text-on-surface"
              >
                {t.targetLabel}
                {t.creatureType ? ` · ${t.creatureType}` : t.targetKind === 'clue' ? ' · Pista/Condição' : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : data.order && !data.order.preyApproved ? (
        <p className="rounded border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          O narrador ainda precisa revisar e aprovar o vínculo de presas da sua ordem antes de liberar novos estudos.
        </p>
      ) : null}

      {data.definitions.length > 0 ? (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold tracking-wider text-secondary uppercase">
            Trilhas de Estudo ({data.definitions.length})
          </p>
          {data.definitions.map((def: HunterStudyDefinition) => (
            <section
              key={def.id}
              className="space-y-2.5 rounded-lg border border-outline-variant/45 bg-surface-container-low/50 p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-serif text-sm font-semibold text-on-surface">{def.targetLabel}</h4>
                <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] uppercase text-secondary">
                  {def.targetKind === 'monster' ? 'Criatura' : def.targetKind === 'category' ? 'Categoria' : 'Pista / Condição'}
                </span>
              </div>

              <ul className="space-y-2.5">
                {def.stages.map((stage) => {
                  const stageKey = `${def.id}:${stage.milestoneId}`
                  const entry = entryByKey.get(stageKey)
                  const statusMeta = entry ? ENTRY_STATUS_META[entry.status] : null
                  const isFormOpen = activeStageKey === stageKey
                  const isApproved = entry?.status === 'approved'

                  return (
                    <li
                      key={stage.milestoneId}
                      className="space-y-2 rounded border border-outline-variant/35 bg-surface-container-lowest/50 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-on-surface">{stage.title}</p>
                            {statusMeta ? (
                              <span className={`rounded border px-1.5 py-0 text-[10px] font-semibold ${statusMeta.tone}`}>
                                {statusMeta.label}
                              </span>
                            ) : (
                              <span className="rounded border border-outline-variant/35 px-1.5 py-0 text-[10px] text-on-surface-variant">
                                Não iniciado
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-on-surface-variant">{stage.requirementText}</p>
                          <p className="text-[11px] text-on-surface-variant">
                            Fontes aceitas:{' '}
                            {stage.acceptedSources.map((s) => HUNTER_STUDY_SOURCE_LABELS[s] ?? s).join(' · ')}
                          </p>
                          <p className="text-[11px] text-secondary">
                            Ganho ao aprovar: +{stage.pointsAmount}{' '}
                            {stage.relatedAptitudeKey
                              ? `em ${stage.relatedAptitudeKey} (ou fallback em ${stage.fallbackAttributeKey})`
                              : `em ${stage.fallbackAttributeKey}`}
                          </p>
                        </div>

                        {canSubmit && !isApproved ? (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className="btn-secondary px-2.5 py-1 text-[11px]"
                              onClick={() => {
                                if (isFormOpen) {
                                  setActiveStageKey(null)
                                } else {
                                  setActiveStageKey(stageKey)
                                  setSourceType(stage.acceptedSources[0] ?? 'tomo')
                                }
                              }}
                            >
                              {isFormOpen ? 'Fechar' : 'Registrar evidência'}
                            </button>
                            {entry &&
                            entry.evidences.length > 0 &&
                            (entry.status === 'in_progress' || entry.status === 'needs_revision') ? (
                              <button
                                type="button"
                                className="btn-primary px-2.5 py-1 text-[11px]"
                                disabled={submitStudy.isPending}
                                onClick={() => submitStudy.mutate(entry.id)}
                              >
                                Enviar ao narrador
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {entry?.narratorFeedback ? (
                        <p className="rounded border border-secondary/40 bg-secondary/10 px-2.5 py-1.5 text-[11px] text-on-surface">
                          <strong>Parecer do narrador:</strong> {entry.narratorFeedback}
                        </p>
                      ) : null}

                      {entry && entry.revealedDetails.length > 0 ? (
                        <div className="rounded border border-success/40 bg-success/10 p-2.5 text-[11px]">
                          <p className="font-semibold text-success">Descobertas individuais registradas:</p>
                          <ul className="mt-1 space-y-1 text-on-surface">
                            {entry.revealedDetails.map((d, idx) => (
                              <li key={`${d.field}-${idx}`}>
                                <strong>{d.label}:</strong> {d.content}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {entry && entry.evidences.length > 0 ? (
                        <div className="space-y-1">
                          <p className="text-[10px] font-semibold uppercase text-on-surface-variant">
                            Evidências registradas ({entry.evidences.length})
                          </p>
                          <ul className="space-y-1">
                            {entry.evidences.map((ev) => (
                              <li
                                key={ev.id}
                                className="rounded border border-outline-variant/25 px-2 py-1 text-[11px] text-on-surface-variant"
                              >
                                <strong className="text-on-surface">
                                  {HUNTER_STUDY_SOURCE_LABELS[ev.sourceType] ?? ev.sourceType}:
                                </strong>{' '}
                                {ev.note}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {isFormOpen && canSubmit ? (
                        <div className="space-y-2 rounded border border-secondary/40 bg-surface-container-low p-2.5">
                          <label className="block text-[11px] uppercase text-on-surface-variant">
                            Fonte do estudo
                            <select
                              aria-label={`Fonte do estudo para ${stage.title}`}
                              className="input-feudal mt-1 py-1 text-xs normal-case"
                              value={sourceType}
                              onChange={(e) => setSourceType(e.target.value as HunterStudySourceType)}
                            >
                              {stage.acceptedSources.map((s) => (
                                <option key={s} value={s}>
                                  {HUNTER_STUDY_SOURCE_LABELS[s] ?? s}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block text-[11px] uppercase text-on-surface-variant">
                            Evidência observada em jogo
                            <textarea
                              aria-label={`Evidência para ${stage.title}`}
                              className="input-feudal mt-1 min-h-16 text-xs normal-case"
                              value={note}
                              onChange={(e) => setNote(e.target.value)}
                              placeholder="Descreva o tomo consultado, rastros analisados, cena observada ou relato coletado…"
                            />
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className="btn-secondary px-2.5 py-1 text-xs"
                              disabled={note.trim().length < 3 || recordEvidence.isPending}
                              onClick={() =>
                                recordEvidence.mutate({
                                  studyId: def.id,
                                  milestoneId: stage.milestoneId,
                                  sourceType,
                                  note: note.trim(),
                                  submitToNarrator: false,
                                })
                              }
                            >
                              Salvar rascunho
                            </button>
                            <button
                              type="button"
                              className="btn-primary px-2.5 py-1 text-xs"
                              disabled={note.trim().length < 3 || recordEvidence.isPending}
                              onClick={() =>
                                recordEvidence.mutate({
                                  studyId: def.id,
                                  milestoneId: stage.milestoneId,
                                  sourceType,
                                  note: note.trim(),
                                  submitToNarrator: true,
                                })
                              }
                            >
                              Enviar ao narrador
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : data.order?.preyApproved ? (
        <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-4 text-xs text-on-surface-variant">
          Nenhum marco de estudo configurado ainda para as presas da sua ordem. O narrador pode definir marcos no painel da mesa.
        </p>
      ) : null}

      {data.studyGrants.length > 0 ? (
        <section className="space-y-2 rounded-lg border border-outline-variant/40 bg-surface-container-low/40 p-3 text-xs">
          <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
            Evoluções por Estudo registradas na ficha ({data.studyGrants.length})
          </p>
          <ul className="space-y-1.5">
            {data.studyGrants.map((g) => (
              <li
                key={g.grantKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/30 px-2.5 py-1.5"
              >
                <div>
                  <span className="font-medium text-on-surface">{g.targetLabel}</span>
                  <span className="ml-2 text-[11px] text-on-surface-variant">
                    {g.status === 'applied' && g.targetKey
                      ? `+${g.delta} em ${g.targetKey} (${g.targetKind === 'aptitude' ? 'aptidão' : 'atributo de fallback'})`
                      : g.reason || 'Aguardando revisão do narrador'}
                  </span>
                </div>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                    g.status === 'applied'
                      ? 'border-success/50 bg-success/10 text-success'
                      : 'border-warning/50 bg-warning/10 text-warning'
                  }`}
                >
                  {g.status === 'applied' ? 'Aplicado' : 'Revisão pendente'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
