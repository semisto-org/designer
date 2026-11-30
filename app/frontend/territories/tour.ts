import type { ConfirmationEntry } from '../types/territories'

export type TourStop = { basin: string | null; entries: ConfirmationEntry[] }

/**
 * The field tour, sub-basin by sub-basin, in the order the server gives
 * (upstream first): consecutive entries of one sub-basin make one stop.
 */
export function tourStops(entries: ConfirmationEntry[]): TourStop[] {
  const stops: TourStop[] = []
  for (const entry of entries) {
    const last = stops[stops.length - 1]
    if (last && last.basin === entry.basin) last.entries.push(entry)
    else stops.push({ basin: entry.basin, entries: [entry] })
  }
  return stops
}

/** Directions to a point from where the phone is, in OpenStreetMap. */
export function directionsUrl([lng, lat]: [number, number]): string {
  return `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}#map=17/${lat}/${lng}`
}
