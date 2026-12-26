import { useEffect, useRef, type ReactNode } from 'react'

/**
 * The title of what is said beside the map in place of the dossier. It is
 * read from there: the column goes back to its top, a screen reader to this
 * title, and to where it was once this closes.
 */
export function Said({ children }: { children: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const before = document.activeElement
    title.current?.closest('aside')?.scrollTo({ top: 0 })
    title.current?.focus({ preventScroll: true })
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }) }
  }, [])
  return <h2 ref={title} tabIndex={-1} className="flex items-center gap-2 text-3xl leading-tight outline-none">{children}</h2>
}
