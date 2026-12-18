import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

const activeDialogStack: HTMLElement[] = []

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('aria-hidden') && el.tabIndex !== -1,
  )
}

function isTopDialog(container: HTMLElement): boolean {
  return activeDialogStack.length === 0 || activeDialogStack[activeDialogStack.length - 1] === container
}

/**
 * Gerencia foco inicial, aprisionamento de Tab/Shift+Tab, fechamento por Escape
 * apenas da camada ativa e restauração de foco ao gatilho original (Seção 17.1).
 */
export function useAccessibleDialog(
  open: boolean,
  onClose: () => void,
  containerRef: RefObject<HTMLElement | null>,
) {
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const focusFirst = () => {
      const container = containerRef.current
      if (!container) return
      if (!container.hasAttribute('tabindex')) {
        container.setAttribute('tabindex', '-1')
      }
      const focusables = getFocusableElements(container)
      if (focusables.length > 0) {
        focusables[0]!.focus()
      } else {
        container.focus()
      }
    }

    let trackedContainer: HTMLElement | null = containerRef.current
    if (trackedContainer) {
      activeDialogStack.push(trackedContainer)
      focusFirst()
    }

    const focusTimer = window.setTimeout(() => {
      const container = containerRef.current
      if (!container) return
      trackedContainer = container
      if (!activeDialogStack.includes(container)) {
        activeDialogStack.push(container)
      }
      if (!container.contains(document.activeElement)) {
        focusFirst()
      }
    }, 0)

    const onKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current
      if (!container || !isTopDialog(container)) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusables = getFocusableElements(container)
      if (focusables.length === 0) {
        event.preventDefault()
        container.focus()
        return
      }
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown, true)
      if (trackedContainer) {
        const idx = activeDialogStack.lastIndexOf(trackedContainer)
        if (idx >= 0) activeDialogStack.splice(idx, 1)
      }
      const prev = previousFocusRef.current
      if (prev && prev.isConnected) {
        prev.focus()
      }
    }
  }, [open, containerRef])
}
