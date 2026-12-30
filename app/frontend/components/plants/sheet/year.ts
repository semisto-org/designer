// The plant's year, without React nor words (tested under Node): what it does
// this month, what comes next, and how a list of months is said.

export type YearRow = 'flowering' | 'fruiting' | 'harvest' | 'pruning'
export type YearMonths = Record<YearRow, number[]>

export const YEAR_ROWS: readonly YearRow[] = ['flowering', 'fruiting', 'harvest', 'pruning']

/** When two things happen at once, the one worth going out for first. */
const PRIORITY: readonly YearRow[] = ['harvest', 'flowering', 'pruning', 'fruiting']

const wrap = (month: number) => ((month - 1) % 12) + 1

export function happening(months: YearMonths, month: number): YearRow | null {
  return PRIORITY.find((row) => months[row].includes(month)) ?? null
}

/** The next month when something starts that is not already going on; null when the catalogue knows no month (or nothing changes). */
export function nextUp(months: YearMonths, month: number): { row: YearRow; month: number } | null {
  for (let k = 1; k < 12; k++) {
    const next = wrap(month + k)
    const row = PRIORITY.find((r) => months[r].includes(next) && !months[r].includes(wrap(month + k + 11)))
    if (row) return { row, month: next }
  }
  return null
}

/** Months as they are said: one unbroken run of three or more is « entre avril et juin », the rest a list, in the order of the year or of the run. */
export function monthSpan(months: number[]): { kind: 'range'; from: number; to: number } | { kind: 'list'; months: number[] } {
  const sorted = [...new Set(months)].sort((a, b) => a - b)
  const starts = sorted.filter((m) => !sorted.includes(wrap(m + 11)))
  if (sorted.length === 12 || starts.length !== 1) return { kind: 'list', months: sorted }
  const run = sorted.map((_, i) => wrap(starts[0] + i))
  return run.length >= 3 ? { kind: 'range', from: run[0], to: run[run.length - 1] } : { kind: 'list', months: run }
}
