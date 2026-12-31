// How a walk plays: from one stop to the next the eye glides, then the years
// pass where it stands. Pure functions (test/frontend/relief).

import { calendarYear } from '../growth.ts'
import type { SharedView } from '../sharedView.ts'
import type { PublicStop } from './types.ts'

/** The years a visitor goes to by themselves, after « Aujourd'hui ». */
export const YEARS = [1, 5, 15, 30] as const
/** The land as it is, before the garden comes (ms). */
export const BEFORE_MS = 2200

/** The calendar year of a year of the garden, null once it is no longer ahead: a land planted three years ago has its first year behind it. */
export function comingYear({ origin, today }: { origin: string; today: string }, year: number): number | null {
  const calendar = calendarYear(origin, year)
  return calendar > new Date(today).getUTCFullYear() ? calendar : null
}

const METRES = 111_320
export const metresBetween = ([aLng, aLat]: [number, number], [bLng, bLat]: [number, number]) =>
  Math.hypot((bLng - aLng) * METRES * Math.cos((aLat * Math.PI) / 180), (bLat - aLat) * 110_574)

/** Degrees from north, clockwise, from one place to another. */
export function headingTo([aLng, aLat]: [number, number], [bLng, bLat]: [number, number]): number {
  const degrees = (Math.atan2((bLng - aLng) * Math.cos((aLat * Math.PI) / 180), bLat - aLat) * 180) / Math.PI
  return (degrees + 360) % 360
}

const ROSE = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
export const roseOf = (degrees: number) => ROSE[Math.round(degrees / 45) % 8]

/** Long enough to be read aloud, never so long that one waits. */
export const readingMs = (words: string) => Math.min(14_000, 3200 + words.split(/\s+/).filter(Boolean).length * 380)

/** How long the eye takes from one place to another (ms): a few steps are quick, the whole garden is a walk. */
export function glideMs(from: SharedView, to: SharedView): number {
  const turn = Math.abs(((((to.bearing - from.bearing) % 360) + 540) % 360) - 180)
  const far = metresBetween(from.center, to.center)
  return Math.round(Math.min(5200, 1400 + far * 28 + turn * 9 + Math.abs(to.zoom - from.zoom) * 420))
}

/** Soft at both ends. */
export const ease = (share: number) => (share < 0.5 ? 4 * share ** 3 : 1 - (-2 * share + 2) ** 3 / 2)

/** The eye at a moment of the way (0 to 1). Far away it steps back first, to see where it goes. */
export function between(from: SharedView, to: SharedView, share: number): SharedView {
  const s = ease(Math.min(1, Math.max(0, share)))
  const mix = (a: number, b: number) => a + (b - a) * s
  const turn = ((((to.bearing - from.bearing) % 360) + 540) % 360) - 180
  const back = Math.min(1.1, metresBetween(from.center, to.center) / 90) * Math.sin(Math.PI * s)
  return {
    center: [mix(from.center[0], to.center[0]), mix(from.center[1], to.center[1])],
    zoom: mix(from.zoom, to.zoom) - back, bearing: from.bearing + turn * s, pitch: mix(from.pitch, to.pitch),
  }
}

/** What passes at a stop once the eye is there: the land today, then the year it was kept at. */
export function scenesOf(stop: PublicStop, today: number): Array<{ today: boolean; year: number }> {
  if (stop.today) return [{ today: true, year: today }]
  return [...(stop.compare ? [{ today: true, year: today }] : []), { today: false, year: stop.year }]
}

/** The mark of the years' line one stands on, null between two: at year 3, « an 5 » is still to come. */
export function yearMark(year: number): (typeof YEARS)[number] | null {
  return YEARS.find((y) => Math.abs(y - year) < 0.5) ?? null
}

/** Where a year stands on that line (%), whose five marks are as far from one another: the first years take more room, that is when most happens. */
export function alongYears(year: number): number {
  const marks: [number, number][] = [[0, 19], [1, 30], [5, 50], [15, 70], [30, 90]]
  const next = Math.max(1, marks.findIndex(([y]) => y >= Math.min(30, year)))
  const [[y0, x0], [y1, x1]] = [marks[next - 1], marks[next]]
  return x0 + ((x1 - x0) * (Math.min(30, Math.max(0, year)) - y0)) / (y1 - y0)
}

/** The view from which every stop shows, for the first page. */
export function overview(stops: readonly PublicStop[], bounds: { center: [number, number]; widthM: number }): SharedView {
  const bearing = stops[0]?.view.bearing ?? 0
  return { center: bounds.center, zoom: Math.log2((78_271.517 * Math.cos((bounds.center[1] * Math.PI) / 180) * 520) / Math.max(30, bounds.widthM)), bearing, pitch: 52 }
}

/** The middle of the land and how wide it is (m). */
export function boundsOf(boundary: GeoJSON.MultiPolygon | null, stops: readonly PublicStop[]): { center: [number, number]; widthM: number } {
  const points = boundary ? boundary.coordinates.flat(2) as [number, number][] : stops.map((stop) => stop.view.center)
  if (!points.length) return { center: [0, 0], widthM: 100 }
  const [lngs, lats] = [points.map((p) => p[0]), points.map((p) => p[1])]
  const [west, east, south, north] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)]
  return { center: [(west + east) / 2, (south + north) / 2], widthM: Math.max(metresBetween([west, south], [east, south]), metresBetween([west, south], [west, north]), 40) }
}
