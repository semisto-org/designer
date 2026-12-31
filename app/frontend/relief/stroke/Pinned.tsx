import clsx from 'clsx'
import { useEffect, useRef, type ReactNode } from 'react'
import { clearOf, dotted } from './clear.ts'
import type { Px } from './recognise.ts'
import type { Sides, StrokeHand } from './hand.ts'
import { GODET_ID, lengthOf } from './room.ts'

const ASKS = 'data-asks'
/** The page's own cards that hang from nothing: what hangs from the land keeps clear of them too. */
const CARDS = '[data-keeps-clear]'

/** What a card leaves to the one that waits for an answer, and to those that stay: points all over them, in the frame of `node`. */
export function askedAt(node: HTMLElement): Px[] {
  const root = node.offsetParent
  if (!root) return []
  const { left, top } = root.getBoundingClientRect()
  const points: Px[] = []
  for (const one of root.querySelectorAll(`[${ASKS}], ${CARDS}`)) {
    if (one === node) continue
    const card = one.getBoundingClientRect()
    for (let x = card.left; x <= card.right; x += 24) for (let y = card.top; y <= card.bottom; y += 24) points.push({ x: x - left, y: y - top })
  }
  return points
}

/** Something of the page that hangs from a spot of the land, on the side with room. */
export function Pinned({ hand, at, along, gap = 22, className, alert, onRest, children }: {
  hand: StrokeHand
  /** Null: nowhere on the land, only an `alert` still shows. */
  at: Sides | null
  /** All along what it speaks of: it stands beside it, never on it. */
  along?: Sides['left'][]
  /** How far it hangs from the spot (px). */
  gap?: number
  className?: string
  /** It waits for an answer: always in sight, clear of what it speaks of, and what else hangs from the land makes room for it. */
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
      if (alert) {
        const room = hand.clearRoom()
        const near = (at && (sight.at(at.right) ?? sight.at(at.left))) ?? { x: (room.left + room.right) / 2, y: room.top + 60 }
        const now = clearOf({ w, h }, room, near, [...(along?.flatMap((p) => sight.at(p) ?? []) ?? []), ...hand.handles()], was)
        const moved = !was || was.x !== now.x || was.y !== now.y
        was = now
        node.style.transform = `translate3d(${Math.round(now.x)}px, ${Math.round(now.y)}px, 0)`
        if (moved) hand.redraw()
        return
      }
      if (!at) return
      if (along && along.length > 1) {
        const line = dotted(along.flatMap((p) => sight.at(p) ?? []), 16)
        const near = sight.at(at.right) ?? sight.at(at.left)
        node.style.visibility = near && line.length ? 'visible' : 'hidden'
        if (!near || !line.length) return
        was = clearOf({ w, h }, hand.clearRoom(), near, [...line, ...askedAt(node)], was)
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
      let x = Math.min(right - w, Math.max(left, side === 'right' ? px.x + gap : px.x - gap - w))
      // Above the years, and above the godet where the two would meet (an upright tablet).
      const godet = document.getElementById(GODET_ID)
      const wells = godet?.offsetParent as HTMLElement | null
      const under = godet && wells && x < wells.offsetLeft + godet.offsetWidth ? sight.height - wells.offsetTop - godet.offsetTop + 44 : 0
      const y = Math.max(12, Math.min(sight.height - h - Math.max(150, under), px.y + 14))
      const card = node.offsetParent?.querySelector(CARDS)?.getBoundingClientRect()
      const frame = card && node.offsetParent!.getBoundingClientRect()
      if (card && frame && x < card.right - frame.left && y + h > card.top - frame.top) x = Math.min(right - w, card.right - frame.left + 12)
      node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
    })
  }, [hand, at, along, gap, alert])
  return (
    <div
      ref={el} role={alert ? 'alert' : undefined} {...(alert ? { [ASKS]: '' } : {})} className={clsx('stroke-keeps absolute left-0 top-0 z-20', className)}
      onPointerEnter={() => onRest?.(true)} onPointerLeave={() => onRest?.(false)} onFocus={() => onRest?.(true)} onBlur={() => onRest?.(false)}
    >
      {children}
    </div>
  )
}
