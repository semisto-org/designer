import clsx from 'clsx'
import { useEffect, useRef, type ReactNode } from 'react'
import { clearOf, dotted } from './clear.ts'
import type { Px } from './recognise.ts'
import type { Sides, StrokeHand } from './hand.ts'
import { GODET_ID, lengthOf } from './room.ts'

/** Something of the page that hangs from a spot of the land, on the side with room. */
export function Pinned({ hand, at, along, gap = 22, className, alert, onRest, children }: {
  hand: StrokeHand
  at: Sides
  /** All along what it speaks of: it stands beside it, never on it. */
  along?: Sides['left'][]
  /** How far it hangs from the spot (px). */
  gap?: number
  className?: string
  alert?: boolean
  onRest?: (on: boolean) => void
  children: ReactNode
}) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = el.current
    if (!node) return
    let side: 'left' | 'right' | null = null
    let was: Px | null = null
    return hand.pin(node, (sight) => {
      const { offsetWidth: w, offsetHeight: h } = node
      if (along && along.length > 1) {
        const line = dotted(along.flatMap((p) => sight.at(p) ?? []), 16)
        const near = sight.at(at.right) ?? sight.at(at.left)
        node.style.visibility = near && line.length ? 'visible' : 'hidden'
        if (!near || !line.length) return
        was = clearOf({ w, h }, hand.clearRoom(), near, line, was)
        node.style.transform = `translate3d(${Math.round(was.x)}px, ${Math.round(was.y)}px, 0)`
        return
      }
      const styles = getComputedStyle(node)
      const left = lengthOf(styles.getPropertyValue('--scene-left'))
      const right = sight.width - lengthOf(styles.getPropertyValue('--scene-right'))
      // Chosen once: a tag that changes side while the view turns would jump.
      side ??= (sight.at(at.right)?.x ?? 0) + gap + w > right && (sight.at(at.left)?.x ?? 0) - gap - w > left ? 'left' : 'right'
      const px = sight.at(at[side])
      node.style.visibility = px ? 'visible' : 'hidden'
      if (!px) return
      const x = Math.min(right - w, Math.max(left, side === 'right' ? px.x + gap : px.x - gap - w))
      // Above the years, and above the godet where the two would meet (an upright tablet).
      const godet = document.getElementById(GODET_ID)
      const wells = godet?.offsetParent as HTMLElement | null
      const under = godet && wells && x < wells.offsetLeft + godet.offsetWidth ? sight.height - wells.offsetTop - godet.offsetTop + 44 : 0
      const y = Math.max(12, Math.min(sight.height - h - Math.max(150, under), px.y + 14))
      node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
    })
  }, [hand, at, along, gap])
  return (
    <div
      ref={el} role={alert ? 'alert' : undefined} className={clsx('stroke-keeps absolute left-0 top-0 z-20', className)}
      onPointerEnter={() => onRest?.(true)} onPointerLeave={() => onRest?.(false)} onFocus={() => onRest?.(true)} onBlur={() => onRest?.(false)}
    >
      {children}
    </div>
  )
}
