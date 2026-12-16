type DotRatingProps = {
  value: number
  max?: number
  min?: number
  maxSelectable?: number
  onChange?: (value: number) => void
  readOnly?: boolean
  tone?: 'blood' | 'gold'
  size?: 'md' | 'sm'
  label?: string
}

export function DotRating({
  value,
  max = 5,
  min = 0,
  maxSelectable,
  onChange,
  readOnly,
  tone = 'blood',
  size = 'md',
  label,
}: DotRatingProps) {
  const isInteractive = !readOnly && Boolean(onChange)
  const effectiveMaxSelectable = maxSelectable == null ? max : Math.max(value, Math.min(max, maxSelectable))
  // Mantém alvo tátil mínimo de 24px (WCAG 2.2 AA) sempre que interativo
  const compactReadOnly = size === 'sm' && !isInteractive
  const buttonSizeClass = compactReadOnly ? 'h-4.5 w-4.5' : 'h-6 w-6 min-h-[24px] min-w-[24px]'
  const dotSizeClass = compactReadOnly ? 'h-3 w-3' : 'h-3.5 w-3.5'

  const filledClass =
    tone === 'gold'
      ? 'border-secondary bg-secondary shadow-[0_0_6px_rgba(233,193,118,0.45)]'
      : 'border-primary-container bg-primary-container shadow-[0_0_6px_rgba(158,27,45,0.5)]'

  return (
    <div
      className={`flex shrink-0 items-center gap-0.5 ${max > 6 ? 'flex-wrap' : ''}`}
      role="group"
      aria-label={label ?? 'Classificação por pontos'}
    >
      {Array.from({ length: max }, (_, i) => {
        const level = i + 1
        const filled = i < value
        const blockedByPool = isInteractive && !filled && level > effectiveMaxSelectable
        const disabled = !isInteractive || blockedByPool
        return (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!onChange || disabled) return
              if (level === value) onChange(Math.max(min, value - 1))
              else onChange(Math.max(min, Math.min(effectiveMaxSelectable, level)))
            }}
            className={`group flex shrink-0 items-center justify-center rounded-full transition ${buttonSizeClass} ${
              !isInteractive
                ? 'cursor-default'
                : blockedByPool
                  ? 'cursor-not-allowed opacity-35'
                  : 'cursor-pointer'
            }`}
            aria-label={label ? `${label}: ${level} de ${max}` : `${level} de ${max}`}
            aria-pressed={filled}
          >
            <span
              aria-hidden="true"
              className={`rounded-full border transition ${dotSizeClass} ${
                filled ? filledClass : 'border-outline-variant/60 bg-surface-container-lowest'
              } ${disabled ? '' : 'group-hover:border-secondary'}`}
            />
          </button>
        )
      })}
    </div>
  )
}
