// « Diagnostic du jardin »: what the server answers (GardenDiagnosis) and the
// geometry of its painted plan. Pure functions, tested in test/frontend/diagnosis.

export type Theme = 'safety' | 'sun' | 'soil' | 'water' | 'frost' | 'wind' | 'climate'
export type LngLat = [number, number]
export type Moment = 'today' | number

export type RemarkAction =
  | { kind: 'open'; featureId: number }
  | { kind: 'move'; featureId: number; name: string; lng: number; lat: number; from: LngLat; lockVersion: number; distanceM: number }

export type Remark = {
  key: string
  theme: Theme
  now: boolean
  severity: 'high' | 'watch'
  featureIds: number[]
  point: LngLat | null
  title: string
  why: string
  todo: string | null
  source: string
  go: string
  action: RemarkAction | null
  seen: { at: string; by: string | null } | null
}

export type ShapeGroup = 'building' | 'water' | 'bed' | 'wood' | 'hedge' | 'path' | 'wall' | 'line'
export type Geometry = { type: string; coordinates: unknown }
export type PlanPlant = { id: number; lng: number; lat: number; strata: string; existing: boolean; sizes: ([number, number] | null)[] }

export type Plan = {
  boundary: Geometry | null
  moments: Moment[]
  shapes: { id: number; group: ShapeGroup; geometry: Geometry }[]
  plants: PlanPlant[]
  beds: { id: number; name: string; hours: Record<string, number> }[]
}

export type Diagnosis = {
  entitled: boolean
  readAt: string
  remarks: Remark[]
  locked: { theme: Theme; count: number }[]
  goodPoints: { key: string; title: string; why: string }[]
  plan: Plan
}

export type NumberedRemark = Remark & { number: number }

/** The remarks still to look at, numbered as on the plan, and the ones already seen outdoors. */
export function sorted(remarks: Remark[]): { now: NumberedRemark[]; later: NumberedRemark[]; seen: NumberedRemark[] } {
  const open = [...remarks.filter((r) => !r.seen && r.now), ...remarks.filter((r) => !r.seen && !r.now)].map((r, i) => ({ ...r, number: i + 1 }))
  const seen = remarks.filter((r) => r.seen).map((r, i) => ({ ...r, number: open.length + i + 1 }))
  return { now: open.filter((r) => r.now), later: open.filter((r) => !r.now), seen }
}

/** The name of a moment in the hours of a bed (« year_15 »). */
export const hoursKey = (moment: Moment) => (moment === 'today' ? 'today' : `year_${moment}`)

/** The moment the plan opens on: year 15, when the shade begins to count. */
export const openingMoment = (moments: Moment[]): Moment => (moments.includes(15) ? 15 : (moments[moments.length - 1] ?? 'today'))

const M_PER_DEG = 111_320

/** Every line or ring of a geometry, as lists of [lng, lat]. */
export function lines(geometry: Geometry | null): LngLat[][] {
  const found: LngLat[][] = []
  const visit = (node: unknown) => {
    if (!Array.isArray(node)) return
    if (Array.isArray(node[0]) && typeof (node[0] as unknown[])[0] === 'number') found.push(node as LngLat[])
    else node.forEach(visit)
  }
  if (geometry?.type === 'Point') found.push([geometry.coordinates as LngLat])
  else visit(geometry?.coordinates)
  return found
}

export type Frame = { width: number; height: number; metre: number; place: (point: LngLat) => LngLat }

const MARGIN = 0.05

/**
 * North up and metres in proportion, in a sheet `width` units wide, as tall as
 * the place asks for (between half and one and a half times its width).
 * The outline decides; without one, everything drawn.
 */
export function frameOf(plan: Pick<Plan, 'boundary' | 'shapes' | 'plants'>, width = 840): Frame | null {
  const outline = lines(plan.boundary).flat()
  const points = outline.length > 0 ? outline : [...plan.shapes.flatMap((s) => lines(s.geometry).flat()), ...plan.plants.map((p): LngLat => [p.lng, p.lat])]
  if (points.length === 0) return null
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const squeeze = Math.cos(((south + north) / 2) * (Math.PI / 180))
  const groundWidth = Math.max((east - west) * squeeze * M_PER_DEG, 10)
  const groundHeight = Math.max((north - south) * M_PER_DEG, 10)
  const ratio = Math.min(Math.max(groundHeight / groundWidth, 0.5), 1.5)
  const height = Math.round(width * ratio)
  const metre = Math.min((width * (1 - 2 * MARGIN)) / groundWidth, (height - width * 2 * MARGIN) / groundHeight)
  const [midX, midY] = [(west + east) / 2, (south + north) / 2]
  return {
    width, height, metre,
    place: ([lng, lat]) => [width / 2 + (lng - midX) * squeeze * M_PER_DEG * metre, height / 2 - (lat - midY) * M_PER_DEG * metre],
  }
}

/** An SVG path of every line of a geometry, closed for a surface. */
export function pathOf(geometry: Geometry | null, frame: Frame): string {
  const close = geometry?.type.endsWith('Polygon') ? 'Z' : ''
  return lines(geometry).map((line) => `M${line.map((p) => frame.place(p).map((n) => n.toFixed(1)).join(' ')).join('L')}${close}`).join('')
}

/** A round length for the scale bar: about a sixth of the sheet. */
export function scaleBar(frame: Frame): number {
  const target = frame.width / 6 / frame.metre
  return [500, 200, 100, 50, 20, 10, 5, 2, 1].find((m) => m <= target) ?? 1
}

/**
 * Marks that fall on the same spot step aside, so each number stays readable
 * and can be touched. In units of the sheet.
 */
export function spreadMarks(points: LngLat[], gap: number, frame: Pick<Frame, 'width' | 'height'>): LngLat[] {
  const placed: LngLat[] = []
  const free = ([x, y]: LngLat) => placed.every(([px, py]) => Math.hypot(px - x, py - y) >= gap)
  const inside = ([x, y]: LngLat) => x >= gap / 2 && y >= gap / 2 && x <= frame.width - gap / 2 && y <= frame.height - gap / 2
  const clamp = ([x, y]: LngLat): LngLat => [Math.min(Math.max(x, gap / 2), frame.width - gap / 2), Math.min(Math.max(y, gap / 2), frame.height - gap / 2)]
  for (const wanted of points) {
    const start = clamp(wanted)
    let spot = start
    for (let ring = 1; !free(spot) && ring <= 6; ring += 1) {
      for (let step = 0; step < 8; step += 1) {
        const angle = (step * Math.PI) / 4
        const next: LngLat = [start[0] + Math.cos(angle) * gap * ring, start[1] + Math.sin(angle) * gap * ring]
        if (inside(next) && free(next)) {
          spot = next
          break
        }
      }
    }
    placed.push(spot)
  }
  return placed
}

/** Noon shadow of a crown at the equinox, in metres towards the pole: its length for a height at this latitude. */
export const noonShadow = (height: number, lat: number) => height * Math.tan((Math.min(Math.abs(lat), 75) * Math.PI) / 180)

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
export type Direction = (typeof COMPASS)[number]

/** How far (m) and which way `to` lies from `from`. */
export function wayTo(from: LngLat, to: LngLat): { distance: number; direction: Direction } {
  const east = (to[0] - from[0]) * M_PER_DEG * Math.cos((from[1] * Math.PI) / 180)
  const north = (to[1] - from[1]) * M_PER_DEG
  const bearing = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360
  return { distance: Math.round(Math.hypot(east, north)), direction: COMPASS[Math.round(bearing / 45) % 8] }
}

/** Watercolours of the plan (an .svg cannot read Tailwind's classes for its washes). */
export const WASH = {
  ground: '#e6e9cd', ground2: '#d5ddb9', wood: '#b9c79a', water: '#8fb4bd', bed: '#a98b62', building: '#b98f78', hedge: '#7f9150',
  path: '#d9c9a5', wall: '#8a7f6e', line: '#8a2a24', shadow: '#4c4a66',
  canopy: '#7d9440', sub_canopy: '#9aad52', shrub: '#6c7f96', existing: '#4f6b4e', other: '#a5b65c',
} as const

export const crownColour = (plant: Pick<PlanPlant, 'strata' | 'existing'>): string => {
  if (plant.existing) return WASH.existing
  return plant.strata === 'canopy' || plant.strata === 'sub_canopy' || plant.strata === 'shrub' ? WASH[plant.strata] : WASH.other
}
