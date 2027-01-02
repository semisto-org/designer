import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import clsx from 'clsx'
import { namesThatFit } from '@/relief/arrange'
import type { ReliefController } from '@/relief/controller'
import { onImage } from '@/relief/renderLoop'
import { tf as t } from '@/lib/content'
import type { MapFeature } from '@/types'
import { middle, plantsAnd, type Side } from './marks.ts'
import { said, type NameOf } from './said.ts'

type Label = { id: number; text: string; weight: number; ghost?: boolean; spot: { x: number; y: number; altitude: number } }
/** More words than this would hide the land. */
const MOST = 7
const SETTLED_MS = 160

/** Where a thing stands, or the middle of those that went together. */
function spotOf(view: ReliefController, features: readonly MapFeature[]): Label['spot'] | null {
  const at = middle(features.flatMap((feature) => middle(view.outlinesOf(feature as never).flat()) ?? []))
  return at && { ...at, altitude: view.heightAt(at) }
}

function labelsOf(view: ReliefController, { own, moves, changed, missing }: Side, nameOf: NameOf): Label[] {
  const strip = (feature: MapFeature, text: string, weight: number, ghost = false) => {
    const spot = spotOf(view, [feature])
    return spot ? [{ id: feature.properties.id, text, weight, ghost, spot }] : []
  }
  return [
    ...moves.flatMap(({ here, there, metres }) => {
      const [spot, was] = [spotOf(view, here), spotOf(view, there)]
      // One plant a little further: its arrow says it.
      if (!spot || !was || (here.length === 1 && plantsAnd(here).plants)) return []
      const rise = Math.round(spot.altitude - was.altitude)
      const way = Math.abs(rise) >= 1 ? t(rise > 0 ? 'relief_ideas.differ.higher' : 'relief_ideas.differ.lower', { metres: Math.abs(rise) }) : t('relief_ideas.differ.further', { metres: Math.max(1, Math.round(metres)) })
      return [{ id: here[0].properties.id, text: t('relief_ideas.differ.way', { what: said(here, nameOf), way }), weight: 100 + here.length, spot }]
    }),
    ...plantsAnd(own).things.flatMap((one) => strip(one, nameOf(one), 80)),
    ...plantsAnd(changed).things.flatMap((one) => strip(one, t('relief_ideas.differ.changed', { what: nameOf(one) }), 60)),
    ...plantsAnd(missing).things.flatMap((one) => strip(one, t('relief_ideas.differ.missing', { what: nameOf(one) }), 40, true)),
  ]
}

/** A few words beside what differs, on strips of paper that follow the land. */
export function Labels({ controller, pane, side, nameOf }: { controller: ReliefController | null; pane: RefObject<HTMLElement | null>; side: Side; nameOf: NameOf }) {
  const labels = useMemo(() => (controller ? labelsOf(controller, side, nameOf) : []), [controller, side, nameOf])
  const [shown, setShown] = useState<readonly Label[]>([])
  const now = useRef(shown)
  now.current = shown
  const strips = useRef(new Map<number, HTMLSpanElement>())

  const place = () => {
    const box = pane.current?.getBoundingClientRect()
    for (const { id, spot } of now.current) {
      const strip = strips.current.get(id)
      const at = box && controller?.nameOnScreen(spot)
      if (!strip) continue
      const within = at && at.x > box.left + 24 && at.x < box.right - 24 && at.y > box.top + 60 && at.y < box.bottom - 8
      strip.style.visibility = within ? 'visible' : 'hidden'
      if (within) strip.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -130%) rotate(-1.5deg)`
    }
  }
  useLayoutEffect(place, [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!controller) return
    let settling: ReturnType<typeof setTimeout> | undefined
    const choose = () => {
      if (controller.disposed) return
      const spots = labels.flatMap((label) => { const at = controller.nameOnScreen(label.spot); return at ? [{ id: label.id, text: label.text, weight: label.weight, x: at.x, y: at.y, label }] : [] })
      setShown(namesThatFit(spots, MOST).map((spot) => spot.label))
    }
    const follow = () => {
      place()
      clearTimeout(settling)
      settling = setTimeout(choose, SETTLED_MS)
    }
    choose()
    const leave = onImage(follow)
    return () => { leave(); clearTimeout(settling) }
  }, [controller, labels]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="pointer-events-none fixed inset-0 z-[7] overflow-hidden" aria-hidden>
      {shown.map(({ id, text, ghost }) => (
        <span
          key={id} ref={(strip) => { if (strip) strips.current.set(id, strip); else strips.current.delete(id) }} style={{ visibility: 'hidden' }}
          className={clsx('idea-strip absolute left-0 top-0 whitespace-nowrap px-2.5 font-hand text-xl font-bold leading-7', ghost ? 'bg-paper/80 text-loam-700' : 'bg-humus-100 text-prune-900')}
        >
          {text}
        </span>
      ))}
    </div>
  )
}
