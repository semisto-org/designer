import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { t } from '@/lib/i18n'
import { formatEuros } from '@/time_entries/format'

// What the two month-by-month charts of « Situation financière » share: the
// months behind (MonthsChart) and the months ahead (Forecast).

export const HEIGHT = 220
export const M = { top: 12, right: 4, bottom: 48, left: 56 }
export const GAP = 2
/** November to March, when bare-root plants go into the ground: it sets the rhythm of the invoices. */
const PLANTING = new Set([11, 12, 1, 2, 3])

const monthNumber = (month: string) => Number(month.slice(5, 7))

export function niceTicks(max: number): number[] {
  if (max <= 0) return [0]
  const raw = max / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

/** A column with its top corners rounded, square where it stands. */
export const column = (x: number, y: number, w: number, h: number, r: number) => {
  const c = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + c}Q${x},${y} ${x + c},${y}H${x + w - c}Q${x + w},${y} ${x + w},${y + c}V${y + h}Z`
}

/** The width of the chart's box; `empty` says when the box is not there. */
export function useChartWidth(empty: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [empty])
  return { box, width }
}

export function AmountAxis({ ticks, width, y }: { ticks: number[]; width: number; y: (cents: number) => number }) {
  return ticks.map((tick) => (
    <g key={tick}>
      <line x1={M.left} x2={width - M.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'stroke-loam-400' : 'stroke-loam-200'} />
      <text x={M.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-loam-600 text-sm tabular-nums">{formatEuros(tick, true)}</text>
    </g>
  ))
}

/** The planting months, as green runs under the axis. */
export function PlantingSeason({ months, band, base }: { months: { month: string }[]; band: number; base: number }) {
  const seasons = months.reduce<[number, number][]>((runs, m, i) => {
    if (!PLANTING.has(monthNumber(m.month))) return runs
    const last = runs[runs.length - 1]
    if (last && last[1] === i - 1) last[1] = i
    else runs.push([i, i])
    return runs
  }, [])
  const longest = seasons.reduce((best, run) => (run[1] - run[0] > best[1] - best[0] ? run : best), seasons[0])
  if (!longest) return null
  return (
    <>
      {seasons.map(([from, to]) => (
        <line key={from} x1={M.left + from * band + 4} x2={M.left + (to + 1) * band - 4} y1={base + 27} y2={base + 27} strokeWidth={3} strokeLinecap="round" className="stroke-leaf-400" />
      ))}
      <text x={M.left + ((longest[0] + longest[1] + 1) / 2) * band} y={base + 44} textAnchor="middle" className="fill-leaf-700 font-hand text-lg">{t('financial_overview.months.planting')}</text>
    </>
  )
}

export function TooltipLine({ color, label, cents }: { color?: string; label: string; cents: number }) {
  return (
    <p className="mt-0.5 flex items-center gap-1.5">
      <span aria-hidden className={clsx('h-0.5 w-3 rounded', color)} />
      <strong className="font-semibold tabular-nums text-loam-900">{formatEuros(cents, true)}</strong>
      <span className="text-loam-600">{label}</span>
    </p>
  )
}
