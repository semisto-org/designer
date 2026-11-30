import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { Bot, Eye, MessagesSquare, Snowflake, UserRoundSearch } from 'lucide-react'
import type { ReactNode } from 'react'
import { Pill, type PillTone } from '@/components/ui/Pill'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { BasinPriority, NotebookSummary, VerificationCounts } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.summary.${key}`, options)
const number = (n: number) => n.toLocaleString(localeTag())

export const PRIORITY_TONES: Record<BasinPriority, PillTone> = { high: 'clay', medium: 'humus', low: 'lichen' }

/**
 * The notebook in ten seconds, for a collège or a funder: what the dossier
 * counts (only what it holds, never an estimate), where to act first and
 * why, the first steps with their order of cost, and how far the desk
 * reading was checked. Indicators the dossier cannot fill are left out
 * rather than shown at zero.
 */
export function NotebookSummaryPart({ summary, territoryId, working }: { summary: NotebookSummary; territoryId: number; working: boolean }) {
  const indicators: { key: string; value: number; label: string; detail?: string }[] = []
  if (summary.damage.count > 0) {
    indicators.push({
      key: 'damage', value: summary.damage.count, label: s('damage', { count: summary.damage.count }),
      detail: [summary.damage.since ? s('damage_since', { year: summary.damage.since }) : null, summary.damage.basins > 0 ? s('damage_basins', { count: summary.damage.basins }) : null].filter(Boolean).join(', '),
    })
  }
  if (summary.basins > 0) indicators.push({ key: 'basins', value: summary.basins, label: s('basins', { count: summary.basins }), detail: s('area', { area: summary.areaKm2.toLocaleString(localeTag()) }) })
  if (summary.expectations.count > 0) {
    indicators.push({
      key: 'expectations', value: summary.expectations.count, label: s('expectations', { count: summary.expectations.count }),
      detail: summary.expectations.validated > 0 ? s('expectations_validated', { count: summary.expectations.validated }) : undefined,
    })
  }
  if (summary.actors > 0) indicators.push({ key: 'actors', value: summary.actors, label: s('actors', { count: summary.actors }), detail: summary.sources > 0 ? s('sources', { count: summary.sources }) : undefined })
  if (summary.leads.count > 0) {
    indicators.push({
      key: 'leads', value: summary.leads.count, label: s('leads', { count: summary.leads.count }),
      detail: (['soil', 'slow', 'structure'] as const).filter((rank) => summary.leads.byRank[rank] > 0).map((rank) => s(`rank_${rank}`, { count: summary.leads.byRank[rank] })).join(' · '),
    })
  }

  return (
    <section className="mt-8 break-inside-avoid-page rounded-2xl bg-white p-5 ring-1 ring-loam-200 sm:p-6">
      <h2 className="text-3xl">{s('title')}</h2>
      <p className="mt-1 text-base text-loam-600">{s('why')}</p>

      {indicators.length > 0 && (
        <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-3">
          {indicators.map((indicator) => (
            <div key={indicator.key} className={clsx('rounded-xl p-4', indicator.key === 'damage' ? 'bg-clay-50' : 'bg-loam-50')}>
              <dt className="sr-only">{indicator.label}</dt>
              <dd>
                <span className={clsx('font-serif text-4xl', indicator.key === 'damage' ? 'text-clay-700' : 'text-prune-800')}>{number(indicator.value)}</span>
                <span className="ml-2 text-base text-loam-800">{indicator.label}</span>
                {indicator.detail && <span className="mt-1 block text-base text-loam-600">{indicator.detail}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <h3 className="mt-7 text-2xl">{s('act_first')}</h3>
      {summary.priorities.length === 0 ? (
        <p className="mt-2 text-base text-loam-600">{s('act_first_none')}</p>
      ) : (
        <>
          <ol className="mt-3 grid grid-cols-1 gap-3">
            {summary.priorities.map((basin, index) => (
              <li key={basin.id} className="flex gap-3">
                <span className="w-7 shrink-0 font-serif text-2xl text-prune-800">{index + 1}.</span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-medium text-loam-900">{basin.title}</span>
                    <Pill tone={PRIORITY_TONES[basin.level]}>{t(`territories.legend.priority_${basin.level}`)}</Pill>
                  </p>
                  {basin.reason && <p className="text-base text-loam-800">{basin.reason}</p>}
                  {basin.events.length > 0 && (
                    <p className="text-base text-loam-600">
                      {s('events', { count: basin.events.length })} {basin.events.map((event) => [event.markerKind ? t(`territories.show.values.marker_kind.${event.markerKind}`).toLowerCase() : null, event.occurredOn].filter(Boolean).join(' ')).join(' · ')}
                    </p>
                  )}
                  {!basin.set && <p className="text-base text-loam-500">{s('derived')}</p>}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 rounded-xl bg-leaf-50 p-3 text-base text-leaf-900">{s('upstream')}</p>
        </>
      )}

      {summary.firstSteps.length > 0 && (
        <>
          <h3 className="mt-7 text-2xl">{s('first_steps')}</h3>
          <ol className="mt-3 grid grid-cols-1 gap-2">
            {summary.firstSteps.map((step) => (
              <li key={step.id} className="flex flex-wrap items-center gap-2 text-base">
                <span className="font-serif text-xl text-prune-800">{step.order}.</span>
                <span className="font-medium">{step.title}</span>
                {step.magnitude && <span className="text-loam-600">· {step.magnitude}</span>}
                {step.thisWinter && <Pill tone="leaf" icon={<Snowflake aria-hidden />}>{t('territories.show.badges.this_winter')}</Pill>}
              </li>
            ))}
          </ol>
        </>
      )}

      {summary.budget && (
        <p className="mt-5 text-base"><span className="font-medium">{s('budget')} : </span>{summary.budget}</p>
      )}

      {working && summary.progress && (
        <div className="mt-7">
          <h3 className="text-2xl">{s('progress_title')}</h3>
          <VerificationProgress counts={summary.progress} territoryId={territoryId} className="mt-3" />
        </div>
      )}
      {working && summary.fromAi != null && summary.kept != null && summary.fromAi > 0 && (
        <AiNote fromAi={summary.fromAi} kept={summary.kept} className="mt-4" />
      )}
    </section>
  )
}

/** One honest line for the whole dossier, instead of a badge on every card. */
export function AiNote({ fromAi, kept, className }: { fromAi: number; kept: number; className?: string }) {
  return (
    <p className={clsx('flex items-start gap-2 text-base text-loam-600', className)}>
      <Bot className="mt-0.5 h-4 w-4 shrink-0 text-loam-500" aria-hidden />
      <span>{s('from_ai', { count: fromAi, kept })}</span>
    </p>
  )
}

/**
 * How far the desk reading was checked, as a path rather than counters at
 * zero: read at the desk, confirmed by the people who know, seen on site,
 * and what comes next with a link to the sheets.
 */
export function VerificationProgress({ counts, territoryId, className, links = true }: { counts: VerificationCounts; territoryId: number; className?: string; links?: boolean }) {
  const total = counts.desk + counts.confirmed + counts.seen
  if (total === 0) return null
  const checked = counts.confirmed + counts.seen
  const pct = (n: number) => `${(n / total) * 100}%`
  const steps: { key: string; icon: ReactNode; text: string }[] = []
  if (counts.waiting > 0) steps.push({ key: 'meet', icon: <MessagesSquare className="h-4 w-4" aria-hidden />, text: s('next_meet', { count: counts.waiting }) })
  if (counts.toVisit > 0) steps.push({ key: 'visit', icon: <Eye className="h-4 w-4" aria-hidden />, text: s('next_visit', { count: counts.toVisit }) })
  if (counts.unassigned > 0) steps.push({ key: 'assign', icon: <UserRoundSearch className="h-4 w-4" aria-hidden />, text: s('next_assign', { count: counts.unassigned }) })
  return (
    <div className={className}>
      <p className="text-base text-loam-800">
        {checked === 0 ? s('progress_start', { count: total }) : s('progress_checked', { count: total, checked })}
      </p>
      <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-humus-100" role="img" aria-label={s('progress_bar', { site: counts.seen, actor: counts.confirmed, desk: counts.desk })}>
        <span className="h-full bg-leaf-500" style={{ width: pct(counts.seen) }} />
        <span className="h-full bg-prune-500" style={{ width: pct(counts.confirmed) }} />
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-base text-loam-600">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-humus-200" aria-hidden />{s('legend_desk')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-prune-500" aria-hidden />{s('legend_actor')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-leaf-500" aria-hidden />{s('legend_site')}</span>
      </p>
      {steps.length > 0 && (
        <div className="mt-3">
          <p className="font-medium text-loam-900">{s('next', { count: steps.length })}</p>
          <ul className="mt-1 grid gap-1">
            {steps.map((step) => (
              <li key={step.key} className="flex items-center gap-2 text-base text-loam-800">
                <span className="text-prune-700">{step.icon}</span>
                {links ? <Link href={`/territories/${territoryId}/confirmations`} className="hover:underline print:no-underline">{step.text}</Link> : step.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
