// Pontoons in the 3D view: a « Ponton » line that leaves the bank and runs
// over a pond (with a wider platform at its end if its card says so), or an
// outline (a deck at the water's edge), as boards, joists, posts and a
// railing. Pure functions, no three.js: pontoonModels.ts builds the meshes.

import type { Geometry } from 'geojson'
import { distinct, platformAxis, stripSides, walkwaySize, type WalkwaySize } from '../map/drawing/pontoonShape.ts'
import { insideRing } from './design.ts'
import { spotsAlong } from './fences.ts'
import { toGrid, type GridMeta } from './grid.ts'

type XY = { x: number; y: number }

export type PontoonWood = 'larch' | 'oak' | 'grey'
export const PONTOON_WOODS: readonly PontoonWood[] = ['larch', 'oak', 'grey']
export type PontoonRailing = 'none' | 'one_side' | 'both_sides'
export const PONTOON_RAILINGS: readonly PontoonRailing[] = ['none', 'one_side', 'both_sides']

/** A straight piece of wood lying flat: its middle, its direction (radians, x towards y) and its size (metres). */
export type Beam = XY & { angle: number; length: number; width: number }

/** One pontoon on the grid (metres). */
export type Pontoon = {
  id: string
  featureId: number | null
  wood: PontoonWood
  /** The deck's top above the water, or above the ground where there is no pond (m). */
  rise: number
  /** The pond it stands in, as drawn, or null (a boardwalk over wet ground). */
  pond: XY[] | null
  boards: Beam[]
  joists: Beam[]
  posts: XY[]
  /** Handrails, each a line at 1 m above the deck, and the posts that carry them. */
  rails: XY[][]
  railPosts: XY[]
  /** What the deck covers. */
  outlines: XY[][]
}

export const BOARD = { width: 0.14, gap: 0.012, thickness: 0.035 } as const
export const POST_WIDTH = 0.14
export const RAIL_HEIGHT = 1
const POST_SPACING = 2
const JOIST_WIDTH = 0.08
const MAX_BOARDS = 6000
const USUAL_RISE = 0.35

type Feature = { geometry?: Geometry | null; properties?: Record<string, unknown> | null }

const POND_KINDS = new Set(['pond', 'basin', 'wetland'])

function size(value: unknown, usual: number, min: number, max: number): number {
  const typed = Number(value)
  return value != null && Number.isFinite(typed) && typed > 0 ? Math.min(max, Math.max(min, typed)) : usual
}

function standing(props: Record<string, unknown>): boolean {
  return (!props.status || props.status === 'active') && typeof props.removed_on !== 'string'
}

/**
 * The pieces lying side by side inside an outline, every `step` metres along
 * `along` (radians) and running across it, cut at the outline.
 */
export function layBoards(ring: readonly XY[], along: number, step: number, width: number, inset = 0): Beam[] {
  const [cos, sin] = [Math.cos(along), Math.sin(along)]
  // u runs along, v across.
  const local = ring.map((p) => ({ u: p.x * cos + p.y * sin, v: -p.x * sin + p.y * cos }))
  const from = Math.min(...local.map((p) => p.u))
  const to = Math.max(...local.map((p) => p.u))
  const count = Math.min(MAX_BOARDS, Math.max(1, Math.floor((to - from - width) / step + 1e-6) + 1))
  const first = from + (to - from - (count - 1) * step) / 2
  const boards: Beam[] = []
  for (let k = 0; k < count; k++) {
    const u = first + k * step
    const crossings: number[] = []
    for (let i = 0; i < local.length; i++) {
      const a = local[i]
      const b = local[(i + 1) % local.length]
      if (a.u <= u !== b.u <= u) crossings.push(a.v + ((u - a.u) / (b.u - a.u)) * (b.v - a.v))
    }
    crossings.sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const [v0, v1] = [crossings[i] + inset, crossings[i + 1] - inset]
      if (v1 - v0 < 0.05) continue
      const v = (v0 + v1) / 2
      boards.push({ x: u * cos - v * sin, y: u * sin + v * cos, angle: along + Math.PI / 2, length: v1 - v0, width })
    }
  }
  return boards
}

/** The direction of an outline's longest side. */
function longestSide(ring: readonly XY[]): { angle: number; a: XY; b: XY } {
  let best = { angle: 0, a: ring[0], b: ring[0] }
  let length = 0
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const l = Math.hypot(b.x - a.x, b.y - a.y)
    if (l > length) [length, best] = [l, { angle: Math.atan2(b.y - a.y, b.x - a.x), a, b }]
  })
  return best
}

/** The pontoons among the map's elements; one rejected, still an AI's draft or taken away stands none. */
export function pontoons(meta: GridMeta, features: readonly Feature[]): Pontoon[] {
  const ponds: XY[][] = []
  for (const { geometry, properties } of features) {
    const props = properties ?? {}
    if (standing(props) && POND_KINDS.has(String(props.kind)) && geometry?.type === 'Polygon') ponds.push(open(geometry.coordinates[0].map((p) => toGrid(meta, p))))
  }
  const out: Pontoon[] = []
  for (const { geometry, properties } of features) {
    const props = properties ?? {}
    if (props.kind !== 'pontoon' || !standing(props)) continue
    const wood = PONTOON_WOODS.includes(props.wood as PontoonWood) ? (props.wood as PontoonWood) : 'larch'
    const railing = PONTOON_RAILINGS.includes(props.railing as PontoonRailing) ? (props.railing as PontoonRailing) : 'none'
    const pontoon: Pontoon = {
      id: String(props.id ?? out.length), featureId: typeof props.id === 'number' ? props.id : null, wood,
      rise: size(props.deck_height_m, USUAL_RISE, 0.1, 2), pond: null,
      boards: [], joists: [], posts: [], rails: [], railPosts: [], outlines: [],
    }
    if (geometry?.type === 'LineString') {
      const line = distinct(geometry.coordinates.map((p) => toGrid(meta, p)))
      if (line.length < 2) continue
      alongLine(pontoon, line, walkwaySize(props), railing)
    } else if (geometry?.type === 'Polygon') {
      const ring = open(geometry.coordinates[0].map((p) => toGrid(meta, p)))
      if (ring.length < 3) continue
      const pond = pondUnder(ponds, ring)
      const { angle } = longestSide(ring)
      deck(pontoon, ring, angle)
      pontoon.posts = spotsAlong([...ring, ring[0]], POST_SPACING).slice(0, -1)
      // Only the edges over the water take a railing: people step on from the bank.
      if (railing !== 'none') {
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length]
          if (!pond || insideRing((a.x + b.x) / 2, (a.y + b.y) / 2, pond)) rail(pontoon, [a, b])
        })
      }
    } else continue
    pontoon.pond = pondUnder(ponds, pontoon.boards)
    out.push(pontoon)
  }
  return out
}

/** Whether a point of the grid is on a pontoon. */
export function onPontoon(pontoon: Pontoon, x: number, y: number): boolean {
  return pontoon.outlines.some((ring) => insideRing(x, y, ring))
}

function open(ring: XY[]): XY[] {
  const [a, b] = [ring[0], ring[ring.length - 1]]
  return ring.length > 1 && Math.hypot(a.x - b.x, a.y - b.y) < 0.01 ? ring.slice(0, -1) : ring
}

function pondUnder(ponds: readonly XY[][], spots: readonly XY[]): XY[] | null {
  return ponds.find((ring) => spots.some((p) => insideRing(p.x, p.y, ring))) ?? null
}

/** Boards across `along`, and the joists that carry them. */
function deck(pontoon: Pontoon, ring: XY[], along: number) {
  pontoon.outlines.push(ring)
  pontoon.boards.push(...layBoards(ring, along, BOARD.width + BOARD.gap, BOARD.width))
  // One joist along each side, the others at most 90 cm apart between them.
  const across = ring.map((p) => p.y * Math.cos(along) - p.x * Math.sin(along))
  const between = Math.max(...across) - Math.min(...across) - JOIST_WIDTH
  pontoon.joists.push(...layBoards(ring, along + Math.PI / 2, Math.max(0.1, between / Math.ceil(between / 0.9)), JOIST_WIDTH, 0.03))
}

function rail(pontoon: Pontoon, line: XY[]) {
  pontoon.rails.push(line)
  pontoon.railPosts.push(...spotsAlong(line, 1.5))
}

function alongLine(pontoon: Pontoon, line: XY[], { width, platformWidth, platformLength }: WalkwaySize, railing: PontoonRailing) {
  const [left, right] = stripSides(line, width)
  for (let i = 0; i + 1 < line.length; i++) {
    deck(pontoon, [left[i], left[i + 1], right[i + 1], right[i]], Math.atan2(line[i + 1].y - line[i].y, line[i + 1].x - line[i].x))
  }
  // The posts stand just outside the boards, in pairs.
  const pairs = stripSides(line, width + POST_WIDTH)
  for (const side of pairs) pontoon.posts.push(...spotsAlong(side, POST_SPACING))
  const railed = railing === 'both_sides' ? pairs : railing === 'one_side' ? [pairs[0]] : []
  for (const side of railed) rail(pontoon, side)
  if (!platformWidth) return
  const [from, to] = platformAxis(line, platformLength)
  const [a, b] = stripSides([from, to], platformWidth)
  deck(pontoon, [a[0], a[1], b[1], b[0]], Math.atan2(to.y - from.y, to.x - from.x))
  const [c, d] = stripSides([from, to], platformWidth + POST_WIDTH)
  pontoon.posts.push(...spotsAlong([c[0], c[1], d[1], d[0], c[0]], POST_SPACING).slice(0, -1))
  // The far side stays open: that is where one sits, feet above the water.
  if (railed.length) rail(pontoon, c)
  if (railed.length > 1) rail(pontoon, d)
}
