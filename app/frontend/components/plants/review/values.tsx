import clsx from 'clsx'
import { MONTH_KEYS, countryNames, formatDecimal, metres, strataLabel, vocab } from '@/components/plants/format'
import { MonthCells } from '@/components/ui/MonthCells'
import { t } from '@/lib/i18n'
import { isBlank, NAME } from './model'
import type { FieldSpecs, PageKey, Proof, Value } from './types'

const LABELS: Record<string, string> = {
  common_names: 'plants.fields.common_names_fr',
  height_max_m: 'plants.fields.height',
  spread_max_m: 'plants.fields.spread',
}

/** The field as the plant's page names it (« Feuillage »), not its column. */
export const fieldLabel = (field: string): string => (field === NAME ? t('plant_review.name.label') : t(LABELS[field] ?? `plants.fields.${field}`))
export const pageLabel = (page: PageKey | Proof): string => t(`plant_review.reader.${page}`)

export const wordOf = (field: string, key: string): string => (field === 'strata' ? strataLabel(key) : vocab(field, key))
const monthName = (month: number) => t(`plants.vocabulary.months.${MONTH_KEYS[month - 1]}`).toLowerCase()

/** « mai à juillet, octobre »: the runs of months, over the new year too. */
export function monthsText(months: number[]): string {
  if (months.length === 0) return t('plant_review.row.no_month')
  if (months.length === 12) return t('plant_review.row.all_year')
  const runs = [...months].sort((a, b) => a - b).filter((m) => !months.includes(m === 1 ? 12 : m - 1)).map((from) => {
    let to = from
    while (months.includes((to % 12) + 1)) to = (to % 12) + 1
    return from === to ? monthName(from) : t('plant_review.row.month_range', { from: monthName(from), to: monthName(to) })
  })
  return runs.join(', ')
}

/** A value in words, as the plant's page writes it. */
export function plainValue(field: string, value: Value, specs: FieldSpecs): string {
  const kind = specs[field]?.kind
  if (kind === 'countries' && Array.isArray(value)) return value.length ? countryNames(value as string[]) : t('plant_review.row.no_country')
  if (isBlank(value)) return t('plant_review.row.empty')
  if (Array.isArray(value)) return kind === 'months' ? monthsText(value as number[]) : (value as string[]).map((v) => wordOf(field, v)).join(', ')
  switch (kind) {
    case 'one': return wordOf(field, String(value))
    case 'metres': return metres(Number(value))
    case 'zone': return t('plants.units.zone', { zone: String(value) })
    case 'rating': return t('plants.units.rating', { value: String(value) })
    case 'years': return t('plants.units.years', { count: Number(value) })
    case 'count': return t(field === 'chill_hours' ? 'plants.units.chill_hours' : 'plants.units.degree_days', { value: formatDecimal(Number(value)) })
    default: return String(value)
  }
}

/** The value as it is drawn in a line; `before` shows what an option adds and takes away. */
export function ValueView({ field, value, before, specs }: { field: string; value: Value; before?: Value; specs: FieldSpecs }) {
  const kind = specs[field]?.kind
  if (isBlank(value) && !(kind === 'countries' && Array.isArray(value))) return <span className="font-normal text-loam-500">{t('plant_review.row.empty')}</span>
  if (kind === 'months') {
    const months = value as number[]
    return <MonthCells months={months} before={Array.isArray(before) ? (before as number[]) : undefined} label={monthsText(months)} tone={field === 'flowering_months' ? 'prune' : 'humus'} />
  }
  if (kind === 'many' && Array.isArray(before) && before.length > 0) {
    const [now, old] = [value as string[], before as string[]]
    const words = [
      ...now.map((v) => ({ v, sign: old.includes(v) ? '' : '+ ', tone: old.includes(v) ? '' : 'text-leaf-700' })),
      ...old.filter((v) => !now.includes(v)).map((v) => ({ v, sign: '', tone: 'font-normal text-loam-500 line-through' })),
    ]
    return <span>{words.map(({ v, sign, tone }, i) => <span key={v}>{i > 0 && ', '}<span className={clsx(tone)}>{sign}{wordOf(field, v)}</span></span>)}</span>
  }
  return <span className="break-words">{plainValue(field, value, specs)}</span>
}

/** « En décembre, … »: the plant shows it outside this very month. */
export const thisMonth = () => new Date().getMonth() + 1
export const monthLabel = (month: number) => monthName(month)
