import { formatDecimal } from '@/components/plants/format'
import { monthSpan } from '@/components/plants/sheet/year'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { SpeciesSheet } from '@/types/plants'

const monthFormat = new Intl.DateTimeFormat(localeTag(), { month: 'long' })
/** « octobre », as it is written inside a sentence. */
export const monthName = (month: number) => monthFormat.format(new Date(2026, month - 1, 1))

const and = new Intl.ListFormat(localeTag(), { type: 'conjunction' })
const or = new Intl.ListFormat(localeTag(), { type: 'disjunction' })

/** « en octobre et novembre », « entre juin et septembre ». */
export function monthsPhrase(months: number[]): string {
  const span = monthSpan(months)
  return span.kind === 'range'
    ? t('plant_page.months.range', { from: monthName(span.from), to: monthName(span.to) })
    : t('plant_page.months.list', { list: and.format(span.months.map(monthName)) })
}

/** « 3 à 6 m », « 6 m » or null. */
export function metresRange(min: number | null, max: number | null): string | null {
  if (min != null && max != null && min !== max) return t('plants.units.metres_range', { min: formatDecimal(min), max: formatDecimal(max) })
  const one = max ?? min
  return one == null ? null : t('plants.units.metres', { value: formatDecimal(one) })
}

/** The plant in two or three sentences, only from what the catalogue knows. */
export function leadSentences(s: SpeciesSheet): string {
  const kind = t(`plant_page.lead.kinds.${s.plantType ?? 'unknown'}`)
  const size = metresRange(s.heightMinM, s.heightMaxM)
  const sentences: string[] = []
  if (s.plantType || size) {
    const what = size ? t('plant_page.lead.sized', { kind, size }) : kind
    sentences.push(`${what}${s.foliageType ? ` ${t(`plant_page.lead.foliage.${s.foliageType}`)}` : ''}.`)
  }
  if (s.exposures.length) sentences.push(t('plant_page.lead.likes', { places: or.format(s.exposures.map((e) => t(`plant_page.lead.exposures.${e}`))) }))
  if (s.harvestMonths.length) sentences.push(t('plant_page.lead.harvest', { months: monthsPhrase(s.harvestMonths) }))
  return sentences.join(' ')
}
