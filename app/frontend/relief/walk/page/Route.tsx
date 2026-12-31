import clsx from 'clsx'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import type { ReliefController } from '@/relief/controller'
import { onImage } from '@/relief/renderLoop'
import type { PublicStop } from '../types.ts'

type Position = [number, number]
export type Mark = { key: string; at: Position; children: ReactNode }

/**
 * What the walk writes on the land: a pencil line from stop to stop, their
 * numbers, and whatever stands at a place (`marks`). Each follows the images
 * of the view; when it rests, nothing is asked.
 */
export function Route({ land, stops, at, onStop, marks, ready, free }: {
  land: RefObject<ReliefController | null>
  stops: readonly PublicStop[]
  at: number | null
  onStop: (index: number) => void
  marks: Mark[]
  ready: boolean
  /** One looks around: the pencil line and every number show. At a stop, its own number steps aside. */
  free: boolean
}) {
  const items = useRef(new Map<string, HTMLElement>())
  const path = useRef<SVGPathElement>(null)
  const places = useRef<Array<{ key: string; at: Position }>>([])
  places.current = [...stops.map((stop) => ({ key: `stop:${stop.id}`, at: stop.view.center })), ...marks.map(({ key, at }) => ({ key, at }))]
  const known = useRef(new Map<string, ReturnType<ReliefController['spotOf']>>())

  useEffect(() => {
    if (!ready) return
    known.current.clear()
    const lay = () => {
      const c = land.current
      if (!c) return
      let d = ''
      for (const { key, at: place } of places.current) {
        const name = `${key}:${place.join()}`
        let spot = known.current.get(name)
        if (spot === undefined) known.current.set(name, spot = c.spotOf(place))
        const px = spot && c.nameOnScreen(spot)
        const item = items.current.get(key)
        if (item) {
          item.style.visibility = px ? 'visible' : 'hidden'
          if (px) {
            item.style.transform = `translate3d(${Math.round(px.x)}px, ${Math.round(px.y)}px, 0)`
            // What is written there never leaves the picture.
            item.dataset.side = px.x > (path.current?.ownerSVGElement?.clientWidth ?? 0) * 0.45 ? 'left' : 'right'
          }
        }
        if (px && key.startsWith('stop:')) d += `${d ? 'L' : 'M'}${Math.round(px.x)} ${Math.round(px.y)}`
      }
      path.current?.setAttribute('d', d || 'M0 0')
    }
    lay()
    return onImage(lay)
  }, [land, ready, stops, marks])

  const keep = (key: string) => (item: HTMLElement | null) => { if (item) items.current.set(key, item); else items.current.delete(key) }
  if (!ready) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
      <svg className={clsx('walk-route absolute inset-0 h-full w-full', !free && 'opacity-0')} aria-hidden><path ref={path} d="M0 0" /></svg>
      {stops.map((stop, i) => (
        <div key={stop.id} ref={keep(`stop:${stop.id}`)} style={{ visibility: 'hidden' }} className="absolute left-0 top-0">
          <Button
            variant="ghost" onClick={() => onStop(i)} aria-label={t('relief_walk.page.go', { number: i + 1, name: stop.name })} aria-current={at === i || undefined}
            className={clsx('walk-stone pointer-events-auto absolute! -left-[18px] -top-[18px] size-9 p-0! font-hand! text-2xl!', at === i && 'walk-stone-on', at === i && !free && 'walk-stone-aside')}
          >{i + 1}</Button>
        </div>
      ))}
      {marks.map((mark) => <div key={mark.key} ref={keep(mark.key)} style={{ visibility: 'hidden' }} className="absolute left-0 top-0">{mark.children}</div>)}
    </div>
  )
}
