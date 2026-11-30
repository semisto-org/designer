import { Eye, Navigation, CloudRain } from 'lucide-react'
import { Button, buttonClass } from '@/components/ui/Button'
import { CompanionEmpty } from '@/components/ui/Companion'
import { HandNote } from '@/components/ui/HandNote'
import { Pill } from '@/components/ui/Pill'
import { t } from '@/lib/i18n'
import type { ConfirmationEntry, VerificationCounts } from '@/types/territories'
import { basinName } from './act'
import { directionsUrl, tourStops } from './tour'

const r = (key: string, options?: Record<string, string | number>) => t(`territories.confirmations.tour.${key}`, options)

/**
 * « La tournée »: what is placed on the map and still only read at the
 * desk, sub-basin by sub-basin from upstream, to walk with a phone. Each
 * stop gives the way there and one large « Vu sur place ».
 */
export function TourView({ entries, counts, canEdit, onSeen }: {
  entries: ConfirmationEntry[]
  counts: VerificationCounts
  canEdit: boolean
  onSeen: (entry: ConfirmationEntry) => void
}) {
  const stops = tourStops(entries)
  const total = entries.length + counts.seen
  const share = total > 0 ? Math.round((counts.seen / total) * 100) : 0

  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <p className="text-lg text-loam-800">
          {entries.length > 0 ? r('lead', { count: entries.length }) : r('done')}
        </p>
        {total > 0 && (
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-loam-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} aria-label={r('progress', { seen: counts.seen, total })}>
              <div className="h-full rounded-full bg-leaf-600 transition-[width] duration-500" style={{ width: `${share}%` }} />
            </div>
            <p className="mt-1 text-base text-loam-600">{r('progress', { seen: counts.seen, total })}</p>
          </div>
        )}
        {entries.length > 0 && (
          <p className="flex items-start gap-2 text-base text-loam-700"><CloudRain className="mt-1 h-4 w-4 shrink-0 text-prune-600" aria-hidden />{r('rain')}</p>
        )}
      </header>

      {entries.length === 0 && <CompanionEmpty title={r('empty_title')} why={r('empty_why')} />}

      {stops.map((stop, index) => {
        const { name } = stop.basin ? basinName(stop.basin) : { name: r('no_basin') }
        return (
          <section key={`${stop.basin ?? 'none'}-${index}`} aria-labelledby={`stop-${index}`} className="grid gap-3">
            <h2 id={`stop-${index}`} className="flex items-baseline gap-3 font-serif text-2xl text-loam-900">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full bg-white text-lg font-semibold text-prune-700 ring-2 ring-prune-300" aria-hidden>{index + 1}</span>
              <span className="min-w-0">{name}</span>
            </h2>
            <ol className="grid gap-3">
              {stop.entries.map((entry) => <Stop key={entry.id} entry={entry} canEdit={canEdit} onSeen={() => onSeen(entry)} />)}
            </ol>
          </section>
        )
      })}
    </div>
  )
}

function Stop({ entry, canEdit, onSeen }: { entry: ConfirmationEntry; canEdit: boolean; onSeen: () => void }) {
  return (
    <li className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-loam-200">
      <div>
        <p className="flex flex-wrap items-center gap-2 text-base text-loam-600">
          <Pill>{t(`territories.confirmations.kinds.${entry.kind}`)}</Pill>
          {entry.occurredLabel && <span>{entry.occurredLabel}</span>}
        </p>
        <p className="mt-1.5 text-lg font-medium leading-snug text-loam-900">{entry.title}</p>
        {entry.question
          ? <HandNote className="mt-2">{entry.question}</HandNote>
          : <p className="mt-1 text-base text-loam-700">{r(`look.${entry.kind}`)}</p>}
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        {entry.point && (
          <a href={directionsUrl(entry.point)} target="_blank" rel="noreferrer noopener" className={buttonClass('secondary', 'lg')}>
            <Navigation className="h-4 w-4" aria-hidden />{r('go')}
          </a>
        )}
        {canEdit && (
          <Button variant="leaf" size="lg" className={entry.point ? '' : 'col-span-2'} onClick={onSeen}>
            <Eye className="h-5 w-5" aria-hidden />{t('territories.confirmations.seen')}
          </Button>
        )}
      </div>
    </li>
  )
}
