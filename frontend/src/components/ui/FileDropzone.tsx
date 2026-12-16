import { useId, useState, type DragEvent } from 'react'

type FileDropzoneProps = {
  accept?: string
  multiple?: boolean
  disabled?: boolean
  label?: string
  hint?: string
  fileName?: string | null
  icon?: string
  ariaLabel?: string
  variant?: 'dropzone' | 'compact'
  className?: string
  onFilesSelected: (files: File[]) => void
}

export function FileDropzone({
  accept,
  multiple = false,
  disabled = false,
  label = 'Clique para escolher ou arraste o arquivo aqui',
  hint,
  fileName,
  icon = 'upload_file',
  ariaLabel,
  variant = 'dropzone',
  className = '',
  onFilesSelected,
}: FileDropzoneProps) {
  const inputId = useId()
  const [dragging, setDragging] = useState(false)

  function emitFiles(list: FileList | null) {
    if (disabled || !list || list.length === 0) return
    const files = Array.from(list)
    if (files.length > 0) onFilesSelected(files)
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    if (disabled) return
    event.preventDefault()
    event.stopPropagation()
    if (!dragging) setDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
    emitFiles(event.dataTransfer.files)
  }

  if (variant === 'compact') {
    return (
      <div className={`flex flex-wrap items-center gap-2.5 ${className}`}>
        <label
          htmlFor={inputId}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium transition ${
            disabled
              ? 'cursor-not-allowed border-border-subtle bg-bg-inset/60 text-text-muted opacity-60'
              : dragging
                ? 'border-accent-primary-hover bg-accent-primary/15 text-text-primary'
                : 'border-dashed border-border-strong bg-bg-inset text-text-primary hover:border-accent-gold/55 hover:bg-surface-elevated'
          }`}
        >
          <span className="material-symbols-outlined text-base text-accent-gold" aria-hidden="true">
            {icon}
          </span>
          <span>{label}</span>
          <input
            id={inputId}
            type="file"
            accept={accept}
            multiple={multiple}
            disabled={disabled}
            aria-label={ariaLabel ?? label}
            className="sr-only"
            onChange={(event) => {
              emitFiles(event.currentTarget.files)
              event.currentTarget.value = ''
            }}
          />
        </label>
        {fileName ? (
          <span className="inline-flex max-w-full items-center gap-1.5 rounded border border-border-subtle bg-bg-inset px-2.5 py-1 text-xs text-text-secondary">
            <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">
              attach_file
            </span>
            <span className="truncate">{fileName}</span>
          </span>
        ) : hint ? (
          <span className="text-[11px] text-text-muted">{hint}</span>
        ) : null}
      </div>
    )
  }

  return (
    <label
      htmlFor={inputId}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center transition ${
        disabled
          ? 'cursor-not-allowed border-border-subtle bg-bg-inset/60 opacity-55'
          : dragging
            ? 'cursor-pointer border-accent-primary-hover bg-accent-primary/12 shadow-[0_0_0_3px_rgba(158,42,43,0.18)]'
            : 'cursor-pointer border-border-strong bg-bg-inset hover:border-accent-gold/55 hover:bg-surface-elevated/70'
      } ${className}`}
    >
      <span
        className="flex h-10 w-10 items-center justify-center rounded-full border border-border-subtle bg-surface text-accent-gold transition group-hover:border-accent-gold/45"
        aria-hidden="true"
      >
        <span className="material-symbols-outlined text-xl">{icon}</span>
      </span>
      <span className="text-xs font-semibold text-text-primary">{label}</span>
      {hint ? <span className="max-w-md text-[11px] leading-relaxed text-text-muted">{hint}</span> : null}
      {fileName ? (
        <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded border border-accent-gold/30 bg-surface px-2.5 py-1 text-[11px] font-medium text-accent-gold">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            check_circle
          </span>
          <span className="truncate">{fileName}</span>
        </span>
      ) : null}
      <input
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        aria-label={ariaLabel ?? label}
        className="sr-only"
        onChange={(event) => {
          emitFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }}
      />
    </label>
  )
}
