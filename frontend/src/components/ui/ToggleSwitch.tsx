import { useId, type ReactNode } from 'react'

type ToggleSwitchProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  description?: string
  disabled?: boolean
  id?: string
  className?: string
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
  className = '',
}: ToggleSwitchProps) {
  const autoId = useId()
  const inputId = id ?? autoId

  return (
    <label
      htmlFor={inputId}
      className={`group flex items-start gap-3 select-none ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      } ${className}`}
    >
      <span className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center">
        <input
          id={inputId}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="h-5 w-9 rounded-full border border-border-strong bg-bg-inset transition-colors duration-150 peer-checked:border-accent-primary-hover peer-checked:bg-accent-primary peer-focus-visible:ring-2 peer-focus-visible:ring-accent-primary-hover/60 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-surface"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-text-secondary shadow-sm transition-transform duration-150 peer-checked:translate-x-4 peer-checked:bg-white"
        />
      </span>
      <span className="min-w-0 flex-1 text-xs leading-snug text-text-primary sm:text-sm">
        <span className="block">{label}</span>
        {description ? <span className="mt-0.5 block text-[11px] text-text-muted">{description}</span> : null}
      </span>
    </label>
  )
}
