import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ToastContext, type ToastKind } from './useToast'

type Toast = {
  id: string
  message: string
  kind: ToastKind
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const mountedRef = useRef(true)
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  useEffect(() => {
    mountedRef.current = true
    const timers = timersRef.current
    return () => {
      mountedRef.current = false
      for (const timer of timers.values()) {
        globalThis.clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const dismiss = useCallback((id: string) => {
    const existing = timersRef.current.get(id)
    if (existing !== undefined) {
      globalThis.clearTimeout(existing)
      timersRef.current.delete(id)
    }
    if (!mountedRef.current) return
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const push = useCallback((message: string, kind: ToastKind = 'info') => {
    if (!mountedRef.current) return
    const id = crypto.randomUUID()
    setToasts((prev) => [...prev, { id, message, kind }])
    const timer = globalThis.setTimeout(() => {
      timersRef.current.delete(id)
      if (!mountedRef.current) return
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4500)
    timersRef.current.set(id, timer)
  }, [])

  const value = useMemo(() => ({ push }), [push])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="no-print pointer-events-none fixed top-16 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded border bg-surface-container-lowest/95 px-4 py-3 text-sm shadow-xl backdrop-blur ${
              toast.kind === 'success'
                ? 'border-success/70 text-on-surface shadow-success/15'
                : toast.kind === 'error'
                  ? 'border-error/70 text-on-surface shadow-error-container/30'
                  : 'border-outline-variant text-on-surface'
            }`}
          >
            <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="shrink-0 rounded p-0.5 text-on-surface-variant transition hover:text-on-surface"
              aria-label="Fechar aviso"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
