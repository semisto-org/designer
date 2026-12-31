import { localeTag } from '@/lib/locale'
import { clockIn, hoursIn, hoursOf } from './clock.ts'
// Ported from Claudy (MIT, © 2022-2023 Fondation Les 4 Sources) — the small
// number formatters of `map_relief_controller.js` (French conventions).

export function formatNumber(value: number, digits = 0): string {
  return Number(value).toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function formatVolume(m3: number): string {
  if (Math.abs(m3) < 10) return `${formatNumber(m3, 1)} m³`
  return `${formatNumber(m3)} m³`
}

export function formatDepth(meters: number): string {
  if (meters < 0.01) return `${formatNumber(meters * 1000)} mm`
  if (meters < 1) return `${formatNumber(meters * 100)} cm`
  return `${formatNumber(meters, 2)} m`
}

export function formatSurface(m2: number): string {
  if (m2 < 10000) return `${formatNumber(m2)} m²`
  return `${formatNumber(m2 / 10000, 1)} ha`
}

/** Simulated time: "12 min 05", then "1 h 05". */
export function formatDuration(seconds: number): string {
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  return m >= 60 ? hoursIn(localeTag(), m, true) : `${m} min ${String(total % 60).padStart(2, '0')}`
}

export function formatMinutes(minutes: number): string {
  return minutes >= 60 ? hoursOf(localeTag(), formatNumber(minutes / 60, minutes % 60 ? 1 : 0)) : `${minutes} min`
}

/** Hours of sun, to the quarter: "6 h 15". */
export function formatHours(hours: number): string {
  return hoursIn(localeTag(), Math.round(hours * 4) * 15)
}

/** Minutes after local midnight as a clock time: "14 h 05". */
export function formatClock(minutes: number): string {
  return clockIn(localeTag(), minutes)
}
