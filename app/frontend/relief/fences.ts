// Fences in the 3D view: the « Clôture » lines and the outline of a paddock
// that names its fence, as posts with what runs between them, by type
// (a wire mesh, an electric fence's tapes, wooden rails, a chestnut paling's
// slats, plain wires). Pure functions, no three.js: fenceModels.ts builds
// the meshes from them.

import type { Geometry, Position } from 'geojson'
import { toGrid, type GridMeta } from './grid.ts'

export type FenceType = 'wire_mesh' | 'electric' | 'wood' | 'chestnut_paling' | 'wire'
export const FENCE_TYPES: readonly FenceType[] = ['wire_mesh', 'electric', 'wood', 'chestnut_paling', 'wire']

/** A climber's support (« Support de grimpante »), drawn with the fences. */
export type SupportType = 'concrete_mesh' | 'trellis' | 'wires' | 'pergola' | 'post' | 'arch'
export const SUPPORT_TYPES: readonly SupportType[] = ['concrete_mesh', 'trellis', 'wires', 'pergola', 'post', 'arch']
type RunType = FenceType | `support_${SupportType}` | 'dead_hedge'

type XY = { x: number; y: number }

/** One fence line on the grid (metres), from its first post to its last. */
export type FenceRun = {
  id: string
  type: RunType
  /** Metres above the ground. */
  height: number
  points: XY[]
}

/** What runs between two posts, at a share of the fence's height. */
type Strand = { at: number; thickness: number; color: string }

export type FenceStyle = {
  postSpacing: number
  postWidth: number
  postColor: string
  /** Wires, tapes or rails, from the bottom up. */
  strands: Strand[]
  /** A see-through panel from the ground to the top (a wire mesh). */
  panel: { color: string; opacity: number } | null
  /** Upright slats close together (a chestnut paling). */
  slats: { spacing: number; width: number; color: string } | null
}

const STEEL = '#8a8f8c'
const WIRE = '#6f7471'
const WOOD = '#8b6a45'
const CHESTNUT = '#9a7650'
const TAPE = '#f3efcf'
const RUST = '#8a5a3c'
const BRUSH = '#7a5f45'
const BRUSH_LIGHT = '#94785a'

export const FENCE_STYLES: Record<RunType, FenceStyle> = {
  wire_mesh: {
    postSpacing: 2.5, postWidth: 0.07, postColor: '#5d6b4f',
    strands: [{ at: 1, thickness: 0.025, color: WIRE }, { at: 0.5, thickness: 0.015, color: WIRE }],
    panel: { color: '#7f8a80', opacity: 0.32 }, slats: null,
  },
  electric: {
    postSpacing: 5, postWidth: 0.06, postColor: '#ece9de',
    // Tapes a little wider than real ones, so they still read from afar.
    strands: [{ at: 0.35, thickness: 0.05, color: TAPE }, { at: 0.65, thickness: 0.05, color: TAPE }, { at: 0.95, thickness: 0.05, color: TAPE }],
    panel: null, slats: null,
  },
  wood: {
    postSpacing: 2, postWidth: 0.12, postColor: WOOD,
    strands: [{ at: 0.3, thickness: 0.1, color: WOOD }, { at: 0.62, thickness: 0.1, color: WOOD }, { at: 0.92, thickness: 0.1, color: WOOD }],
    panel: null, slats: null,
  },
  chestnut_paling: {
    postSpacing: 2, postWidth: 0.08, postColor: CHESTNUT,
    strands: [{ at: 0.2, thickness: 0.015, color: WIRE }, { at: 0.8, thickness: 0.015, color: WIRE }],
    panel: null, slats: { spacing: 0.1, width: 0.04, color: CHESTNUT },
  },
  wire: {
    postSpacing: 3, postWidth: 0.08, postColor: WOOD,
    strands: [0.25, 0.5, 0.75, 1].map((at) => ({ at, thickness: 0.02, color: STEEL })),
    panel: null, slats: null,
  },
  // A dead hedge: two rows of stakes, prunings laid between them (one run a row, one of brushwood in the middle).
  dead_hedge: {
    postSpacing: 1, postWidth: 0.07, postColor: WOOD,
    strands: [0.12, 0.3, 0.46, 0.63, 0.8, 0.94].map((at, i) => ({ at, thickness: 0.07, color: i % 2 ? BRUSH_LIGHT : BRUSH })),
    panel: { color: BRUSH, opacity: 0.55 }, slats: null,
  },
  // A climber's supports: a rusty concrete mesh, a wooden trellis, wires
  // between posts, a pergola's heavy posts and beam, a post, an arch.
  support_concrete_mesh: {
    postSpacing: 2.4, postWidth: 0.06, postColor: RUST,
    strands: [0.15, 0.35, 0.55, 0.75, 0.95].map((at) => ({ at, thickness: 0.02, color: RUST })),
    panel: { color: RUST, opacity: 0.18 }, slats: null,
  },
  support_trellis: {
    postSpacing: 1.8, postWidth: 0.07, postColor: WOOD,
    strands: [0.2, 0.4, 0.6, 0.8, 1].map((at) => ({ at, thickness: 0.03, color: WOOD })),
    panel: null, slats: { spacing: 0.3, width: 0.03, color: WOOD },
  },
  support_wires: {
    postSpacing: 4, postWidth: 0.08, postColor: WOOD,
    strands: [0.3, 0.55, 0.8, 1].map((at) => ({ at, thickness: 0.015, color: STEEL })),
    panel: null, slats: null,
  },
  support_pergola: {
    postSpacing: 3, postWidth: 0.14, postColor: WOOD,
    strands: [{ at: 0.97, thickness: 0.16, color: WOOD }],
    panel: null, slats: null,
  },
  support_post: {
    postSpacing: 3, postWidth: 0.1, postColor: WOOD,
    strands: [], panel: null, slats: null,
  },
  support_arch: {
    postSpacing: 1.5, postWidth: 0.05, postColor: RUST,
    strands: [{ at: 1, thickness: 0.05, color: RUST }, { at: 0.5, thickness: 0.02, color: RUST }],
    panel: null, slats: null,
  },
}

/** A support's type, as its card names it, else a concrete mesh. */
export function supportType(value: unknown): SupportType {
  return SUPPORT_TYPES.includes(value as SupportType) ? (value as SupportType) : 'concrete_mesh'
}

/** The fence's type, as the card names it, else a wire mesh. */
export function fenceType(value: unknown): FenceType {
  return FENCE_TYPES.includes(value as FenceType) ? (value as FenceType) : 'wire_mesh'
}

const DEFAULT_HEIGHT: Record<FenceType, number> = { wire_mesh: 1.2, electric: 1, wood: 1.1, chestnut_paling: 1.2, wire: 1.2 }

type Feature = { geometry?: Geometry | null; properties?: Record<string, unknown> | null }

/**
 * The fences among the map's elements: each « Clôture » line, each
 * paddock whose card names its fence (around its outline), and each
 * climber's support (« Support de grimpante »), and the stakes and
 * brushwood of a dead hedge (« Haie sèche »). An element
 * rejected, still an AI's draft or taken away stands no fence.
 */
export function fenceRuns(meta: GridMeta, features: readonly Feature[]): FenceRun[] {
  const runs: FenceRun[] = []
  for (const feature of features) {
    const props = feature.properties ?? {}
    if ((props.status && props.status !== 'active') || typeof props.removed_on === 'string') continue
    const kind = String(props.kind ?? '')
    const geometry = feature.geometry
    if (!geometry) continue
    let lines: Position[][] = []
    if (kind === 'climber_support') {
      // A line, an outline (a pergola) or a single post.
      const support = supportType(props.support_type)
      const typed = Number(props.height_m)
      const height = Number.isFinite(typed) && typed > 0 ? Math.min(6, typed) : 2
      const parts = geometry.type === 'LineString' ? [geometry.coordinates]
        : geometry.type === 'Polygon' ? [geometry.coordinates[0]]
        : geometry.type === 'Point' ? [[geometry.coordinates]] : []
      parts.forEach((line, k) => {
        const points = (line ?? []).filter((p) => Array.isArray(p) && p.length >= 2).map((p) => toGrid(meta, p))
        if (points.length) runs.push({ id: `${props.id ?? runs.length}-${k}`, type: `support_${support}`, height, points })
      })
      continue
    }
    if (kind === 'dead_hedge') {
      const line = geometry.type === 'LineString' ? geometry.coordinates : []
      const points = line.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => toGrid(meta, p))
      if (points.length < 2) continue
      const size = (key: string, max: number, usual: number) => {
        const typed = Number(props[key])
        return Number.isFinite(typed) && typed > 0 ? Math.min(max, typed) : usual
      }
      const height = size('height_m', 2.5, 1.2)
      const half = size('width_m', 3, 0.8) / 2
      const id = props.id ?? runs.length
      runs.push({ id: `${id}-0`, type: 'dead_hedge', height, points: beside(points, -half) })
      runs.push({ id: `${id}-1`, type: 'dead_hedge', height: height * 0.92, points })
      runs.push({ id: `${id}-2`, type: 'dead_hedge', height, points: beside(points, half) })
      continue
    }
    if (kind === 'fence') {
      lines = geometry.type === 'LineString' ? [geometry.coordinates]
        : geometry.type === 'MultiLineString' ? geometry.coordinates
        : geometry.type === 'Polygon' ? [geometry.coordinates[0]] : []
    } else if (kind === 'paddock' && typeof props.fence_type === 'string' && props.fence_type) {
      lines = geometry.type === 'Polygon' ? [geometry.coordinates[0]]
        : geometry.type === 'MultiPolygon' ? geometry.coordinates.map((p) => p[0]) : []
    } else continue
    const type = fenceType(props.fence_type)
    const typed = Number(props.height_m)
    const height = Number.isFinite(typed) && typed > 0 ? Math.min(4, typed) : DEFAULT_HEIGHT[type]
    lines.forEach((line, k) => {
      const points = (line ?? []).filter((p) => Array.isArray(p) && p.length >= 2).map((p) => toGrid(meta, p))
      if (points.length < 2) return
      runs.push({ id: `${props.id ?? runs.length}-${k}`, type, height, points })
    })
  }
  return runs
}

/** The line moved `offset` metres to its right, its corners mitred (never past twice the offset). */
export function beside(points: readonly XY[], offset: number): XY[] {
  const normals = points.slice(1).map((b, i) => {
    const a = points[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  })
  return points.map((p, i) => {
    const before = normals[Math.max(0, i - 1)]
    const after = normals[Math.min(normals.length - 1, i)]
    const [x, y] = [before.x + after.x, before.y + after.y]
    const reach = Math.max(1, (x * x + y * y) / 2)
    return { x: p.x + (x / reach) * offset, y: p.y + (y / reach) * offset }
  })
}

/** Length of a line, in metres. */
function lengthOf(points: readonly XY[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  return total
}

/**
 * Spots every `spacing` metres along a line, its corners kept (a post
 * stands at each), at most `limit` of them; the first and last always.
 */
export function spotsAlong(points: readonly XY[], spacing: number, { corners = true, limit = 20000 } = {}): XY[] {
  if (points.length < 2 || !(spacing > 0)) return points.slice(0, limit)
  const total = lengthOf(points)
  const step = Math.max(spacing, total / limit)
  const out: XY[] = [{ ...points[0] }]
  let carried = 0
  for (let i = 1; i < points.length && out.length < limit; i++) {
    const a = points[i - 1]
    const b = points[i]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length === 0) continue
    // Evenly spaced on this segment, so no post stands a hand's width from a corner.
    const count = corners ? Math.max(1, Math.round(length / step)) : 0
    if (corners) {
      for (let k = 1; k <= count && out.length < limit; k++) out.push({ x: a.x + ((b.x - a.x) * k) / count, y: a.y + ((b.y - a.y) * k) / count })
      continue
    }
    let d = step - carried
    while (d <= length && out.length < limit) {
      out.push({ x: a.x + ((b.x - a.x) * d) / length, y: a.y + ((b.y - a.y) * d) / length })
      d += step
    }
    carried = length - (d - step)
  }
  return out
}
