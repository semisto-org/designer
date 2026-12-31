import clsx from 'clsx'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { alongYears, yearMark, YEARS } from '../journey.ts'
import type { Time } from './time.ts'

/** The same tree at five moments, as one draws it in a margin: a tuft of grass, a whip on its stake, then the crown. */
const TREES = [
  ['M6 38 C14 36 34 36 42 38', 'M20 37 C19 33 17 31 15 29', 'M23 37 C23 32 24 30 26 27', 'M27 37 C28 34 31 32 33 32'],
  ['M8 38 C16 36 32 36 40 38', 'M24 37 C24 33 23 30 24 25', 'M24 30 C26 28 28 28 29 26', 'M24 33 C22 31 20 31 19 29', 'M28 37 L28 27'],
  ['M8 38 C16 36 32 36 40 38', 'M24 37 C24 32 23 28 24 22', 'M24 27 C15 28 14 20 19 18 C18 12 27 11 28 16 C34 16 34 26 24 27'],
  ['M6 38 C16 36 32 36 42 38', 'M23 37 C24 32 23 28 24 21', 'M24 27 L30 22', 'M23 27 C11 29 8 18 15 15 C14 7 26 4 30 10 C38 9 41 21 34 25 C31 28 27 28 23 27'],
  ['M3 38 C15 36 33 36 45 38', 'M22 37 C24 31 22 27 24 18', 'M26 37 C25 32 26 28 25 22', 'M24 27 L32 20 M23 25 L16 19', 'M22 28 C7 31 1 18 10 13 C9 3 25 -1 31 6 C42 4 48 18 39 24 C35 30 28 29 22 28'],
] as const

function Tree({ size, on }: { size: number; on: boolean }) {
  return (
    <svg viewBox="0 0 48 40" className="h-9 w-11" fill="none" stroke="currentColor" strokeWidth={on ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {TREES[size].map((d, i) => <path key={i} d={d} fill={on && d.length > 70 ? 'var(--color-leaf-200)' : undefined} />)}
    </svg>
  )
}

/** The thread of the years: the land today, then the garden at one, five, fifteen and thirty years. A drop of ink runs along it while they pass. */
export function Years({ time, today, year, onToday, onYear, calendar, className }: {
  time: Time
  /** The land as it is shows. */
  today: boolean
  /** The whole year shown. */
  year: number
  onToday: () => void
  onYear: (year: number) => void
  /** The year of the calendar, null when it is behind. */
  calendar: (year: number) => number | null
  className?: string
}) {
  const drop = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const place = (at: number) => { if (drop.current) drop.current.style.left = `${today ? 10 : alongYears(at)}%` }
    place(time.year)
    return time.follow(place)
  }, [time, today])
  const on = today ? null : yearMark(year)
  const mark = 'relative flex min-h-[44px] flex-1 flex-col! items-center gap-0! rounded-2xl! px-0! pb-1! pt-0! font-hand! text-xl! leading-none!'
  return (
    <div role="group" aria-label={t('relief_walk.page.years')} className={clsx('walk-years relative', className)}>
      <div className="relative z-1 flex">
        <Button variant="ghost" aria-pressed={today} onClick={onToday} className={clsx(mark, today ? 'text-prune-900!' : 'text-loam-500!')}>
          <Tree size={0} on={today} /><span className={clsx(today && 'walk-wash')}>{t('relief_walk.page.today')}</span>
        </Button>
        {YEARS.map((y, i) => (
          <Button key={y} variant="ghost" aria-pressed={on === y} title={calendar(y)?.toString()} onClick={() => onYear(y)} className={clsx(mark, on === y ? 'text-prune-900!' : 'text-loam-500!')}>
            <Tree size={[1, 2, 3, 4][i]} on={on === y} />
            <span className={clsx(on === y && 'walk-wash')}>{t('relief_walk.page.year', { count: y })}</span>
          </Button>
        ))}
      </div>
      <div className="walk-thread" aria-hidden><span ref={drop} className="walk-drop" /></div>
    </div>
  )
}
