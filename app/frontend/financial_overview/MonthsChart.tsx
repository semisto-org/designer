import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { formatEuros, formatHours, formatMonth } from '@/time_entries/format'
import { PAID, SENT } from './BudgetBar'
import { AmountAxis, column, GAP, HEIGHT, M, niceTicks, PlantingSeason, TooltipLine, useChartWidth } from './chart'
import type { Overview } from './types'

/** « Mois après mois »: what was invoiced over twelve months, paid or not, with the planting season under it. */
export function MonthsChart({ overview }: { overview: Overview }) {
  const { months, years } = overview
  const [active, setActive] = useState<number | null>(null)
  const empty = months.every((m) => m.paidCents + m.unpaidCents === 0)

  const { box, width } = useChartWidth(empty)
  const letter = useMemo(() => new Intl.DateTimeFormat(localeTag(), { month: width < 560 ? 'narrow' : 'short' }), [width])
  const ticks = niceTicks(Math.max(...months.map((m) => m.paidCents + m.unpaidCents)))
  const top = ticks[ticks.length - 1] || 1
  const base = HEIGHT - M.bottom
  const band = (width - M.left - M.right) / months.length
  const bar = Math.min(24, band * 0.6)
  const size = (cents: number) => (cents / top) * (base - M.top)

  const shown = active != null ? months[active] : null

  return (
    <section aria-labelledby="months" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10 sm:p-5">
      <h2 id="months" className="font-serif text-2xl font-semibold text-prune-800">{t('financial_overview.months.title')}</h2>
      <p className="mt-1 text-sm text-loam-600">{t('financial_overview.months.hint')}</p>

      {empty ? <p className="mt-4 text-loam-600">{t('financial_overview.months.empty')}</p> : (
        <>
          <ul className="mt-3 flex flex-wrap gap-x-4 text-sm text-loam-600">
            {([[PAID, 'paid'], [SENT, 'unpaid']] as const).map(([color, key]) => (
              <li key={key} className="inline-flex items-center gap-1.5"><span aria-hidden className={clsx('h-2.5 w-2.5 rounded-sm', color)} />{t(`financial_overview.months.${key}`)}</li>
            ))}
          </ul>
          <div
            ref={box} tabIndex={0} role="group" aria-label={t('financial_overview.months.aria')}
            className="relative mt-2 select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-prune-500"
            onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') setActive((a) => Math.min(months.length - 1, (a ?? -1) + 1))
              else if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? months.length) - 1))
              else return
              e.preventDefault()
            }}
          >
            <svg width={width} height={HEIGHT} className="block font-sans" aria-hidden>
              <AmountAxis ticks={ticks} width={width} y={(cents) => base - size(cents)} />
              {months.map((m, i) => {
                const x = M.left + i * band + (band - bar) / 2
                const paid = size(m.paidCents)
                const sent = size(m.unpaidCents)
                const lift = paid > 0 && sent > GAP ? GAP : 0
                return (
                  <g key={m.month} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} opacity={active == null || active === i ? 1 : 0.55}>
                    <rect x={M.left + i * band} y={0} width={band} height={HEIGHT} fill="transparent" />
                    {paid > 0 && <path d={column(x, base - paid, bar, paid, sent > 0 ? 0 : 4)} className="fill-prune-600" />}
                    {sent > 0 && <path d={column(x, base - paid - sent, bar, sent - lift, 4)} className="fill-humus-500" />}
                    <text x={M.left + (i + 0.5) * band} y={base + 17} textAnchor="middle" className="fill-loam-600 text-sm">{letter.format(new Date(`${m.month}-15T12:00:00`))}</text>
                  </g>
                )
              })}
              <PlantingSeason months={months} band={band} base={base} />
            </svg>
            {shown && active != null && (
              <div role="status" className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg bg-white p-2.5 text-sm shadow-lg ring-1 ring-loam-200" style={{ left: Math.min(Math.max(M.left + (active + 0.5) * band - 88, 0), width - 176) }}>
                <p className="capitalize text-loam-600">{formatMonth(shown.month)}</p>
                <TooltipLine color="bg-prune-600" label={t('financial_overview.months.paid')} cents={shown.paidCents} />
                <TooltipLine color="bg-humus-500" label={t('financial_overview.months.unpaid')} cents={shown.unpaidCents} />
                <TooltipLine label={t('financial_overview.months.spent')} cents={shown.spentCents} />
              </div>
            )}
          </div>
        </>
      )}

      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-prune-700 hover:underline">{t('financial_overview.months.table')}</summary>
        <div className="mt-3 grid items-start gap-6 lg:grid-cols-2">
          <Table
            head={['month', 'total', 'unpaid', 'spent']}
            rows={[...months].reverse().map((m) => [formatMonth(m.month), ...[m.paidCents + m.unpaidCents, m.unpaidCents, m.spentCents].map((c) => formatEuros(c, true))])}
          />
          <Table
            head={['year', 'total', 'spent', 'hours']}
            rows={years.map((y) => [String(y.year), formatEuros(y.invoicedCents, true), formatEuros(y.spentCents, true), formatHours(y.hours)])}
          />
        </div>
      </details>
    </section>
  )
}

function Table({ head, rows }: { head: ('month' | 'year' | 'total' | 'unpaid' | 'spent' | 'hours')[]; rows: string[][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-loam-900/10 text-loam-600">
          {head.map((key, i) => <th key={key} scope="col" className={clsx('py-1.5 font-medium', i === 0 ? 'text-left' : 'pl-2 text-right')}>{t(`financial_overview.months.${key}`)}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(([first, ...rest]) => (
          <tr key={first} className="border-b border-loam-900/5 last:border-0">
            <th scope="row" className="py-1.5 text-left font-normal text-loam-800 first-letter:uppercase">{first}</th>
            {rest.map((cell, i) => <td key={i} className="py-1.5 pl-2 text-right tabular-nums text-loam-700">{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
