import type { ReactNode } from 'react'

type EmptyStateProps = {
  icon?: string
  title: string
  description?: string
  action?: ReactNode
  compact?: boolean
  className?: string
}

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  action,
  compact = false,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex w-full flex-col items-center justify-center rounded-lg border border-border-subtle bg-bg-inset/75 text-center ${
        compact ? 'gap-1.5 px-4 py-6' : 'gap-2.5 px-6 py-10'
      } ${className}`}
    >
      <span
        className={`material-symbols-outlined text-text-secondary opacity-50 ${compact ? 'text-2xl' : 'text-4xl'}`}
        aria-hidden="true"
      >
        {icon}
      </span>
      <p className={`font-medium text-text-primary ${compact ? 'text-xs sm:text-sm' : 'text-sm'}`}>{title}</p>
      {description ? (
        <p className={`max-w-md text-text-secondary ${compact ? 'text-[11px]' : 'text-xs'} leading-relaxed`}>
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  )
}
