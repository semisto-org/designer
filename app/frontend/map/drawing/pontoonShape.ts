// The outline of a pontoon drawn as a line: its walkway at its true width and
// the platform at its end, for the plan (map/layers/features.ts) as for the
// 3D view (relief/pontoons.ts). Pure functions.

import type { Geometry, LineString, Polygon, Position } from 'geojson'

type XY = { x: number; y: number }

export type WalkwaySize = { width: number; platformWidth: number; platformLength: number }

const DEFAULTS = { width: 1.4, platformLength: 2.5 }
/** How far a sharp bend's outer corner may reach, in half-widths. */
const MITRE_LIMIT = 3

function size(value: unknown, usual: number, min: number, max: number): number {
  const typed = Number(value)
  return value != null && Number.isFinite(typed) && typed > 0 ? Math.min(max, Math.max(min, typed)) : usual
}

/** The sizes a pontoon's card gives (m); `platformWidth` is 0 without a platform wider than the walkway. */
export function walkwaySize(properties: object | null | undefined): WalkwaySize {
  const props = (properties ?? {}) as Record<string, unknown>
  const width = size(props.width_m, DEFAULTS.width, 0.4, 10)
  const platform = size(props.platform_width_m, 0, 0, 20)
  return { width, platformWidth: platform > width ? platform : 0, platformLength: size(props.platform_length_m, DEFAULTS.platformLength, 0.5, 20) }
}

/** The two edges of a strip `width` wide along a line, its bends cut on their bisector. */
export function stripSides(line: readonly XY[], width: number): [XY[], XY[]] {
  const half = width / 2
  const normals = line.slice(1).map((b, i) => {
    const a = line[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  })
  const offsets = line.map((_, i) => {
    const before = normals[i - 1] ?? normals[i]
    const after = normals[i] ?? before
    const [x, y] = [before.x + after.x, before.y + after.y]
    // Two unit normals at an angle θ add up to 2·cos(θ/2), and the corner is half / cos(θ/2) away.
    const sum = Math.hypot(x, y)
    if (sum < 1e-6) return { x: after.x * half, y: after.y * half }
    const reach = half * Math.min(MITRE_LIMIT, 2 / sum)
    return { x: (x / sum) * reach, y: (y / sum) * reach }
  })
  return [line.map((p, i) => ({ x: p.x + offsets[i].x, y: p.y + offsets[i].y })), line.map((p, i) => ({ x: p.x - offsets[i].x, y: p.y - offsets[i].y }))]
}

/** The platform goes on from the end of the line, square to its last stretch: from the walkway's end to the far side. */
export function platformAxis(line: readonly XY[], length: number): [XY, XY] {
  const [a, b] = [line[line.length - 2], line[line.length - 1]]
  const reach = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return [b, { x: b.x + ((b.x - a.x) / reach) * length, y: b.y + ((b.y - a.y) / reach) * length }]
}

/** The whole outline, walkway and platform, as one open ring. */
export function walkwayRing(line: readonly XY[], { width, platformWidth, platformLength }: WalkwaySize): XY[] {
  const [left, right] = stripSides(line, width)
  if (!platformWidth) return [...left, ...right.reverse()]
  const [platformLeft, platformRight] = stripSides(platformAxis(line, platformLength), platformWidth)
  return [...left, ...platformLeft, ...platformRight.reverse(), ...right.reverse()]
}

const METRES_PER_DEGREE = 111_320

/** What a pontoon covers on the map: its own outline, or the line's walkway and platform at their true size. */
export function pontoonGeometry(feature: { geometry: Geometry; properties: object | null }): Geometry {
  if (feature.geometry.type !== 'LineString') return feature.geometry
  return outlineOf(feature.geometry, walkwaySize(feature.properties)) ?? feature.geometry
}

function outlineOf({ coordinates }: LineString, sizes: WalkwaySize): Polygon | null {
  const [lng0, lat0] = coordinates[0]
  const perLng = METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180)
  const line = distinct(coordinates.map(([lng, lat]) => ({ x: (lng - lng0) * perLng, y: (lat - lat0) * METRES_PER_DEGREE })))
  if (line.length < 2) return null
  const ring: Position[] = walkwayRing(line, sizes).map(({ x, y }) => [lng0 + x / perLng, lat0 + y / METRES_PER_DEGREE])
  return { type: 'Polygon', coordinates: [[...ring, ring[0]]] }
}

/** A line without the points set twice at the same spot. */
export function distinct(line: readonly XY[]): XY[] {
  return line.filter((p, i) => i === 0 || Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) > 0.05)
}
