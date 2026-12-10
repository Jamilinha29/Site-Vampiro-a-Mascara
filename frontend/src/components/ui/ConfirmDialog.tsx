import { useEffect, useId, useRef } from 'react'

type ConfirmDialogProps = {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId()
  const descId = useId()
  const cancelRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    cancelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <div className="card-surface w-full max-w-md space-y-4 border-outline-variant/60 p-5 shadow-2xl">
        <div className="space-y-1.5">
          <h2 id={titleId} className="font-headline-sm text-lg text-on-surface">
            {title}
          </h2>
          <p id={descId} className="whitespace-pre-line text-sm leading-relaxed text-on-surface-variant">
            {description}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            ref={cancelRef}
            type="button"
            className="btn-secondary text-xs"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={
              tone === 'danger'
                ? 'inline-flex items-center justify-center gap-1.5 rounded border border-error/60 bg-error-container px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-50'
                : 'btn-primary text-xs'
            }
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Processando…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
