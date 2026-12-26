import { Clock, Footprints, X } from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { Skeleton } from '@/components/ui/Skeleton'
import { t } from '@/lib/i18n'
import { INKS } from '@/territories/plan/ink'
import { here, why } from '@/territories/plan/words'
import type { PlanKind, PlanSpot, StormWorks } from '@/types/territories'

const p = (key: string, options?: Record<string, string | number>) => t(`territories.plan.${key}`, options)
const WorkSketch = lazy(() => import('@/territories/plan/sketches/WorkSketch').then((module) => ({ default: module.WorkSketch })))

export function Swatch({ kind }: { kind: PlanKind }) {
  return <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-loam-900/15" style={{ backgroundColor: INKS[kind] }} />
}

/** The work cut open, on an ordinary day and on the day of the great rain. */
export function Sketch({ kind, age = 30, start = 'dry' }: { kind: PlanKind; age?: 1 | 5 | 15 | 30; start?: 'dry' | 'flood' }) {
  const [weather, setWeather] = useState(start)
  return (
    <div className="grid gap-2">
      <Suspense fallback={<Skeleton shape="block" />}><WorkSketch kind={kind} weather={weather} age={age} /></Suspense>
      <Segmented value={weather} onChange={setWeather} label={p('weather.label')} options={[{ value: 'dry', label: p('weather.dry') }, { value: 'flood', label: p('weather.flood') }]} />
    </div>
  )
}

/** One work: cut open, what is known of it here, why it goes there, when it serves, and who to go and see it with. */
export function Work({ spot, works, age, start }: { spot: PlanSpot; works: NonNullable<StormWorks['works']>; age?: 1 | 5 | 15 | 30; start?: 'dry' | 'flood' }) {
  const known = here(spot)
  return (
    <div className="grid gap-3" aria-live="polite">
      <Sketch kind={spot.kind} age={age} start={start} />
      {known && <p className="font-medium text-loam-900">{known}</p>}
      <p>{why(spot.kind, works)}</p>
      <p className="flex items-start gap-2 text-loam-700"><Clock className="mt-1 h-4 w-4 shrink-0 text-loam-500" aria-hidden />{p(`kinds.${spot.kind}.time`)}</p>
      <p className="flex items-start gap-2 rounded-xl bg-leaf-50 p-3"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{p(`kinds.${spot.kind}.go`)}</p>
    </div>
  )
}

/** The same on a card over the map, while the rain runs. */
export function WorkCard({ spot, works, onClose }: { spot: PlanSpot; works: NonNullable<StormWorks['works']>; onClose: () => void }) {
  return (
    <section aria-label={p(`kinds.${spot.kind}.name`)} className="absolute right-2 top-2 z-30 grid max-h-[calc(100%-1rem)] w-96 max-w-[calc(100%-1rem)] gap-3 overflow-y-auto rounded-2xl bg-white px-4 py-3 text-base text-loam-800 shadow-lg ring-1 ring-loam-200">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-serif text-xl leading-tight text-loam-900"><Swatch kind={spot.kind} />{p(`kinds.${spot.kind}.name`)}</h2>
          {(spot.place || spot.stream) && <p className="text-loam-600">{[spot.place, spot.stream].filter(Boolean).join(' · ')}</p>}
        </div>
        <IconButton label={p('close_work')} size="sm" onClick={onClose}><X /></IconButton>
      </header>
      <Work key={`${spot.kind}-${spot.m3}-${spot.ha}`} spot={spot} works={works} start="flood" />
    </section>
  )
}
