import { useEffect, useState } from 'react'

/**
 * Publishes how high the foot of the studio stands (the crate or the bench)
 * for what rests on it: the map's own foot, the sheets, the messages.
 */
export function useFoot(): (element: HTMLElement | null) => void {
  const [element, setElement] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!element) return
    const root = document.documentElement
    const read = () => {
      const top = element.getBoundingClientRect().top
      root.style.setProperty('--studio-foot', `${Math.max(0, Math.round(window.innerHeight - top))}px`)
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    window.addEventListener('resize', read)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', read)
      root.style.removeProperty('--studio-foot')
    }
  }, [element])
  return setElement
}
