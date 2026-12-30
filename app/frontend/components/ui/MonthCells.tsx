import clsx from 'clsx'
import { t, translations } from '@/lib/i18n'

const KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const

/**
 * A year in twelve small cells, the months that count tinted: a flowering
 * in plum, a harvest in mango. `before` outlines the months another version
 * had. With `onToggle`, each month is a button to press.
 */
export function MonthCells({ months, before, tone = 'prune', label, onToggle }: {
  months: number[]
  before?: number[]
  tone?: 'prune' | 'humus'
  label: string
  onToggle?: (month: number) => void
}) {
  const initials = translations('plants.vocabulary.months_initial')
  const on = tone === 'humus' ? 'bg-humus-300 text-humus-900' : 'bg-prune-300 text-prune-900'
  const cells = KEYS.map((key, i) => {
    const month = i + 1
    const active = months.includes(month)
    const cell = clsx('grid place-items-center rounded-md text-sm font-medium leading-none',
      active ? on : before?.includes(month) ? 'bg-loam-100 text-loam-500 ring-[1.5px] ring-inset ring-loam-300' : 'bg-loam-100 text-loam-500')
    const initial = String(initials[key] ?? key[0].toUpperCase())
    if (!onToggle) return <span key={key} className={clsx(cell, 'h-6')}>{initial}</span>
    return (
      <button key={key} type="button" aria-pressed={active} aria-label={t(`plants.vocabulary.months.${key}`)} title={t(`plants.vocabulary.months.${key}`)} onClick={() => onToggle(month)}
        className={clsx(cell, 'h-11 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600', !active && 'hover:bg-loam-200')}>
        {initial}
      </button>
    )
  })
  return onToggle
    ? <span role="group" aria-label={label} className="grid max-w-xl grid-cols-6 gap-1 sm:grid-cols-12">{cells}</span>
    : <span role="img" aria-label={label} className="inline-grid grid-cols-[repeat(12,1.25rem)] gap-0.5 align-middle">{cells}</span>
}
