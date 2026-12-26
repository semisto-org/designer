import { Scale } from 'lucide-react'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { doubtOf } from '@/territories/storm/doubtful'
import type { Storm } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)

/**
 * How far the calculation is from what the river gauges measured then, where
 * it is far: said before anybody shows the map to somebody else. Only the
 * share is told: the flows belong to who measured them.
 */
export function Doubt({ storm }: { storm: Storm }) {
  const doubt = doubtOf(storm.check)
  if (!storm.outdated && !doubt) return null
  const times = (value: number) => value.toLocaleString(localeTag(), { maximumFractionDigits: 1 })
  return (
    <div className="flex items-start gap-2 rounded-xl bg-humus-50 p-3 text-humus-900">
      <Scale className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="grid gap-1">
        {storm.outdated && <p>{s('outdated')}</p>}
        {doubt && <p>{s(doubt.worst.peak > 1 ? 'doubt.more' : 'doubt.less', { river: doubt.worst.river ?? '', place: doubt.worst.name, times: times(doubt.worst.peak), share: Math.round(doubt.worst.peak * 100) })} {s(doubt.useless ? 'doubt.never' : 'doubt.use')}</p>}
      </div>
    </div>
  )
}
