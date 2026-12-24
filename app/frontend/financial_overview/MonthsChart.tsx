import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { formatEuros, formatHours, formatMonth } from '@/time_entries/format'
import { PAID, SENT } from './BudgetBar'
import type { Overview } from './types'

const HEIGHT = 220
const M = { top: 12, right: 4, bottom: 48, left: 56 }
const GAP = 2
/** November to March, when bare-root plants go into the ground: it sets the rhythm of the invoices. */
const PLANTING = new Set([11, 12, 1, 2, 3])

const monthNumber = (month: string) => Number(month.slice(5, 7))

function niceTicks(max: number): number[] {
  if (max <= 0) return [0]
  const raw = max / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

/** A column with its top corners rounded, square where it stands. */
const column = (x: number, y: number, w: number, h: number, r: number) => {
  const c = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + c}Q${x},${y} ${x + c},${y}H${x + w - c}Q${x + w},${y} ${x + w},${y + c}V${y + h}Z`
}

/** « Mois après mois »: what was invoiced over twelve months, paid or not, with the planting season under it. */
export function MonthsChart({ overview }: { overview: Overview }) {
  const { months, years } = overview
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  const [active, setActive] = useState<number | null>(null)
  const empty = months.every((m) => m.paidCents + m.unpaidCents === 0)

  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [empty])

  const letter = useMemo(() => new Intl.DateTimeFormat(localeTag(), { month: width < 560 ? 'narrow' : 'short' }), [width])
  const ticks = niceTicks(Math.max(...months.map((m) => m.paidCents + m.unpaidCents)))
  const top = ticks[ticks.length - 1] || 1
  const base = HEIGHT - M.bottom
  const band = (width - M.left - M.right) / months.length
  const bar = Math.min(24, band * 0.6)
  const size = (cents: number) => (cents / top) * (base - M.top)

  // The planting months, as runs under the axis.
  const seasons = months.reduce<[number, number][]>((runs, m, i) => {
    if (!PLANTING.has(monthNumber(m.month))) return runs
    const last = runs[runs.length - 1]
    if (last && last[1] === i - 1) last[1] = i
    else runs.push([i, i])
    return runs
  }, [])
  const longest = seasons.reduce((best, run) => (run[1] - run[0] > best[1] - best[0] ? run : best), seasons[0])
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
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={M.left} x2={width - M.right} y1={base - size(tick)} y2={base - size(tick)} className={tick === 0 ? 'stroke-loam-400' : 'stroke-loam-200'} />
                  <text x={M.left - 8} y={base - size(tick)} dy="0.32em" textAnchor="end" className="fill-loam-600 text-sm tabular-nums">{formatEuros(tick, true)}</text>
                </g>
              ))}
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
              {seasons.map(([from, to]) => (
                <line key={from} x1={M.left + from * band + 4} x2={M.left + (to + 1) * band - 4} y1={base + 27} y2={base + 27} strokeWidth={3} strokeLinecap="round" className="stroke-leaf-400" />
              ))}
              {longest && (
                <text x={M.left + ((longest[0] + longest[1] + 1) / 2) * band} y={base + 44} textAnchor="middle" className="fill-leaf-700 font-hand text-lg">{t('financial_overview.months.planting')}</text>
              )}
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

function TooltipLine({ color, label, cents }: { color?: string; label: string; cents: number }) {
  return (
    <p className="mt-0.5 flex items-center gap-1.5">
      <span aria-hidden className={clsx('h-0.5 w-3 rounded', color)} />
      <strong className="font-semibold tabular-nums text-loam-900">{formatEuros(cents, true)}</strong>
      <span className="text-loam-600">{label}</span>
    </p>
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
