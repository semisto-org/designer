// Plants grown branch by branch, for the plants near the eye in the 3D view
// (livingPlants.ts). A skeleton fills the very crown the garden computes
// (growth.ts plantShape), then carries cards painted with sprays of leaves
// (livingAtlas.ts), flowers and fruits. Nothing is downloaded: a plant is a
// few milliseconds of arithmetic. Pure functions, no three.js: tested in
// test/frontend/relief.
//
// A model is one mesh in real metres, its foot at the origin. Each vertex
// says what it belongs to (a leaf, a flower, a fruit, a bare twig, wood) and
// in which order its spray falls: the season is then a few numbers in the
// shader, not another model.

import { cellBox, type AtlasCell } from './livingAtlas.ts'
import type { FlowerKind, FruitKind, LeafKind } from './leafKinds.ts'

/** What a vertex belongs to; the season decides which of them show. */
export const PART = { leaf: 0, flower: 1, fruit: 2, twig: 3, wood: 4, stalk: 5 } as const
export type Part = (typeof PART)[keyof typeof PART]

/**
 * How a plant is built: a crown on limbs, hanging twigs, tiers round a
 * leader (a fir), rods on a pollard's head, rods from the ground (a bush, a
 * coppice), big leaves out of one heart (rhubarb), a tuft of blades, upright
 * leafy stems, a carpet, a climber.
 */
export type Builder = 'crown' | 'weep' | 'tiers' | 'pollard' | 'rods' | 'rosette' | 'tuft' | 'stems' | 'carpet' | 'climber'

export type ModelSpec = {
  builder: Builder
  leaf: LeafKind
  flower: FlowerKind | null
  fruit: FruitKind | null
  /** Keeps its leaves: no bare twigs to draw. */
  evergreen: boolean
  /** Flat underneath and broad (a walnut, a chestnut). */
  spreading: boolean
  /** Leaves in the crown, against the usual: an airy birch 0.75, a beech 1.25. */
  density: number
  /** Top of the plant and radius of its crown (m). */
  height: number
  radius: number
  /** Where the crown starts (m), and the trunk's radius at its foot (m). */
  trunk: number
  foot: number
  seed: number
  /** Share of the sprays drawn: 1 up close, less (and larger) from afar. */
  detail: number
}

export type LivingModel = {
  position: Float32Array
  /** Four bytes per vertex, the last one unused: GPUs read by fours. */
  normal: Int8Array
  uv: Uint16Array
  /** Where the spray holds to its twig: it opens from there. */
  anchor: Float32Array
  /** Per vertex: its part, its order in the fall (0–255), its light (200 = 1), 1 for a solid (not a painted card). */
  info: Uint8Array
  index: Uint16Array | Uint32Array
  triangles: number
}

type V = [number, number, number]
type Random = () => number

const TAU = Math.PI * 2
const GOLDEN = 2.399963
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
/** A point of the quadratic curve a, b, c. */
const curve = (a: V, b: V, c: V, t: number): V => {
  const s = 1 - t
  return [0, 1, 2].map((k) => s * s * a[k] + 2 * s * t * b[k] + t * t * c[k]) as V
}
const slope = (a: V, b: V, c: V, t: number): V => unit([0, 1, 2].map((k) => 2 * (1 - t) * (b[k] - a[k]) + 2 * t * (c[k] - b[k])) as V)

function random(seed: number): Random {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Size of a leaf spray, how far it droops and how many a crown holds, by leaf. */
const SPRAYS: Record<LeafKind, { size: number; droop: number; density: number }> = {
  oval: { size: 0.95, droop: 0.15, density: 1.2 },
  round: { size: 1, droop: 0.2, density: 1.15 },
  lance: { size: 1.15, droop: 0.3, density: 1.05 },
  willow: { size: 0.95, droop: 0.15, density: 1.15 },
  pinnate: { size: 1.2, droop: 0.25, density: 1.2 },
  palm: { size: 1, droop: 0.2, density: 1.2 },
  lobed: { size: 0.95, droop: 0.1, density: 1.2 },
  tiny: { size: 0.9, droop: 0.05, density: 1.2 },
  trefoil: { size: 0.95, droop: 0.15, density: 1.1 },
  needle: { size: 1, droop: 0.2, density: 1.15 },
  scale: { size: 0.95, droop: -0.5, density: 1.3 },
  blade: { size: 1, droop: 0, density: 1 },
  big: { size: 1.1, droop: 0.4, density: 0.9 },
  fern: { size: 1.05, droop: 0.2, density: 1 },
  herb: { size: 1, droop: 0, density: 1 },
}

/** The mesh being written. */
class Mesh {
  p: number[] = []
  n: number[] = []
  t: number[] = []
  a: number[] = []
  i: number[] = []
  tri: number[] = []
  private centre: number
  private half: number
  private radius: number

  /** The crown's middle, half height and radius: light and normals read them. */
  constructor(centre: number, half: number, radius: number) {
    this.centre = centre
    this.half = Math.max(half, 0.01)
    this.radius = Math.max(radius, 0.01)
  }

  get count() { return this.p.length / 3 }

  vertex(p: V, n: V, u: number, v: number, anchor: V, part: Part, order: number, light: number, solid = 0) {
    this.p.push(p[0], p[1], p[2])
    this.n.push(n[0], n[1], n[2], 0)
    this.t.push(u, v)
    this.a.push(anchor[0], anchor[1], anchor[2])
    this.i.push(part, Math.round(clamp(order) * 255), Math.round(clamp(light, 0, 1.27) * 200), solid)
  }

  /** Darker inside and below: the light a crown keeps for itself. */
  light(p: V): number {
    const x = p[0] / this.radius
    const y = (p[1] - this.centre) / this.half
    const z = p[2] / this.radius
    const d = clamp(Math.hypot(x, y, z))
    return lerp(0.6, 1, d * d) * lerp(0.82, 1.08, clamp(y * 0.5 + 0.5))
  }

  /** Normals look out of the crown, so that the whole reads as a volume, not as paper. */
  outward(p: V, face: V): V {
    const out = unit([p[0] / this.radius, (p[1] - this.centre) / this.half + 0.35, p[2] / this.radius])
    return unit(add(out, face, 0.35))
  }

  /** A tapering tube along `points`. */
  tube(points: V[], radii: number[], sides: number, part: Part = PART.wood, order = 0, light = 1) {
    const start = this.count
    const box = cellBox('bark')
    let side: V | null = null
    points.forEach((p, k) => {
      const dir = unit(sub(points[Math.min(k + 1, points.length - 1)], points[Math.max(k - 1, 0)]))
      if (!side) side = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
      side = unit(add(side, dir, -dot(side, dir)))
      const other = cross(dir, side)
      const shade = light * lerp(0.8, 1, clamp(p[1] / 1.2))
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU
        const n = add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], other, Math.sin(a))
        // The bark is mirrored from one length to the next.
        this.vertex(add(p, n, radii[k]), n, box.u + (s / sides) * box.du, box.v + (k % 2) * box.dv, points[0], part, order, shade)
      }
    })
    const w = sides + 1
    for (let k = 0; k < points.length - 1; k++) for (let s = 0; s < sides; s++) {
      const a = start + k * w + s
      this.tri.push(a, a + 1, a + w, a + w, a + 1, a + w + 1)
    }
  }

  /** A ball, `lumpy` for a pollard's head. */
  ball(at: V, radius: number, part: Part, order: number, rings: number, sides: number, { squash = 0.92, lumpy = 0, light = 1 } = {}) {
    const start = this.count
    const cell: AtlasCell = lumpy ? 'bark' : 'plain'
    const box = cellBox(cell)
    for (let y = 0; y <= rings; y++) for (let s = 0; s <= sides; s++) {
      const b = (y / rings) * Math.PI
      const a = (s / sides) * TAU
      const n: V = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]
      const r = radius * (1 + lumpy * (Math.sin(n[0] * 5.1 + at[0] * 9) * Math.cos(n[2] * 4.3 + at[2] * 7) + 0.5 * Math.sin(n[1] * 8)))
      this.vertex([at[0] + n[0] * r, at[1] + n[1] * r * squash, at[2] + n[2] * r], n, box.u + (s / sides) * box.du, box.v + (y / rings) * box.dv, at, part, order, light * (0.86 + 0.2 * n[1]), 1)
    }
    const w = sides + 1
    for (let y = 0; y < rings; y++) for (let s = 0; s < sides; s++) {
      const a = start + y * w + s
      if (y > 0) this.tri.push(a, a + 1, a + w)
      if (y < rings - 1) this.tri.push(a + w, a + 1, a + w + 1)
    }
  }

  /**
   * A spray painted in `cell`, from `at` along `dir`, `size` metres long:
   * folded along its twig up close (`folded`), flat from afar.
   */
  card(at: V, dir: V, size: number, cell: AtlasCell, part: Part, order: number, roll: number, { folded = false, bend = 0.14, aspect = 1, light = 1 } = {}) {
    const d = unit(dir)
    let w = cross(d, [0, 1, 0])
    if (dot(w, w) < 1e-3) w = [1, 0, 0]
    w = unit(w)
    const over = cross(w, d)
    // `w` is square to `d`: turning it round `d` stays in the plane (w, over).
    w = add([w[0] * Math.cos(roll), w[1] * Math.cos(roll), w[2] * Math.cos(roll)], over, -Math.sin(roll))
    const face = cross(w, d)
    const start = this.count
    const box = cellBox(cell)
    const columns = folded ? 2 : 1
    for (let y = 0; y <= 1; y++) for (let x = 0; x <= columns; x++) {
      const u = x / columns - 0.5
      const lift = (folded ? Math.abs(u) * 2 * bend : 0) - y * bend * 0.6
      const p = add(add(add(at, d, y * size), w, u * size * aspect), face, lift * size)
      const own = part === PART.leaf ? this.light(p) : part === PART.flower ? lerp(0.85, 1, this.light(p)) : 1
      this.vertex(p, this.outward(p, face), box.u + (u + 0.5) * box.du, box.v + (1 - y) * box.dv, at, part, order, own * light)
    }
    const row = columns + 1
    for (let x = 0; x < columns; x++) {
      const a = start + x
      this.tri.push(a, a + 1, a + row, a + row, a + 1, a + row + 1)
    }
  }

  build(): LivingModel {
    const count = this.count
    return {
      position: Float32Array.from(this.p),
      normal: Int8Array.from(this.n, (v) => Math.round(clamp(v, -1, 1) * 127)),
      uv: Uint16Array.from(this.t, (v) => Math.round(clamp(v) * 65535)),
      anchor: Float32Array.from(this.a),
      info: Uint8Array.from(this.i),
      index: count > 65535 ? Uint32Array.from(this.tri) : Uint16Array.from(this.tri),
      triangles: this.tri.length / 3,
    }
  }
}

/** Where a spray grows: its twig, its way, and how near the outside it is (0–1). */
type Tip = { p: V; d: V; t: number }

type Node = { p: V; parent: number; kids: number }

/**
 * Space colonisation (Runions 2007): points scattered in the crown pull the
 * branches towards them, so that any silhouette gets limbs that fill it.
 */
function colonise(spec: ModelSpec, centre: number, half: number, radius: number, r: Random, count: number, wander: number): Node[] {
  const { trunk, spreading } = spec
  const narrow = half > radius * 1.8
  const pulls: V[] = []
  while (pulls.length < count) {
    const p: V = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]
    const l = Math.hypot(p[0], p[1], p[2])
    if (l > 1 || l < 0.35) continue
    // A spreading crown is flat underneath and carries its mass wide.
    if (spreading && p[1] < -0.55) continue
    pulls.push([p[0] * radius, centre + p[1] * half, p[2] * radius])
  }
  const step = Math.max(0.02, Math.min(radius, half) * (narrow ? 0.2 : 0.13))
  const nodes: Node[] = []
  const grow = (p: V, parent: number) => {
    nodes.push({ p, parent, kids: 0 })
    if (parent >= 0) nodes[parent].kids++
  }
  grow([0, -0.1, 0], -1)
  const lean = [(r() - 0.5) * 0.06, (r() - 0.5) * 0.06]
  const top = Math.max(trunk, centre - half) + half * (spreading ? 0.25 : narrow ? 1.4 : 0.45)
  const rise = Math.max(step, Math.min(0.3, top / 6))
  for (let y = Math.min(0.35, top / 5); y < top; y += rise) {
    grow([lean[0] * y + Math.sin(y * 1.7) * radius * 0.012, y, lean[1] * y + Math.cos(y * 1.3) * radius * 0.012], nodes.length - 1)
  }
  const found = nodes.findIndex((n) => n.p[1] >= trunk * 0.92)
  const first = Math.max(1, found < 0 ? nodes.length - 1 : found)
  const reach = (Math.max(radius, half) * 1.1) ** 2
  const kill = (step * 1.5) ** 2
  // Each point remembers its nearest node: only new nodes are compared.
  const nearest = new Int32Array(count).fill(-1)
  const distance = new Float64Array(count).fill(Infinity)
  let live = pulls.map((_, i) => i)
  let seen = first
  for (let turn = 0; turn < 90 && live.length; turn++) {
    live = live.filter((i) => {
      const q = pulls[i]
      for (let k = seen; k < nodes.length; k++) {
        const p = nodes[k].p
        const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2
        if (d < distance[i]) { distance[i] = d; nearest[i] = k }
      }
      return distance[i] >= kill
    })
    seen = nodes.length
    const sums = new Map<number, V>()
    for (const i of live) {
      if (distance[i] > reach) continue
      const k = nearest[i]
      sums.set(k, add(sums.get(k) ?? [0, 0, 0], unit(sub(pulls[i], nodes[k].p))))
    }
    for (const [k, sum] of sums) {
      const from = nodes[k]
      if (from.kids > 3) continue
      const before: V = from.parent >= 0 ? unit(sub(from.p, nodes[from.parent].p)) : [0, 1, 0]
      const dir = unit(add(add(unit(sum), before, 0.45), [(r() - 0.5) * wander, (r() - 0.35) * wander, (r() - 0.5) * wander]))
      grow(add(from.p, dir, step), k)
    }
    if (nodes.length === seen) break
  }
  return nodes
}

/** Pipe model: a branch has the section of what it feeds. Chains of nodes become tubes. Returns each node's radius. */
function branches(nodes: Node[], mesh: Mesh, foot: number, thinnest: number, detail: number): number[] {
  const E = 2.1
  const area = new Float64Array(nodes.length)
  for (let k = nodes.length - 1; k > 0; k--) {
    if (!nodes[k].kids) area[k] = 1
    area[nodes[k].parent] += area[k]
  }
  const twig = foot * 0.045
  const scale = foot / Math.pow(area[0] || 1, 1 / E)
  const radii = Array.from(area, (a) => Math.max(twig, scale * Math.pow(a, 1 / E)))
  const kids: number[][] = nodes.map(() => [])
  nodes.forEach((n, k) => { if (n.parent >= 0) kids[n.parent].push(k) })
  const stack: [number, number][] = [[0, -1]]
  while (stack.length) {
    const [root, from] = stack.pop()!
    const chain = from >= 0 ? [from, root] : [root]
    for (let k = root; kids[k].length;) {
      const sorted = kids[k].slice().sort((a, b) => area[b] - area[a])
      for (const other of sorted.slice(1)) stack.push([other, k])
      k = sorted[0]
      chain.push(k)
    }
    const thick = radii[root]
    if (thick < thinnest) continue
    const near = detail > 0.6
    const sides = thick > foot * 0.5 ? (near ? 8 : 5) : thick > foot * 0.2 ? (near ? 5 : 3) : 3
    const skip = sides > 5 ? 1 : near ? 2 : 4
    const kept = chain.filter((_, i) => i === 0 || i === chain.length - 1 || i % skip === 0)
    const sizes = kept.map((i, j) => (j === 0 && from >= 0 ? thick : radii[i]))
    sizes[sizes.length - 1] = Math.min(sizes[sizes.length - 1], twig * 0.6)
    // The foot flares into the ground.
    if (from < 0) sizes[0] *= 1.45
    mesh.tube(kept.map((i) => nodes[i].p), sizes, sides)
  }
  return radii
}

type Rod = [V, V, V]
const rodLength = ([a, b, c]: Rod) => (Math.hypot(...sub(b, a)) + Math.hypot(...sub(c, b)) + Math.hypot(...sub(c, a))) / 2

/** Rods from a head or a stool: straight shoots that arch a little and fill the crown from its base. */
function rods(spec: ModelSpec, centre: number, half: number, radius: number, r: Random, count: number, from: number, wide: number, arch: number): Rod[] {
  return Array.from({ length: count }, (_, i) => {
    const a = i * GOLDEN + r() * 0.5
    const out = Math.sqrt((i + 0.5) / count)
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    const start: V = [cos * wide * out, from, sin * wide * out]
    const across = radius * Math.sin(out * 1.75) * 0.97
    const end: V = [cos * across, Math.max(from + 0.02 * spec.height, centre + half * Math.cos(out * 1.75) * (0.86 + r() * 0.12)), sin * across]
    const pull = arch * radius * out
    const middle = add([(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2], [-cos * pull, arch * half * (0.4 + out * 1.6), -sin * pull])
    return [start, middle, end]
  })
}

/** A model of `spec`: see Builder for what each one looks like. */
export function growModel(spec: ModelSpec): LivingModel {
  const r = random(spec.seed * 7919 + 13)
  switch (spec.builder) {
    case 'rosette': return rosette(spec, r)
    case 'tuft':
    case 'stems': return clump(spec, r)
    case 'carpet': return carpet(spec, r)
    default: return woody(spec, r)
  }
}

function woody(spec: ModelSpec, r: Random): LivingModel {
  const { builder, detail, foot, height } = spec
  const near = detail > 0.6
  const light = detail < 0.3
  const base = builder === 'climber' || builder === 'rods' ? 0 : spec.trunk
  const full = (height - base) / 2
  const centre = base + full
  const spray = SPRAYS[spec.leaf]
  const mesh = new Mesh(centre, full, spec.radius)
  const size = Math.min((0.5 * Math.pow(spec.radius, 0.85) * spray.size) / Math.sqrt(Math.max(0.2, detail)), spec.radius * 0.8, full * 0.9)
  // The limbs stop short of the crown's edge: their sprays reach it.
  const radius = Math.max(spec.radius * 0.5, spec.radius - size * 0.45)
  const half = Math.max(full * 0.55, full - size * 0.35)
  const density = spray.density * spec.density
  const tips: Tip[] = []

  const leafyRods = (list: Rod[], thickness: number, spread: number, perSpray: number, from: number) => {
    for (const rod of list) {
      const length = rodLength(rod)
      const steps = near ? 4 : 2
      const taper = Array.from({ length: steps + 1 }, (_, k) => thickness * (1 - 0.82 * (k / steps)))
      mesh.tube(Array.from({ length: steps + 1 }, (_, k) => curve(...rod, k / steps)), taper, 3)
      const n = Math.max(2, Math.round((length / size) * perSpray * density))
      for (let i = 0; i < n; i++) {
        const t = from + ((i + r() * 0.5) / n) * (1 - from)
        const a = i * GOLDEN + r()
        tips.push({ p: curve(...rod, t), d: add(slope(...rod, t), [Math.cos(a) * spread, -spray.droop * 0.3, Math.sin(a) * spread]), t })
      }
      tips.push({ p: curve(...rod, 0.88), d: slope(...rod, 1), t: 1 })
    }
  }

  switch (builder) {
    case 'pollard': {
      // A stout bole, swollen where it is cut back, and its rods.
      const points: V[] = []
      const radii: number[] = []
      for (let k = 0; k <= 6; k++) {
        const t = k / 6
        points.push([Math.sin(t * 3) * foot * 0.15, -0.1 + t * (base + 0.05), Math.cos(t * 2.3) * foot * 0.12])
        radii.push(foot * (t < 0.2 ? lerp(1.35, 1, t / 0.2) : lerp(1, 1.12, t)))
      }
      mesh.tube(points, radii, near ? 10 : 6)
      const heads = near ? 6 : 3
      for (let k = 0; k < heads; k++) {
        const a = k * 2.4 + r()
        const out = foot * 0.72 * (k ? 1 : 0.2)
        mesh.ball([Math.cos(a) * out, base + (r() - 0.35) * foot * 0.7, Math.sin(a) * out], foot * (0.62 + r() * 0.26), PART.wood, 0, near ? 6 : 4, near ? 8 : 5, { squash: 0.8, lumpy: 0.14, light: 0.9 })
      }
      const list = rods(spec, centre, half, radius, r, Math.round(26 * lerp(0.4, 1, detail)), base + foot * 0.25, foot * 1.1, 0.12)
      leafyRods(list, clamp(half * 0.02, 0.008, 0.045), 0.75, 2.1 * Math.max(0.45, detail), 0.12)
      break
    }
    case 'rods': {
      const list = rods(spec, centre, half, radius, r, Math.round(19 * lerp(0.35, 1, detail)), -0.02, radius * 0.24, 0.16)
      leafyRods(list, Math.max(0.004, Math.min(height, radius * 2) * 0.008), 1.05, 2.5 * Math.max(0.45, detail), 0.16)
      break
    }
    case 'climber': {
      // Stems winding up what carries them, leaves all the way.
      const stems = near ? 3 : 1
      for (let s = 0; s < stems; s++) {
        const steps = near ? 12 : 6
        const at = (t: number): V => {
          const a = s * 2.1 + t * (4 + height * 1.2)
          const wide = radius * 0.35 * (1 - 0.3 * t)
          return [Math.cos(a) * wide, t * height * 0.97, Math.sin(a) * wide]
        }
        mesh.tube(Array.from({ length: steps + 1 }, (_, k) => at(k / steps)), Array.from({ length: steps + 1 }, (_, k) => radius * 0.06 * (1 - 0.7 * (k / steps))), near ? 5 : 3)
      }
      const n = Math.round(clamp((height / size) * 11 * density * detail, 8, 170))
      for (let i = 0; i < n; i++) {
        const a = i * GOLDEN + r() * 0.6
        const y = height * lerp(0.05, 0.97, (i + r()) / n)
        const side = r() < 0.5 ? 1 : -1
        // Pressed along the wall of leaves, not standing out of it.
        const d: V = [Math.cos(a) * 0.45 - Math.sin(a) * side * 0.8, 0.5 - spray.droop + r() * 0.4, Math.sin(a) * 0.45 + Math.cos(a) * side * 0.8]
        tips.push({ p: [Math.cos(a) * radius * 0.55, y, Math.sin(a) * radius * 0.55], d, t: 1 })
      }
      break
    }
    case 'tiers': {
      // A straight leader and tiers of boughs, long at the foot, that bow under their needles.
      const top = height * 0.985
      mesh.tube([[0, -0.1, 0], [0, top * 0.5, 0], [0, top, 0]], [foot * 1.3, foot * 0.62, foot * 0.05], near ? 7 : 4)
      const tiers = Math.round(clamp(6 + height * 1.1, 8, 24) * lerp(0.5, 1, detail))
      for (let k = 0; k < tiers; k++) {
        const t = (k + 0.15) / tiers
        const y = lerp(base, top, t)
        const reach = radius * Math.pow(1 - t, 0.85)
        const boughs = Math.max(3, Math.round((near ? 9 : 6) * lerp(1, 0.5, t)))
        const wide = Math.max(reach * 0.62, (top - y) * 0.1) * (near ? 1 : 1.35)
        for (let b = 0; b < boughs; b++) {
          const a = (b / boughs) * TAU + k * 1.1 + r() * 0.3
          const d: V = [Math.cos(a), lerp(-0.28, 0.35, t), Math.sin(a)]
          const start: V = [0, y + ((r() - 0.5) * (top - base) * 0.9) / tiers, 0]
          if (near && reach > 0.4) mesh.tube([start, add(start, d, reach * 0.8)], [foot * 0.16 * (1 - t * 0.6), foot * 0.03], 3)
          const n = near ? (reach > radius * 0.45 ? 3 : 2) : reach > radius * 0.6 ? 2 : 1
          for (let i = 0; i < n; i++) {
            const from = n === 1 ? 0.15 : (i / n) * 0.62 + 0.05
            tips.push({ p: add(start, d, reach * from), d: add(d, [0, -0.12 * i, 0]), t: i === n - 1 ? 1 : 0.4 })
            mesh.card(add(start, d, reach * from), add(d, [0, -0.12 * i, 0]), Math.min(wide, reach * (1 - from) * 1.12 + 0.02 * height), spec.leaf, PART.leaf, r(), ((b + k) % 2 ? 1 : -1) * (0.35 + r() * 0.6), { folded: near, bend: 0.2, aspect: 1.15 })
          }
        }
      }
      // The spire.
      for (let k = 0; k < 2; k++) mesh.card([0, top - height * 0.09, 0], [0, 1, 0], height * 0.1, spec.leaf, PART.leaf, 0, k * 1.57, { aspect: 0.7 })
      break
    }
    default: {
      const weeping = builder === 'weep'
      // A weeping crown carries its limbs high: its twigs hang from there.
      const limbs = weeping ? { centre: base + full * 1.35, half: full * 0.55 } : { centre, half }
      const count = Math.max(12, Math.round((weeping ? 90 : 210) * detail * density * clamp(radius / 2.2, 0.3, 1.25) * clamp(half / radius / 1.4, 1, 2.4)))
      const nodes = colonise(spec, limbs.centre, limbs.half, radius, r, count, spec.leaf === 'pinnate' ? 0.45 : 0.32)
      // From afar only the main limbs, but all of them: a bare tree in winter has nothing else to show.
      const radii = branches(nodes, mesh, foot, near ? 0 : foot * (light ? 0.2 : 0.12), detail)
      nodes.forEach((n, k) => {
        if (k < 3 || n.p[1] < spec.trunk * 0.95 || (n.kids && radii[k] > foot * 0.3)) return
        const tip = !n.kids
        const way = unit(sub(n.p, nodes[n.parent].p))
        if (weeping) {
          if (!tip && r() > 0.4) return
          // A curtain: sprays hung one under the other, down to the foot of the crown.
          const drop = n.p[1] - (base + full * 2 * (0.02 + r() * 0.25))
          const length = Math.min(size * 0.9, drop)
          const n2 = Math.max(1, Math.round(drop / (length * 0.8)))
          const out = unit([n.p[0], 0, n.p[2]])
          for (let i = 0; i < n2; i++) tips.push({ p: add(add(n.p, [0, -1, 0], i * length * 0.8), out, 0.08 * length * Math.sqrt(i)), d: [out[0] * 0.22 / (i + 1) + (r() - 0.5) * 0.15, -1, out[2] * 0.22 / (i + 1) + (r() - 0.5) * 0.15], t: 1 })
          return
        }
        if (!tip && r() > (light ? 0.35 : 0.72)) return
        const out: V = [n.p[0] / radius, (n.p[1] - centre) / half, n.p[2] / radius]
        let d = way
        if (!tip) {
          const turn = (r() < 0.5 ? 1 : -1) * (0.7 + r() * 0.5)
          d = [way[0] * Math.cos(turn) + way[2] * Math.sin(turn), way[1], way[2] * Math.cos(turn) - way[0] * Math.sin(turn)]
        }
        const twig = add(add([d[0] * 0.7, d[1] * 0.7, d[2] * 0.7], out, 0.8), [(r() - 0.5) * 0.5, 0.1 - spray.droop, (r() - 0.5) * 0.5])
        tips.push({ p: n.p, d: twig, t: tip ? 1 : 0.6 })
        if (tip && !light) tips.push({ p: n.p, d: [twig[0] + (r() - 0.5) * 1.6, twig[1] - 0.2, twig[2] + (r() - 0.5) * 1.6], t: 1 })
      })
    }
  }

  if (builder !== 'tiers') {
    for (const tip of tips) {
      const s = size * (0.78 + r() * 0.42)
      mesh.card(add(tip.p, unit(tip.d), -s * 0.12), tip.d, s, spec.leaf, PART.leaf, r(), (r() - 0.5) * 1.5, { folded: near, aspect: r() < 0.5 ? 1 : -1 })
      // In winter, the twigs the leaves were on: from afar they are all the crown there is.
      if (!spec.evergreen && r() < (near ? 0.62 : light ? 0.7 : 0.4)) mesh.card(tip.p, tip.d, s * 0.95, 'twigs', PART.twig, r(), (r() - 0.5) * 3)
    }
  } else if (!spec.evergreen) {
    // A larch, a swamp cypress: bare boughs in winter.
    for (const tip of tips) mesh.card(tip.p, tip.d, Math.min(size * 1.3, radius * 0.6), 'twigs', PART.twig, r(), (r() - 0.5) * 2)
  }

  const outer = tips.filter((tip) => tip.t > 0.55)
  if (outer.length && spec.flower) {
    const kind = spec.flower
    const long = kind === 'catkin' || kind === 'spike'
    const n = Math.round(Math.min(outer.length, long ? 50 : 150) * lerp(0.4, 1, detail))
    for (let i = 0; i < n; i++) {
      const tip = outer[Math.floor((i / n) * outer.length)]
      const s = size * (long ? 0.6 : 0.4) * (0.8 + r() * 0.5)
      const at = add(tip.p, unit(tip.d), size * 0.35)
      if (kind === 'umbel') at[1] += size * 0.18
      mesh.card(at, add(tip.d, [0, 0.4, 0]), s, kind, PART.flower, r(), r() * 3)
      if (near && kind === 'blossom') mesh.card(at, [-tip.d[2], 0.5, tip.d[0]], s, kind, PART.flower, r(), r() * 3)
    }
  }
  if (outer.length && spec.fruit) {
    const balls = spec.fruit === 'ball'
    // Fruits a little larger than life, or a garden seen from ten metres would show none.
    const n = Math.min(outer.length, Math.round((balls ? 34 * clamp(radius / 2.5, 0.35, 1.4) : 44) * lerp(0.4, 1, detail)))
    for (let i = 0; i < n; i++) {
      const tip = outer[Math.floor(((i + r() * 0.8) / n) * outer.length)]
      // At the edge of the leaves, and larger from further away: the harvest of the month still reads.
      const at = add(tip.p, unit(tip.d), size * (0.5 + r() * 0.25))
      if (balls) {
        const s = clamp(radius * 0.028, 0.018, 0.085) * (0.85 + r() * 0.35) * (near ? 1.5 : 2)
        mesh.ball(add(at, [0, -s, 0]), s, PART.fruit, r(), near ? 5 : 3, near ? 7 : 4)
      } else {
        // Hanging: the stalk of the painted cluster is at the top of its cell.
        const s = size * 0.3
        mesh.card(add(at, [0, -s, 0]), [0, 1, 0], s, 'berries', PART.fruit, r(), r() * 6)
      }
    }
  }
  return mesh.build()
}

/** Big leaves on stalks out of one heart, each hanging over: rhubarb, comfrey, a hosta. */
function rosette(spec: ModelSpec, r: Random): LivingModel {
  const { height: H, radius: S, detail } = spec
  const near = detail > 0.6
  const mesh = new Mesh(0, H, S)
  const n = Math.round(15 * lerp(0.55, 1, detail))
  const box = cellBox('big')
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.4
    const out = Math.sqrt((i + 0.6) / n)
    const dir: V = [Math.cos(a), 0, Math.sin(a)]
    const side: V = [-dir[2], 0, dir[0]]
    const length = S * lerp(0.95, 1.25, r()) * lerp(0.62, 1, out)
    const base: V = [dir[0] * 0.05 * S * out, 0, dir[2] * 0.05 * S * out]
    const join: V = [dir[0] * S * lerp(0.06, 0.42, out), H * lerp(0.72, 0.38, out * out), dir[2] * S * lerp(0.06, 0.42, out)]
    const middle: V = [(base[0] + join[0]) / 2, (base[1] + join[1]) / 2 + H * 0.1, (base[2] + join[2]) / 2]
    const thick = 0.028 * S
    const order = r()
    const steps = near ? 3 : 1
    mesh.tube(Array.from({ length: steps + 1 }, (_, k) => curve(base, middle, join, k / steps)), Array.from({ length: steps + 1 }, (_, k) => thick * lerp(1.5, 0.7, k / steps)), near ? 5 : 3, PART.stalk, order)
    // The blade: a small grid that rises from the stalk, then folds over.
    const columns = near ? 6 : 2
    const rows = near ? 6 : 3
    const start = mesh.count
    const pitch = lerp(1, 0.5, out)
    const tone = lerp(0.88, 1.06, r())
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
      const t = y / rows - 0.13
      const u = x / columns - 0.5
      const wave = Math.sin(x * 2.1 + y * 1.7 + i) * 0.045 + Math.abs(u) * 0.22 * (1 - t) - u * u * 0.35
      const along = Math.cos(pitch - t * 1.35) * t * length
      const up = (Math.sin(pitch) * t - t * t * lerp(0.75, 1.15, out)) * Math.min(length, H * 1.4) + wave * length
      const p: V = [join[0] + dir[0] * along + side[0] * u * length, Math.max(0.01 * H, join[1] + up), join[2] + dir[2] * along + side[2] * u * length]
      const normal = unit([(p[0] * 0.5) / S + Math.cos(x * 2.1 + i) * 0.22, 1, (p[2] * 0.5) / S + Math.sin(y * 1.7) * 0.22])
      mesh.vertex(p, normal, box.u + (x / columns) * box.du, box.v + (1 - y / rows) * box.dv, base, PART.leaf, order, tone * lerp(0.6, 1.06, clamp(p[1] / H)))
    }
    const row = columns + 1
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const b = start + y * row + x
      mesh.tri.push(b, b + 1, b + row, b + row, b + 1, b + row + 1)
    }
  }
  // Winter: the fat buds at ground level.
  for (let k = 0; k < 4; k++) mesh.ball([Math.cos(k * 1.9) * 0.09 * S, 0.02 * H, Math.sin(k * 1.9) * 0.09 * S], 0.06 * S, PART.wood, 0, 4, 5)
  if (spec.flower) flowerStems(spec, mesh, r, near ? 5 : 2)
  return mesh.build()
}

/** Flowers standing over a perennial, on their stems. */
function flowerStems(spec: ModelSpec, mesh: Mesh, r: Random, count: number) {
  const { height: H, radius: S } = spec
  const kind = spec.flower!
  for (let i = 0; i < count; i++) {
    const a = i * GOLDEN + r() * 0.5
    const out = Math.sqrt((i + 0.3) / count) * 0.62 * S
    const s = Math.min(H * 0.62, S * 1.1) * (0.85 + r() * 0.3)
    const at: V = [Math.cos(a) * out, H * 1.22 - s, Math.sin(a) * out]
    for (let k = 0; k < 2; k++) mesh.card(at, [Math.cos(a) * 0.2, 1, Math.sin(a) * 0.2], s, kind, PART.flower, r(), k * 1.57 + r(), { bend: 0.05 })
  }
}

/** A tuft of blades (a carex, chives) or a clump of leafy stems (a mint, a fern), fanned from the ground. */
function clump(spec: ModelSpec, r: Random): LivingModel {
  const { height: H, radius: S, detail } = spec
  const near = detail > 0.6
  const blades = spec.builder === 'tuft'
  const mesh = new Mesh(0, H, S)
  // A leaf of few kinds is not painted as a whole stem: the clump wears its foliage in sprays.
  const upright = blades || spec.leaf === 'herb' || spec.leaf === 'fern'
  const n = Math.round((upright ? 24 : 60) * spec.density * (near ? 1 : lerp(0.3, 0.8, detail)) * clamp(Math.sqrt(S / H), 0.7, 1.8))
  const wide = near ? 1 : 1.3
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.7
    const out = Math.sqrt((i + 0.4) / n)
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    const order = r()
    if (upright) {
      // From the heart, leaning more towards the rim, no taller than the dome.
      const from: V = [cos * S * 0.35 * out, 0, sin * S * 0.35 * out]
      const to: V = [cos * S * 0.95 * out, H * Math.sqrt(Math.max(0.08, 1 - out * out * 0.85)), sin * S * 0.95 * out]
      const way = sub(to, from)
      const s = Math.hypot(...way) * (0.9 + r() * 0.15)
      const aspect = clamp((S * 0.95) / s, 0.35, 1) * wide
      mesh.card(from, way, s, spec.leaf, PART.leaf, order, (r() - 0.5) * 2.6, { folded: near, bend: 0.1, aspect })
      if (!spec.evergreen && i % 2 === 0) mesh.card(from, [way[0], way[1] * 0.45, way[2]], s * 0.55, spec.leaf, PART.twig, r(), r() * 3, { aspect, light: 0.9 })
    } else {
      const rise = Math.sqrt(Math.max(0, 1 - out * out))
      const s = Math.min(S, H * 1.3) * 0.62 * wide * (0.8 + r() * 0.4)
      const inner = 0.72
      const at: V = [cos * S * out * inner, H * rise * inner * (0.55 + r() * 0.45), sin * S * out * inner]
      mesh.card(at, [cos * (out + 0.2), rise * 0.9 + 0.25, sin * (out + 0.2)], s, spec.leaf, PART.leaf, order, (r() - 0.5) * 2, { folded: near })
      if (!spec.evergreen && i % 4 === 0) mesh.card([at[0], 0, at[2]], [cos * out, 0.8, sin * out], s * 0.8, 'twigs', PART.twig, r(), r() * 3)
    }
  }
  if (spec.flower) flowerStems(spec, mesh, r, near ? 9 : 4)
  if (spec.fruit) {
    const count = near ? 14 : 6
    for (let i = 0; i < count; i++) {
      const a = i * GOLDEN + r()
      const out = Math.sqrt((i + 0.4) / count) * 0.9
      const s = S * 0.075
      mesh.ball([Math.cos(a) * S * out, H * Math.sqrt(1 - out * out) * 0.8 + s, Math.sin(a) * S * out], s, PART.fruit, r(), 4, 5)
    }
  }
  return mesh.build()
}

/** A carpet of small leaves, a little raised in its middle. */
function carpet(spec: ModelSpec, r: Random): LivingModel {
  const { height: H, radius: S, detail } = spec
  const near = detail > 0.6
  const mesh = new Mesh(-H, H * 2, S)
  const n = Math.round(46 * spec.density * lerp(0.25, 1, detail))
  const s = S * 0.42 * (near ? 1 : 1.5)
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + r() * 0.8
    const out = Math.sqrt((i + 0.4) / n)
    const heading = a + (r() - 0.5) * 2.4
    const rise = H * (1 - 0.6 * out * out)
    const at: V = [Math.cos(a) * S * out * 0.75, rise * (0.2 + r() * 0.5), Math.sin(a) * S * out * 0.75]
    mesh.card(at, [Math.cos(heading), clamp((H / s) * (0.4 + r() * 0.8), 0.05, 1.2), Math.sin(heading)], s * (0.8 + r() * 0.4), spec.leaf, PART.leaf, r(), (r() - 0.5) * 0.9, { folded: near, bend: 0.12, light: 0.95 + r() * 0.15 })
  }
  if (spec.flower || spec.fruit) {
    const count = near ? 16 : 7
    for (let i = 0; i < count; i++) {
      const a = i * GOLDEN + r()
      const out = Math.sqrt((i + 0.4) / count) * 0.9
      const at: V = [Math.cos(a) * S * out, H * 0.75, Math.sin(a) * S * out]
      if (spec.flower) mesh.card(at, [r() - 0.5, 1, r() - 0.5], S * 0.2, spec.flower, PART.flower, r(), r() * 3)
      if (spec.fruit) mesh.ball(add(at, [S * 0.05, 0, S * 0.05]), S * 0.045, PART.fruit, r(), 4, 5)
    }
  }
  return mesh.build()
}
