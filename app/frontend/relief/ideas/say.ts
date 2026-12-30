import { formatHours } from '@/relief/format'

/** To the hundred: a model of the rain does not know its last litres. */
export const litres = (m3: number) => Math.round(m3 * 10) * 100

/** Hours of sun, to the quarter: « 6 h 15 », and « 30 min » under an hour. */
export function sunSaid(hours: number): string {
  const minutes = Math.round(hours * 4) * 15
  return minutes > 0 && minutes < 60 ? `${minutes} min` : formatHours(hours)
}
