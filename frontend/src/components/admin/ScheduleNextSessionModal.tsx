import { useMemo, useRef, useState } from 'react'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'

const COMMON_TIMEZONES = [
  { id: 'America/Sao_Paulo', label: 'Brasília (America/Sao_Paulo)' },
  { id: 'America/Manaus', label: 'Manaus (America/Manaus)' },
  { id: 'America/Rio_Branco', label: 'Acre (America/Rio_Branco)' },
  { id: 'Europe/Lisbon', label: 'Lisboa (Europe/Lisbon)' },
  { id: 'UTC', label: 'UTC' },
] as const

function toLocalDateInput(date: Date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function toLocalTimeInput(date: Date) {
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function formatPreviewInZone(iso: string, timeZone: string) {
  try {
    const dt = new Date(iso)
    if (Number.isNaN(dt.getTime())) return 'Data inválida'
    const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone }).format(dt)
    const datePart = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone,
    }).format(dt)
    const timeParts = new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(dt)
    const [h, min] = timeParts.split(':')
    const tzName =
      timeZone === 'America/Sao_Paulo'
        ? 'Brasília'
        : timeZone === 'Europe/Lisbon'
          ? 'Lisboa'
          : timeZone
    const capWeek = weekday.charAt(0).toUpperCase() + weekday.slice(1)
    return `${capWeek}, ${datePart} às ${h}h${min ?? '00'} · ${tzName}`
  } catch {
    return new Date(iso).toLocaleString('pt-BR')
  }
}

export type ScheduleNextSessionPayload = {
  title: string
  campaignName: string
  sessionOrdinal: number
  scheduledAt: string
  timeZone: string
  operationId: string
}

type Props = {
  open: boolean
  defaultTitle: string
  defaultCampaign: string
  defaultOrdinal: number
  defaultDateIso: string
  defaultTimeZone: string
  busy?: boolean
  error?: string | null
  onClose: () => void
  onConfirm: (payload: ScheduleNextSessionPayload) => void
}

export function ScheduleNextSessionModal({
  open,
  defaultTitle,
  defaultCampaign,
  defaultOrdinal,
  defaultDateIso,
  defaultTimeZone,
  busy = false,
  error = null,
  onClose,
  onConfirm,
}: Props) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(open, onClose, dialogRef)

  const [openedAtMs] = useState(() => Date.now())
  const initialDate = useMemo(() => {
    const d = new Date(defaultDateIso)
    return Number.isNaN(d.getTime()) ? new Date(openedAtMs + 7 * 86_400_000) : d
  }, [defaultDateIso, openedAtMs])

  const [title, setTitle] = useState(defaultTitle)
  const [campaignName, setCampaignName] = useState(defaultCampaign)
  const [ordinal, setOrdinal] = useState(String(defaultOrdinal))
  const [dateStr, setDateStr] = useState(() => toLocalDateInput(initialDate))
  const [timeStr, setTimeStr] = useState(() => toLocalTimeInput(initialDate))
  const [timeZone, setTimeZone] = useState(defaultTimeZone || 'America/Sao_Paulo')
  const [opId] = useState(() => crypto.randomUUID())

  if (!open) return null

  const combinedIso = (() => {
    const parsed = new Date(`${dateStr}T${timeStr || '20:00'}:00`)
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString()
  })()

  const previewText = combinedIso ? formatPreviewInZone(combinedIso, timeZone) : 'Informe data e hora válidas.'
  const isPast = combinedIso ? Date.parse(combinedIso) < openedAtMs - 60_000 : true

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-next-session-title"
        tabIndex={-1}
        className="mesa-panel w-full max-w-lg space-y-4 p-5 outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-label-sm text-[10px] tracking-widest text-secondary uppercase">
              Prévia de agendamento
            </p>
            <h2 id="schedule-next-session-title" className="font-headline-lg text-lg text-on-surface">
              Marcar próxima sessão
            </h2>
          </div>
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-xs"
            onClick={onClose}
            aria-label="Fechar prévia de agendamento"
          >
            ✕
          </button>
        </div>

        <p className="text-xs text-on-surface-variant">
          Revise campanha, número, título, dia, horário e fuso antes de confirmar. A sessão atual permanece aberta.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs uppercase text-on-surface-variant">
            Campanha
            <input
              className="input-feudal mt-1 w-full py-1.5 text-sm normal-case"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
            />
          </label>
          <label className="text-xs uppercase text-on-surface-variant">
            Número da sessão
            <input
              type="number"
              min={1}
              step={0.5}
              className="input-feudal mt-1 w-full py-1.5 text-sm"
              value={ordinal}
              onChange={(e) => setOrdinal(e.target.value)}
            />
          </label>
          <label className="text-xs uppercase text-on-surface-variant sm:col-span-2">
            Título da sessão
            <input
              className="input-feudal mt-1 w-full py-1.5 text-sm normal-case"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="text-xs uppercase text-on-surface-variant">
            Data
            <input
              type="date"
              className="input-feudal mt-1 w-full py-1.5 text-sm"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
            />
          </label>
          <label className="text-xs uppercase text-on-surface-variant">
            Horário
            <input
              type="time"
              className="input-feudal mt-1 w-full py-1.5 text-sm"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
            />
          </label>
          <label className="text-xs uppercase text-on-surface-variant sm:col-span-2">
            Fuso horário
            <select
              className="input-feudal mt-1 w-full py-1.5 text-sm normal-case"
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded border border-secondary/40 bg-secondary/10 px-3 py-2.5 text-xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-secondary">Prévia exibida aos jogadores</p>
          <p className="mt-0.5 font-serif text-sm text-on-surface">{previewText}</p>
        </div>

        {isPast ? (
          <p className="text-xs text-primary" role="alert">
            Escolha uma data e horário futuros para agendar a próxima sessão.
          </p>
        ) : null}
        {error ? (
          <p className="text-xs text-primary" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant/30 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={busy || isPast || !title.trim() || !combinedIso}
            onClick={() =>
              onConfirm({
                title: title.trim(),
                campaignName: campaignName.trim() || defaultCampaign,
                sessionOrdinal: Number(ordinal) || defaultOrdinal,
                scheduledAt: combinedIso,
                timeZone,
                operationId: opId,
              })
            }
          >
            {busy ? 'Agendando…' : 'Confirmar próxima sessão'}
          </button>
        </div>
      </div>
    </div>
  )
}
