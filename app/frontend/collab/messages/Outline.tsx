import clsx from 'clsx'
import { useMemo } from 'react'
import { NumberPin } from '@/components/ui/NumberPin'
import { t } from '@/lib/i18n'
import type { SketchGeometry } from '@/types/myMaps'

type Point = [number, number]

function rings(geometry: SketchGeometry | null): Point[][] {
  const found: Point[][] = []
  const visit = (node: unknown) => {
    if (!Array.isArray(node) || !Array.isArray(node[0])) return
    if (typeof (node[0] as unknown[])[0] === 'number') found.push(node as Point[])
    else node.forEach(visit)
  }
  visit(geometry?.coordinates)
  return found
}

/** North up, in a square of 100, metres kept in proportion. `extra`: points to keep in view beside the outline. */
function frame(outline: Point[][], extra: Point[] = []) {
  const points = [...outline.flat(), ...extra]
  if (points.length === 0) return null
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const squeeze = Math.cos(((south + north) / 2) * (Math.PI / 180))
  const size = Math.max((east - west) * squeeze, north - south) || 0.0005
  const left = 50 - ((east - west) * squeeze * 50) / size
  const top = 50 - ((north - south) * 50) / size
  return ([lng, lat]: Point): Point => [left + ((lng - west) * squeeze * 100) / size, top + ((north - lat) * 100) / size]
}

const path = (outline: Point[][], place: (p: Point) => Point) =>
  outline.map((ring) => `M${ring.map((p) => place(p).map((n) => n.toFixed(1)).join(' ')).join('L')}Z`).join('')

/** The icon of a project: the outline of its own place. A dashed circle while nobody drew it. */
export function RoomOutline({ boundary, lively, className }: { boundary: SketchGeometry | null; lively?: boolean; className?: string }) {
  const d = useMemo(() => {
    const outline = rings(boundary)
    const place = frame(outline)
    return place && path(outline, place)
  }, [boundary])
  return (
    <svg viewBox="-8 -8 116 116" aria-hidden className={clsx('shrink-0 stroke-loam-700', lively ? 'fill-leaf-300' : 'fill-leaf-100', className ?? 'h-10 w-10')} strokeWidth="3.5" strokeLinejoin="round">
      {d ? <path d={d} fillRule="evenodd" /> : <circle cx="50" cy="50" r="40" strokeDasharray="9 8" className="fill-loam-50 stroke-loam-500" />}
    </svg>
  )
}

export type SpokenPlace = { messageId: number; location: Point; number: number; label: string }

/** « On parle de ces endroits »: the place's outline, with the spots its messages are pinned to. */
export function PlacesSketch({ name, boundary, places, onOpen }: {
  name: string
  boundary: SketchGeometry | null
  places: SpokenPlace[]
  onOpen: (place: SpokenPlace) => void
}) {
  const outline = useMemo(() => rings(boundary), [boundary])
  const place = frame(outline, places.map((p) => p.location))
  if (!place) return null
  return (
    <div className="relative aspect-square w-full rounded-2xl bg-loam-50 ring-1 ring-loam-900/10">
      <div className="absolute inset-6">
        <svg viewBox="0 0 100 100" role="img" aria-label={t('my_maps.sketch.label', { name })} className="absolute inset-0 h-full w-full overflow-visible fill-leaf-100 stroke-loam-700" strokeLinejoin="round">
          {outline.length > 0 && <path d={path(outline, place)} fillRule="evenodd" vectorEffect="non-scaling-stroke" strokeWidth="1.5" />}
        </svg>
        {places.map((spot) => {
          const [x, y] = place(spot.location)
          return (
            <span key={spot.messageId} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
              <NumberPin number={spot.number} label={spot.label} onClick={() => onOpen(spot)} />
            </span>
          )
        })}
      </div>
    </div>
  )
}
