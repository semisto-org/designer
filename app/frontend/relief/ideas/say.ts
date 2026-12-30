import { tf as t } from '@/lib/content'
import { formatHours, formatNumber } from '@/relief/format'
import type { PlacePair } from './places.ts'

/** To the hundred: a model of the rain does not know its last litres. */
export const litres = (m3: number) => Math.round(m3 * 10) * 100

/** Hours of sun, to the quarter: « 6 h 15 », and « 30 min » under an hour. */
export function sunSaid(hours: number): string {
  const minutes = Math.round(hours * 4) * 15
  return minutes > 0 && minutes < 60 ? `${minutes} min` : formatHours(hours)
}

/** « Potager », « la terrasse », « tout le terrain ». */
export const placeSaid = (pair: PlacePair) => (pair.key === 'land' ? t('relief_ideas.ledger.whole_land') : pair.name ?? t(`editor.kinds.${pair.kind}`).toLowerCase())

/** A piece of land, as roughly as a relief tells it: « 1 700 m² ». */
export function landSaid(m2: number): string {
  const step = m2 >= 1000 ? 100 : 10
  return `${formatNumber(Math.max(step, Math.round(m2 / step) * step))} m²`
}
