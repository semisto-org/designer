// The buildings around a map as clean volumes (footprint × height), instead
// of roofs melted into the terrain mesh by the surface model. Footprints come
// from OpenStreetMap (GET /maps/:id/relief/buildings); the height is
// measured on the surface model when the region has one (median of what
// stands above the ground inside the footprint), else read from the tags
// (`height`, `building:levels`), else guessed from the kind of building.
// The buildings drawn on the map (existing or « En projet ») join them, at
// the height the person gave, and replace the OpenStreetMap one they cover.
// Where the region publishes a 3D model of its buildings (Brussels), those
// stand instead of the footprints, with their measured roofs (models.ts).
// No import of three.js: the scene turns the volumes into a mesh.

import { BUILDING_KINDS } from '../map/scenario.ts'
import { toGrid, type GridMeta } from './grid.ts'
import { modelHeight, modelPlanes, modelShell, roofKind, type ModelData, type ModelRoof, type RoofKind } from './models.ts'
import { designedRoof, fitRoof, roofHeight, shell, type RoofSample, type RoofShape, type RoofSpec, type Shell } from './roofs.ts'

/** One building as the server sends it: WGS84 rings, tagged heights. */
export type BuildingData = {
  id: string
  kind: string
  rings: Array<Array<[number, number]>>
  height: number | null
  minHeight: number | null
  levels: number | null
  /** Drawn on the map: its height is the person's, never measured on the surface model. */
  drawn?: boolean
  /** Drawn « En projet »: not built yet (no surface model or ortho can see it). */
  planned?: boolean
  /** Drawn with a roof chosen in its card: its shape, gutters and ridge (the top is `height`). */
  roof?: Omit<RoofSpec, 'height'>
  /** From the region's 3D model: its measured roof surfaces (`height` is the highest point). */
  model?: { roofs: ModelRoof[] }
  /** A model building that stands for a building drawn on the map without a roof of its own: that feature's id. */
  drawnId?: number
  /** A greenhouse's covering: drawn see-through, as glass or plastic lets the light in. */
  glazing?: Glazing
  /** « Un toit ouvert sur les côtés »: it stands on posts, without walls. */
  open?: boolean
  /** Drawn on the 3D view: no aerial photo has seen its roof. */
  unseen?: boolean
}

export type Glazing = 'glass' | 'polycarbonate' | 'plastic'
const GLAZINGS: ReadonlySet<string> = new Set(['glass', 'polycarbonate', 'plastic'])

/** `retry`: OpenStreetMap was busy this time, asking again later usually works. */
export type BuildingsResponse = {
  available: boolean; retry?: boolean; attribution: string | null; buildings: BuildingData[]
  /** The region's real 3D buildings, when it publishes them. */
  models?: { attribution: string | null; buildings: ModelData[] } | null
}

export type HeightSource = 'surface' | 'tags' | 'guess' | 'model'

/** A building ready for the scene, in grid metres (x east, y south of the first cell). */
export type BuildingVolume = {
  id: string
  rings: Array<Array<{ x: number; y: number }>>
  /** Altitude of the ground at its foot (the lowest point under it). */
  base: number
  /** Height of the highest point of the roof above the base, in real metres. */
  height: number
  /** The roof's shape (flat without a surface model). */
  roof: RoofShape
  /** Per footprint ring: its walls with the roof's height at each corner, and the roof's planar faces. */
  shells: Shell[]
  /** Height of the bottom above the base (a roof on posts), in real metres. */
  bottom: number
  source: HeightSource
  /** Not built yet: its roof is plain, the ortho shows the ground there. */
  planned: boolean
  /** Drawn on the map (its roof is the person's), not read from OpenStreetMap. */
  drawn: boolean
  /** Height of the lowest gutter above the base, in real metres. */
  eaves: number
  /** From the region's 3D model: its roof as a simple shape, for « Régler son toit ». */
  model?: RoofKind
  /** A greenhouse's covering: drawn see-through. */
  glazing?: Glazing
  /** On posts, open on its sides. */
  open?: boolean
  /** How far its posts go down below the base, to the lowest ground (m, zero or less). */
  foot?: number
  /** Made on the 3D view: its roof is plain, whatever the photo shows there. */
  unseen?: boolean
}

export type BuildingLayer = {
  volumes: BuildingVolume[]
  /** 1 on the cells under a building and the cell around them. */
  covered: Uint8Array
  /** The relief with the volumes on it, for the shadows when there is no surface model. */
  roofs: Float32Array
  /** Per cell under a building: height of its roof, and of its eaves, above that cell's ground (0 elsewhere). */
  tops: Float32Array
  eaves: Float32Array
  /** `roofs` for the sun: a greenhouse lets it through, as it is drawn (scene.ts). The same array without a greenhouse. */
  light: Float32Array
  /** Per cell in a greenhouse or beside its walls: the altitude of its glass. */
  glass: ReadonlyMap<number, number>
}

const STOREY = 3
const ROOF = 1.5
const MIN_HEIGHT = 2.2
// A drawn shed or hen house may be lower than a guessed building.
const DRAWN_MIN_HEIGHT = 0.3
// « Abri » of the library (config/map_elements.yml).
const SHELTER_HEIGHT = 2.5
const MAX_HEIGHT = 150
const LOW_KINDS = new Set(['shed', 'fruit_store', 'poultry_house', 'garage', 'garages', 'carport', 'hut', 'cabin', 'greenhouse', 'roof', 'kiosk', 'container', 'shelter', 'toilets'])
const TALL_KINDS = new Set(['church', 'cathedral', 'chapel', 'industrial', 'warehouse', 'hangar', 'barn', 'farm_auxiliary', 'riding_hall', 'sports_hall'])

/** A height from the tags or the kind of building, in metres. */
export function taggedHeight(building: BuildingData): { height: number; source: HeightSource } {
  if (building.height) return { height: building.height, source: 'tags' }
  if (building.levels) return { height: building.levels * STOREY + ROOF, source: 'tags' }
  if (LOW_KINDS.has(building.kind)) return { height: 3, source: 'guess' }
  if (TALL_KINDS.has(building.kind)) return { height: 9, source: 'guess' }
  return { height: 7, source: 'guess' }
}

type DrawnFeature = { geometry?: { type: string; coordinates: unknown } | null; properties?: Record<string, unknown> | null }

function positiveNumber(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

/** The `roof` choices of a building's card, as roof shapes (`green` is flat). */
const ROOF_SHAPES: Record<string, RoofSpec['shape']> = { pitched: 'gable', hip: 'hip', shed: 'shed', flat: 'flat', green: 'flat' }

/** A shelter whose card says nothing of its roof: two gentle slopes one can stand under, gutters included. */
function shelterRoof(props: Record<string, unknown>): Omit<RoofSpec, 'height'> {
  const height = positiveNumber(props.height_m) ?? SHELTER_HEIGHT
  return { shape: 'gable', eaves: positiveNumber(props.eaves_m) ?? height * 0.8, ridge: props.ridge === 'short' ? 'short' : 'long', flip: false }
}

/** The roof a drawn building's card describes, or undefined when it says nothing of it. */
export function roofFromProperties(props: Record<string, unknown>): Omit<RoofSpec, 'height'> | undefined {
  const shape = ROOF_SHAPES[String(props.roof ?? '')]
  if (!shape) return undefined
  return {
    shape, eaves: positiveNumber(props.eaves_m), ridge: props.ridge === 'short' ? 'short' : 'long',
    flip: props.roof_flip === true || props.roof_flip === 'true',
  }
}

/**
 * The buildings drawn on the map (house, shed, greenhouse…, accepted, on
 * the ground or « En projet », not taken away), as footprints for the 3D view: the height
 * typed in their card, else their storeys, else a guess by kind.
 */
export function drawnBuildings(features: readonly DrawnFeature[]): BuildingData[] {
  const out: BuildingData[] = []
  for (const feature of features) {
    const props = feature.properties ?? {}
    const kind = String(props.kind ?? '')
    if ((props.status && props.status !== 'active') || typeof props.removed_on === 'string') continue
    const geometry = feature.geometry
    if (kind === 'wall') {
      out.push(...wallBlocks(props, geometry))
      continue
    }
    if (!BUILDING_KINDS.has(kind)) continue
    const covering = kind === 'greenhouse' ? String(props.covering ?? 'polycarbonate') : ''
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? (geometry.coordinates as unknown[]) : []
    polygons.forEach((rings, k) => {
      out.push({
        id: `drawn-${props.id ?? out.length}${k ? `-${k}` : ''}`, kind, rings: rings as Array<Array<[number, number]>>,
        height: positiveNumber(props.height_m) ?? (kind === 'shelter' ? SHELTER_HEIGHT : null), minHeight: null, levels: positiveNumber(props.floors),
        drawn: true, planned: props.planned === true, roof: roofFromProperties(props) ?? (kind === 'shelter' ? shelterRoof(props) : undefined),
        ...(kind === 'shelter' ? { open: true } : {}), ...(props.traced_in === '3d' ? { unseen: true } : {}),
        ...(GLAZINGS.has(covering) ? { glazing: covering as Glazing } : {}),
      })
    })
  }
  return out
}

/** How thick a wall stands, by its material, in metres. */
const WALL_THICKNESS: Record<string, number> = { dry_stone: 0.5, stone: 0.4, brick: 0.25, concrete: 0.2, wood: 0.1 }
const WALL_DEFAULT_HEIGHT = 1

/**
 * A wall drawn as a line (« Mur », existing layer), as one thin block per
 * segment at its height, a little longer than the segment so the corners close.
 */
function wallBlocks(props: Record<string, unknown>, geometry: DrawnFeature['geometry']): BuildingData[] {
  const lines = geometry?.type === 'LineString' ? [geometry.coordinates as Array<[number, number]>]
    : geometry?.type === 'MultiLineString' ? (geometry.coordinates as Array<Array<[number, number]>>) : []
  const half = (WALL_THICKNESS[String(props.material ?? '')] ?? 0.3) / 2
  const height = positiveNumber(props.height_m) ?? WALL_DEFAULT_HEIGHT
  const out: BuildingData[] = []
  for (const line of lines) {
    for (let k = 0; k + 1 < line.length; k++) {
      const [a, b] = [line[k], line[k + 1]]
      const mx = 111_320 * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
      const my = 110_540
      const dx = (b[0] - a[0]) * mx
      const dy = (b[1] - a[1]) * my
      const length = Math.hypot(dx, dy)
      if (length < 0.05) continue
      const [ux, uy] = [dx / length, dy / length]
      // Along (u) by half a thickness past each end, across (n) by half a thickness.
      const corner = (p: [number, number], along: number, across: number): [number, number] => [
        p[0] + (ux * along - uy * across) / mx,
        p[1] + (uy * along + ux * across) / my,
      ]
      const ring = [corner(a, -half, -half), corner(b, half, -half), corner(b, half, half), corner(a, -half, half), corner(a, -half, -half)]
      out.push({
        id: `drawn-wall-${props.id ?? 'x'}-${out.length}`, kind: 'wall', rings: [ring],
        height, minHeight: null, levels: null, drawn: true, planned: props.planned === true,
      })
    }
  }
  return out
}

/** Where the posts of an open shelter stand: every corner, and along a side too long for one beam. */
export function postsOf(ring: ReadonlyArray<{ x: number; y: number; top: number }>, span = 4): Array<{ x: number; y: number; top: number }> {
  return ring.flatMap((a, k) => {
    const b = ring[(k + 1) % ring.length]
    const bays = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / span))
    return Array.from({ length: bays }, (_, i) => {
      const t = i / bays
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, top: a.top + (b.top - a.top) * t }
    })
  })
}

function insideRing(ring: Array<[number, number]>, [x, y]: [number, number]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function centroid(ring: Array<[number, number]>): [number, number] {
  const last = ring[ring.length - 1]
  const points = ring.length > 1 && ring[0][0] === last[0] && ring[0][1] === last[1] ? ring.slice(0, -1) : ring
  const x = points.reduce((sum, p) => sum + p[0], 0) / points.length
  const y = points.reduce((sum, p) => sum + p[1], 0) / points.length
  return [x, y]
}

/** The region's 3D buildings as building data (their roofs are measured). */
export function modelBuildings(models: readonly ModelData[]): BuildingData[] {
  return models.map((m) => ({ id: m.id, kind: 'model', rings: m.rings, height: m.height, minHeight: null, levels: null, model: { roofs: m.roofs } }))
}

function covers(a: BuildingData, b: BuildingData): boolean {
  const ring = b.rings[0]
  return !!ring?.length && !!a.rings[0] && insideRing(a.rings[0], centroid(ring))
}

/** Two footprints of the same building: either holds the other's centre. */
export function sharesPlace(a: Array<[number, number]>, b: Array<[number, number]>): boolean {
  return insideRing(a, centroid(b)) || insideRing(b, centroid(a))
}

/** The person's own roof wins over the model: one set in its card, or a building still in project. */
function ownRoof(building: BuildingData): boolean {
  return building.planned === true || !!building.roof
}

/**
 * OpenStreetMap's buildings plus the drawn ones, and the region's 3D model
 * where there is one: a drawn building replaces the OpenStreetMap footprint
 * whose centre it covers (the same house traced by hand, a barn about to be
 * rebuilt), a model building replaces the footprints it covers, so that
 * nothing stands twice. A drawn building without a roof of its own gives
 * way to the model's measured one (it keeps its id there, to set its roof);
 * one with its own roof, or in project, replaces the model.
 */
export function mergeBuildings(mapped: readonly BuildingData[], drawnAll: readonly BuildingData[], models: readonly BuildingData[] = []): BuildingData[] {
  // A wall stands beside the buildings, never instead of one.
  const walls = drawnAll.filter((d) => d.kind === 'wall')
  const drawn = drawnAll.filter((d) => d.kind !== 'wall')
  const shown: BuildingData[] = []
  const fresh = models.map((m) => ({ ...m, drawnId: undefined as number | undefined }))
  const standingDrawn = drawn.filter((d) => {
    const model = fresh.find((m) => covers(d, m) || covers(m, d))
    if (!model || ownRoof(d)) return true
    model.drawnId ??= Number(/^drawn-(\d+)/.exec(d.id)?.[1]) || undefined
    return false
  })
  const keptModels = fresh.filter((m) => !standingDrawn.some((d) => ownRoof(d) && (covers(d, m) || covers(m, d))))
  for (const building of mapped) {
    if (standingDrawn.some((d) => covers(d, building)) || keptModels.some((m) => covers(m, building))) continue
    shown.push(building)
  }
  return [...shown, ...keptModels, ...standingDrawn, ...walls]
}

function median(values: number[]): number {
  values.sort((a, b) => a - b)
  const mid = values.length >> 1
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}

/** Cell indices whose centre lies inside the rings (even-odd scanlines over the rings' box only). */
export function cellsInside(meta: GridMeta, rings: Array<Array<{ x: number; y: number }>>): number[] {
  const cell = meta.cellSizeM
  let minY = Infinity
  let maxY = -Infinity
  for (const ring of rings) for (const p of ring) { if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y }
  const firstRow = Math.max(0, Math.ceil(minY / cell))
  const lastRow = Math.min(meta.rows - 1, Math.floor(maxY / cell))
  const cells: number[] = []
  for (let r = firstRow; r <= lastRow; r++) {
    const y = r * cell
    const xs: number[] = []
    for (const ring of rings) {
      for (let k = 0; k < ring.length - 1; k++) {
        const a = ring[k]
        const b = ring[k + 1]
        if (a.y === b.y) continue
        if (y >= Math.min(a.y, b.y) && y < Math.max(a.y, b.y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y))
      }
    }
    xs.sort((p, q) => p - q)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const first = Math.max(0, Math.ceil(xs[k] / cell))
      const last = Math.min(meta.cols - 1, Math.floor(xs[k + 1] / cell))
      for (let c = first; c <= last; c++) cells.push(r * meta.cols + c)
    }
  }
  return cells
}

/**
 * The surface model inside a footprint, as heights above the building's
 * base. The cells along the walls are dropped (the model blurs a wall over
 * a cell), unless that leaves too few.
 */
function roofSamples(
  meta: GridMeta, cells: number[], base: number,
  { original, ground, surface }: { original: Float32Array; ground: Float32Array; surface: Float32Array },
): RoofSample[] {
  const set = new Set(cells)
  const { cols, cellSizeM } = meta
  const inner = cells.filter((i) => set.has(i - 1) && set.has(i + 1) && set.has(i - cols) && set.has(i + cols))
  const kept = inner.length >= 12 ? inner : cells
  return kept.map((i) => ({
    x: (i % cols) * cellSizeM,
    y: Math.floor(i / cols) * cellSizeM,
    z: surface[i] - original[i] + ground[i] - base,
  }))
}

function nearestCell(meta: GridMeta, p: { x: number; y: number }): number | null {
  const c = Math.round(p.x / meta.cellSizeM)
  const r = Math.round(p.y / meta.cellSizeM)
  if (c < 0 || r < 0 || c >= meta.cols || r >= meta.rows) return null
  return r * meta.cols + c
}

/**
 * The volumes of the buildings standing on the grid, with their measured or
 * tagged heights. `original` is the imported relief (what the surface model
 * is measured against), `ground` the relief shown (dug ponds and swales).
 */
export function buildingLayer(
  meta: GridMeta,
  buildings: BuildingData[],
  { original, ground, surface }: { original: Float32Array; ground: Float32Array; surface: Float32Array | null },
): BuildingLayer {
  const { cols, rows } = meta
  const inside = new Uint8Array(cols * rows)
  const roofs = Float32Array.from(ground)
  const tops = new Float32Array(cols * rows)
  const eaves = new Float32Array(cols * rows)
  const light = buildings.some((building) => building.glazing) ? Float32Array.from(ground) : roofs
  const glass = new Map<number, number>()
  const volumes: BuildingVolume[] = []
  for (const building of buildings) {
    const rings = building.rings.map((ring) => ring.map((p) => toGrid(meta, p)))
    const cells = cellsInside(meta, rings)
    const vertexCells = rings[0].map((p) => nearestCell(meta, p)).filter((i): i is number => i !== null)
    if (!cells.length && !vertexCells.length) continue

    let base = Infinity
    for (const i of cells) if (ground[i] < base) base = ground[i]
    for (const i of vertexCells) if (ground[i] < base) base = ground[i]

    // An open shelter hangs on the middle of its ground, its posts reaching down to the lowest.
    const lowest = base
    if (building.open && cells.length) base = median(cells.map((i) => ground[i]))

    if (building.model) {
      const modelled = modelShell(building.model.roofs, rings[0], (p) => toGrid(meta, p))
      const corners = (modelled.polygons ?? []).flatMap((polygon) => polygon.outer.map((p) => p.h))
      if (!corners.length) continue
      const top = Math.min(MAX_HEIGHT, Math.max(...corners))
      const gutters = (modelled.edges ?? []).flatMap(([a, b]) => [a.h, b.h])
      const eave = Math.max(0, Math.min(...(gutters.length ? gutters : corners)))
      volumes.push({
        id: building.id, rings, base, height: top, roof: { type: 'flat', height: top }, shells: [modelled], bottom: 0,
        source: 'model', planned: false, drawn: false, eaves: eave, model: roofKind(modelled),
      })
      const planes = modelPlanes(modelled)
      for (const i of cells) {
        const p = { x: (i % cols) * meta.cellSizeM, y: Math.floor(i / cols) * meta.cellSizeM }
        const h = modelHeight(planes, p)
        if (h === null) continue // a courtyard
        inside[i] = 1
        const roofTop = Math.min(MAX_HEIGHT, Math.max(0, h))
        roofs[i] = Math.max(roofs[i], base + roofTop)
        light[i] = Math.max(light[i], base + roofTop)
        tops[i] = Math.max(tops[i], base + roofTop - ground[i])
        eaves[i] = Math.max(eaves[i], base + eave - ground[i])
      }
      continue
    }

    let { height, source } = taggedHeight(building)
    let roof: RoofShape = { type: 'flat', height }
    if (surface && cells.length >= 4 && !building.drawn) {
      const measured = median(cells.map((i) => surface[i] - original[i]))
      // Lower than a garden shed: the model predates the building, or the
      // footprint misses it. Keep the tags.
      if (measured >= MIN_HEIGHT) {
        source = 'surface'
        roof = fitRoof(rings[0], roofSamples(meta, cells, base, { original, ground, surface }), measured)
      }
    }
    const min = building.drawn ? DRAWN_MIN_HEIGHT : MIN_HEIGHT
    if (building.drawn && building.roof) roof = designedRoof(rings[0], { ...building.roof, height: Math.min(MAX_HEIGHT, Math.max(min, height)) }, min)
    if (roof.type === 'flat') roof = { type: 'flat', height: Math.min(MAX_HEIGHT, Math.max(min, roof.height)) }
    const shells = rings.map((ring) => shell(ring, roof, min, MAX_HEIGHT))
    height = Math.max(...shells.flatMap((s) => s.ring.map((p) => p.top)))
    const bottom = building.minHeight && building.minHeight < height ? building.minHeight : 0
    const eave = Math.min(...shells.flatMap((s) => s.ring.map((p) => p.top)))
    volumes.push({
      id: building.id, rings, base, height, roof, shells, bottom, source, planned: building.planned === true, drawn: building.drawn === true, eaves: eave,
      ...(building.glazing ? { glazing: building.glazing } : {}), ...(building.open ? { open: true, foot: lowest - base } : {}), ...(building.unseen ? { unseen: true } : {}),
    })
    for (const i of cells) {
      inside[i] = 1
      if (bottom) continue
      const p = { x: (i % cols) * meta.cellSizeM, y: Math.floor(i / cols) * meta.cellSizeM }
      const top = Math.min(MAX_HEIGHT, Math.max(min, roofHeight(roof, p)))
      roofs[i] = Math.max(roofs[i], base + top)
      if (building.glazing) for (const j of around(meta, i)) glass.set(j, Math.max(glass.get(j) ?? -Infinity, base + top))
      else light[i] = Math.max(light[i], base + top)
      tops[i] = Math.max(tops[i], base + top - ground[i])
      eaves[i] = Math.max(eaves[i], base + eave - ground[i])
    }
  }

  // One cell around the footprints: the surface model's walls are blurred
  // over a cell or two, and would show as a skirt around the volume.
  const covered = new Uint8Array(cols * rows)
  inside.forEach((one, i) => { if (one) for (const j of around(meta, i)) covered[j] = 1 })
  return { volumes, covered, roofs, tops, eaves, light, glass }
}

/** A cell and those that touch it. */
function around({ cols, rows }: GridMeta, i: number): number[] {
  const [c, r] = [i % cols, Math.floor(i / cols)]
  const cells: number[] = []
  for (let rr = Math.max(0, r - 1); rr <= Math.min(rows - 1, r + 1); rr++) for (let cc = Math.max(0, c - 1); cc <= Math.min(cols - 1, c + 1); cc++) cells.push(rr * cols + cc)
  return cells
}

/** Glass this much above the ground (m) is glass: less is grass, or the noise of the model. */
const PANE_M = 0.5

/**
 * The heights the sun reads before the plants, where a surface model says how
 * the trees and the roofs stand: the buildings drawn on the map are raised on
 * it, and the glass of a greenhouse that it already shows is taken off, since
 * the sun goes through it down to the ground (`relief`).
 */
export function sunlitSurface(surface: Float32Array, relief: ArrayLike<number>, { light, glass }: Pick<BuildingLayer, 'light' | 'glass'>): Float32Array {
  const out = Float32Array.from(surface)
  for (const [i, top] of glass) if (surface[i] > relief[i] + PANE_M && surface[i] <= top + PANE_M) out[i] = relief[i]
  for (let i = 0; i < out.length; i++) if (light[i] > out[i]) out[i] = light[i]
  return out
}
