import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { adminQueryKeys, playerQueryKeys } from '../../lib/queryKeys'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { useToast } from '../ui/useToast'
import type {
  PresencialCharacterProposal,
  PresencialCurrencyAdjustment,
  PresencialInventoryAction,
  PresencialInventoryChange,
  PresencialReceipt,
  ScheduledSession,
} from '../../types/sessionsAndCatalog'

type Props = {
  open: boolean
  mode: 'admin' | 'player'
  session: ScheduledSession | null
  onClose: () => void
}

type EditableEntry = {
  characterId: string
  characterName: string
  participantDisplayName: string
  status: PresencialCharacterProposal['status']
  returnReason?: string | null
  hpFinal: string
  bloodFinal: string
  willFinal: string
  manaFinal: string
  xpGain: string
  xpOrigin: string
  notes: string
  currencyAdjustments: PresencialCurrencyAdjustment[]
  inventoryChanges: PresencialInventoryChange[]
}

function statusBadgeLabel(status: string): string {
  if (status === 'submitted') return 'Aguardando confirmação do narrador'
  if (status === 'returned') return 'Devolvido para ajuste'
  if (status === 'confirmed') return 'Confirmado na ficha oficial'
  return 'Rascunho (ficha oficial inalterada)'
}

function entryToEditable(e: PresencialCharacterProposal): EditableEntry {
  return {
    characterId: e.characterId,
    characterName: e.characterName,
    participantDisplayName: e.participantDisplayName,
    status: e.status,
    returnReason: e.returnReason ?? null,
    hpFinal: e.resources.hpFinal != null ? String(e.resources.hpFinal) : '',
    bloodFinal: e.resources.bloodFinal != null ? String(e.resources.bloodFinal) : '',
    willFinal: e.resources.willFinal != null ? String(e.resources.willFinal) : '',
    manaFinal: e.resources.manaFinal != null ? String(e.resources.manaFinal) : '',
    xpGain: String(e.xpGain ?? 0),
    xpOrigin: e.xpOrigin ?? '',
    notes: e.notes ?? '',
    currencyAdjustments: [...(e.currencyAdjustments ?? [])],
    inventoryChanges: [...(e.inventoryChanges ?? [])],
  }
}

function editableToPayload(ed: EditableEntry) {
  const numOrNull = (raw: string): number | null => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? Math.floor(parsed) : null
  }
  return {
    characterId: ed.characterId,
    resources: {
      hpFinal: numOrNull(ed.hpFinal),
      bloodFinal: numOrNull(ed.bloodFinal),
      willFinal: numOrNull(ed.willFinal),
      manaFinal: numOrNull(ed.manaFinal),
      note: ed.notes.trim() || undefined,
    },
    xpGain: Math.max(0, Math.floor(Number(ed.xpGain) || 0)),
    xpOrigin: ed.xpOrigin.trim(),
    currencyAdjustments: ed.currencyAdjustments,
    inventoryChanges: ed.inventoryChanges,
    notes: ed.notes.trim(),
  }
}

export function PresencialResultsModal({ open, mode, session, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(open, onClose, dialogRef)
  const qc = useQueryClient()
  const { push } = useToast()

  const sessionId = session?.id ?? ''
  const [draftOverrides, setDraftOverrides] = useState<{
    sessionKey: string
    items: EditableEntry[]
  } | null>(null)
  const [selectedCharId, setSelectedCharId] = useState<string>('')
  const [returnReason, setReturnReason] = useState('')
  const [confirmReason, setConfirmReason] = useState('Resultados da sessão presencial revisados')
  const [acknowledgeConflicts, setAcknowledgeConflicts] = useState(false)
  const [conflictDetail, setConflictDetail] = useState<string | null>(null)

  // Novo ajuste de moeda
  const [coinKind, setCoinKind] = useState<'reward' | 'narrative_loss'>('reward')
  const [coinType, setCoinType] = useState<'gold' | 'silver' | 'copper'>('copper')
  const [coinAmount, setCoinAmount] = useState('5')
  const [coinReason, setCoinReason] = useState('')

  // Nova ocorrência de inventário
  const [invAction, setInvAction] = useState<PresencialInventoryAction>('espolio')
  const [invName, setInvName] = useState('')
  const [invQty, setInvQty] = useState('1')
  const [invOrigin, setInvOrigin] = useState('')
  const [invAlreadyReflected, setInvAlreadyReflected] = useState(true)

  // Retificação pós-confirmação (admin)
  const [rectifyReceipt, setRectifyReceipt] = useState<PresencialReceipt | null>(null)
  const [rectifyJust, setRectifyJust] = useState('')
  const [rectifyHpDelta, setRectifyHpDelta] = useState('0')
  const [rectifyXpDelta, setRectifyXpDelta] = useState('0')

  // Vincular participante efetivo (admin)
  const [addCharKey, setAddCharKey] = useState('')

  const adminRecordQuery = useQuery({
    queryKey: ['presencial-record', 'admin', sessionId],
    queryFn: () => api.adminGetPresencialRecord(sessionId),
    enabled: open && mode === 'admin' && Boolean(sessionId),
  })

  const playerRecordQuery = useQuery({
    queryKey: ['presencial-record', 'player', sessionId],
    queryFn: () => api.playerGetPresencialRecord(sessionId),
    enabled: open && mode === 'player' && Boolean(sessionId),
  })

  const reviewsQuery = useQuery({
    queryKey: ['admin-character-reviews-for-presencial'],
    queryFn: () => api.adminListCharacterReviews(),
    enabled: open && mode === 'admin',
  })

  const adminData = adminRecordQuery.data
  const playerData = playerRecordQuery.data
  const recordStatus = mode === 'admin' ? adminData?.record.status : playerData?.status
  const recordVersion = mode === 'admin' ? adminData?.record.recordVersion : playerData?.recordVersion
  const recordReturnReason = mode === 'admin' ? adminData?.record.returnReason : playerData?.returnReason
  const previews = useMemo(
    () => (mode === 'admin' ? adminData?.previews : playerData?.previews) ?? [],
    [mode, adminData, playerData],
  )
  const receipts = useMemo(
    () => (mode === 'admin' ? adminData?.record.receipts : playerData?.receipts) ?? [],
    [mode, adminData, playerData],
  )
  const serverEntries = useMemo(
    () => (mode === 'admin' ? adminData?.record.entries : playerData?.entries) ?? [],
    [mode, adminData, playerData],
  )

  const sessionKey = `${sessionId}::${recordVersion ?? 0}::${serverEntries.length}`
  const baseDrafts = useMemo(() => serverEntries.map(entryToEditable), [serverEntries])
  const drafts = draftOverrides?.sessionKey === sessionKey ? draftOverrides.items : baseDrafts

  const activeDraft = drafts.find((d) => d.characterId === selectedCharId) ?? drafts[0] ?? null
  const activePreview = previews.find((p) => p.characterId === activeDraft?.characterId) ?? null
  const isConfirmed = recordStatus === 'confirmed'
  const isLoading = mode === 'admin' ? adminRecordQuery.isLoading : playerRecordQuery.isLoading
  const queryError = mode === 'admin' ? adminRecordQuery.error : playerRecordQuery.error

  function updateActive(patch: Partial<EditableEntry>) {
    if (!activeDraft) return
    const nextItems = drafts.map((item) =>
      item.characterId === activeDraft.characterId ? { ...item, ...patch } : item,
    )
    setDraftOverrides({ sessionKey, items: nextItems })
  }

  const bindParticipant = useMutation({
    mutationFn: async () => {
      if (!session || !addCharKey) throw new Error('Selecione um personagem para vincular.')
      const candidate = (reviewsQuery.data ?? []).find((c) => c.characterId === addCharKey)
      if (!candidate || (!candidate.email && !candidate.playerId)) {
        throw new Error('Personagem sem titular identificável.')
      }
      const current = session.effectiveParticipants ?? []
      const exists = current.some((p) => p.characterId === candidate.characterId)
      const next = exists
        ? current.map((p) =>
            p.characterId === candidate.characterId ? { ...p, attended: true, role: 'player' as const } : p,
          )
        : [
            ...current,
            {
              participantEmail: candidate.email ?? undefined,
              participantId: candidate.playerId,
              displayName: candidate.displayName,
              characterId: candidate.characterId,
              characterName: candidate.name,
              role: 'player' as const,
              attended: true,
            },
          ]
      const payload = next
        .filter((p) => Boolean(p.participantEmail || p.participantId))
        .map((p) => ({
          ...(p.participantEmail ? { participantEmail: p.participantEmail } : {}),
          participantId: p.participantId,
          displayName: p.displayName,
          characterId: p.characterId,
          characterName: p.characterName,
          role: p.role,
          attended: p.attended,
        }))
      return api.adminSetEffectiveParticipants(session.id, payload)
    },
    onSuccess: () => {
      setAddCharKey('')
      push('Participante vinculado à sessão presencial.', 'success')
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: ['presencial-record', 'admin', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const saveDraft = useMutation({
    mutationFn: () => api.adminSavePresencialDraft(sessionId, drafts.map(editableToPayload)),
    onSuccess: () => {
      push('Rascunho presencial salvo (nenhuma ficha oficial foi alterada ainda).', 'success')
      void qc.invalidateQueries({ queryKey: ['presencial-record', 'admin', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const submitPlayer = useMutation({
    mutationFn: () => {
      if (!activeDraft) throw new Error('Nenhum personagem vinculado a esta sessão presencial.')
      return api.playerSubmitPresencialProposal(sessionId, editableToPayload(activeDraft))
    },
    onSuccess: () => {
      push('Anotações enviadas para revisão do narrador. A ficha oficial só muda após confirmação.', 'success')
      void qc.invalidateQueries({ queryKey: ['presencial-record', 'player', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const returnProposal = useMutation({
    mutationFn: () =>
      api.adminReturnPresencialRecord(sessionId, {
        reason: returnReason.trim(),
        characterId: activeDraft?.characterId,
      }),
    onSuccess: () => {
      setReturnReason('')
      push('Registro devolvido ao jogador para ajuste.', 'info')
      void qc.invalidateQueries({ queryKey: ['presencial-record', 'admin', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const confirmResults = useMutation({
    mutationFn: async () => {
      await api.adminSavePresencialDraft(sessionId, drafts.map(editableToPayload))
      return api.adminConfirmPresencialRecord(sessionId, {
        recordVersion,
        acknowledgeConflicts,
        reason: confirmReason.trim() || undefined,
      })
    },
    onSuccess: (res) => {
      setConflictDetail(null)
      push(
        res.replayed
          ? 'Confirmação idempotente: os recibos já haviam sido emitidos sem duplicar efeitos.'
          : `Resultados confirmados e ${res.receipts.length} recibo(s) gravado(s) na ficha oficial.`,
        'success',
      )
      void qc.invalidateQueries({ queryKey: ['presencial-record', 'admin', sessionId] })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: adminQueryKeys.handouts })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
    },
    onError: (e: Error) => {
      const msg = e.message || 'Falha ao confirmar resultados presenciais.'
      if (/mudou|conflito|revis/i.test(msg)) {
        setConflictDetail(msg)
      }
      push(msg, 'error')
    },
  })

  const rectifyMutation = useMutation({
    mutationFn: () => {
      if (!rectifyReceipt) throw new Error('Selecione um recibo para retificar.')
      return api.adminRectifyPresencialRecord(sessionId, {
        originalReceiptId: rectifyReceipt.id,
        justification: rectifyJust.trim(),
        delta: {
          hpDelta: Math.floor(Number(rectifyHpDelta) || 0) || undefined,
          xpDelta: Math.max(0, Math.floor(Number(rectifyXpDelta) || 0)) || undefined,
        },
      })
    },
    onSuccess: () => {
      setRectifyReceipt(null)
      setRectifyJust('')
      setRectifyHpDelta('0')
      setRectifyXpDelta('0')
      push('Recibo de retificação emitido aplicando apenas a diferença informada.', 'success')
      void qc.invalidateQueries({ queryKey: ['presencial-record', 'admin', sessionId] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  if (!open || !session) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Registro presencial — ${session.chronicleName ?? session.title}`}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="mesa-panel max-h-[92vh] w-full max-w-4xl overflow-y-auto p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[11px] text-secondary uppercase">
              Sessão Presencial · Pós-sessão oficial
            </p>
            <h2 className="font-headline-sm mt-0.5 text-lg text-on-surface sm:text-xl">
              {session.chronicleName ?? session.title}
            </h2>
            <p className="mt-1 text-xs text-on-surface-variant">
              Estado: <strong className="text-on-surface">{statusBadgeLabel(recordStatus ?? 'draft')}</strong>
              {recordVersion ? ` · Revisão v${recordVersion}` : ''}
            </p>
          </div>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Fechar
          </button>
        </div>

        {recordReturnReason ? (
          <div className="mt-3 rounded border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
            <strong>Devolvido pelo narrador para ajuste:</strong> {recordReturnReason}
          </div>
        ) : null}

        {isLoading ? (
          <p className="py-6 text-sm text-on-surface-variant">Carregando registro presencial…</p>
        ) : queryError ? (
          <p className="mt-3 rounded border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">
            {(queryError as Error).message}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {mode === 'admin' && !isConfirmed ? (
              <div className="rounded border border-outline-variant/40 bg-surface-container-low p-3">
                <p className="text-xs font-semibold text-secondary uppercase">
                  Participantes efetivos da mesa presencial
                </p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    aria-label="Selecionar personagem participante"
                    className="input-feudal flex-1 text-xs"
                    value={addCharKey}
                    onChange={(e) => setAddCharKey(e.target.value)}
                  >
                    <option value="">Adicionar personagem participante…</option>
                    {(reviewsQuery.data ?? [])
                      .filter((c) => !c.deceased && Boolean(c.email || c.playerId))
                      .map((c) => (
                        <option key={c.characterId} value={c.characterId}>
                          {c.name} ({c.displayName} · Nv.{c.level})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn-secondary shrink-0 text-xs"
                    disabled={!addCharKey || bindParticipant.isPending}
                    onClick={() => bindParticipant.mutate()}
                  >
                    {bindParticipant.isPending ? 'Vinculando…' : 'Vincular participante'}
                  </button>
                </div>
              </div>
            ) : null}

            {drafts.length === 0 ? (
              <p className="rounded border border-outline-variant/40 p-4 text-sm text-on-surface-variant">
                {mode === 'admin'
                  ? 'Nenhum personagem vinculado como participante efetivo ainda. Vincule acima para iniciar o registro de resultados.'
                  : 'Você não possui personagem vinculado como participante efetivo nesta sessão presencial.'}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {drafts.map((d) => (
                    <button
                      key={d.characterId}
                      type="button"
                      className={`tab-feudal px-3 py-1.5 text-xs ${
                        activeDraft?.characterId === d.characterId ? 'tab-feudal--active' : ''
                      }`}
                      onClick={() => setSelectedCharId(d.characterId)}
                    >
                      {d.characterName} · {d.participantDisplayName}
                    </button>
                  ))}
                </div>

                {activeDraft && activePreview ? (
                  <div className="space-y-4">
                    {/* Antes | Ocorrência | Depois */}
                    <section className="rounded border border-secondary/35 bg-surface-container-low p-3.5">
                      <h3 className="font-label-sm text-xs text-secondary uppercase">
                        Prévia: Antes | Ocorrências | Depois
                      </h3>
                      <div className="mt-2 grid gap-3 md:grid-cols-3 text-xs">
                        <div className="rounded border border-outline-variant/30 bg-bg-inset/70 p-2.5">
                          <p className="font-semibold text-on-surface uppercase">Antes (base v{activePreview.before.sheetRevision})</p>
                          <p className="mt-1 text-on-surface-variant">
                            HP: {activePreview.before.hp.current}/{activePreview.before.hp.max}
                            {activePreview.before.mana
                              ? ` · Mana: ${activePreview.before.mana.current}/${activePreview.before.mana.max}`
                              : ''}
                          </p>
                          <p className="text-on-surface-variant">
                            XP total: {activePreview.before.xp.total} (saldo {activePreview.before.xp.current}/{activePreview.before.xp.toNext})
                          </p>
                          <p className="text-on-surface-variant">
                            Moedas: {activePreview.before.coins.gold}O · {activePreview.before.coins.silver}P · {activePreview.before.coins.bronze}B
                          </p>
                        </div>
                        <div className="rounded border border-outline-variant/30 bg-bg-inset/70 p-2.5">
                          <p className="font-semibold text-secondary uppercase">Ocorrências da mesa</p>
                          {activePreview.projected.occurrences.length > 0 ? (
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-on-surface-variant">
                              {activePreview.projected.occurrences.map((occ, idx) => (
                                <li key={`${idx}-${occ}`}>{occ}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-1 text-outline">Sem alterações lançadas ainda.</p>
                          )}
                        </div>
                        <div className="rounded border border-outline-variant/30 bg-bg-inset/70 p-2.5">
                          <p className="font-semibold text-emerald-300 uppercase">Depois (projetado)</p>
                          <p className="mt-1 text-on-surface">
                            HP: {activePreview.projected.hp.current}/{activePreview.projected.hp.max}
                            {activePreview.projected.mana
                              ? ` · Mana: ${activePreview.projected.mana.current}/${activePreview.projected.mana.max}`
                              : ''}
                          </p>
                          <p className="text-on-surface">
                            XP total: {activePreview.projected.xpTotal} (+{activePreview.projected.xpGain})
                          </p>
                          <p className="text-on-surface">
                            Moedas: {activePreview.projected.coins.gold}O · {activePreview.projected.coins.silver}P · {activePreview.projected.coins.bronze}B
                          </p>
                        </div>
                      </div>
                      {activePreview.hasVersionConflict ? (
                        <div className="mt-2.5 rounded border border-amber-500/50 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
                          A ficha ou carteira oficial mudou desde o snapshot inicial (base rev {activePreview.before.sheetRevision} → atual rev {activePreview.currentSnapshot?.sheetRevision ?? '?'}). Revise antes de confirmar.
                        </div>
                      ) : null}
                    </section>

                    {/* Formulário editável enquanto não confirmado */}
                    {!isConfirmed ? (
                      <div className="space-y-4">
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                          <label className="text-xs uppercase text-on-surface-variant">
                            HP final (papel)
                            <input
                              type="number"
                              min={0}
                              max={activePreview.before.hp.max}
                              className="input-feudal mt-1 normal-case"
                              placeholder={`Atual: ${activePreview.before.hp.current}`}
                              value={activeDraft.hpFinal}
                              onChange={(e) => updateActive({ hpFinal: e.target.value })}
                            />
                          </label>
                          {activePreview.before.blood ? (
                            <label className="text-xs uppercase text-on-surface-variant">
                              Sangue final
                              <input
                                type="number"
                                min={0}
                                max={activePreview.before.blood.max}
                                className="input-feudal mt-1 normal-case"
                                placeholder={`Atual: ${activePreview.before.blood.current}`}
                                value={activeDraft.bloodFinal}
                                onChange={(e) => updateActive({ bloodFinal: e.target.value })}
                              />
                            </label>
                          ) : null}
                          {activePreview.before.will ? (
                            <label className="text-xs uppercase text-on-surface-variant">
                              Vontade final
                              <input
                                type="number"
                                min={0}
                                max={activePreview.before.will.max}
                                className="input-feudal mt-1 normal-case"
                                placeholder={`Atual: ${activePreview.before.will.current}`}
                                value={activeDraft.willFinal}
                                onChange={(e) => updateActive({ willFinal: e.target.value })}
                              />
                            </label>
                          ) : null}
                          {activePreview.before.mana ? (
                            <label className="text-xs uppercase text-on-surface-variant">
                              Mana final
                              <input
                                type="number"
                                min={0}
                                max={activePreview.before.mana.max}
                                className="input-feudal mt-1 normal-case"
                                placeholder={`Atual: ${activePreview.before.mana.current}`}
                                value={activeDraft.manaFinal}
                                onChange={(e) => updateActive({ manaFinal: e.target.value })}
                              />
                            </label>
                          ) : null}
                        </div>

                        <div className="grid gap-2.5 sm:grid-cols-3">
                          <label className="text-xs uppercase text-on-surface-variant">
                            XP ganho na sessão
                            <input
                              type="number"
                              min={0}
                              className="input-feudal mt-1 normal-case"
                              value={activeDraft.xpGain}
                              onChange={(e) => updateActive({ xpGain: e.target.value })}
                            />
                          </label>
                          <label className="text-xs uppercase text-on-surface-variant sm:col-span-2">
                            Origem do XP
                            <input
                              className="input-feudal mt-1 normal-case"
                              placeholder="Ex.: O Sino da Abadia — investigação e combate"
                              value={activeDraft.xpOrigin}
                              onChange={(e) => updateActive({ xpOrigin: e.target.value })}
                            />
                          </label>
                        </div>

                        {/* Moedas */}
                        <div className="rounded border border-outline-variant/35 p-3 space-y-2">
                          <p className="text-xs font-semibold text-secondary uppercase">
                            Moedas (recompensa ou perda narrativa — compras permanecem bloqueadas)
                          </p>
                          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                            <select
                              aria-label="Tipo de ajuste de moedas"
                              className="input-feudal text-xs lg:w-44"
                              value={coinKind}
                              onChange={(e) => setCoinKind(e.target.value as 'reward' | 'narrative_loss')}
                            >
                              <option value="reward">Ganho / Recompensa</option>
                              <option value="narrative_loss">Perda narrativa</option>
                            </select>
                            <select
                              aria-label="Moeda"
                              className="input-feudal text-xs lg:w-28"
                              value={coinType}
                              onChange={(e) => setCoinType(e.target.value as 'gold' | 'silver' | 'copper')}
                            >
                              <option value="copper">Bronze</option>
                              <option value="silver">Prata</option>
                              <option value="gold">Ouro</option>
                            </select>
                            <input
                              type="number"
                              min={1}
                              aria-label="Quantidade de moedas"
                              className="input-feudal text-xs lg:w-24"
                              value={coinAmount}
                              onChange={(e) => setCoinAmount(e.target.value)}
                            />
                            <input
                              aria-label="Justificativa do ajuste de moedas"
                              className="input-feudal flex-1 text-xs"
                              placeholder="Origem ou justificativa (ex.: Espólio do altar)"
                              value={coinReason}
                              onChange={(e) => setCoinReason(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn-secondary shrink-0 text-xs"
                              disabled={!coinReason.trim() || Number(coinAmount) <= 0}
                              onClick={() => {
                                updateActive({
                                  currencyAdjustments: [
                                    ...activeDraft.currencyAdjustments,
                                    {
                                      kind: coinKind,
                                      coin: coinType,
                                      amount: Math.max(1, Math.floor(Number(coinAmount) || 1)),
                                      reason: coinReason.trim(),
                                    },
                                  ],
                                })
                                setCoinReason('')
                              }}
                            >
                              Adicionar
                            </button>
                          </div>
                          {activeDraft.currencyAdjustments.length > 0 ? (
                            <ul className="space-y-1 text-xs">
                              {activeDraft.currencyAdjustments.map((adj, idx) => (
                                <li
                                  key={`${idx}-${adj.reason}`}
                                  className="flex items-center justify-between gap-2 rounded bg-bg-inset/70 px-2.5 py-1.5"
                                >
                                  <span>
                                    {adj.kind === 'reward' ? '+' : '−'}
                                    {adj.amount}{' '}
                                    {adj.coin === 'gold' ? 'Ouro' : adj.coin === 'silver' ? 'Prata' : 'Bronze'} · {adj.reason}
                                  </span>
                                  <button
                                    type="button"
                                    className="text-primary underline"
                                    onClick={() =>
                                      updateActive({
                                        currencyAdjustments: activeDraft.currencyAdjustments.filter((_, i) => i !== idx),
                                      })
                                    }
                                  >
                                    Remover
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>

                        {/* Inventário */}
                        <div className="rounded border border-outline-variant/35 p-3 space-y-2">
                          <p className="text-xs font-semibold text-secondary uppercase">
                            Inventário (espólio, recompensa, consumo, perda, desgaste)
                          </p>
                          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                            <select
                              aria-label="Tipo de ocorrência de inventário"
                              className="input-feudal text-xs lg:w-40"
                              value={invAction}
                              onChange={(e) => setInvAction(e.target.value as PresencialInventoryAction)}
                            >
                              <option value="espolio">Espólio</option>
                              <option value="recompensa">Recompensa</option>
                              <option value="consumo">Consumo</option>
                              <option value="perda">Perda</option>
                              <option value="desgaste">Desgaste</option>
                              <option value="equipamento">Equipamento</option>
                            </select>
                            <input
                              aria-label="Nome do item"
                              className="input-feudal flex-1 text-xs"
                              placeholder="Nome do item (ex.: Poção menor, Chave da abadia)"
                              value={invName}
                              onChange={(e) => setInvName(e.target.value)}
                            />
                            <input
                              type="number"
                              min={1}
                              aria-label="Quantidade do item"
                              className="input-feudal text-xs lg:w-20"
                              value={invQty}
                              onChange={(e) => setInvQty(e.target.value)}
                            />
                            <input
                              aria-label="Origem ou justificativa do item"
                              className="input-feudal flex-1 text-xs"
                              placeholder="Origem (ex.: Encontrada no claustro)"
                              value={invOrigin}
                              onChange={(e) => setInvOrigin(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn-secondary shrink-0 text-xs"
                              disabled={!invName.trim() || !invOrigin.trim()}
                              onClick={() => {
                                updateActive({
                                  inventoryChanges: [
                                    ...activeDraft.inventoryChanges,
                                    {
                                      id: crypto.randomUUID(),
                                      action: invAction,
                                      itemName: invName.trim(),
                                      quantity: Math.max(1, Math.floor(Number(invQty) || 1)),
                                      origin: invOrigin.trim(),
                                      alreadyReflectedInFinalResources:
                                        invAction === 'consumo' ? invAlreadyReflected : undefined,
                                    },
                                  ],
                                })
                                setInvName('')
                                setInvOrigin('')
                              }}
                            >
                              Adicionar
                            </button>
                          </div>
                          {invAction === 'consumo' ? (
                            <label className="flex items-center gap-2 text-xs text-on-surface-variant">
                              <input
                                type="checkbox"
                                checked={invAlreadyReflected}
                                onChange={(e) => setInvAlreadyReflected(e.target.checked)}
                              />
                              Cura/efeito desta poção já está refletido no HP/recurso final anotado acima (reduzir apenas a quantidade, sem curar duas vezes).
                            </label>
                          ) : null}
                          {activeDraft.inventoryChanges.length > 0 ? (
                            <ul className="space-y-1 text-xs">
                              {activeDraft.inventoryChanges.map((chg, idx) => (
                                <li
                                  key={chg.id ?? `${idx}-${chg.itemName}`}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded bg-bg-inset/70 px-2.5 py-1.5"
                                >
                                  <span>
                                    <strong className="uppercase">{chg.action}</strong>: {chg.itemName} ×{chg.quantity} · {chg.origin}
                                    {chg.alreadyReflectedInFinalResources ? ' (efeito já no recurso final)' : ''}
                                    {chg.pendingCatalogReview ? ' · [pendente revisão do narrador]' : ''}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    {mode === 'admin' && chg.pendingCatalogReview ? (
                                      <button
                                        type="button"
                                        className="text-emerald-300 underline"
                                        onClick={() =>
                                          updateActive({
                                            inventoryChanges: activeDraft.inventoryChanges.map((it, i) =>
                                              i === idx
                                                ? { ...it, pendingCatalogReview: false, resolvedCategory: 'other' }
                                                : it,
                                            ),
                                          })
                                        }
                                      >
                                        Aprovar item inédito
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      className="text-primary underline"
                                      onClick={() =>
                                        updateActive({
                                          inventoryChanges: activeDraft.inventoryChanges.filter((_, i) => i !== idx),
                                        })
                                      }
                                    >
                                      Remover
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>

                        <label className="block text-xs uppercase text-on-surface-variant">
                          Notas da sessão presencial
                          <textarea
                            rows={2}
                            className="input-feudal mt-1 w-full normal-case"
                            placeholder="Resumo curto dos acontecimentos, condições ou observações de papel…"
                            value={activeDraft.notes}
                            onChange={(e) => updateActive({ notes: e.target.value })}
                          />
                        </label>

                        {mode === 'player' ? (
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              className="btn-primary text-xs"
                              disabled={submitPlayer.isPending}
                              onClick={() => submitPlayer.mutate()}
                            >
                              {submitPlayer.isPending ? 'Enviando…' : 'Enviar anotações ao narrador'}
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-3 border-t border-outline-variant/40 pt-3">
                            {conflictDetail ? (
                              <div className="rounded border border-amber-500/50 bg-amber-950/40 p-3 text-xs text-amber-200 space-y-2">
                                <p>{conflictDetail}</p>
                                <label className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={acknowledgeConflicts}
                                    onChange={(e) => setAcknowledgeConflicts(e.target.checked)}
                                  />
                                  Revisei a diferença entre a ficha atual e os valores propostos e autorizo confirmar mesmo assim.
                                </label>
                              </div>
                            ) : null}
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <input
                                aria-label="Motivo para devolução ao jogador"
                                className="input-feudal flex-1 text-xs"
                                placeholder="Motivo caso precise devolver ao jogador para ajuste…"
                                value={returnReason}
                                onChange={(e) => setReturnReason(e.target.value)}
                              />
                              <button
                                type="button"
                                className="btn-secondary shrink-0 text-xs"
                                disabled={returnReason.trim().length < 2 || returnProposal.isPending}
                                onClick={() => returnProposal.mutate()}
                              >
                                Devolver para ajuste
                              </button>
                            </div>
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <input
                                aria-label="Observação do recibo oficial"
                                className="input-feudal flex-1 text-xs"
                                value={confirmReason}
                                onChange={(e) => setConfirmReason(e.target.value)}
                                placeholder="Descrição gravada no histórico e recibo oficial"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  className="btn-secondary text-xs"
                                  disabled={saveDraft.isPending}
                                  onClick={() => saveDraft.mutate()}
                                >
                                  {saveDraft.isPending ? 'Salvando…' : 'Salvar rascunho'}
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary text-xs"
                                  disabled={confirmResults.isPending}
                                  onClick={() => confirmResults.mutate()}
                                >
                                  {confirmResults.isPending ? 'Confirmando…' : 'Confirmar resultados na ficha'}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {/* Recibos emitidos */}
            {receipts.length > 0 ? (
              <section className="space-y-2 border-t border-outline-variant/40 pt-4">
                <h3 className="font-label-sm text-xs text-secondary uppercase">
                  Recibos oficiais gravados ({receipts.length})
                </h3>
                <ul className="space-y-2">
                  {receipts.map((r) => (
                    <li
                      key={r.id}
                      className="rounded border border-outline-variant/40 bg-surface-container-low p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-on-surface">
                          {r.characterName}
                          {r.isRectification ? ' · RETIFICAÇÃO' : ''} · {new Date(r.confirmedAt).toLocaleString('pt-BR')}
                        </p>
                        {mode === 'admin' && !r.isRectification ? (
                          <button
                            type="button"
                            className="btn-secondary text-[11px]"
                            onClick={() => setRectifyReceipt(r)}
                          >
                            Retificar recibo
                          </button>
                        ) : null}
                      </div>
                      <p className="mt-1 text-on-surface-variant">{r.reason}</p>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-on-surface-variant">
                        {r.summaryLines.map((line, i) => (
                          <li key={`${r.id}-${i}`}>{line}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>

                {mode === 'admin' && rectifyReceipt ? (
                  <div className="rounded border border-secondary/40 bg-bg-inset/85 p-3 space-y-2 text-xs">
                    <p className="font-semibold text-secondary uppercase">
                      Retificação vinculada ao recibo de {rectifyReceipt.characterName}
                    </p>
                    <p className="text-on-surface-variant">
                      Informe somente a diferença (delta) a corrigir. O recibo original permanece intacto.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <label className="uppercase text-on-surface-variant">
                        Delta HP
                        <input
                          type="number"
                          className="input-feudal mt-1 normal-case"
                          value={rectifyHpDelta}
                          onChange={(e) => setRectifyHpDelta(e.target.value)}
                        />
                      </label>
                      <label className="uppercase text-on-surface-variant">
                        Delta XP (+)
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-1 normal-case"
                          value={rectifyXpDelta}
                          onChange={(e) => setRectifyXpDelta(e.target.value)}
                        />
                      </label>
                      <label className="uppercase text-on-surface-variant">
                        Justificativa obrigatória
                        <input
                          className="input-feudal mt-1 normal-case"
                          placeholder="Ex.: Correção de 2 HP da anotação de papel"
                          value={rectifyJust}
                          onChange={(e) => setRectifyJust(e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        className="btn-secondary text-xs"
                        onClick={() => setRectifyReceipt(null)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn-primary text-xs"
                        disabled={rectifyJust.trim().length < 4 || rectifyMutation.isPending}
                        onClick={() => rectifyMutation.mutate()}
                      >
                        {rectifyMutation.isPending ? 'Retificando…' : 'Emitir retificação'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
