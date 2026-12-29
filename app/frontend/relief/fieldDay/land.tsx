import clsx from 'clsx'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Geometry } from 'geojson'
import { displayGeometry } from '@/map/zones/zones'
import type { MapFeature } from '@/types'
import { Button } from '@/components/ui/Button'
import type { LngLat } from './geodesy.ts'
import type { LandSheet } from './landSheet.ts'
import type { StakeSpot } from './stakes3d.ts'

type Spot = { x: number; y: number }

/** What the pages of the notebook can do on the land beside them. */
export type Land = {
  sheet: LandSheet
  /** Where what hangs from the land is drawn. */
  pins: HTMLElement
  at: (position: LngLat) => Spot
  /** Stands stakes; `fresh` drives them in one by one. Null takes them away. */
  stake: (spots: StakeSpot[] | null, chosen?: number | null, fresh?: boolean) => void
  /** Goes to look at these spots; `line`: from the side it shows best. */
  look: (spots: Spot[], how?: { line?: Spot[]; pitch?: number }) => void
  /** Where the page ends and the land begins (px). */
  left: () => number
  /** The land as it is this Saturday, or the project on it. */
  today: (on: boolean) => void
}

/** The shape of an element, in grid metres: a line, an outline, or a spot. */
export function shapeOf(land: Land, feature: MapFeature): { points: Spot[]; closed: boolean } | null {
  const drawn: Geometry = displayGeometry(feature)
  const on = (list: readonly (readonly number[])[]) => list.map((p) => land.at([p[0], p[1]]))
  switch (drawn.type) {
    case 'Point': return { points: on([drawn.coordinates]), closed: false }
    case 'LineString': return { points: on(drawn.coordinates), closed: false }
    case 'MultiLineString': return { points: on(drawn.coordinates.flat()), closed: false }
    case 'Polygon': return { points: on(drawn.coordinates[0].slice(0, -1)), closed: true }
    case 'MultiPolygon': return { points: on(drawn.coordinates[0][0].slice(0, -1)), closed: true }
    default: return null
  }
}

export function middleOf(points: readonly Spot[], closed: boolean): Spot {
  if (!closed && points.length > 1) return points[points.length >> 1]
  return { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length }
}

/** Something of the page that hangs from a spot of the land. */
export function LandPin({ land, at, up = 0, apart = false, className, children }: { land: Land; at: Spot; up?: number; /** Never on top of another one like it. */ apart?: boolean; className?: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => (el.current ? land.sheet.pin(el.current, { x: at.x, y: at.y }, up, apart) : undefined), [land, at.x, at.y, up, apart])
  return createPortal(<div ref={el} className="pointer-events-none absolute left-0 top-0 size-0">{apart && <span className="field-lead absolute left-0 top-0 h-0.5 rounded-full bg-prune-600" aria-hidden />}<div className={clsx('absolute', className)}>{children}</div></div>, land.pins)
}

/** A mark one can press on the land: 44 px for the finger, smaller for the eye. */
export function PinButton({ label, onPress, onPointerDown, tone, children, className, pressed }: {
  label: string
  onPress?: () => void
  onPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void
  tone: 'paper' | 'chosen' | 'a' | 'b' | 'choice' | 'leaf'
  pressed?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <Button
      variant="ghost" aria-label={label} title={label} aria-pressed={pressed} onClick={onPress} onPointerDown={onPointerDown}
      className={clsx('pointer-events-auto size-[44px]! touch-none p-0! hover:bg-transparent!', className)}
    >
      <span className={clsx('field-pop grid place-items-center font-hand font-bold leading-none shadow-[0_2px_6px_rgb(26_26_26/0.35)]', TONES[tone])}>{children}</span>
    </Button>
  )
}

const TONES = {
  paper: 'size-7.5 rounded-full bg-paper text-[1.3rem] text-loam-900 ring-1 ring-loam-300',
  leaf: 'size-8 rounded-full bg-leaf-600 text-[1.4rem] text-white ring-2 ring-paper',
  chosen: 'size-10 rounded-full bg-humus-400 text-[1.75rem] text-loam-950 ring-2 ring-paper',
  a: 'size-8 rounded-md bg-prune-800 font-sans! text-base text-white ring-2 ring-paper',
  b: 'size-8 rounded-md bg-humus-700 font-sans! text-base text-white ring-2 ring-paper',
  choice: 'size-7 rounded-full bg-paper/90 text-[1.2rem] text-prune-800 ring-2 ring-prune-600',
}
