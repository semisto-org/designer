import { fingerTap, type Finger } from '@/map/editor/touchGestures'
import { selectionMove } from '@/map/selection/move'

/**
 * Listens for finger taps on the map (two fingers: undo, three: redo) and
 * keeps them from MapLibre, whose two-finger tap would zoom out. The Apple
 * Pencil is not a finger: a stroke of it never counts. Returns the cleanup.
 */
export function listenFingerTaps(root: HTMLElement, surface: HTMLElement, onTap: (direction: 'undo' | 'redo') => void): () => void {
  let gesture: { startedAt: number; maxFingers: number; fingers: Map<number, Finger>; spoilt: boolean } | null = null
  const point = (t: Touch) => ({ x: t.clientX, y: t.clientY })
  const isStylus = (t: Touch) => (t as Touch & { touchType?: string }).touchType === 'stylus'

  const onStart = (e: TouchEvent) => {
    // Every finger on the glass is new: a new gesture, whatever an earlier one left (a touchend another handler kept).
    if (!gesture || e.touches.length === e.changedTouches.length) {
      gesture = null
      if (!surface.contains(e.target as Node)) return
      gesture = { startedAt: e.timeStamp, maxFingers: 0, fingers: new Map(), spoilt: false }
    }
    for (const t of Array.from(e.changedTouches)) {
      if (isStylus(t)) gesture.spoilt = true
      gesture.fingers.set(t.identifier, { id: t.identifier, from: point(t), at: point(t) })
    }
    gesture.maxFingers = Math.max(gesture.maxFingers, e.touches.length)
  }
  const onMove = (e: TouchEvent) => {
    if (!gesture) return
    for (const t of Array.from(e.changedTouches)) {
      const finger = gesture.fingers.get(t.identifier)
      if (finger) finger.at = point(t)
    }
  }
  const onEnd = (e: TouchEvent) => {
    if (!gesture) return
    onMove(e)
    if (e.type === 'touchcancel') gesture.spoilt = true
    if (e.touches.length > 0) return
    const done = gesture
    gesture = null
    const direction = done.spoilt ? null : fingerTap({ ...done, endedAt: e.timeStamp, fingers: [...done.fingers.values()] })
    // Two fingers on shapes being moved turn them (SelectionOverlay): a still tap there is theirs.
    if (!direction || selectionMove.active) return
    // Ours alone: MapLibre would zoom out, and no click follows.
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
    onTap(direction)
  }

  root.addEventListener('touchstart', onStart, { capture: true, passive: true })
  root.addEventListener('touchmove', onMove, { capture: true, passive: true })
  root.addEventListener('touchend', onEnd, { capture: true, passive: false })
  root.addEventListener('touchcancel', onEnd, { capture: true, passive: false })
  return () => {
    root.removeEventListener('touchstart', onStart, { capture: true })
    root.removeEventListener('touchmove', onMove, { capture: true })
    root.removeEventListener('touchend', onEnd, { capture: true })
    root.removeEventListener('touchcancel', onEnd, { capture: true })
  }
}
