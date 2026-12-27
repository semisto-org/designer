// The ground a point element covers (« Banc », « Yourte », « Foyer »…): a
// rectangle turned to the side it faces, a disc or a tank, at its true size
// (config/map_elements.yml `footprint`). The plan draws it under the
// element's badge (map/layers/features.ts) and the 3D view stands its volume
// on it (relief/furnishings.ts). Pure functions.

import type { Position, Polygon } from 'geojson'

export type FootprintShape = 'rect' | 'disc' | 'tank'
/** `length` along its front, `width` its depth, `heading` the side it faces (degrees from north, clockwise). */
export type Footprint = { round: boolean; length: number; width: number; heading: number }

/** Drawn as a disc whatever the kind says: a yurt, a dome, a tipi, a round table. */
const ROUND: Record<string, readonly string[]> = { dwelling_type: ['yurt', 'dome', 'tipi'], table_type: ['round'] }

const METRES_PER_DEGREE = 111_320
const DISC_POINTS = 32

function size(value: unknown, usual: number): number {
  const typed = Number(value)
  return value != null && value !== '' && Number.isFinite(typed) && typed > 0 ? Math.min(100, typed) : usual
}

/** The side an element faces, in degrees from north; south when its card does not say. */
export function headingOf(properties: Record<string, unknown> | null | undefined): number {
  const typed = Number(properties?.rotation_deg ?? 180)
  return Number.isFinite(typed) ? ((typed % 360) + 360) % 360 : 180
}

/**
 * The drum lying down that holds a gas tank's litres, with its rounded ends:
 * 1 m across for the usual 1600 L, 1.25 m up to 8000 L, then growing both ways.
 */
export function gasTankSize(litres: unknown): { length: number; diameter: number } {
  const typed = Number(litres)
  const volume = (Number.isFinite(typed) && typed > 0 ? Math.min(100_000, Math.max(100, typed)) : 1600) / 1000
  const diameter = Math.max(Math.min(Math.cbrt(volume / 1.6), 1.25), 0.62 * Math.cbrt(volume))
  return { length: volume / ((Math.PI * diameter ** 2) / 4) + diameter / 6, diameter }
}

/** The footprint an element's card gives, its kind's usual sizes filling in. */
export function footprintOf(shape: FootprintShape, properties: Record<string, unknown> | null | undefined, defaults: Record<string, unknown> = {}): Footprint {
  const props = properties ?? {}
  const heading = headingOf(props)
  if (shape === 'disc') {
    const diameter = size(props.diameter_m, size(defaults.diameter_m, 1))
    return { round: true, length: diameter, width: diameter, heading }
  }
  if (shape === 'tank') {
    const { length, diameter } = gasTankSize(props.capacity_l ?? defaults.capacity_l)
    return { round: false, length, width: diameter, heading }
  }
  const length = size(props.length_m, size(defaults.length_m, 1))
  const width = size(props.width_m, size(defaults.width_m, 1))
  const round = Object.entries(ROUND).some(([key, values]) => values.includes(String(props[key] ?? defaults[key] ?? '')))
  return { round, length, width: round ? length : width, heading }
}

/** The footprint as an outline on the map, around the element's point. */
export function footprintPolygon([lng, lat]: Position, { round, length, width, heading }: Footprint): Polygon {
  const perLng = METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180)
  const turn = (heading * Math.PI) / 180
  // `right` along the front, `ahead` towards the side it faces.
  const at = (right: number, ahead: number): Position => [
    lng + (right * Math.cos(turn) + ahead * Math.sin(turn)) / perLng,
    lat + (ahead * Math.cos(turn) - right * Math.sin(turn)) / METRES_PER_DEGREE,
  ]
  const ring = round
    ? Array.from({ length: DISC_POINTS }, (_, i) => {
        const angle = (i / DISC_POINTS) * Math.PI * 2
        return at((length / 2) * Math.cos(angle), (length / 2) * Math.sin(angle))
      })
    : [at(-length / 2, -width / 2), at(length / 2, -width / 2), at(length / 2, width / 2), at(-length / 2, width / 2)]
  return { type: 'Polygon', coordinates: [[...ring, ring[0]]] }
}
