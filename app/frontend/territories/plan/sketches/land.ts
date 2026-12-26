import { INK, PAPER, WASH, mix } from './palette'
import { FLOOR, W, ribbon, type Pt, type Sheet } from './sheet'

type Cover = 'grass' | 'meadow' | 'plough' | 'wheat' | 'litter' | 'road'

/** The sky of the day: a pale sun, or the low clouds and the slant of a great rain. */
export function sky(s: Sheet, top = 30) {
  s.seed(5)
  if (!s.flood) {
    s.wash([[-10, top], [90, top - 9], [210, top + 2], [330, top - 10], [450, top], [450, 130], [-10, 130]], WASH.sky, 0.34, { loose: 5, edge: 0 })
    s.wash([[250, top + 14], [300, top + 5], [360, top + 12], [340, top + 24], [270, top + 25]], PAPER, 0.75, { loose: 3, edge: 0 })
    s.wash([[60, top + 26], [104, top + 16], [150, top + 24], [130, top + 34], [76, top + 35]], PAPER, 0.7, { loose: 3, edge: 0 })
    return
  }
  // Glazes one over the other: dark above, thinner towards the horizon, their wet edges showing.
  for (let i = 0; i < 6; i++) {
    const low = 20 + i * 19
    const edge = Array.from({ length: 12 }, (_, k) => [450 - k * 42, low + Math.sin(k * 1.9 + i * 2.3) * (9 - i) + s.jit(3)] as Pt)
    s.wash([[-10, -6], [450, -6], ...edge], i % 2 ? WASH.stone : WASH.storm, 0.115, { loose: 2.5, edge: 0.5 })
  }
}

/** The rain itself, drawn last so that it falls before everything. */
export function rain(s: Sheet) {
  if (!s.flood) return
  s.seed(9)
  const drops: Pt[][] = []
  for (let i = 0; i < 95; i++) {
    const [x, y, l] = [s.between(6, W), s.between(26, 160), s.between(7, 17)]
    if (y + l < s.ground(x) - 2) drops.push([[x, y], [x - l * 0.28, y + l]])
  }
  s.strokes(drops, 0.9, WASH.water, 0.62)
}

/** Two folds of far land under the sky, with the dabs of its woods. */
export function hills(s: Sheet, y = 112, high = 22) {
  s.seed(21)
  const fold = (base: number, amp: number, color: string, o: number, phase: number) => {
    const top = Array.from({ length: 13 }, (_, i) => [i * 40 - 20, base - amp * (0.5 + 0.5 * Math.sin(i * 0.75 + phase)) + s.jit(1.5)] as Pt)
    s.wash([...top, [470, 175], [-20, 175]], color, o, { loose: 2, knock: 0.7, edge: 0.6 })
    return top
  }
  const far = fold(y - high * 0.5, high * 0.8, WASH.hill, 0.4, 1)
  const near = fold(y, high * 0.6, WASH.hillNear, 0.42, 3.4)
  for (const [line, color] of [[far, WASH.hill], [near, WASH.grassDark]] as const) {
    const woods = line.filter((_, i) => i % 3 === 1).flatMap(([x, top]) => Array.from({ length: 6 }, (_, i) => [x + i * 5 - 14, top + 3 + s.jit(1.4)] as Pt))
    s.dots(woods, 3.1, color, 0.4)
  }
}

const COVER: Record<Cover, [string, number]> = {
  grass: [WASH.grass, 0.6], meadow: [WASH.grass, 0.55], plough: [WASH.earth, 0.5], wheat: [WASH.straw, 0.72], litter: [mix(WASH.grassDark, WASH.earth, 0.45), 0.5], road: [WASH.road, 0.62],
}

/** What covers the ground between two x, carried back to the horizon. */
export function cover(s: Sheet, kind: Cover, xa: number, xb: number, { za = 0, zb = 170, rows = 9 }: { za?: number; zb?: number; rows?: number } = {}) {
  s.seed(xa + xb * 3 + za)
  const [color, o] = COVER[kind]
  s.wash(s.patch(xa, xb, za, zb), color, o, { loose: 0.8, knock: 0.9, edge: 0.35 })
  if (kind === 'road') return
  if (kind === 'plough' || kind === 'wheat') {
    const lines: Pt[][] = []
    for (let x = xa + rows * 0.6; x < xb; x += rows) lines.push(Array.from({ length: 7 }, (_, i) => { const [px, py] = s.at(x + s.jit(0.8), za + ((zb - za) * i * i) / 36); return [px, py] as Pt }))
    s.strokes(lines, kind === 'plough' ? 1.3 : 1, kind === 'plough' ? WASH.bark : WASH.mud, kind === 'plough' ? 0.42 : 0.4)
    if (kind === 'wheat') wheat(s, xa, xb, za)
    return
  }
  if (kind === 'litter') {
    const bits = Array.from({ length: Math.round((xb - xa) / 3.4) }, () => s.at(s.between(xa, xb), s.between(za, Math.min(zb, 90))))
    s.dots(bits, 1.3, WASH.fawn, 0.45)
    s.dots(bits.map(([x, y]) => [x + s.jit(9), y + s.jit(3)]), 1.1, WASH.straw, 0.6)
  }
  // Folds and damper spots, so that the grass is not one flat colour.
  if (xb - xa > 60) for (let i = 0; i < (xb - xa) / 90; i++) {
    const [x, z, l] = [s.between(xa + 25, xb - 25), s.between(za + 6, 80), s.between(18, 42)]
    s.wash([s.at(Math.max(xa, x - l), z), s.at(x, z - 3), s.at(Math.min(xb, x + l), z + 1), s.at(x + l * 0.3, z + 9), s.at(x - l * 0.4, z + 8)], WASH.grassDark, 0.3, { loose: 1.5, edge: 0 })
  }
  tufts(s, xa, xb, za, Math.min(zb, 110), kind === 'meadow' ? 1.5 : 1)
  if (kind === 'meadow') for (const [hue, n] of [[WASH.mango, 0.05], [PAPER, 0.06], [WASH.plum, 0.03]] as const) {
    s.dots(Array.from({ length: Math.round((xb - xa) * n * 2) }, () => { const z = s.between(za + 1, 70); return s.at(s.between(xa, xb), z, 3 * s.scale(z)) }), 1, hue, 0.9)
  }
}

/** Blades of grass, in threes, thinner as they stand further back. */
function tufts(s: Sheet, xa: number, xb: number, za: number, zb: number, thick = 1) {
  const near: Pt[][] = []
  const far: Pt[][] = []
  for (let i = 0; i < ((xb - xa) / 4.2) * thick; i++) {
    const z = za + (zb - za) * s.r() ** 1.6
    const [x, y] = s.at(s.between(xa, xb), z)
    const h = s.between(3, 5.5) * s.scale(z)
    for (const lean of [-1.6, 0.2, 1.7]) (z < 30 ? near : far).push([[x, y], [x + lean * 0.8 * s.scale(z) + s.jit(0.4), y - h * (lean > 1 ? 0.7 : 1)]])
  }
  s.strokes(far, 0.55, WASH.grassDark, 0.5)
  s.strokes(near, 0.8, WASH.grassDark, 0.7)
}

/** Ripe cereals standing along the cut. */
export function wheat(s: Sheet, xa: number, xb: number, z = 0, high = 12) {
  s.seed(xa * 7 + z)
  for (const back of [14, 6, 0]) {
    const stems: Pt[][] = []
    const ears: Pt[][] = []
    for (let x = xa + 1; x < xb - 1; x += 2.6) {
      const [px, py] = s.at(x + s.jit(0.8), z + back)
      const h = high * s.scale(z + back) * s.between(0.85, 1.1)
      const lean = s.jit(1.2) + (s.flood ? 1.8 : 0.8)
      stems.push([[px, py], [px + lean * 0.3, py - h * 0.6], [px + lean, py - h]])
      ears.push([[px + lean, py - h], [px + lean * 1.8, py - h - 3.2 * s.scale(back)]])
    }
    s.strokes(stems, 0.7, WASH.mud, 0.55)
    s.strokes(ears, 1.9, WASH.mango, back ? 0.45 : 0.7)
  }
}

/** The earth cut open along the front: topsoil, subsoil, the first stones, and the ink of the ground line. */
export function earth(s: Sheet, { top = 9, xa = -10, xb = W + 10, color = WASH.earth, stones = 1 }: { top?: number; xa?: number; xb?: number; color?: string; stones?: number } = {}) {
  s.seed(33 + xa)
  const xs = Array.from({ length: Math.ceil((xb - xa) / 5) + 1 }, (_, i) => Math.min(xb, xa + i * 5))
  const line = xs.map((x) => [x, s.ground(x)] as Pt)
  const bottom = xs.map((x) => [x, FLOOR + Math.sin(x / 19) * 1.8 + Math.sin(x / 7) * 0.8] as Pt).reverse()
  s.put({ d: `M${[...line, ...bottom].map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, fill: PAPER, o: 1 })
  s.wash([...line, ...bottom], WASH.subsoil, 0.55, { loose: 0.6, sharp: true })
  s.wash([...xs.map((x) => [x, Math.max(s.ground(x) + top + 6, FLOOR - 17 + Math.sin(x / 31) * 4)] as Pt), ...bottom], WASH.rock, 0.3, { loose: 1.5 })
  s.wash([...line, ...xs.map((x) => [x, s.ground(x) + top + Math.sin(x / 9) * 1.4 + s.jit(1)] as Pt).reverse()], color, 0.72, { loose: 0.6, sharp: true, edge: 0.3 })
  const slabs: Pt[][] = []
  for (let i = 0; i < ((xb - xa) / 17) * stones; i++) {
    const x = s.between(xa, xb)
    const y = s.between(Math.max(s.ground(x) + top + 11, FLOOR - 21), FLOOR - 4)
    const w = s.between(3, 7)
    if (y > FLOOR - 2) continue
    const slab: Pt[] = [[x - w, y + 1], [x - w * 0.6, y - 2], [x + w * 0.5, y - 2.4], [x + w, y], [x + w * 0.4, y + 2]]
    s.wash(slab, WASH.stone, 0.32, { loose: 0.5, edge: 0 })
    slabs.push([...slab, slab[0]])
  }
  s.strokes(slabs, 0.6, INK, 0.42)
  s.dots(Array.from({ length: Math.round((xb - xa) / 5) }, () => { const x = s.between(xa, xb); return [x, s.ground(x) + s.between(3, top + 8)] as Pt }), 0.6, WASH.bark, 0.55)
  s.pen(line, 1.5, INK, 0.8)
}

/** Grass along the edge of the cut. */
export function fringe(s: Sheet, xa: number, xb: number, high = 4.5, color: string = WASH.grassDark) {
  s.seed(xa * 5 + xb)
  const blades: Pt[][] = []
  for (let x = xa; x < xb; x += 1.9) {
    const y = s.ground(x)
    blades.push([[x, y + 0.5], [x + s.jit(1), y - high * 0.5], [x + s.jit(2.4), y - high * s.between(0.55, 1.15)]])
  }
  s.strokes(blades, 0.8, color, 0.75)
}

/** Where water lies between two x at a level, its shores found on the ground. */
function shores(s: Sheet, level: number, xa: number, xb: number): [number, number] {
  let [a, b] = [xa, xb]
  while (a < xb && s.ground(a) < level) a += 0.5
  while (b > a && s.ground(b) < level) b -= 0.5
  return [a, b]
}

/** Standing water: its surface carried back, level, and its depth seen in the cut. Call after `earth`. */
export function water(s: Sheet, level: number, xa: number, xb: number, { zb = 0, color = WASH.water, depth = 0.62 }: { zb?: number; color?: string; depth?: number } = {}) {
  const [a, b] = shores(s, level, xa, xb)
  if (b - a < 2) return
  s.seed(a + b)
  if (zb) {
    s.wash(s.patch(a, b, 0, zb, level), mix(color, PAPER, 0.28), 0.8, { loose: 0.5, knock: 0.9, sharp: true })
    const ripples: Pt[][] = []
    for (let i = 0; i < (b - a) / 7; i++) {
      const z = 4 + (zb - 6) * s.r()
      const [x, y] = s.at(s.between(a + 6, b - 14), z, 0, level)
      const l = s.between(5, 13) * s.scale(z)
      ripples.push([[x, y], [x + l / 2, y - 0.7], [x + l, y]])
    }
    s.strokes(ripples, 0.7, PAPER, 0.85)
    s.strokes(ripples.filter((_, i) => i % 2).map((l) => l.map(([x, y]) => [x + 3, y + 2] as Pt)), 0.7, color, 0.7)
  }
  const bed: Pt[] = []
  for (let x = b; x > a; x -= 3) bed.push([x, s.ground(x)])
  const face: Pt[] = [[a, level], [b, level], ...bed]
  s.put({ d: `M${face.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, fill: PAPER, o: 0.75 })
  s.wash(face, color, depth, { loose: 0.4, sharp: true })
  s.pen([[a, level], [b, level]], 1.1, mix(color, INK, 0.35), 0.8)
}

/** Where water goes, as an arrow of the brush: thin where it leaves, full where it arrives. */
export function flow(s: Sheet, line: Pt[], color: string = WASH.water, w = 3) {
  s.seed(line[0][0] + line[0][1])
  const last = line.length - 1
  const [tip, from] = [line[last], line[last - 1]]
  const l = Math.hypot(tip[0] - from[0], tip[1] - from[1])
  const [ux, uy] = [(tip[0] - from[0]) / l, (tip[1] - from[1]) / l]
  const neck: Pt = [tip[0] - ux * w * 2.1, tip[1] - uy * w * 2.1]
  const wing = (side: number): Pt => [neck[0] - ux * w * 0.5 - uy * side * w * 1.5, neck[1] - uy * w * 0.5 + ux * side * w * 1.5]
  const d = ribbon([...line.slice(0, last), neck], (i) => (w / 2) * (0.35 + (0.65 * i) / last), [wing(1), tip, wing(-1)])
  if (color !== PAPER) s.put({ d, stroke: PAPER, w: 2.2, o: 0.8 })
  s.put({ d, fill: color, o: 0.95 })
}

/** Water entering the earth: a damp stain, and the arrows that go down. */
export function soak(s: Sheet, xa: number, xb: number, deep = 26, n = 3) {
  s.seed(xa + deep)
  const steps = Math.max(3, Math.round((xb - xa) / 12))
  const xs = Array.from({ length: steps + 1 }, (_, i) => xa + ((xb - xa) * i) / steps)
  s.wash([...xs.map((x) => [x, s.ground(x) + 2] as Pt), ...xs.map((x, i) => [x, Math.min(FLOOR - 3, s.ground(x) + deep * Math.sin((Math.PI * i) / steps) ** 0.5)] as Pt).reverse()], WASH.water, 0.42, { loose: 2.5, edge: 0.3 })
  for (let i = 0; i < n; i++) {
    const x = xa + ((xb - xa) * (i + 0.5)) / n + s.jit(2)
    const y = s.ground(x) + 4
    const end = Math.min(FLOOR - 5, y + deep * s.between(0.55, 0.8))
    flow(s, [[x, y], [x + 1.4, (y + end) / 2], [x, end]], WASH.water, 2.4)
  }
}

/** Water running over the ground, thin: blue where it is clean, brown where it carries the field away. */
export function runoff(s: Sheet, xa: number, xb: number, color: string, thick = 3, film = true) {
  s.seed(xa + thick)
  const xs = Array.from({ length: Math.ceil((xb - xa) / 8) + 1 }, (_, i) => Math.min(xb, xa + i * 8))
  s.wash([...xs.map((x, i) => [x, s.ground(x) - thick * (0.6 + 0.5 * Math.sin(i * 1.3) ** 2)] as Pt), ...xs.map((x) => [x, s.ground(x) + 0.4] as Pt).reverse()], color, 0.85, { loose: 0.4 })
  if (!film) return
  const threads: Pt[][] = []
  for (let i = 0; i < (xb - xa) / 6; i++) {
    const z = s.between(2, 60)
    const x = s.between(xa, xb - 14)
    threads.push([s.at(x, z), s.at(x + 6, z + s.jit(1.5)), s.at(x + 13, z)])
  }
  s.strokes(threads, 1.5, color, 0.6)
}
