import { ArrowRight, Footprints, List, MapPin, Users } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { KINDS, amount, count } from '@/territories/plan/words'
import { Swatch } from '@/territories/works/Work'
import type { PilotEffect, PilotValley, PlanKind } from '@/types/territories'

const p = (key: string, options?: Record<string, string | number>) => t(`territories.plan.story.pilot.${key}`, options)
/** Shares are worked out to the hundredth, and not known that well: told to the nearest twentieth. */
const about = (share: number) => Math.round(share * 20) * 5
/** Under this share, a neighbouring commune has its part in the valley. */
const SHARED = 0.97

export const nameOf = ({ place, stream }: PilotValley) => place ?? stream ?? ''

/** The small valleys where to start, the one the figures suggest first; a click on one opens it. */
export function Pilots({ valleys, onPick }: { valleys: PilotValley[]; onPick: (valley: number) => void }) {
  return (
    <>
      <p>{p('text')}</p>
      <p>{p('order', { count: valleys.length })}</p>
      <ol className="-mx-2 grid gap-1">
        {valleys.map((valley, k) => (
          <li key={valley.valley}>
            <RowButton className="p-2" onClick={() => onPick(valley.valley)}>
              <span aria-hidden className="mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-prune-700 px-1.5 text-base font-semibold text-white">{k + 1}</span>
              <span className="min-w-0">
                <span className="block font-medium text-loam-900">{nameOf(valley)}</span>
                <span className="block text-loam-700">{p('size', { count: valley.fields, km2: count(valley.km2, 1) })}</span>
                <span className="block text-loam-700">{valley.summer.houses ? p('row', { before: count(valley.summer.houses), after: count(valley.summer.houses_with ?? 0) }) : p('row_none')}</span>
              </span>
            </RowButton>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-loam-50 p-3">{p('discuss')}</p>
    </>
  )
}

/** One of them: what it would gain, what would be done there, whom to gather and where to measure the water. */
export function Pilot({ valley, valleys, summer, onPick, onAsk, onOutlet, onWhole }: {
  valley: PilotValley; valleys: PilotValley[]
  /** The summer storm, in millimetres in an hour. */
  summer: number
  onPick: (valley: number | null) => void; onAsk: (kind: PlanKind) => void; onOutlet: () => void; onWhole: () => void
}) {
  const at = valleys.indexOf(valley)
  const higher = (valley.summer.houses_higher ?? 0) + (valley.storm.houses_higher ?? 0)
  const works = { ...valley.works, farm_ha: valley.farm_ha }
  return (
    <>
      {valley.stream && valley.stream !== nameOf(valley) && <p className="font-serif text-xl text-loam-900">{valley.stream}</p>}
      <p>{p('if_all')}</p>
      <Effects valley={valley} />
      {higher > 0 && <p className="rounded-xl bg-humus-50 p-3">{t('territories.change.houses.higher', { count: higher })}</p>}
      <p className="text-loam-700">{p('limits', { mm: count(summer) })}</p>
      <div className="grid gap-2">
        <h3 className="text-xl">{p('works')}</h3>
        <ul className="flex flex-wrap gap-1.5">
          {KINDS.flatMap((kind) => { const text = amount(kind, works); return text ? [<li key={kind}><ChipButton className="text-base" icon={<Swatch kind={kind} />} onClick={() => onAsk(kind)}>{text}</ChipButton></li>] : [] })}
        </ul>
      </div>
      <div className="grid gap-2">
        <h3 className="flex items-center gap-2 text-xl"><Users className="h-5 w-5 text-loam-500" aria-hidden />{p('meet')}</h3>
        <p>{p('farms', { count: valley.fields, area: count(valley.farm_ha) })}</p>
        {valley.inside < SHARED && <p>{p('shared', { share: count((1 - valley.inside) * 100) })}</p>}
      </div>
      <div className="grid justify-items-start gap-2 rounded-2xl bg-leaf-50 p-4">
        <p className="flex items-start gap-2"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{p('measure')}</p>
        <div className="flex flex-wrap gap-2">
          <ChipButton tone="leaf" className="text-base" icon={<MapPin aria-hidden />} onClick={onOutlet}>{p('outlet')}</ChipButton>
          <ChipButton className="text-base" onClick={onWhole}>{p('whole')}</ChipButton>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => onPick(null)}><List className="h-4 w-4" aria-hidden />{p('all')}</Button>
        {at < valleys.length - 1 && <Button variant="ghost" onClick={() => onPick(valleys[at + 1].valley)}>{p('next')}<ArrowRight className="h-4 w-4" aria-hidden /></Button>}
      </div>
    </>
  )
}

/** Both storms on this valley alone, side by side. */
function Effects({ valley }: { valley: PilotValley }) {
  return (
    <table className="w-full border-separate border-spacing-0 text-left tabular-nums">
      <thead><tr className="text-loam-600"><td /><th scope="col" className="pb-1 pr-3 font-normal">{p('peak')}</th><th scope="col" className="pb-1 font-normal">{p('houses')}</th></tr></thead>
      <tbody>{(['summer', 'storm'] as const).map((storm) => <Effect key={storm} name={p(storm)} effect={valley[storm]} />)}</tbody>
    </table>
  )
}

function Effect({ name, effect: { less_peak = 0, houses, houses_with } }: { name: string; effect: PilotEffect }) {
  const cell = 'border-t border-loam-200 py-2 pr-3'
  const told = () => {
    if (houses == null) return ''
    const after = houses_with ?? 0
    if (after === houses) return houses ? p('still', { count: count(houses) }) : p('none')
    return p('from_to', { before: count(houses), after: count(after) })
  }
  return (
    <tr>
      <th scope="row" className={`${cell} font-medium text-loam-900`}>{name}</th>
      <td className={`${cell} font-serif text-2xl text-loam-900`}>{about(less_peak) === 0 ? p('same') : p(less_peak > 0 ? 'less' : 'more', { share: count(Math.abs(about(less_peak))) })}</td>
      <td className={`${cell} font-serif text-2xl text-loam-900`}>{told()}</td>
    </tr>
  )
}
