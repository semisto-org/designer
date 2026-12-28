import { INK, PAPER } from './palette'

export type Pt = [number, number]
type Mark = { d: string; fill?: string; stroke?: string; w?: number; o?: number }
/** A handwritten note: its key, where its text sits, and the line its arrow follows. */
type Note = { key: string; x: number; y: number; arrow: string }

/** The same scene comes out the same each time: every part starts from its own number. */
function rng(seed: number) {
  let a = Math.imul(Math.round(seed * 97) + 1, 0x9e3779b1) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let v = Math.imul(a ^ (a >>> 15), 1 | a)
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296
  }
}

const f = (v: number) => String(Math.round(v * 10) / 10)

/** A path written from step to step, a tenth of a pixel fine: a scene has thousands of them. */
class Path {
  d = ''
  private at: Pt = [0, 0]
  to(command: 'm' | 'l' | 'c' | 'q', ...pts: Pt[]) {
    let text = command === 'm' ? 'M' : command
    let end = this.at
    for (const p of pts) {
      const step: Pt = command === 'm' ? p : [p[0] - this.at[0], p[1] - this.at[1]]
      const shown: Pt = [Math.round(step[0] * 10) / 10, Math.round(step[1] * 10) / 10]
      text += (text.length > 1 && shown[0] >= 0 ? ' ' : '') + shown[0] + (shown[1] >= 0 ? ' ' : '') + shown[1]
      end = command === 'm' ? shown : [this.at[0] + shown[0], this.at[1] + shown[1]]
    }
    this.at = end
    this.d += text
    return this
  }
}

export function hard(pts: Pt[], closed = true): string {
  const path = new Path().to('m', pts[0])
  for (const p of pts.slice(1)) path.to('l', p)
  return closed ? `${path.d}z` : path.d
}

/** A curve through every point (Catmull-Rom). */
export function smooth(pts: Pt[], closed = true, start = true): string {
  const n = pts.length
  if (n === 3 && !closed) {
    const [a, b, c] = pts
    return new Path().to('m', a).to('q', [2 * b[0] - (a[0] + c[0]) / 2, 2 * b[1] - (a[1] + c[1]) / 2], c).d
  }
  const p = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))])
  const path = new Path().to('m', pts[0])
  if (!start) path.d = ''
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
    path.to('c', [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6], c)
  }
  return closed ? `${path.d}z` : path.d
}

/** A round of the brush, drawn as two arcs. */
export const round = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0z`

/** The outline of a stroke given by its line and its half-width along it. */
export function ribbon(pts: Pt[], half: (i: number) => number, tip: Pt[] = []): string {
  const last = pts.length - 1
  const sides: [Pt[], Pt[]] = [[], []]
  pts.forEach(([x, y], i) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(last, i + 1)]]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const h = half(i)
    const n: Pt = [(-(b[1] - a[1]) / l) * h, ((b[0] - a[0]) / l) * h]
    sides[0].push([x + n[0], y + n[1]])
    sides[1].unshift([x - n[0], y - n[1]])
  })
  const point = ([x, y]: Pt) => `L${f(x)} ${f(y)}`
  return `${smooth(sides[0], false)}${tip.map(point).join('')}${point(sides[1][0])}${smooth(sides[1], false, false)}z`
}

/** « 10 20 30 40 » → [[10, 20], [30, 40]]. */
export function points(text: string): Pt[] {
  const v = text.trim().split(/\s+/).map(Number)
  return v.flatMap((x, i) => (i % 2 ? [] : [[x, v[i + 1]] as Pt]))
}

/** The ground's height along the cut, through the points given, without overshoot (monotone cubic). */
export function profile(text: string): (x: number) => number {
  const p = points(text)
  const rise = p.slice(1).map(([x, y], i) => (y - p[i][1]) / (x - p[i][0]))
  const m = p.map((_, i) => {
    const [a, b] = [rise[i - 1] ?? rise[i], rise[i] ?? rise[i - 1]]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (x) => {
    if (x <= p[0][0]) return p[0][1]
    const i = p.findIndex(([end]) => end >= x) - 1
    if (i < 0) return p[p.length - 1][1]
    const w = p[i + 1][0] - p[i][0]
    const u = (x - p[i][0]) / w
    const [u2, u3] = [u * u, u * u * u]
    return (2 * u3 - 3 * u2 + 1) * p[i][1] + (u3 - 2 * u2 + u) * w * m[i] + (3 * u2 - 2 * u3) * p[i + 1][1] + (u3 - u2) * w * m[i + 1]
  }
}

/** The width and height of the sheet, and where the cut earth ends. */
export const W = 440
export const H = 240
export const FLOOR = 207

/**
 * One sheet of the notebook: marks laid one over the other, back to front.
 * The land is a profile along x carried back in depth z towards a vanishing
 * point, as on a landscape architect's perspective section.
 */
export class Sheet {
  marks: Mark[] = []
  notes: Note[] = []
  r = rng(1)
  ground: (x: number) => number = () => 170
  eye: Pt = [220, 74]
  /** How the land turns as it goes back: a brook, a hedge or a row seldom runs straight. */
  bend: (z: number) => number = () => 0

  constructor(readonly flood: boolean, readonly age: 1 | 5 | 15 | 30) {}

  seed(n: number) { this.r = rng(n) }
  jit(a: number) { return (this.r() - 0.5) * 2 * a }
  between(a: number, b: number) { return a + this.r() * (b - a) }
  scale(z: number) { return 1 / (1 + z / 100) }

  /** Where a point stands on the sheet: x along the cut, z behind it, h above the ground. */
  at(x: number, z = 0, h = 0, y = this.ground(x)): Pt {
    const k = this.scale(z)
    return [this.eye[0] + (x + this.bend(z) - this.eye[0]) * k, this.eye[1] + (y - h - this.eye[1]) * k]
  }

  /** The ground's surface between two x and two depths; or a level laid over it. */
  patch(xa: number, xb: number, za = 0, zb = 160, y?: number): Pt[] {
    const across = y == null ? Math.max(2, Math.ceil((xb - xa) / 10)) : 1
    const back = 7
    const x = (i: number) => xa + ((xb - xa) * i) / across
    const z = (i: number) => za + ((zb - za) * i * i) / (back * back)
    return [
      ...Array.from({ length: across }, (_, i) => this.at(x(i), za, 0, y ?? this.ground(x(i)))),
      ...Array.from({ length: back }, (_, i) => this.at(xb, z(i), 0, y ?? this.ground(xb))),
      ...Array.from({ length: across }, (_, i) => this.at(x(across - i), zb, 0, y ?? this.ground(x(across - i)))),
      ...Array.from({ length: back }, (_, i) => this.at(xa, z(back - i), 0, y ?? this.ground(xa))),
    ]
  }

  put(mark: Mark) { this.marks.push(mark) }

  shake(pts: Pt[], a: number): Pt[] { return pts.map(([x, y]) => [x + this.jit(a), y + this.jit(a)]) }

  /** A watercolour wash: three thin layers that do not quite agree, and the pigment gathered at the edge. */
  wash(pts: Pt[], color: string, o = 0.5, { loose = 1.2, knock = 0, sharp = false, edge = 0.5 }: { loose?: number; knock?: number; sharp?: boolean; edge?: number } = {}) {
    const path = sharp ? hard : smooth
    const d = path(pts)
    if (knock) this.put({ d, fill: PAPER, o: knock })
    this.put({ d, fill: color, o: o * 0.6 })
    if (edge) this.put({ d, stroke: color, w: 0.9, o: o * edge })
    this.put({ d: path(this.shake(pts, loose)), fill: color, o: o * 0.38 })
    this.put({ d: path(this.shake(pts, loose * 1.8)), fill: color, o: o * 0.25 })
  }

  /** A pen line, thick and thin as the hand presses. */
  pen(line: Pt[], w = 1, color: string = INK, o = 0.82) {
    const pts: Pt[] = []
    line.forEach((p, i) => {
      const q = line[i + 1]
      pts.push(p)
      if (!q) return
      const cuts = Math.floor(Math.hypot(q[0] - p[0], q[1] - p[1]) / 9)
      for (let c = 1; c <= cuts; c++) pts.push([p[0] + ((q[0] - p[0]) * c) / (cuts + 1) + this.jit(0.35), p[1] + ((q[1] - p[1]) * c) / (cuts + 1) + this.jit(0.35)])
    })
    const last = pts.length - 1
    if (last > 1) this.put({ d: ribbon(pts, (i) => (w / 2) * this.between(0.55, 1.25) * (i === 0 || i === last ? 0.45 : 1)), fill: color, o })
    else this.put({ d: hard(pts, false), stroke: color, w: w * 0.8, o })
  }

  /** Many short strokes in one go: grass, rain, furrows, crumbs. */
  strokes(lines: Pt[][], w: number, color: string, o = 0.7) {
    if (lines.length) this.put({ d: lines.map((l) => (l.length > 2 ? smooth(l, false) : hard(l, false))).join(''), stroke: color, w, o })
  }

  dots(at: Pt[], radius: number, color: string, o = 0.85) {
    if (at.length) this.put({ d: at.map(([x, y]) => round(x, y, radius * this.between(0.75, 1.25))).join(''), fill: color, o })
  }

  /** A note in the sky, or under the cut, and its arrow: it leaves the words upright, then leans to what it shows. */
  above(key: string, x: number, to: Pt) { this.note(key, x, 19, [x, 25], to) }
  below(key: string, x: number, to: Pt) { this.note(key, x, 229, [x, 212], to) }

  private note(key: string, x: number, y: number, [sx, sy]: Pt, to: Pt) {
    const [dx, dy] = [to[0] - sx, to[1] - sy]
    const knee: Pt = [sx + dx * 0.12 + (dx > 0 ? -7 : 7), sy + dy * 0.7]
    const a = Math.atan2(to[1] - knee[1], to[0] - knee[0])
    const barb = (turn: number, l: number): Pt => [to[0] - l * Math.cos(a + turn), to[1] - l * Math.sin(a + turn)]
    this.notes.push({ key, x, y, arrow: new Path().to('m', [sx, sy]).to('q', knee, to).d + hard([barb(0.55, 7), to, barb(-0.45, 6)], false) })
  }
}
