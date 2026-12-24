import { Footprints, RefreshCw, Sprout } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { BuildProgress } from '@/territories/BuildProgress'
import type { useBuild } from '@/territories/useBuild'
import type { Storm } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)
const count = (value: number, digits = 0) => value.toLocaleString(localeTag(), { maximumFractionDigits: digits })

/**
 * The same rain on the commune planted: what hedges and ponds would change,
 * and what they would not. A rule applied everywhere, never a plan: the
 * next step is out in a field, with who farms it. Shut, it says one thing.
 */
export function Planted({ works, open, building, canEdit }: { works: NonNullable<Storm['planted']>; open: boolean; building: ReturnType<typeof useBuild<Storm>>; canEdit: boolean }) {
  const { working, stopped, error, sending, build } = building
  if (working) return <BuildProgress text={works.step ? s(`steps.${works.step}`) : s(works.status)} progress={works.progress} />

  if (!works.sheets || !works.works) {
    return (
      <div className="grid gap-2">
        <p>{stopped ? s(works.status) : s('planted.offer')}</p>
        {error && <p className="text-clay-700" role="alert">{error}</p>}
        {canEdit && <Button size="sm" variant="leaf" className="justify-self-start" onClick={build} disabled={sending}><Sprout className="h-4 w-4" aria-hidden />{s(stopped ? 'retry' : 'planted.build')}</Button>}
      </div>
    )
  }

  const valleys = works.less_valleys != null && works.less_valleys > 0 && <p className="text-loam-900">{s('planted.valleys', { share: count(works.less_valleys * 100) })}</p>
  if (!open) return valleys

  const { hedge_m, ponds, farm_ha, hedge_m3, pond_m3 } = works.works
  return (
    <div className="grid max-h-60 gap-2 overflow-y-auto border-t border-loam-200 pt-2">
      {valleys}
      {works.less && works.less.length > 0 && (
        <div>
          <p>{s('planted.less')}</p>
          <ul className="ml-5 list-disc">
            {works.less.map(({ name, river, km2, less }) => <li key={`${name}-${km2}`}>{s('planted.gauge', { place: name, river: river ?? '', km2, share: count(less * 100) })}</li>)}
          </ul>
        </div>
      )}
      <p>{s('planted.upstream')}</p>
      <p>{s('planted.made', { km: count(hedge_m / 1000), ponds: count(ponds), farm: count(farm_ha), volume: count(hedge_m3 + pond_m3) })}</p>
      <p>{s('planted.time')}</p>
      <p className="flex items-start gap-2 rounded-xl bg-leaf-50 p-3"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{s('planted.go')}</p>
      {error && <p className="text-clay-700" role="alert">{error}</p>}
      {canEdit && <Button size="sm" variant="ghost" className="justify-self-start" onClick={build} disabled={sending}><RefreshCw className="h-4 w-4" aria-hidden />{s('again')}</Button>}
    </div>
  )
}
