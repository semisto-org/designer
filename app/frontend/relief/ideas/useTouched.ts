import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ReliefController } from '@/relief/controller'

/** One thing touched in the half one only looks at. */
export type Touched = { id: number; x: number; y: number }
/** A touch that went no further than this (px), nor lasted longer (ms), turns nothing. */
const STILL_PX = 7
const SHORT_MS = 600

/** What is touched in the other idea: a tap or a click on it, while a drag still turns both. */
export function useTouched(controller: ReliefController | null, pane: RefObject<HTMLElement | null>, wanted: (id: number) => boolean): [Touched | null, (touched: null) => void] {
  const [touched, setTouched] = useState<Touched | null>(null)
  const wants = useRef(wanted)
  wants.current = wanted
  useEffect(() => {
    const node = pane.current
    if (!controller || !node) return
    let down: { id: number; x: number; y: number; at: number } | null = null
    const press = (event: PointerEvent) => { down = down || !event.isPrimary ? null : { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now() } }
    const lift = (event: PointerEvent) => {
      const was = down
      down = null
      if (!was || was.id !== event.pointerId || Math.hypot(event.clientX - was.x, event.clientY - was.y) > STILL_PX || performance.now() - was.at > SHORT_MS) return
      const under = controller.underHand(event)
      const id = under.find((one) => wants.current(one)) ?? under[0]
      setTouched(id == null ? null : { id, x: event.clientX, y: event.clientY })
    }
    const off = () => { down = null }
    node.addEventListener('pointerdown', press)
    node.addEventListener('pointerup', lift)
    node.addEventListener('pointercancel', off)
    return () => {
      node.removeEventListener('pointerdown', press)
      node.removeEventListener('pointerup', lift)
      node.removeEventListener('pointercancel', off)
      setTouched(null)
    }
  }, [controller, pane])
  return [touched, setTouched]
}
