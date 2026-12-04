import { getStroke } from 'perfect-freehand'
import type { Feature, LineString, MultiLineString, Polygon, Position } from 'geojson'

/**
 * The pen engine's ink (« Main levée »), as Concepts draws it: each stroke
 * keeps its centre line (the feature's geometry, exact, measured and
 * converted like any line) and, beside it, how it was drawn: the brush, its
 * width on the ground and the pen's pressure at each point. The ink layer
 * paints the outline from them, so the drawing scales with the map like ink
 * on paper and every other map (phone app, PDF) still reads the line.
 */
export type Brush = 'pencil' | 'marker' | 'wash'

export type InkStroke = {
  /** Brush. */
  b: Brush
  /** Width on the ground, in meters, at a middle pressure. */
  w: number
  /** Pressure at each point of the line, 0 to 100 (absent: an even line). */
  p?: number[]
  /** An imported filled shape: the line is its outline, painted filled. */
  o?: true
}

export const BRUSHES: Record<Brush, { thinning: number; opacity: number; scale: number }> = {
  // A graphite pencil: pressure does most of the line.
  pencil: { thinning: 0.6, opacity: 0.95, scale: 1 },
  // A felt pen: even and dense.
  marker: { thinning: 0.15, opacity: 1, scale: 2 },
  // A watercolour wash: wide, light, layered.
  wash: { thinning: 0.35, opacity: 0.32, scale: 6 },
}
export const BRUSH_KEYS = Object.keys(BRUSHES) as Brush[]

export const isBrush = (value: unknown): value is Brush => typeof value === 'string' && value in BRUSHES

/** Inks of the field notebook: white with a halo reads on aerial photos, the others on light maps. */
export const WHITE_INK = '#ffffff'
/** The fine dark edge of white ink. */
export const INK_HALO = '#1b1712'
export const INKS = ['#1b1712', '#ffffff', '#5b5781', '#3d7d42', '#2a6fdb', '#d64545', '#ef9b0d', '#ffd43b']

// --- Local meters around a point (a garden is small: equirectangular is exact enough).

const M_PER_DEG_LAT = 110_574
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180)

export function localFrame(origin: Position) {
  const [lng0, lat0] = origin
  const kx = mPerDegLng(lat0)
  return {
    toM: ([lng, lat]: Position): [number, number] => [(lng - lng0) * kx, (lat - lat0) * M_PER_DEG_LAT],
    toLngLat: ([x, y]: number[]): [number, number] => [round7(lng0 + x / kx), round7(lat0 + y / M_PER_DEG_LAT)],
  }
}

const round7 = (value: number) => Math.round(value * 1e7) / 1e7

// --- Outline of one stroke.

/**
 * The outline (a closed ring of [lng, lat]) of a stroke drawn along
 * `line`. perfect-freehand thinks in pixels (it drops points closer than
 * one unit, tapers over three): the stroke is scaled so its width is 16
 * units, then back to meters.
 */
export function strokeOutline(line: Position[], stroke: InkStroke): Position[] | null {
  if (line.length === 0) return null
  if (stroke.o) return line.length >= 3 ? closeRing(line) : null
  const frame = localFrame(line[0])
  const width = Math.max(stroke.w, 0.005) * BRUSHES[stroke.b].scale
  const units = 16 / width
  const points = line.map((position, i) => {
    const [x, y] = frame.toM(position)
    const pressure = stroke.p?.[i] != null ? stroke.p[i] / 100 : 0.5
    return [x * units, y * units, pressure]
  })
  const outline = getStroke(points, {
    size: 16,
    thinning: BRUSHES[stroke.b].thinning,
    smoothing: 0.5,
    streamline: 0,
    simulatePressure: false,
    last: true,
  })
  if (outline.length < 3) return null
  return closeRing(outline.map(([x, y]) => frame.toLngLat([x / units, y / units])))
}

function closeRing(ring: Position[]): Position[] {
  const first = ring[0]
  const last = ring[ring.length - 1]
  return first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first]
}

/** The lines of a sketch's geometry, in order (one per stroke). */
export function linesOf(geometry: LineString | MultiLineString | null | undefined): Position[][] {
  if (!geometry) return []
  return geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
}

/** The strokes of a sketch, or null when it was drawn before the pen engine (an even line). */
export function strokesOf(properties: Record<string, unknown> | null | undefined, lineCount: number): InkStroke[] | null {
  let strokes = properties?.strokes
  // Past the map's source, nested arrays arrive as JSON text.
  if (typeof strokes === 'string') {
    try {
      strokes = JSON.parse(strokes)
    } catch {
      return null
    }
  }
  if (!Array.isArray(strokes) || strokes.length !== lineCount) return null
  return strokes.every((s) => s && isBrush((s as InkStroke).b) && Number.isFinite((s as InkStroke).w)) ? (strokes as InkStroke[]) : null
}

/** Ink polygons of a sketch feature, one per stroke, with what the ink layer paints them with. */
export function inkPolygons(feature: Feature, color: string, opacity: number): Feature<Polygon>[] {
  const lines = linesOf(feature.geometry as LineString | MultiLineString)
  const strokes = strokesOf(feature.properties, lines.length)
  if (!strokes) return []
  const { strokes: _strokes, notes: _notes, rationale: _rationale, ...shared } = (feature.properties ?? {}) as Record<string, unknown>
  const polygons: Feature<Polygon>[] = []
  strokes.forEach((stroke, i) => {
    const ring = strokeOutline(lines[i], stroke)
    if (!ring) return
    polygons.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: { ...shared, ink_color: color, ink_opacity: Math.round(BRUSHES[stroke.b].opacity * opacity * 100) / 100, ink_stroke: i },
    })
  })
  return polygons
}

// --- Strokes in a sketch.

/** The sketch with one more stroke. */
export function withStroke(geometry: LineString | MultiLineString | null, strokes: InkStroke[] | null, line: Position[], stroke: InkStroke) {
  const lines = linesOf(geometry)
  const kept = strokes ?? lines.map(() => ({ b: 'pencil' as Brush, w: 0 }))
  return {
    geometry: lines.length === 0 ? ({ type: 'LineString', coordinates: line } as LineString) : ({ type: 'MultiLineString', coordinates: [...lines, line] } as MultiLineString),
    strokes: [...kept, stroke],
  }
}

/** The sketch without its stroke `index`; null when it was the last one. */
export function withoutStroke(geometry: LineString | MultiLineString, strokes: InkStroke[] | null, index: number) {
  const lines = linesOf(geometry).filter((_, i) => i !== index)
  if (lines.length === 0) return null
  return {
    geometry: lines.length === 1 ? ({ type: 'LineString', coordinates: lines[0] } as LineString) : ({ type: 'MultiLineString', coordinates: lines } as MultiLineString),
    strokes: strokes ? strokes.filter((_, i) => i !== index) : null,
  }
}

// --- Shapes from a hand-drawn line.

/** Ramer–Douglas–Peucker: the fewest points that stay within `tolerance` of the line. */
export function simplify<T extends number[]>(points: T[], tolerance: number): T[] {
  if (points.length < 3) return points.slice()
  let farthest = 0
  let index = 0
  const a = points[0]
  const b = points[points.length - 1]
  for (let i = 1; i < points.length - 1; i++) {
    const d = segmentDistance(points[i], a, b)
    if (d > farthest) {
      farthest = d
      index = i
    }
  }
  if (farthest <= tolerance) return [a, b]
  const left = simplify(points.slice(0, index + 1), tolerance)
  return [...left.slice(0, -1), ...simplify(points.slice(index), tolerance)]
}

export function segmentDistance(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

export function pathLength(points: number[][]): number {
  let length = 0
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  return length
}

/**
 * The pen held still at the end of a stroke (Concepts' « perfect shape »):
 * a nearly straight stroke becomes a straight line, one that comes back to
 * its start a clean closed shape, any other a smoothed line. Points are on
 * screen ([x, y, pressure]); `pixels` is how far the shape may stray.
 */
export function perfectShape<T extends number[]>(points: T[], pixels = 4): { shape: 'line' | 'closed' | 'open'; points: T[] } | null {
  if (points.length < 4) return null
  const a = points[0]
  const b = points[points.length - 1]
  const length = pathLength(points)
  const chord = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (length < 24) return null
  if (chord < length * 0.12) {
    const ring = simplify(points, pixels * 1.5)
    return ring.length >= 3 ? { shape: 'closed', points: [...ring.slice(0, -1), ring[0]] } : null
  }
  if (chord > length * 0.92) return { shape: 'line', points: [a, b] }
  return { shape: 'open', points: simplify(points, pixels) }
}

/** The hand's tremor smoothed: each point moves `amount` of the way toward the pen (Concepts' « streamline »). */
export function streamline(previous: number[], next: number[], amount = 0.5): number[] {
  return next.map((value, i) => previous[i] + (value - previous[i]) * (1 - amount))
}
