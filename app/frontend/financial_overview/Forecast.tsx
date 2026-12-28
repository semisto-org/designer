import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import { Pill } from '@/components/ui/Pill'
import { Segmented } from '@/components/ui/Segmented'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { formatEuros, formatMonth, formatShortDate } from '@/time_entries/format'
import { SENT } from './BudgetBar'
import { AmountAxis, column, GAP, HEIGHT, M, niceTicks, PlantingSeason, TooltipLine, useChartWidth } from './chart'
import type { ForecastEntry, Forecast as ForecastData } from './types'

type View = 'invoice' | 'payment'
type Column = { month: string; sent: number; signed: number; pencilled: number }

// Paler than what is paid: signed, but not earned yet. Hatched: pencilled in,
// like the forecast steps of the season frieze.
const SIGNED = 'bg-prune-400'
const PENCILLED = 'border border-dashed border-prune-500 bg-[repeating-linear-gradient(135deg,var(--color-prune-200)_0_2px,var(--color-prune-50)_2px_5px)]'
const LATER = 'later'

/**
 * « Les rentrées à venir »: the next six months, read from the season steps
 * and the amount each brings in when it ends. By month of invoice, or by
 * month of likely payment. What is not signed stands beside what is, never
 * on top of it: the two are not one sum.
 */
export function Forecast({ forecast, boardHref }: { forecast: ForecastData; boardHref: string }) {
  const { entries, undated, paymentDays } = forecast
  const [view, setView] = useState<View>('invoice')
  const columns: Column[] = forecast.months.map((m) => view === 'invoice'
    ? { month: m.month, sent: 0, signed: m.signedCents, pencilled: m.pencilledCents }
    : { month: m.month, sent: m.receivedSentCents, signed: m.receivedSignedCents, pencilled: m.receivedPencilledCents })
  const sum = (part: (c: Column) => number) => columns.reduce((total, c) => total + part(c), 0)
  const lastMonth = columns[columns.length - 1].month

  return (
    <section aria-labelledby="forecast" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h2 id="forecast" className="font-serif text-2xl font-semibold text-prune-800">{t('financial_overview.forecast.title')}</h2>
          <p className="mt-1 text-sm text-loam-600">{tf('financial_overview.forecast.hint')}</p>
        </div>
        {entries.length > 0 && (
          <Segmented<View>
            label={t('financial_overview.forecast.view')} value={view} onChange={setView}
            options={[{ value: 'invoice', label: t('financial_overview.forecast.by_invoice') }, { value: 'payment', label: t('financial_overview.forecast.by_payment') }]}
          />
        )}
      </div>

      {entries.length === 0 ? (
        <div className="mt-4 rounded-xl bg-loam-50 p-4">
          <p className="max-w-2xl text-loam-800">{tf('financial_overview.forecast.empty')}</p>
          <ButtonLink href={boardHref} variant="secondary" size="sm" className="mt-3">{t('financial_overview.forecast.empty_action')}</ButtonLink>
        </div>
      ) : (
        <>
          <p className="mt-4 max-w-3xl text-loam-800">
            {tf(view === 'invoice' ? 'financial_overview.forecast.signed' : 'financial_overview.forecast.received', { amount: formatEuros(sum((c) => c.sent + c.signed), true), month: formatMonth(lastMonth) })}
            {sum((c) => c.pencilled) > 0 && <> {tf('financial_overview.forecast.pencilled_note', { amount: formatEuros(sum((c) => c.pencilled), true) })}</>}
          </p>
          <Chart columns={columns} view={view} />
          <Steps entries={entries} columns={columns} view={view} />
          {view === 'payment' && <p className="mt-3 text-sm text-loam-600">{tf('financial_overview.forecast.payment_note', { days: paymentDays })}</p>}
        </>
      )}
      {undated.length > 0 && <Undated forecast={forecast} />}
    </section>
  )
}

function Chart({ columns, view }: { columns: Column[]; view: View }) {
  const [active, setActive] = useState<number | null>(null)
  const { box, width } = useChartWidth(false)
  const month = useMemo(() => new Intl.DateTimeFormat(localeTag(), { month: width < 480 ? 'short' : 'long' }), [width])
  const ticks = niceTicks(Math.max(...columns.map((c) => Math.max(c.sent + c.signed, c.pencilled))))
  const top = ticks[ticks.length - 1] || 1
  const base = HEIGHT - M.bottom
  const band = (width - M.left - M.right) / columns.length
  const bar = Math.min(24, band * 0.32)
  const size = (cents: number) => (cents / top) * (base - M.top)
  const pencilled = columns.some((c) => c.pencilled > 0)
  const legend = ([
    [SENT, 'sent', view === 'payment'], [SIGNED, 'signed', true], [PENCILLED, 'pencilled', pencilled],
  ] as const).filter(([, , on]) => on)
  const shown = active != null ? columns[active] : null

  return (
    <>
      <ul className="mt-3 flex flex-wrap gap-x-4 text-sm text-loam-600">
        {legend.map(([look, key]) => (
          <li key={key} className="inline-flex items-center gap-1.5"><span aria-hidden className={clsx('h-3 w-3 rounded-sm', look)} />{t(`financial_overview.forecast.${key}_legend`)}</li>
        ))}
      </ul>
      <div
        ref={box} tabIndex={0} role="group" aria-label={t('financial_overview.forecast.aria')}
        className="relative mt-2 select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-prune-500"
        onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setActive((a) => Math.min(columns.length - 1, (a ?? -1) + 1))
          else if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? columns.length) - 1))
          else return
          e.preventDefault()
        }}
      >
        <svg width={width} height={HEIGHT} className="block font-sans" aria-hidden>
          <defs>
            <pattern id="forecast-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" className="fill-prune-50" /><rect width="2" height="5" className="fill-prune-200" />
            </pattern>
          </defs>
          <AmountAxis ticks={ticks} width={width} y={(cents) => base - size(cents)} />
          {columns.map((c, i) => {
            const centre = M.left + (i + 0.5) * band
            // The pencilled column stands beside; alone, it takes the middle.
            const both = c.pencilled > 0 && c.sent + c.signed > 0
            const x = both ? centre - bar - GAP : centre - bar / 2
            const sent = size(c.sent)
            const signed = size(c.signed)
            const lift = sent > 0 && signed > GAP ? GAP : 0
            return (
              <g key={c.month} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} opacity={active == null || active === i ? 1 : 0.55}>
                <rect x={M.left + i * band} y={0} width={band} height={HEIGHT} fill="transparent" />
                {sent > 0 && <path d={column(x, base - sent, bar, sent, signed > 0 ? 0 : 4)} className="fill-humus-500" />}
                {signed > 0 && <path d={column(x, base - sent - signed, bar, signed - lift, 4)} className="fill-prune-400" />}
                {c.pencilled > 0 && <path d={column(both ? centre + GAP : x, base - size(c.pencilled), bar, size(c.pencilled), 4)} fill="url(#forecast-hatch)" strokeDasharray="4 3" className="stroke-prune-500" />}
                <text x={centre} y={base + 17} textAnchor="middle" className="fill-loam-600 text-sm">{month.format(new Date(`${c.month}-15T12:00:00`))}</text>
              </g>
            )
          })}
          <PlantingSeason months={columns} band={band} base={base} />
        </svg>
        {shown && active != null && (
          <div role="status" className="pointer-events-none absolute top-0 z-10 w-52 rounded-lg bg-white p-2.5 text-sm shadow-lg ring-1 ring-loam-200" style={{ left: Math.min(Math.max(M.left + (active + 0.5) * band - 104, 0), width - 208) }}>
            <p className="text-loam-600 first-letter:uppercase">{formatMonth(shown.month)}</p>
            {view === 'payment' && <TooltipLine color={SENT} label={t('financial_overview.forecast.sent_legend')} cents={shown.sent} />}
            <TooltipLine color={SIGNED} label={t('financial_overview.forecast.signed_legend')} cents={shown.signed} />
            {pencilled && <TooltipLine color="bg-prune-200" label={t('financial_overview.forecast.pencilled_legend')} cents={shown.pencilled} />}
          </div>
        )}
      </div>
    </>
  )
}

/** The steps behind the columns, month by month: what is invoiced, for whom, and when. */
function Steps({ entries, columns, view }: { entries: ForecastEntry[]; columns: Column[]; view: View }) {
  const dayOf = (entry: ForecastEntry) => (view === 'invoice' ? entry.invoiceOn : entry.paymentOn)
  const months = [...columns.map((c) => c.month), LATER]
  const groups = months.map((month) => ({
    month,
    column: columns.find((c) => c.month === month),
    steps: entries.filter((entry) => {
      const key = dayOf(entry).slice(0, 7)
      return month === LATER ? key > columns[columns.length - 1].month : key === month
    }),
  })).filter((group) => group.steps.length > 0 || (group.column?.sent ?? 0) > 0)

  return (
    <ol className="mt-4 grid gap-x-8 gap-y-5 lg:grid-cols-2">
      {groups.map(({ month, column: figures, steps }) => (
        <li key={month}>
          <h3 className="border-b border-dashed border-loam-300 pb-1 font-semibold text-loam-800 first-letter:uppercase">{month === LATER ? t('financial_overview.forecast.later') : formatMonth(month)}</h3>
          <ul className="divide-y divide-loam-900/5">
            {(figures?.sent ?? 0) > 0 && (
              <li className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-loam-700">{t('financial_overview.forecast.sent_line')}</span>
                <span className="shrink-0 font-semibold tabular-nums text-loam-900">{formatEuros(figures!.sent, true)}</span>
              </li>
            )}
            {steps.map((step) => (
              <li key={step.stepId} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0">
                  <Link href={`/maps/${step.mapId}/tasks?step=${step.stepId}`} className="font-semibold text-prune-700 hover:underline">{step.name}</Link>
                  <span className="block text-sm text-loam-600">{stepLine(step, view)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className={clsx('tabular-nums', step.pencilled ? 'text-loam-600' : 'font-semibold text-loam-900')}>{formatEuros(step.amountCents, true)}</span>
                  {step.pencilled && <Pill tone="neutral">{t('team_board.season.forecast_legend')}</Pill>}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}

function stepLine(step: ForecastEntry, view: View): string {
  const values = { title: step.title, date: formatShortDate(step.endsOn) }
  if (view === 'payment') return tf('financial_overview.forecast.line_payment', { title: step.title, date: formatShortDate(step.paymentOn) })
  if (step.done) return tf('financial_overview.forecast.line_done', values)
  return step.late ? tf('financial_overview.forecast.line_late', values) : tf('financial_overview.forecast.line', values)
}

function Undated({ forecast: { undated } }: { forecast: ForecastData }) {
  const total = undated.reduce((sum, project) => sum + project.amountCents, 0)
  return (
    <div className="mt-5 rounded-xl bg-loam-50 p-4">
      <p className="font-medium text-loam-900">{tf('financial_overview.forecast.undated_title', { amount: formatEuros(total, true) })}</p>
      <p className="mt-0.5 text-sm text-loam-600">{tf('financial_overview.forecast.undated_hint')}</p>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        {undated.map((project) => (
          <li key={project.mapId}>
            <Link href={`/maps/${project.mapId}/tasks`} className="font-medium text-prune-700 hover:underline">{project.name}</Link>
            <span className="ml-1.5 text-sm tabular-nums text-loam-600">{formatEuros(project.amountCents, true)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
