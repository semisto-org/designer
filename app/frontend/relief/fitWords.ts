// The verdict of a spot in words. The light is that of the sun at its highest
// in June, which no clock calls midday: the hour is said with it.

import { t } from '@/lib/i18n'
import { formatClock } from './format.ts'

let noon: number | null = null
/** The hour of the June noon on the land one looks at (minutes since midnight). */
export function tellNoon(minutes: number) { noon = minutes }

const time = () => ({ time: formatClock(noon ?? 13 * 60 + 40).replaceAll(' ', '\u00a0') })
export const fitWords = (key: string): string => t(`relief.planting.fit.${key}`, time())
export const checkWords = (key: string): string => t(`relief.planting.check.${key}`, time())
/** The same hour, for what sends the person outside at noon. */
export const noonHour = (): string => time().time
