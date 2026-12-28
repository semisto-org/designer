import { Footprints, RefreshCw, Sprout } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { BuildProgress } from '@/territories/BuildProgress'
import type { useBuild } from '@/territories/useBuild'
import type { Planting, Storm, StormWorks } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)
const count = (value: number, digits = 0) => value.toLocaleString(localeTag(), { maximumFractionDigits: digits })

/**
 * The same rain on another landscape: hedges and ponds; the plan of a team
 * that brings landscapes back to life; the neighbours too. What it would change, and what it
 * would not. A rule applied everywhere, never a plan: the next step is out in
 * a field, with who farms it.
 */
export function Planted({ scenario, works, building, canEdit }: { scenario: Planting; works: StormWorks; building: ReturnType<typeof useBuild<Storm>>; canEdit: boolean }) {
  const { working, stopped, error, sending, build } = building
  if (working) return <BuildProgress text={works.step ? s(`steps.${works.step}`) : s(works.status)} progress={works.progress} />

  if (!works.sheets || !works.works) {
    return (
      <div className="grid gap-2">
        <p>{stopped ? s(works.status) : s(`${scenario}.offer`)}</p>
        {error && <p className="text-clay-700" role="alert">{error}</p>}
        {canEdit && <Button size="sm" variant="leaf" className="justify-self-start" onClick={build} disabled={sending}><Sprout className="h-4 w-4" aria-hidden />{s(stopped ? 'retry' : `${scenario}.build`)}</Button>}
      </div>
    )
  }

  const { hedge_m, ponds, farm_ha, hedge_m3, pond_m3, soils, bank_ha, brook_m, around_km2 } = works.works
  // What makes up a plan is told by its own view (plan/PlanView).
  const planned = works.drawing != null
  // Hedges and ponds show in the small valleys; the rest shows down the rivers.
  const valleys = works.less_valleys != null && works.less_valleys > 0 && <p className="text-loam-900">{s('planted.valleys', { share: count(works.less_valleys * 100) })}</p>
  const headline = scenario === 'planted' || !works.less?.length ? valleys : <p className="text-loam-900">{rivers(works.less.map(({ less }) => Math.round(less * 100)))}</p>

  return (
    <div className="grid gap-3">
      <h3 className="text-xl">{s('planted.change')}</h3>
      {headline}
      {works.less_built != null && works.less_built >= 0.01 && <p>{s('planted.built', { share: count(works.less_built * 100) })}</p>}
      <p>{around_km2 ? s('neighbours.upstream', { area: count(around_km2) }) : s('planted.upstream')}</p>
      {soils && <p>{s('regenerated.soaked')}</p>}
      <p className="flex items-start gap-2 rounded-xl bg-leaf-50 p-3"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{s(`${scenario}.go`)}</p>
      <details>
        <summary className="cursor-pointer font-medium text-prune-800">{t('territories.plan.truth.ask')}</summary>
        <div className="mt-2 grid gap-2 text-loam-700">
          {works.less && works.less.length > 0 && (
            <div>
              <p>{s('planted.less')}</p>
              <ul className="ml-5 list-disc">
                {works.less.map(({ name, river, km2, less }) => <li key={`${name}-${km2}`}>{s(Math.abs(less) < 0.005 ? 'planted.gauge_same' : less < 0 ? 'planted.gauge_more' : 'planted.gauge', { place: name, river: river ?? '', km2, share: count(Math.abs(less) * 100) })}</li>)}
              </ul>
            </div>
          )}
          {!planned && <p>{s('planted.made', { km: count(hedge_m / 1000), ponds: count(ponds), farm: count(farm_ha), volume: count(hedge_m3 + pond_m3) })}</p>}
          {soils && <p>{s('regenerated.soils', { rate: count((soils.rate - 1) * 100), storage: count((soils.storage - 1) * 100) })}</p>}
          {!planned && bank_ha != null && brook_m != null && bank_ha > 0 && <p>{s('regenerated.woods', { area: count(bank_ha), km: count(brook_m / 1000) })}</p>}
          <p>{s(soils ? 'regenerated.time' : 'planted.time')}</p>
        </div>
      </details>
      {error && <p className="text-clay-700" role="alert">{error}</p>}
      {canEdit && <Button size="sm" variant="ghost" className="justify-self-start" onClick={build} disabled={sending}><RefreshCw className="h-4 w-4" aria-hidden />{s('again')}</Button>}
    </div>
  )
}

/** How much lower the rivers peak, from the least to the most; and said too where one peaks higher. */
function rivers(shares: number[]) {
  const [low, high] = [Math.min(...shares), Math.max(...shares)]
  if (low <= -1) return s('planted.rivers_more', { share: count(-low) })
  if (high < 1) return s('planted.rivers_none')
  return low === high ? s('planted.rivers_same', { share: count(high) }) : s('planted.rivers', { low: count(Math.max(low, 0)), high: count(high) })
}
