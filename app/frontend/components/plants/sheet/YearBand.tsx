import clsx from 'clsx'
import { MONTH_KEYS } from '@/components/plants/format'
import { ProvenanceBadge } from '@/components/plants/ProvenanceBadge'
import { Band } from '@/components/plants/sheet/Band'
import { monthName } from '@/components/plants/sheet/words'
import { happening, nextUp, YEAR_ROWS, type YearMonths, type YearRow } from '@/components/plants/sheet/year'
import { t } from '@/lib/i18n'
import type { Provenance } from '@/types/plants'

const TONES: Record<YearRow, string> = {
  flowering: 'bg-leaf-50', fruiting: 'bg-humus-200', harvest: 'bg-humus-400', pruning: 'bg-prune-300',
}

/** « Son année »: twelve months, what happens this one, and the next thing to go and see. */
export function YearBand({ months, provenance, sources, month }: {
  months: YearMonths
  provenance: Record<YearRow, Provenance | undefined>
  sources: boolean
  /** The current month, 1 to 12. */
  month: number
}) {
  const rows = YEAR_ROWS.filter((row) => months[row].length > 0)
  const missing = YEAR_ROWS.filter((row) => months[row].length === 0)
  const now = happening(months, month)
  const next = nextUp(months, month)
  return (
    <Band id="annee" title={<span className="text-white">{t('plant_page.year.title')}</span>} className="bg-leaf-800 py-14 text-leaf-50 sm:py-16">
      <p className="mt-3 max-w-[40em] text-lg leading-relaxed text-leaf-100">
        {rows.length === 0 ? t('plant_page.year.unknown') : (
          <>
            {t(now ? `plant_page.year.doing.${now}` : 'plant_page.year.quiet', { month: monthName(month) })}
            {next && <> {t(`plant_page.year.next.${next.row}`, { month: monthName(next.month) })}</>}
          </>
        )}
      </p>
      {rows.length > 0 && (
        <div className="mt-8 grid grid-cols-12 items-center gap-y-1.5 sm:grid-cols-[8rem_repeat(12,minmax(0,1fr))] sm:gap-y-3">
          <span className="hidden sm:block" />
          {MONTH_KEYS.map((key, i) => (
            <span
              key={key}
              title={t(`plants.vocabulary.months.${key}`)}
              aria-current={i + 1 === month ? 'date' : undefined}
              className={clsx('rounded-lg py-1.5 text-center text-base', i + 1 === month ? 'bg-leaf-50 font-semibold text-leaf-800' : 'text-leaf-200')}
            >
              <span className="lg:hidden" aria-hidden>{t(`plants.vocabulary.months_initial.${key}`)}</span>
              <span className="hidden lg:inline" aria-hidden>{t(`plants.vocabulary.months_short.${key}`)}</span>
              <span className="sr-only">{t(`plants.vocabulary.months.${key}`)}</span>
            </span>
          ))}
          {rows.map((row) => <Row key={row} row={row} months={months[row]} provenance={sources ? provenance[row] : undefined} />)}
        </div>
      )}
      {rows.length > 0 && missing.length > 0 && (
        <p className="mt-6 text-base text-leaf-200">{t('plant_page.year.missing', { list: missing.map((row) => t(`plant_page.year.rows.${row}`).toLowerCase()).join(', ') })}</p>
      )}
    </Band>
  )
}

function Row({ row, months, provenance }: { row: YearRow; months: number[]; provenance?: Provenance }) {
  const label = t(`plant_page.year.rows.${row}`)
  return (
    <>
      <span className="col-span-12 flex flex-wrap items-center gap-2 pt-2 text-base font-medium sm:col-span-1 sm:pt-0">{label}<ProvenanceBadge provenance={provenance} large /></span>
      <span className="col-span-12 grid grid-cols-12 overflow-hidden rounded-full bg-white/10">
        {MONTH_KEYS.map((key, i) => {
          const on = months.includes(i + 1)
          return (
            <span
              key={key}
              role={on ? 'img' : undefined}
              aria-label={on ? t('plant_page.year.cell', { row: label, month: monthName(i + 1) }) : undefined}
              className={clsx('h-8 sm:h-9', on && TONES[row], on && !months.includes(i) && 'rounded-l-full', on && !months.includes(i + 2) && 'rounded-r-full')}
            />
          )
        })}
      </span>
    </>
  )
}
