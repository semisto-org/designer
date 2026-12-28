import { INK, PAPER, WASH, mix, type Leaves } from './palette'
import { FLOOR, hard, round, smooth, type Pt, type Sheet } from './sheet'

type Form = 'dome' | 'cone' | 'oval' | 'vase'
type Look = { form: Form; leaves: Leaves; wide: number; clear: number; stems?: number; fruit?: string; big?: number }

/** How each plant stands: its form, how wide for its height, how much bare trunk. */
const PLANTS = {
  walnut: { form: 'dome', leaves: WASH.walnut, wide: 0.86, clear: 0.24 },
  chestnut: { form: 'dome', leaves: WASH.chestnut, wide: 0.78, clear: 0.2, fruit: WASH.straw },
  oak: { form: 'dome', leaves: WASH.chestnut, wide: 0.85, clear: 0.26 },
  cherry: { form: 'oval', leaves: WASH.fruit, wide: 0.52, clear: 0.3 },
  alder: { form: 'cone', leaves: WASH.alder, wide: 0.46, clear: 0.12 },
  willow: { form: 'dome', leaves: WASH.willow, wide: 0.9, clear: 0.24 },
  maple: { form: 'oval', leaves: WASH.maple, wide: 0.66, clear: 0.1 },
  apple: { form: 'dome', leaves: WASH.fruit, wide: 0.95, clear: 0.34, fruit: WASH.red, big: 1.5 },
  pear: { form: 'oval', leaves: WASH.hazel, wide: 0.6, clear: 0.28, fruit: WASH.mango, big: 1.5 },
  quince: { form: 'dome', leaves: WASH.willow, wide: 1, clear: 0.18, fruit: WASH.mango, big: 1.7 },
  hazel: { form: 'vase', leaves: WASH.hazel, wide: 0.95, clear: 0.08, stems: 6, fruit: WASH.fawn },
  thorn: { form: 'dome', leaves: WASH.berry, wide: 1.05, clear: 0.04, stems: 4, fruit: WASH.red },
  elder: { form: 'dome', leaves: WASH.maple, wide: 1.05, clear: 0.05, stems: 4, fruit: WASH.night },
  currant: { form: 'dome', leaves: WASH.hazel, wide: 1.25, clear: 0, stems: 5, fruit: WASH.red, big: 1.1 },
  cassis: { form: 'dome', leaves: WASH.berry, wide: 1.25, clear: 0, stems: 5, fruit: WASH.night, big: 1.2 },
} satisfies Record<string, Look>

export type Plant = keyof typeof PLANTS

const TREE = { 1: 0.15, 5: 0.36, 15: 0.72, 30: 1 } as const
const SHRUB = { 1: 0.34, 5: 0.8, 15: 1, 30: 1 } as const

/** The share of its grown height a plant has reached at the sheet's age. */
export const grown = (s: Sheet, plant: Plant) => ('stems' in PLANTS[plant] ? SHRUB : TREE)[s.age]

const spread: Record<Form, (u: number) => number> = {
  dome: (u) => (u < 0.35 ? 0.74 + 0.26 * (u / 0.35) : Math.sqrt(Math.max(0, 1 - ((u - 0.35) / 0.68) ** 2))),
  cone: (u) => (u < 0.2 ? 0.75 + 1.2 * u : 1.02 - 0.92 * ((u - 0.2) / 0.8)),
  oval: (u) => Math.sin(Math.PI * (0.16 + 0.78 * u)) ** 0.7,
  vase: (u) => (u < 0.62 ? 0.42 + 0.93 * u : Math.sqrt(Math.max(0, 1 - ((u - 0.62) / 0.42) ** 2))),
}

/** A tree or a shrub at the size of the sheet's age, `height` its grown height at the cut. Returns the top of its crown. */
export function plant(s: Sheet, name: Plant, x: number, height: number, { z = 0, age = true, haze = 1 - z / 260, stake = true }: { z?: number; age?: boolean; haze?: number; stake?: boolean } = {}): Pt {
  const look: Look = PLANTS[name]
  const k = s.scale(z)
  const [bx, by] = s.at(x, z)
  const h = height * k * (age ? grown(s, name) : 1)
  s.seed(x * 3.1 + z * 1.7 + height)
  if (h < 5 || (age && s.age === 1 && !look.stems)) return whip(s, bx, by, Math.max(h, 19 * k), k, haze, stake, look.leaves)
  const lean = s.jit(h * 0.03)
  const from = by - h * look.clear
  const tall = by - h - from // negative: up
  const half = (h * look.wide) / 2
  const r = Math.max(2.2, Math.min(half * (look.form === 'cone' ? 0.5 : 0.4), h * 0.135))
  // The masses of leaves, tier by tier from the lowest.
  const tiers = Math.max(2, Math.round((-tall / r) * 0.74))
  const masses: { x: number; y: number; r: number; light: number }[] = []
  for (let t = 0; t < tiers; t++) {
    const u = tiers === 1 ? 0.5 : t / (tiers - 1)
    const reach = Math.max(0, half * spread[look.form](0.04 + 0.84 * u) - r * 0.8)
    const n = Math.max(1, Math.round((reach * 2) / (r * 1.25)) + 1)
    for (let i = 0; i < n; i++) {
      const v = n === 1 ? 0 : (i / (n - 1)) * 2 - 1
      masses.push({ x: bx + lean * u + v * reach + s.jit(r * 0.22), y: from - r * 0.75 + (tall + r * 1.75) * u + s.jit(r * 0.2) + (n > 1 ? (0.45 - (1 - v * v)) * r * (0.2 + 0.7 * u) : 0), r: r * s.between(0.88, 1.2), light: 0.55 * u + 0.45 * (0.5 - v / 2) })
    }
  }
  const near = z < 30 && h > 24
  const dab = near ? blob : (_: Sheet, a: number, b: number, q: number) => round(a, b, q)
  const blobs = masses.map((m) => dab(s, m.x, m.y, m.r))
  const [light, body, shade] = look.leaves
  s.put({ d: blobs.join(''), fill: mix(PAPER, body, 0.42), o: 0.93 * haze })
  // Wood first: it shows between the leaves.
  const bark = Math.max(0.9, h * (look.stems ? 0.022 : 0.052))
  const limbs = masses.filter((_, i) => i % 2 === 0).slice(0, 9)
  if (look.stems) for (let i = 0; i < look.stems; i++) {
    const v = (i / (look.stems - 1)) * 2 - 1
    s.pen([[bx + v * half * 0.14, by], [bx + v * half * 0.4, by - h * 0.35], [bx + v * half * 0.72, by - h * 0.72]], bark * 1.3, WASH.bark, 0.75 * haze)
  }
  else {
    const fork = from + tall * 0.42
    const flare: Pt[] = [[bx - bark * 1.05, by + 0.6], [bx - bark * 0.55, by - h * 0.06], [bx + lean * 0.3 - bark * 0.34, fork], [bx + lean * 0.3 + bark * 0.3, fork], [bx + bark * 0.5, by - h * 0.06], [bx + bark * 1.05, by + 0.6]]
    s.wash(flare, WASH.bark, 0.72 * haze, { loose: 0.3, knock: 0.9 * haze })
    s.pen(flare.slice(3), Math.min(1.1, 0.6 + h / 160), INK, 0.7 * haze)
    for (const m of limbs) s.pen([[bx + lean * 0.3, Math.min(by, from + tall * 0.08 + (by - from) * 0.1)], [(bx + m.x) / 2, (m.y + from) / 2 + r * 0.1], [m.x, m.y]], bark * 0.5, WASH.bark, 0.6 * haze)
  }
  const hue = (l: number) => (l > 0.62 ? mix(body, light, Math.min(1, (l - 0.55) * 1.7)) : mix(shade, body, l * 1.5))
  if (near) masses.forEach((m, i) => s.put({ d: blobs[i], fill: hue(m.light), o: 0.4 * haze, stroke: hue(m.light), w: 0.7 }))
  else for (const [low, high] of [[-1, 0.34], [0.34, 0.6], [0.6, 2]]) {
    const some = blobs.filter((_, i) => masses[i].light > low && masses[i].light <= high).join('')
    if (some) s.put({ d: some, fill: hue((Math.max(0, low) + Math.min(1, high)) / 2), o: 0.44 * haze })
  }
  s.put({ d: masses.map((m) => dab(s, m.x + m.r * 0.26, m.y + m.r * 0.34, m.r * 0.62)).join(''), fill: shade, o: 0.26 * haze })
  if (h > 20) s.put({ d: masses.filter((m) => m.light > 0.5).map((m) => dab(s, m.x - m.r * 0.32, m.y - m.r * 0.36, m.r * 0.38)).join(''), fill: light, o: 0.5 * haze })
  // The pen goes round the leaves in small scallops, never all the way.
  const mid = from + tall * 0.42
  const step = Math.max(2.8, r * 0.44)
  let leafy = ''
  const ticks: Pt[][] = []
  for (const m of masses) {
    const out = Math.atan2(m.y - mid, m.x - bx) + s.jit(0.35)
    const open = s.between(0.75, 1.3)
    const n = Math.max(2, Math.round((m.r * open * 2) / step))
    let drawing = false
    for (let i = 0; i <= n; i++) {
      const a = out - open + (2 * open * i) / n
      const on = `${(m.x + Math.cos(a) * m.r).toFixed(1)} ${(m.y + Math.sin(a) * m.r).toFixed(1)}`
      leafy += drawing ? `A${(step * 0.56).toFixed(1)} ${(step * 0.56).toFixed(1)} 0 0 1 ${on}` : `M${on}`
      drawing = s.r() > 0.14
    }
    if (h > 30) for (let i = 0; i < 2; i++) { const [px, py] = [m.x + s.between(-0.1, 0.6) * m.r, m.y + s.between(0, 0.7) * m.r]; ticks.push([[px - 1.4, py], [px, py + 1.1], [px + 1.4, py]]) }
  }
  const line = mix(shade, INK, 0.6)
  s.put({ d: leafy, stroke: line, w: h > 30 ? 0.85 : 0.7, o: 0.75 * haze })
  s.strokes(ticks, 0.7, line, 0.55 * haze)
  if (look.fruit && !(age && s.age < (name === 'chestnut' ? 15 : 5))) {
    const n = Math.min(26, Math.round(masses.length * 1.3))
    const hung = Array.from({ length: n }, () => { const m = masses[Math.floor(s.r() * masses.length)]; return [m.x + s.jit(m.r * 0.8), m.y + s.jit(m.r * 0.8)] as Pt })
    s.dots(hung, Math.max(0.8, (look.big ?? 1) * k * Math.min(1, h / 34 + 0.2)), look.fruit, 0.95 * haze)
  }
  return [bx + lean, by - h]
}

function blob(s: Sheet, x: number, y: number, r: number): string {
  const turn = s.r() * 6
  return smooth(Array.from({ length: 6 }, (_, i) => { const a = turn + (i / 6) * Math.PI * 2; const q = r * s.between(0.94, 1.1); return [x + Math.cos(a) * q, y + Math.sin(a) * q] as Pt }))
}

/** The first year: a bare whip, its few leaves, its stake and its sleeve. */
function whip(s: Sheet, x: number, y: number, h: number, k: number, haze: number, stake: boolean, [light, body]: Leaves): Pt {
  if (stake) {
    s.strokes([[[x + 3.4 * k, y + 1], [x + 3.2 * k, y - h * 0.82]]], 1.8 * k, WASH.mud, haze)
    s.strokes([[[x, y - h * 0.62], [x + 3.2 * k, y - h * 0.6]]], 0.9 * k, INK, 0.7 * haze)
  }
  s.pen([[x, y + 0.5], [x + s.jit(0.8), y - h * 0.5], [x + s.jit(1), y - h]], 1.1 * k, WASH.bark, 0.95 * haze)
  for (let i = 0; i < 7; i++) {
    const [ly, side] = [y - h * (0.42 + 0.1 * i), i % 2 ? 1 : -1]
    s.put({ d: smooth([[x, ly], [x + side * 2.2 * k, ly - 2.1 * k], [x + side * 4.4 * k, ly - 1.6 * k], [x + side * 2.4 * k, ly + 0.3 * k]]), fill: i % 3 ? body : light, o: 0.85 * haze })
  }
  // The sleeve against the hares and the roe deer: from afar, it is what one sees of a young plantation.
  if (stake) {
    const sleeve: Pt[] = [[x - 1.7 * k, y], [x - 1.7 * k, y - h * 0.44], [x + 1.7 * k, y - h * 0.44], [x + 1.7 * k, y]]
    s.put({ d: hard(sleeve), fill: PAPER, o: 1, stroke: INK, w: 0.7 * k })
  }
  return [x, y - h]
}

/** Roots, finer and finer, in the ink of the bark. */
export function roots(s: Sheet, x: number, wide: number, deep: number, { n = 6, color = WASH.bark, o = 0.72, w = 1.5 }: { n?: number; color?: string; o?: number; w?: number } = {}) {
  s.seed(x * 2 + deep)
  const y = s.ground(x)
  const low = Math.min(deep, FLOOR - 5 - y)
  const hairs: Pt[][] = []
  for (let i = 0; i < n; i++) {
    const v = n === 1 ? 0 : (i / (n - 1)) * 2 - 1
    const end: Pt = [x + v * wide + s.jit(2), y + low * (1 - 0.62 * v * v) * s.between(0.82, 1)]
    const bend: Pt = [x + v * wide * 0.42, y + (end[1] - y) * (0.42 + 0.1 * Math.abs(v))]
    s.pen([[x + v * 1.4, y - 0.5], bend, [(bend[0] + end[0]) / 2 + s.jit(1.5), (bend[1] + end[1]) / 2 + 1], end], w * (1 - 0.3 * Math.abs(v)), color, o)
    for (let j = 0; j < 4; j++) {
      const t = 0.3 + j * 0.2
      const p: Pt = [bend[0] + (end[0] - bend[0]) * t, bend[1] + (end[1] - bend[1]) * t]
      const side = j % 2 ? 1 : -1
      hairs.push([p, [p[0] + side * wide * 0.12, p[1] + low * 0.08], [p[0] + side * wide * 0.2, p[1] + low * 0.17]])
    }
  }
  s.strokes(hairs.filter((l) => l[2][1] < FLOOR - 2), 0.6, color, o * 0.85)
}

/** Reeds, or any tall blades of the water's edge. */
export function reeds(s: Sheet, xa: number, xb: number, { z = 0, high = 24, cattails = true, color = WASH.grassDark }: { z?: number; high?: number; cattails?: boolean; color?: string } = {}) {
  s.seed(xa + z + high)
  const blades: Pt[][] = []
  const heads: Pt[][] = []
  const h = high * s.scale(z) * (s.age === 1 ? 0.62 : 1)
  for (let x = xa; x < xb; x += 1.9) {
    const [px, py] = s.at(x + s.jit(0.8), z)
    const lean = s.jit(4)
    const top = h * s.between(0.65, 1.08)
    blades.push([[px, py + 1], [px + lean * 0.3, py - top * 0.55], [px + lean, py - top]])
    if (cattails && s.r() < 0.24) heads.push([[px + lean, py - top], [px + lean * 1.08, py - top - 5]])
  }
  s.strokes(blades, 1, color, 0.75)
  s.strokes(blades.filter((_, i) => i % 3 === 0).map((l) => l.map(([x, y]) => [x + 1, y] as Pt)), 1, WASH.grass, 0.9)
  s.strokes(heads, 2.2, WASH.bark, 0.85)
}

/** Tall flowers and herbs along the cut. */
export function herbs(s: Sheet, xa: number, xb: number, { z = 0, high = 10, step = 4 }: { z?: number; high?: number; step?: number } = {}) {
  s.seed(xa * 2 + z + high)
  const stems: Pt[][] = []
  const heads: Record<string, Pt[]> = { [WASH.mango]: [], [WASH.plum]: [], [PAPER]: [], [WASH.blossom]: [] }
  const hues = Object.keys(heads)
  const leaves: Pt[][] = []
  for (let x = xa; x < xb; x += step) {
    const [px, py] = s.at(x + s.jit(1.4), z)
    const h = high * s.scale(z) * s.between(0.6, 1.15)
    const lean = s.jit(2.2)
    stems.push([[px, py + 0.5], [px + lean * 0.3, py - h * 0.5], [px + lean, py - h]])
    leaves.push([[px, py - h * 0.2], [px + 2.6, py - h * 0.45]], [[px, py - h * 0.3], [px - 2.6, py - h * 0.55]])
    heads[hues[Math.floor(s.r() * 4)]].push([px + lean, py - h])
  }
  s.strokes(stems, 0.8, WASH.grassDark, 0.8)
  s.strokes(leaves, 1.3, WASH.grassDark, 0.55)
  for (const hue of hues) {
    s.dots(heads[hue], 1.7 * s.scale(z), hue, 0.95)
    if (hue === PAPER) s.strokes(heads[hue].map(([x, y]) => [[x - 1.6, y + 0.6], [x, y - 1.6], [x + 1.6, y + 0.6]]), 0.5, INK, 0.5)
  }
}
