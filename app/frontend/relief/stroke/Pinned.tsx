import clsx from 'clsx'
import { useEffect, useRef, type ReactNode } from 'react'
import type { Sides, StrokeHand } from './hand.ts'
import { lengthOf } from './room.ts'

/** The ink in hand and its buttons: what hangs from the land keeps clear of them. */
export const GODET_ID = 'stroke-godet'

/** Something of the page that hangs from a spot of the land, on the side with room. */
export function Pinned({ hand, at, gap = 22, className, alert, onRest, children }: {
  hand: StrokeHand
  at: Sides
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
    return hand.pin(node, (sight) => {
      const { offsetWidth: w, offsetHeight: h } = node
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
  }, [hand, at, gap])
  return (
    <div
      ref={el} role={alert ? 'alert' : undefined} className={clsx('stroke-keeps absolute left-0 top-0 z-20', className)}
      onPointerEnter={() => onRest?.(true)} onPointerLeave={() => onRest?.(false)} onFocus={() => onRest?.(true)} onBlur={() => onRest?.(false)}
    >
      {children}
    </div>
  )
}
