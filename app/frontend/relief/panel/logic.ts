// What the panel of the 3D view says and decides, apart from React: where the
// rain went, what runs over the scene, the sun's path of the day, and the day
// that goes with a season. Pure functions, tested in test/frontend/relief.
import type { Season } from '../growth.ts'
import { sunPosition } from '../sun.ts'

export type PanelTab = 'view' | 'rain' | 'sun' | 'night'
export const PANEL_TABS: readonly PanelTab[] = ['view', 'rain', 'sun', 'night']

export type RainFate = 'infiltrated' | 'stored' | 'outflow'

/** Where the rain went: m³ and whole percents that add up to 100 (the largest remainders are rounded up). */
export function waterShares(stats: Record<RainFate, number>): Array<{ key: RainFate; volume: number; percent: number }> {
  const keys: RainFate[] = ['infiltrated', 'stored', 'outflow']
  const volumes = keys.map((key) => Math.max(0, stats[key]))
  const total = volumes.reduce((sum, v) => sum + v, 0)
  if (total <= 0) return keys.map((key) => ({ key, volume: 0, percent: 0 }))
  const exact = volumes.map((v) => (v / total) * 100)
  const percents = exact.map(Math.floor)
  let missing = 100 - percents.reduce((sum, p) => sum + p, 0)
  const byRemainder = exact.map((v, i) => [v - percents[i], i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of byRemainder) if (missing-- > 0) percents[i] += 1
  return keys.map((key, i) => ({ key, volume: volumes[i], percent: percents[i] }))
}

/** Nothing yet, raining (played or paused), or the water running off once the rain is over. */
export type RainPhase = 'idle' | 'raining' | 'paused' | 'after'

export function rainPhase(stats: { time: number; raining: boolean } | null, playing: boolean): RainPhase {
  if (!playing && !(stats && stats.time > 0)) return 'idle'
  if (stats && stats.time > 0 && !stats.raining) return 'after'
  return playing ? 'raining' : 'paused'
}

/** How much of the shower has fallen, 0 to 1. */
export function rainProgress(seconds: number, durationMinutes: number): number {
  return Math.min(1, Math.max(0, seconds / (durationMinutes * 60)))
}

/** The next speed, round and round. */
export function nextSpeed(speeds: readonly number[], current: number): number {
  return speeds[(speeds.indexOf(current) + 1) % speeds.length]
}

type SunDay = 'winter' | 'equinox' | 'summer' | 'today'

/**
 * The sun's day that goes with a season: the sun of autumn takes the same
 * path as the one of spring. « Ce jour » stays while the season is today's.
 */
export function sunDayOfSeason(season: Season, current: SunDay, seasonOfToday: Season): SunDay {
  if (current === 'today' && season === seasonOfToday) return 'today'
  return season === 'winter' || season === 'summer' ? season : 'equinox'
}

const ARC = { width: 316, left: 20, right: 296, ground: 92, top: 8 }

/** The sun's path of the day over the horizon, as drawn in the « Soleil » tab (viewBox 316 × 100). */
export function sunPath(dayStart: Date, [lng, lat]: [number, number], window: { min: number; max: number }) {
  const at = (minutes: number): [number, number] => {
    const share = (minutes - window.min) / Math.max(1, window.max - window.min)
    const altitude = Math.max(0, sunPosition(new Date(dayStart.valueOf() + minutes * 60000), lat, lng).altitude)
    return [
      ARC.left + share * (ARC.right - ARC.left),
      // The same scale all year: a winter sun is seen to stay low.
      ARC.ground - (altitude / (Math.PI / 2)) * (ARC.ground - ARC.top),
    ].map((v) => Math.round(v * 10) / 10) as [number, number]
  }
  const steps = 24
  const points = Array.from({ length: steps + 1 }, (_, i) => at(window.min + ((window.max - window.min) * i) / steps))
  return { path: `M${points.map((p) => p.join(' ')).join('L')}`, at }
}

/** The elements drawn, by kind, the most frequent first. */
export function kindsDrawn(features: ReadonlyArray<{ properties?: unknown }>, hidden: ReadonlySet<string>): Array<[string, number]> {
  const counts = new Map<string, number>()
  for (const feature of features) {
    const kind = String((feature.properties as { kind?: unknown } | null)?.kind ?? '')
    if (kind && !hidden.has(kind)) counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])
}
