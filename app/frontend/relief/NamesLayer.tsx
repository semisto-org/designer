// The names of what stands on the land, laid over the 3D like the labels
// of the map: each follows its plant or its pond as the view turns, and the
// ones that would cover another, or stand behind the hill, wait their turn.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { namesThatFit } from './arrange.ts'
import type { ReliefController } from './controller.ts'
import { onImage } from './renderLoop.ts'

type Anchor = ReturnType<ReliefController['nameAnchors']>[number]
type Label = Anchor & { text: string; weight: number }

/** Still for this long (ms): time to choose again which names show. */
const SETTLED = 160
/** While the view keeps moving, choose again this often at most. */
const MOVING = 700

export function NamesLayer({ controller, nameOf, version }: {
  controller: RefObject<ReliefController | null>
  /** The name of an element and whether someone gave it one; null: none to show. */
  nameOf: (id: number) => { text: string; own: boolean } | null
  /** Changes with what the 3D shows: the elements, the year. */
  version: unknown
}) {
  const [labels, setLabels] = useState<Label[]>([])
  const shown = useRef(labels)
  shown.current = labels
  const spans = useRef(new Map<number, HTMLSpanElement>())
  const names = useRef(nameOf)
  names.current = nameOf

  const place = () => {
    const c = controller.current
    for (const label of shown.current) {
      const span = spans.current.get(label.id)
      const at = c?.nameOnScreen(label)
      if (!span) continue
      span.style.visibility = at ? 'visible' : 'hidden'
      if (at) span.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`
    }
  }
  // Those just chosen, before they are seen.
  useLayoutEffect(place, [labels]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let settling: ReturnType<typeof setTimeout> | undefined
    let pose = ''
    let moved = performance.now()
    let chosen = 0
    let stale = true
    let all: Label[] | null = null

    const choose = (c: ReliefController) => {
      all ??= c.nameAnchors().flatMap((anchor) => {
        const name = names.current(anchor.id)
        // A name given on purpose first, then the widest crowns.
        return name ? [{ ...anchor, text: name.text, weight: name.own ? 1000 : anchor.crown }] : []
      })
      const spots = all.flatMap((label) => {
        const at = c.nameOnScreen(label)
        if (!at || at.x < 0 || at.y < 0 || at.x > window.innerWidth || at.y > window.innerHeight) return []
        return [{ id: label.id, text: label.text, weight: label.weight, x: at.x, y: at.y, label }]
      })
      setLabels(namesThatFit(spots, 90).filter((spot) => !c.nameHidden(spot.label)).slice(0, 60).map((spot) => spot.label))
    }
    // With each image of the view, and once more when it has come to rest.
    const follow = () => {
      const c = controller.current
      const view = c?.cameraView()
      if (!c || !view) return
      const now = performance.now()
      const next = `${view.position} ${view.target} ${c.heading()} ${window.innerWidth} ${window.innerHeight}`
      if (next !== pose) {
        pose = next
        moved = now
        stale = true
      }
      if (stale && (now - moved > SETTLED || now - chosen > MOVING)) {
        stale = now - moved <= SETTLED
        chosen = now
        choose(c)
      }
      place()
      clearTimeout(settling)
      if (stale) settling = setTimeout(follow, SETTLED + 20)
    }
    follow()
    const leave = onImage(follow)
    window.addEventListener('resize', follow)
    return () => {
      leave()
      clearTimeout(settling)
      window.removeEventListener('resize', follow)
    }
  }, [controller, version])

  return (
    <div className="pointer-events-none fixed inset-0 z-[5] overflow-hidden" aria-hidden>
      {labels.map((label) => (
        <span
          key={label.id}
          ref={(span) => { if (span) spans.current.set(label.id, span); else spans.current.delete(label.id) }}
          style={{ visibility: 'hidden' }}
          className="absolute left-0 top-0 max-w-48 truncate rounded-full bg-paper/90 px-2 text-sm font-medium leading-6 text-loam-900 shadow-sm"
        >
          {label.text}
        </span>
      ))}
    </div>
  )
}
