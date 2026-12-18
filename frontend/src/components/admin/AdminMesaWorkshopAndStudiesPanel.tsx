import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  api,
  type AdminHunterPreyConfigWithSuggestions,
  type HunterClueTarget,
  type HunterStudyEntry,
  type StudyRevealField,
} from '../../services/api'
import { invalidatePlayerPublishedContent } from '../../lib/queryKeys'
import {
  HUNTER_FALLBACK_ATTRIBUTE_KEYS,
  HUNTER_STUDY_SOURCE_LABELS,
  HUNTER_STUDY_SOURCE_TYPES,
  formatCampaignDurationMinutes,
  type HunterFallbackAttributeKey,
  type HunterStudySourceType,
} from '../../lib/valdombraRules'
import { useToast } from '../ui/useToast'

type Props = {
  sessionId: string
  live: boolean
  onAudit?: (line: string) => void
}

const FALLBACK_LABELS: Record<HunterFallbackAttributeKey, string> = {
  raciocinio: 'Raciocínio',
  percepcao: 'Percepção',
  inteligencia: 'Inteligência',
}

const REVEAL_FIELD_OPTIONS: Array<{ key: StudyRevealField; label: string }> = [
  { key: 'signs', label: 'Sinais e rastros' },
  { key: 'habitat', label: 'Habitat' },
  { key: 'description', label: 'Conhecimento de campo' },
  { key: 'resistances', label: 'Resistências' },
  { key: 'weaknesses', label: 'Fraquezas (opt-in)' },
]

export function AdminMesaWorkshopAndStudiesPanel({ sessionId, live, onAudit }: Props) {
  const [section, setSection] = useState<'orders' | 'studies'>('orders')

  return (
    <section className="mesa-panel space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/30 pb-3">
        <div>
          <h2 className="font-label-sm text-xs text-secondary uppercase">
            Oficinas, Encomendas e Estudos dos Caçadores
          </h2>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            Gerencie pedidos de produção em andamento na mesa e avalie envios de estudo das ordens de caça.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={section === 'orders' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
            onClick={() => setSection('orders')}
          >
            Pedidos de Oficina
          </button>
          <button
            type="button"
            className={section === 'studies' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
            onClick={() => setSection('studies')}
          >
            Estudos dos Caçadores
          </button>
        </div>
      </div>

      {section === 'orders' ? (
        <AdminWorkshopOrdersTab sessionId={sessionId} live={live} onAudit={onAudit} />
      ) : (
        <AdminHunterStudiesTab sessionId={sessionId} onAudit={onAudit} />
      )}
    </section>
  )
}

function AdminWorkshopOrdersTab({ sessionId, live, onAudit }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [reasonByOrder, setReasonByOrder] = useState<Record<string, string>>({})

  const { data, isLoading } = useQuery({
    queryKey: ['admin-workshop-orders', sessionId],
    queryFn: () => api.adminListSessionWorkshopOrders(sessionId),
    refetchInterval: live ? 15_000 : false,
    refetchIntervalInBackground: false,
  })

  const intervene = useMutation({
    mutationFn: ({
      orderId,
      action,
      reason,
    }: {
      orderId: string
      action: 'pause' | 'resume' | 'complete_now' | 'cancel'
      reason: string
    }) => api.adminInterveneWorkshopOrder(sessionId, orderId, { action, reason }),
    onSuccess: (res, vars) => {
      push(`Pedido de ${res.order.recipeSnapshot.outputName} atualizado (${vars.action}).`, 'success')
      onAudit?.(`Intervenção em oficina (${vars.action}): ${res.order.recipeSnapshot.outputName} — ${vars.reason}`)
      void qc.invalidateQueries({ queryKey: ['admin-workshop-orders', sessionId] })
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      void qc.invalidateQueries({ queryKey: ['workshops', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const orders = data?.orders ?? []

  if (isLoading) return <p className="text-xs text-on-surface-variant">Carregando pedidos de oficina…</p>
  if (orders.length === 0) {
    return (
      <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-3 text-xs text-on-surface-variant">
        Nenhum pedido de Ferreiro ou oficina registrado nesta sessão ainda.
      </p>
    )
  }

  return (
    <ul className="space-y-3">
      {orders.map((order) => {
        const reason = reasonByOrder[order.id] ?? ''
        const canPause = order.status === 'in_progress' || order.status === 'queued'
        const canResume = order.status === 'paused'
        const canComplete = order.status === 'queued' || order.status === 'in_progress' || order.status === 'paused'
        const canCancel = order.status !== 'delivered' && order.status !== 'cancelled'

        return (
          <li
            key={order.id}
            className="space-y-2 rounded-lg border border-outline-variant/40 bg-surface-container-low/45 p-3 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-serif text-sm font-semibold text-on-surface">
                  {order.recipeSnapshot.outputName}{' '}
                  <span className="font-sans text-[11px] font-normal text-secondary">
                    ({order.recipeSnapshot.originalRarityLabel})
                  </span>
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Personagem: <strong className="text-on-surface">{order.characterName}</strong> ·{' '}
                  {order.artisanType === 'npc' ? `NPC ${order.artisanName}` : `Oficina própria (${order.craftKey})`} ·{' '}
                  v{order.recipeVersion} · Restante: {formatCampaignDurationMinutes(order.remainingMinutes)} ({order.progressPercent}%)
                </p>
              </div>
              <span className="rounded border border-secondary/50 bg-secondary/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-secondary">
                {order.status}
              </span>
            </div>

            {canCancel ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/25 pt-2">
                <input
                  aria-label={`Motivo da intervenção no pedido ${order.recipeSnapshot.outputName}`}
                  className="input-feudal min-w-[12rem] flex-1 py-1 text-xs normal-case"
                  placeholder="Motivo obrigatório da intervenção do narrador…"
                  value={reason}
                  onChange={(e) => setReasonByOrder((prev) => ({ ...prev, [order.id]: e.target.value }))}
                />
                {canPause ? (
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                    disabled={reason.trim().length < 3 || intervene.isPending}
                    onClick={() => intervene.mutate({ orderId: order.id, action: 'pause', reason: reason.trim() })}
                  >
                    Pausar
                  </button>
                ) : null}
                {canResume ? (
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                    disabled={reason.trim().length < 3 || intervene.isPending}
                    onClick={() => intervene.mutate({ orderId: order.id, action: 'resume', reason: reason.trim() })}
                  >
                    Retomar
                  </button>
                ) : null}
                {canComplete ? (
                  <button
                    type="button"
                    className="btn-primary px-2.5 py-1 text-[11px]"
                    disabled={reason.trim().length < 3 || intervene.isPending}
                    onClick={() =>
                      intervene.mutate({ orderId: order.id, action: 'complete_now', reason: reason.trim() })
                    }
                  >
                    Concluir agora
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-ghost-danger px-2.5 py-1 text-[11px]"
                  disabled={reason.trim().length < 3 || intervene.isPending}
                  onClick={() => intervene.mutate({ orderId: order.id, action: 'cancel', reason: reason.trim() })}
                >
                  Cancelar
                </button>
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

function AdminHunterStudiesTab({ sessionId, onAudit }: { sessionId: string; onAudit?: (line: string) => void }) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [subTab, setSubTab] = useState<'queue' | 'prey' | 'definitions'>('queue')

  const queueQuery = useQuery({
    queryKey: ['admin-hunter-studies', sessionId],
    queryFn: () => api.adminListSessionHunterStudies(sessionId),
  })
  const configQuery = useQuery({
    queryKey: ['admin-hunter-studies-config'],
    queryFn: () => api.adminGetHunterStudiesConfig(),
    enabled: subTab !== 'queue',
  })

  const refreshStudies = () => {
    void qc.invalidateQueries({ queryKey: ['admin-hunter-studies', sessionId] })
    void qc.invalidateQueries({ queryKey: ['admin-hunter-studies-config'] })
    invalidatePlayerPublishedContent(qc)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={subTab === 'queue' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          onClick={() => setSubTab('queue')}
        >
          Fila de Estudos ({(queueQuery.data?.entries ?? []).filter((e) => e.status === 'submitted').length} pendentes)
        </button>
        <button
          type="button"
          className={subTab === 'prey' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          onClick={() => setSubTab('prey')}
        >
          Presas das Ordens
        </button>
        <button
          type="button"
          className={subTab === 'definitions' ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          onClick={() => setSubTab('definitions')}
        >
          Marcos de Estudo
        </button>
      </div>

      {subTab === 'queue' ? (
        <AdminStudyQueueList
          sessionId={sessionId}
          entries={queueQuery.data?.entries ?? []}
          loading={queueQuery.isLoading}
          onReviewed={(summary) => {
            refreshStudies()
            onAudit?.(summary)
          }}
        />
      ) : null}

      {subTab === 'prey' ? (
        <AdminPreyMapEditor
          preyConfigs={configQuery.data?.preyConfigs ?? []}
          monsters={configQuery.data?.monsters ?? []}
          loading={configQuery.isLoading}
          onSaved={(msg) => {
            push(msg, 'success')
            refreshStudies()
          }}
        />
      ) : null}

      {subTab === 'definitions' ? (
        <AdminStudyDefinitionsEditor
          preyConfigs={configQuery.data?.preyConfigs ?? []}
          definitions={configQuery.data?.definitions ?? []}
          monsters={configQuery.data?.monsters ?? []}
          aptitudes={configQuery.data?.aptitudes ?? []}
          loading={configQuery.isLoading}
          onSaved={(msg) => {
            push(msg, 'success')
            refreshStudies()
          }}
        />
      ) : null}
    </div>
  )
}

function AdminStudyQueueList({
  sessionId,
  entries,
  loading,
  onReviewed,
}: {
  sessionId: string
  entries: HunterStudyEntry[]
  loading: boolean
  onReviewed: (summary: string) => void
}) {
  const { push } = useToast()
  const [feedbackById, setFeedbackById] = useState<Record<string, string>>({})
  const [discoveryById, setDiscoveryById] = useState<Record<string, string>>({})
  const [weaknessOptInById, setWeaknessOptInById] = useState<Record<string, boolean>>({})
  const [fallbackById, setFallbackById] = useState<Record<string, HunterFallbackAttributeKey | ''>>({})

  const reviewMut = useMutation({
    mutationFn: ({
      entry,
      decision,
    }: {
      entry: HunterStudyEntry
      decision: 'approve' | 'request_more' | 'reject'
    }) => {
      const fb = fallbackById[entry.id]
      const allowWeak = Boolean(weaknessOptInById[entry.id])
      return api.adminReviewHunterStudy(sessionId, entry.id, {
        decision,
        feedback: feedbackById[entry.id]?.trim() || undefined,
        discoveryNote: discoveryById[entry.id]?.trim() || undefined,
        allowWeaknessReveal: allowWeak,
        ...(allowWeak ? { revealFieldsOverride: ['signs', 'habitat', 'description', 'resistances', 'weaknesses'] } : {}),
        ...(fb ? { fallbackAttributeKeyOverride: fb } : {}),
      })
    },
    onSuccess: (_res, vars) => {
      const msg =
        vars.decision === 'approve'
          ? `Estudo de ${vars.entry.characterName} sobre ${vars.entry.targetLabel} aprovado.`
          : vars.decision === 'request_more'
            ? `Complementação solicitada a ${vars.entry.characterName}.`
            : `Estudo de ${vars.entry.characterName} rejeitado.`
      push(msg, 'success')
      onReviewed(msg)
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  if (loading) return <p className="text-xs text-on-surface-variant">Carregando fila de estudos…</p>
  if (entries.length === 0) {
    return (
      <p className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-3 text-xs text-on-surface-variant">
        Nenhum envio de estudo de caçador na fila desta mesa.
      </p>
    )
  }

  return (
    <ul className="space-y-3">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="space-y-2 rounded-lg border border-outline-variant/40 bg-surface-container-low/45 p-3 text-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-serif text-sm font-semibold text-on-surface">
                {entry.characterName} · {entry.targetLabel}
              </p>
              <p className="text-[11px] text-on-surface-variant">
                Ordem: {entry.orderKey} · Marco: {entry.milestoneId} · Evidências: {entry.evidences.length}
              </p>
            </div>
            <span className="rounded border border-secondary/45 bg-secondary/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-secondary">
              {entry.status}
            </span>
          </div>

          <ul className="space-y-1">
            {entry.evidences.map((ev) => (
              <li key={ev.id} className="rounded border border-outline-variant/25 px-2 py-1 text-[11px] text-on-surface-variant">
                <strong className="text-on-surface">{HUNTER_STUDY_SOURCE_LABELS[ev.sourceType] ?? ev.sourceType}:</strong> {ev.note}
              </li>
            ))}
          </ul>

          {entry.status !== 'approved' ? (
            <div className="space-y-2 border-t border-outline-variant/25 pt-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  aria-label={`Parecer do narrador para ${entry.characterName}`}
                  className="input-feudal py-1 text-xs normal-case"
                  placeholder="Parecer do narrador (visível ao jogador)…"
                  value={feedbackById[entry.id] ?? ''}
                  onChange={(e) => setFeedbackById((p) => ({ ...p, [entry.id]: e.target.value }))}
                />
                <input
                  aria-label={`Descoberta individual para ${entry.characterName}`}
                  className="input-feudal py-1 text-xs normal-case"
                  placeholder="Nota de descoberta individual (opcional)…"
                  value={discoveryById[entry.id] ?? ''}
                  onChange={(e) => setDiscoveryById((p) => ({ ...p, [entry.id]: e.target.value }))}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={Boolean(weaknessOptInById[entry.id])}
                      onChange={(e) => setWeaknessOptInById((p) => ({ ...p, [entry.id]: e.target.checked }))}
                    />
                    <span>Revelar fraqueza do alvo (opt-in)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant">
                    Fallback:
                    <select
                      className="input-feudal py-0.5 text-[11px] normal-case"
                      value={fallbackById[entry.id] ?? ''}
                      onChange={(e) =>
                        setFallbackById((p) => ({
                          ...p,
                          [entry.id]: e.target.value as HunterFallbackAttributeKey | '',
                        }))
                      }
                    >
                      <option value="">Padrão do marco</option>
                      {HUNTER_FALLBACK_ATTRIBUTE_KEYS.map((k) => (
                        <option key={k} value={k}>
                          {FALLBACK_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    className="btn-primary px-2.5 py-1 text-xs"
                    disabled={reviewMut.isPending}
                    onClick={() => reviewMut.mutate({ entry, decision: 'approve' })}
                  >
                    Aprovar
                  </button>
                  <button
                    type="button"
                    className="btn-secondary px-2.5 py-1 text-xs"
                    disabled={reviewMut.isPending}
                    onClick={() => reviewMut.mutate({ entry, decision: 'request_more' })}
                  >
                    Pedir complementação
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-danger px-2.5 py-1 text-xs"
                    disabled={reviewMut.isPending}
                    onClick={() => reviewMut.mutate({ entry, decision: 'reject' })}
                  >
                    Rejeitar
                  </button>
                </div>
              </div>
            </div>
          ) : entry.grant ? (
            <p className="text-[11px] text-success">
              Evolução: {entry.grant.status === 'applied' ? `+${entry.grant.delta} em ${entry.grant.targetKey}` : entry.grant.reason}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

function AdminPreyMapEditor({
  preyConfigs,
  monsters,
  loading,
  onSaved,
}: {
  preyConfigs: AdminHunterPreyConfigWithSuggestions[]
  monsters: Array<{ id: string; name: string; creatureType: string }>
  loading: boolean
  onSaved: (msg: string) => void
}) {
  const { push } = useToast()
  const [selectedOrderKey, setSelectedOrderKey] = useState<string>('')
  const active = useMemo(
    () => preyConfigs.find((c) => c.orderKey === selectedOrderKey) ?? preyConfigs[0] ?? null,
    [preyConfigs, selectedOrderKey],
  )

  if (loading) return <p className="text-xs text-on-surface-variant">Carregando ordens e presas…</p>
  if (!active) {
    return (
      <p className="rounded border border-outline-variant/35 p-3 text-xs text-on-surface-variant">
        Nenhuma ordem de caçadores encontrada no catálogo de referência.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {preyConfigs.map((cfg) => (
          <button
            key={cfg.orderKey}
            type="button"
            className={active.orderKey === cfg.orderKey ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
            onClick={() => setSelectedOrderKey(cfg.orderKey)}
          >
            {cfg.orderName} {cfg.approved ? '✓' : '· Revisar'}
          </button>
        ))}
      </div>

      <SinglePreyMapForm
        key={`${active.orderKey}:${active.updatedAt}`}
        config={active}
        monsters={monsters}
        onSaved={onSaved}
        onError={(m) => push(m, 'error')}
      />
    </div>
  )
}

function SinglePreyMapForm({
  config,
  monsters,
  onSaved,
  onError,
}: {
  config: AdminHunterPreyConfigWithSuggestions
  monsters: Array<{ id: string; name: string; creatureType: string }>
  onSaved: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [allowedIds, setAllowedIds] = useState<string[]>(config.allowedMonsterIds)
  const [categoriesText, setCategoriesText] = useState(config.allowedCategories.join(', '))
  const [clues, setClues] = useState<HunterClueTarget[]>(config.clueTargets)
  const [newClueLabel, setNewClueLabel] = useState('')
  const [newClueKind, setNewClueKind] = useState<'condition' | 'clue'>('clue')

  const saveMut = useMutation({
    mutationFn: (approved: boolean) =>
      api.adminSaveHunterPreyMap({
        orderKey: config.orderKey,
        orderName: config.orderName,
        sourcePreyText: config.sourcePreyText,
        allowedMonsterIds: allowedIds,
        allowedCategories: categoriesText
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        excludedMonsterIds: config.excludedMonsterIds,
        clueTargets: clues,
        approved,
      }),
    onSuccess: (res) =>
      onSaved(
        res.preyConfig.approved
          ? `Presas de ${res.preyConfig.orderName} aprovadas.`
          : `Rascunho de presas de ${res.preyConfig.orderName} salvo.`,
      ),
    onError: (e: Error) => onError(e.message),
  })

  return (
    <div className="space-y-3 rounded-lg border border-outline-variant/45 bg-surface-container-low/50 p-3.5 text-xs">
      <div>
        <h3 className="font-serif text-base text-on-surface">{config.orderName}</h3>
        <p className="text-[11px] text-on-surface-variant">
          Texto original de Presas: <strong className="text-on-surface">{config.sourcePreyText || '—'}</strong>
        </p>
      </div>

      {config.suggestions.warnings.length > 0 ? (
        <div className="rounded border border-warning/50 bg-warning/10 p-2.5 text-[11px] text-warning">
          {config.suggestions.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
        </div>
      ) : null}

      {(config.suggestions.suggestedMonsterIds.length > 0 ||
        config.suggestions.suggestedCategories.length > 0 ||
        config.suggestions.suggestedClueTargets.length > 0) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-secondary/40 bg-secondary/5 p-2.5 text-[11px]">
          <span>
            Sugestão revisável: {config.suggestions.suggestedMonsterIds.length} criatura(s),{' '}
            {config.suggestions.suggestedCategories.join(', ') || 'sem categorias'},{' '}
            {config.suggestions.suggestedClueTargets.map((c) => c.label).join(', ') || 'sem pistas'}
          </span>
          <button
            type="button"
            className="btn-secondary px-2 py-1 text-[11px]"
            onClick={() => {
              setAllowedIds((prev) => [...new Set([...prev, ...config.suggestions.suggestedMonsterIds])])
              setCategoriesText((prev) =>
                [...new Set([...prev.split(/[,;]+/).map((s) => s.trim()).filter(Boolean), ...config.suggestions.suggestedCategories])].join(', '),
              )
              setClues((prev) => {
                const map = new Map(prev.map((c) => [c.key, c]))
                for (const s of config.suggestions.suggestedClueTargets) map.set(s.key, s)
                return [...map.values()]
              })
            }}
          >
            Aplicar sugestões revisáveis
          </button>
        </div>
      ) : null}

      <label className="block text-xs uppercase text-on-surface-variant">
        Categorias específicas permitidas (vírgula — termos genéricos como "Monstros" são bloqueados)
        <input
          className="input-feudal mt-1 text-xs normal-case"
          value={categoriesText}
          onChange={(e) => setCategoriesText(e.target.value)}
          placeholder="Ex.: Demônio, Morto-vivo, Fera"
        />
      </label>

      <div>
        <p className="mb-1 text-xs uppercase text-on-surface-variant">
          Criaturas vinculadas diretamente ({allowedIds.length})
        </p>
        <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded border border-outline-variant/35 p-2 sm:grid-cols-2 lg:grid-cols-3">
          {monsters.map((m) => {
            const checked = allowedIds.includes(m.id)
            return (
              <label key={m.id} className="flex items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setAllowedIds((prev) =>
                      checked ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                    )
                  }
                />
                <span className="truncate">
                  {m.name} {m.creatureType ? `(${m.creatureType})` : ''}
                </span>
              </label>
            )
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs uppercase text-on-surface-variant">Alvos de pista ou condição (ex.: Possessões)</p>
        <div className="flex flex-wrap gap-1.5">
          {clues.map((c) => (
            <span
              key={c.key}
              className="inline-flex items-center gap-1 rounded border border-outline-variant/40 px-2 py-0.5 text-[11px]"
            >
              {c.label} ({c.kind === 'condition' ? 'condição' : 'pista'})
              <button
                type="button"
                className="text-primary"
                onClick={() => setClues((prev) => prev.filter((x) => x.key !== c.key))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            aria-label="Novo alvo de pista ou condição"
            className="input-feudal flex-1 py-1 text-xs normal-case"
            placeholder="Ex.: Possessões, Ritos de Sangue…"
            value={newClueLabel}
            onChange={(e) => setNewClueLabel(e.target.value)}
          />
          <select
            className="input-feudal py-1 text-xs normal-case"
            value={newClueKind}
            onChange={(e) => setNewClueKind(e.target.value as 'condition' | 'clue')}
          >
            <option value="clue">Pista</option>
            <option value="condition">Condição</option>
          </select>
          <button
            type="button"
            className="btn-secondary px-2.5 py-1 text-xs"
            disabled={newClueLabel.trim().length < 2}
            onClick={() => {
              const label = newClueLabel.trim()
              const key = label
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]+/g, '_')
              setClues((prev) => [...prev.filter((c) => c.key !== key), { key, label, kind: newClueKind }])
              setNewClueLabel('')
            }}
          >
            + Adicionar
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-outline-variant/30 pt-2.5">
        <button
          type="button"
          className="btn-primary text-xs"
          disabled={saveMut.isPending}
          onClick={() => saveMut.mutate(true)}
        >
          Salvar e Aprovar presas
        </button>
        <button
          type="button"
          className="btn-secondary text-xs"
          disabled={saveMut.isPending}
          onClick={() => saveMut.mutate(false)}
        >
          Salvar rascunho
        </button>
      </div>
    </div>
  )
}

function AdminStudyDefinitionsEditor({
  preyConfigs,
  definitions,
  monsters,
  aptitudes,
  loading,
  onSaved,
}: {
  preyConfigs: AdminHunterPreyConfigWithSuggestions[]
  definitions: Array<{ id: string; orderKey: string; targetKind: string; targetLabel: string; stages: Array<{ title: string; pointsAmount: number }> }>
  monsters: Array<{ id: string; name: string }>
  aptitudes: Array<{ itemKey: string; name: string }>
  loading: boolean
  onSaved: (msg: string) => void
}) {
  const { push } = useToast()
  const [orderKey, setOrderKey] = useState(preyConfigs[0]?.orderKey ?? '')
  const [targetKind, setTargetKind] = useState<'monster' | 'category' | 'clue'>('monster')
  const [targetId, setTargetId] = useState(monsters[0]?.id ?? '')
  const [targetLabel, setTargetLabel] = useState(monsters[0]?.name ?? '')
  const [stageTitle, setStageTitle] = useState('Marco 1 — Estudo de Campo')
  const [requirementText, setRequirementText] = useState('Registrar rastros, tomo ou observação em cena.')
  const [pointsAmount, setPointsAmount] = useState(1)
  const [relatedAptitudeKey, setRelatedAptitudeKey] = useState(aptitudes[0]?.itemKey ?? 'investigacao')
  const [fallbackAttributeKey, setFallbackAttributeKey] = useState<HunterFallbackAttributeKey>('raciocinio')
  const [sources, setSources] = useState<HunterStudySourceType[]>(['tomo', 'rastros', 'observacao'])
  const [revealFields, setRevealFields] = useState<StudyRevealField[]>(['signs', 'habitat'])

  const saveDef = useMutation({
    mutationFn: () => {
      const effectiveOrder = orderKey || preyConfigs[0]?.orderKey || ''
      const allowWeakness = revealFields.includes('weaknesses')
      return api.adminSaveHunterStudyDefinition({
        orderKey: effectiveOrder,
        targetKind,
        targetId: targetId.trim() || targetLabel.trim(),
        targetLabel: targetLabel.trim(),
        stages: [
          {
            milestoneId: 'marco_1',
            title: stageTitle.trim(),
            acceptedSources: sources,
            requirementText: requirementText.trim(),
            pointsAmount,
            relatedAptitudeKey: relatedAptitudeKey || null,
            fallbackAttributeKey,
            revealFields,
            allowWeaknessReveal: allowWeakness,
          },
        ],
      })
    },
    onSuccess: (res) => onSaved(`Estudo "${res.definition.targetLabel}" salvo para a ordem ${res.definition.orderKey}.`),
    onError: (e: Error) => push(e.message, 'error'),
  })

  if (loading) return <p className="text-xs text-on-surface-variant">Carregando marcos de estudo…</p>

  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-3 rounded-lg border border-outline-variant/45 bg-surface-container-low/50 p-3.5">
        <p className="font-semibold uppercase text-secondary">Cadastrar estudo e marco de evolução</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block uppercase text-on-surface-variant">
            Ordem de Caça
            <select
              className="input-feudal mt-1 text-xs normal-case"
              value={orderKey || preyConfigs[0]?.orderKey || ''}
              onChange={(e) => setOrderKey(e.target.value)}
            >
              {preyConfigs.map((c) => (
                <option key={c.orderKey} value={c.orderKey}>
                  {c.orderName}
                </option>
              ))}
            </select>
          </label>
          <label className="block uppercase text-on-surface-variant">
            Tipo de alvo
            <select
              className="input-feudal mt-1 text-xs normal-case"
              value={targetKind}
              onChange={(e) => setTargetKind(e.target.value as 'monster' | 'category' | 'clue')}
            >
              <option value="monster">Monstro do Bestiário</option>
              <option value="category">Categoria de criatura</option>
              <option value="clue">Pista / Condição</option>
            </select>
          </label>
          {targetKind === 'monster' ? (
            <label className="block uppercase text-on-surface-variant">
              Criatura alvo
              <select
                className="input-feudal mt-1 text-xs normal-case"
                value={targetId}
                onChange={(e) => {
                  const found = monsters.find((m) => m.id === e.target.value)
                  setTargetId(e.target.value)
                  if (found) setTargetLabel(found.name)
                }}
              >
                <option value="">Selecionar…</option>
                {monsters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block uppercase text-on-surface-variant">
              Nome do alvo
              <input
                className="input-feudal mt-1 text-xs normal-case"
                value={targetLabel}
                onChange={(e) => {
                  setTargetLabel(e.target.value)
                  setTargetId(e.target.value)
                }}
                placeholder="Ex.: Demônio ou Possessões"
              />
            </label>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block uppercase text-on-surface-variant">
            Título do marco
            <input
              className="input-feudal mt-1 text-xs normal-case"
              value={stageTitle}
              onChange={(e) => setStageTitle(e.target.value)}
            />
          </label>
          <label className="block uppercase text-on-surface-variant">
            Aptidão vinculada
            <select
              className="input-feudal mt-1 text-xs normal-case"
              value={relatedAptitudeKey}
              onChange={(e) => setRelatedAptitudeKey(e.target.value)}
            >
              <option value="">Nenhuma (usar atributo fallback)</option>
              {aptitudes.map((a) => (
                <option key={a.itemKey} value={a.itemKey}>
                  {a.name} ({a.itemKey})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block uppercase text-on-surface-variant">
              Pontos
              <input
                type="number"
                min={1}
                max={5}
                className="input-feudal mt-1 text-xs"
                value={pointsAmount}
                onChange={(e) => setPointsAmount(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
              />
            </label>
            <label className="block uppercase text-on-surface-variant">
              Fallback
              <select
                className="input-feudal mt-1 text-xs normal-case"
                value={fallbackAttributeKey}
                onChange={(e) => setFallbackAttributeKey(e.target.value as HunterFallbackAttributeKey)}
              >
                {HUNTER_FALLBACK_ATTRIBUTE_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {FALLBACK_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <label className="block uppercase text-on-surface-variant">
          Critério do marco
          <input
            className="input-feudal mt-1 text-xs normal-case"
            value={requirementText}
            onChange={(e) => setRequirementText(e.target.value)}
          />
        </label>

        <div className="flex flex-wrap gap-4">
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase text-on-surface-variant">Fontes aceitas</p>
            <div className="flex flex-wrap gap-2">
              {HUNTER_STUDY_SOURCE_TYPES.map((s) => (
                <label key={s} className="flex items-center gap-1 text-[11px]">
                  <input
                    type="checkbox"
                    checked={sources.includes(s)}
                    onChange={() =>
                      setSources((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))
                    }
                  />
                  <span>{HUNTER_STUDY_SOURCE_LABELS[s]}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase text-on-surface-variant">Campos revelados ao aprovar</p>
            <div className="flex flex-wrap gap-2">
              {REVEAL_FIELD_OPTIONS.map((f) => (
                <label key={f.key} className="flex items-center gap-1 text-[11px]">
                  <input
                    type="checkbox"
                    checked={revealFields.includes(f.key)}
                    onChange={() =>
                      setRevealFields((prev) =>
                        prev.includes(f.key) ? prev.filter((x) => x !== f.key) : [...prev, f.key],
                      )
                    }
                  />
                  <span>{f.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn-primary text-xs"
          disabled={!targetLabel.trim() || !stageTitle.trim() || saveDef.isPending}
          onClick={() => saveDef.mutate()}
        >
          {saveDef.isPending ? 'Salvando…' : 'Salvar marco de estudo'}
        </button>
      </div>

      {definitions.length > 0 ? (
        <ul className="space-y-1.5">
          {definitions.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/35 px-3 py-2"
            >
              <span>
                <strong className="text-on-surface">{d.targetLabel}</strong> ({d.orderKey} · {d.targetKind})
              </span>
              <span className="text-[11px] text-secondary">
                {d.stages.map((s) => `${s.title} (+${s.pointsAmount})`).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
