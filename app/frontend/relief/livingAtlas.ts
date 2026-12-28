// The painted sprays of the plants drawn branch by branch (livingModels.ts):
// one sheet of cells, painted in the browser the first time a plant needs
// it, so that nothing is downloaded. Leaves are painted in light greys (the
// plant's own green, or its autumn colour, tints them in the shader), with a
// lit half, a shaded half and pale veins, as in a watercolour of a leaf.

import type { FlowerKind, LeafKind } from './leafKinds.ts'

export type AtlasCell = LeafKind | FlowerKind | 'berries' | 'twigs' | 'bark' | 'plain'

/** Cells in reading order; each is one spray, its stem entering at the bottom middle. */
export const ATLAS_CELLS: readonly AtlasCell[] = [
  'oval', 'round', 'lance', 'willow', 'pinnate', 'palm',
  'lobed', 'tiny', 'trefoil', 'needle', 'scale', 'blade',
  'big', 'fern', 'herb', 'blossom', 'umbel', 'catkin',
  'daisy', 'spike', 'berries', 'twigs', 'bark', 'plain',
]
export const ATLAS_COLUMNS = 6
export const ATLAS_ROWS = 4
/** Side of a cell, in pixels. */
export const ATLAS_CELL = 384

/** A cell's corner and size in the sheet (0–1, v downwards), a hair inside its border. */
export function cellBox(cell: AtlasCell): { u: number; v: number; du: number; dv: number } {
  const index = ATLAS_CELLS.indexOf(cell)
  const inset = 2 / ATLAS_CELL
  return {
    u: ((index % ATLAS_COLUMNS) + inset) / ATLAS_COLUMNS,
    v: (Math.floor(index / ATLAS_COLUMNS) + inset) / ATLAS_ROWS,
    du: (1 - 2 * inset) / ATLAS_COLUMNS,
    dv: (1 - 2 * inset) / ATLAS_ROWS,
  }
}

type Context = CanvasRenderingContext2D
type Random = () => number

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const UP = -Math.PI / 2
/** Every cell is painted on a square of this side, whatever its size in pixels. */
const C = 512

function random(seed: number): Random {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const grey = (v: number) => {
  const n = Math.round(Math.min(255, Math.max(0, v)))
  return `rgb(${n},${n},${n})`
}

function trace(ctx: Context, points: [number, number][]) {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

function stroke(ctx: Context, x0: number, y0: number, x1: number, y1: number, width: number, colour = 'rgb(120,104,84)', bend = 6) {
  ctx.strokeStyle = colour
  ctx.lineCap = 'round'
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2, x1, y1)
  ctx.stroke()
}

type Blade = { teeth?: number; tip?: number; light?: number; lobes?: number }

/** One leaf from (x, y), `length` long towards `angle`: outline, wash, veins. */
function blade(ctx: Context, r: Random, x: number, y: number, angle: number, length: number, width: number, { teeth = 0, tip = 0.8, light = 0, lobes = 0 }: Blade = {}) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const steps = lobes ? 40 : 22
  const side = (s: number) => Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const t = i / steps
    let w = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, tip))), 0.85) * width * 0.5
    if (lobes) w *= 0.66 + 0.34 * Math.cos(t * lobes * Math.PI * 2 + Math.PI)
    if (teeth && i % 2) w += teeth * width * Math.sin(Math.PI * t)
    return [t * length, s * w]
  })
  trace(ctx, [...side(1), ...side(-1).reverse()])
  ctx.fillStyle = grey(168 + light + r() * 34)
  ctx.fill()
  ctx.clip()
  // One half in the light, the other in its own shade, as a folded leaf.
  ctx.fillStyle = 'rgba(255,255,235,.30)'
  ctx.fillRect(0, -width, length, width)
  ctx.fillStyle = 'rgba(20,30,50,.17)'
  ctx.fillRect(0, 0, length, width)
  // A pool of colour that dried darker towards the stalk.
  const pool = ctx.createRadialGradient(length * 0.12, 0, 0, length * 0.12, 0, length * 0.6)
  pool.addColorStop(0, 'rgba(15,25,30,.34)')
  pool.addColorStop(1, 'rgba(15,25,30,0)')
  ctx.fillStyle = pool
  ctx.fillRect(0, -width, length, width * 2)
  ctx.strokeStyle = 'rgba(255,255,230,.42)'
  if (width > 26) {
    ctx.lineWidth = Math.max(1, width * 0.028)
    for (let i = 1; i < 7; i++) {
      const t = i / 7.5
      for (const s of [1, -1]) {
        ctx.beginPath()
        ctx.moveTo(t * length, 0)
        ctx.quadraticCurveTo((t + 0.08) * length, s * width * 0.2, (t + 0.17) * length, s * width * 0.46)
        ctx.stroke()
      }
    }
  }
  ctx.lineWidth = Math.max(1.4, width * 0.055)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(length * 0.97, 0)
  ctx.stroke()
  ctx.restore()
}

/** A leaf with fingers (a maple, a vine, a currant), its stalk at (x, y). */
function palm(ctx: Context, r: Random, x: number, y: number, angle: number, size: number, light: number) {
  for (const [turn, reach] of [[-1.75, 0.5], [1.75, 0.5], [-0.9, 0.82], [0.9, 0.82], [0, 1]]) {
    blade(ctx, r, x, y, angle + turn, size * reach, size * 0.5, { teeth: 0.09, tip: 0.72, light })
  }
}

/** Side twigs carrying alternate leaves: `leaf` paints one, larger ones towards the light. */
function leafySpray(ctx: Context, r: Random, perTwig: number, size: number, leaf: (x: number, y: number, angle: number, length: number, i: number) => void) {
  const leaves: [number, number, number, number, number][] = []
  for (const [turn, reach, from] of [[0, 0.98, 0], [-0.62, 0.72, 0.18], [0.62, 0.72, 0.24], [-0.95, 0.5, 0.05], [0.95, 0.5, 0.1]]) {
    const x0 = C / 2
    const y0 = C * (0.98 - from)
    const a = UP + turn
    const length = C * reach * 0.86 - C * from * 0.3
    const x1 = x0 + Math.cos(a) * length * 0.8
    const y1 = y0 + Math.sin(a) * length * 0.8
    stroke(ctx, x0, y0, x1, y1, 5)
    const n = turn === 0 ? perTwig : Math.round(perTwig * 0.67)
    for (let i = 0; i < n; i++) {
      const t = 0.22 + (i / (n - 1)) * 0.78
      const last = i === n - 1
      leaves.push([lerp(x0, x1, t), lerp(y0, y1, t), a + (last ? 0 : (i % 2 ? 1 : -1) * (0.75 + r() * 0.35)), C * size * (0.85 + r() * 0.3), i])
    }
  }
  leaves.sort(() => r() - 0.5)
  for (const [x, y, a, l, i] of leaves) leaf(x, y, a, l, i)
}

/** Stalks fanning from the stem, leaflets in pairs along each. */
function pinnate(ctx: Context, r: Random, fronds: [number, number][], pairs: number, leaflet: number, slim: number) {
  for (const [turn, reach] of fronds) {
    const a = UP + turn + (r() - 0.5) * 0.12
    const x0 = C / 2
    const y0 = C * 0.97
    const length = C * reach * 0.76
    stroke(ctx, x0, y0, x0 + Math.cos(a) * length, y0 + Math.sin(a) * length, 4)
    for (let p = 0; p < pairs; p++) {
      const t = 0.3 + (p / pairs) * 0.7
      // Shorter towards both ends of the stalk, as on a fern.
      const l = C * leaflet * (0.62 + 0.38 * Math.sin(Math.PI * (0.2 + 0.7 * t)))
      for (const s of [-1, 1]) blade(ctx, r, x0 + Math.cos(a) * length * t, y0 + Math.sin(a) * length * t, a + s * (1.05 - 0.25 * t), l, l * slim, { tip: 0.9, light: p * 4 })
    }
    blade(ctx, r, x0 + Math.cos(a) * length * 0.98, y0 + Math.sin(a) * length * 0.98, a, C * leaflet * 1.1, C * leaflet * slim * 1.1, { light: 14 })
  }
}

function petals(ctx: Context, r: Random, x: number, y: number, radius: number, count: number, slim: number, heart: number) {
  const turn = r() * 7
  for (let p = 0; p < count; p++) {
    const b = turn + (p / count) * Math.PI * 2
    ctx.fillStyle = grey(236 + r() * 19)
    ctx.beginPath()
    ctx.ellipse(x + Math.cos(b) * radius * 0.55, y + Math.sin(b) * radius * 0.55, radius * 0.6, radius * slim, b, 0, 7)
    ctx.fill()
    ctx.strokeStyle = 'rgba(130,120,125,.3)'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.fillStyle = 'rgb(214,186,96)'
  ctx.beginPath()
  ctx.arc(x, y, radius * heart, 0, 7)
  ctx.fill()
}

/** Spots spread like sunflower seeds in a disc round (x, y). */
function seeds(count: number, x: number, y: number, radius: number, draw: (x: number, y: number, i: number) => void) {
  for (let i = 0; i < count; i++) {
    const d = Math.sqrt((i + 0.4) / count) * radius
    draw(x + Math.cos(i * 2.4) * d, y + Math.sin(i * 2.4) * d, i)
  }
}

const PAINT: Record<AtlasCell, (ctx: Context, r: Random) => void> = {
  oval: (ctx, r) => leafySpray(ctx, r, 9, 0.2, (x, y, a, l, i) => blade(ctx, r, x, y, a, l, l * 0.62, { teeth: 0.035, light: (i % 3) * 9 })),
  round: (ctx, r) => leafySpray(ctx, r, 7, 0.24, (x, y, a, l, i) => blade(ctx, r, x, y, a, l, l * 0.92, { teeth: 0.04, tip: 0.68, light: (i % 3) * 9 })),
  lance(ctx, r) {
    // Long toothed leaves, alternate, falling back along the shoot.
    stroke(ctx, C / 2, C, C / 2, C * 0.2, 7)
    for (let i = 0; i < 13; i++) {
      const t = i / 12
      const l = C * (0.44 - t * 0.12)
      blade(ctx, r, C / 2, C * (0.95 - t * 0.7), UP + (i === 12 ? 0 : (i % 2 ? 1 : -1) * (1.25 - t * 0.55 + r() * 0.15)), l, l * 0.33, { teeth: 0.09, tip: 0.85, light: t * 22 })
    }
  },
  willow: (ctx, r) => leafySpray(ctx, r, 12, 0.22, (x, y, a, l, i) => blade(ctx, r, x, y, a * 0.6 + UP * 0.4, l, l * 0.23, { tip: 0.9, light: (i % 3) * 12 })),
  pinnate: (ctx, r) => pinnate(ctx, r, [[-1.05, 0.62], [1.05, 0.62], [-0.5, 0.82], [0.52, 0.82], [0, 0.95]], 4, 0.19, 0.46),
  palm: (ctx, r) => leafySpray(ctx, r, 5, 0.23, (x, y, a, l, i) => palm(ctx, r, x, y, a, l, (i % 3) * 10)),
  lobed: (ctx, r) => leafySpray(ctx, r, 8, 0.23, (x, y, a, l, i) => blade(ctx, r, x, y, a, l, l * 0.72, { lobes: 4, tip: 1.15, light: (i % 3) * 9 })),
  tiny: (ctx, r) => leafySpray(ctx, r, 15, 0.115, (x, y, a, l, i) => blade(ctx, r, x, y, a, l, l * 0.58, { light: (i % 3) * 12 })),
  trefoil(ctx, r) {
    leafySpray(ctx, r, 5, 0.2, (x, y, a, l, i) => {
      for (const turn of [-1.15, 1.15, 0]) blade(ctx, r, x + Math.cos(a) * l * 0.25, y + Math.sin(a) * l * 0.25, a + turn, l * (turn ? 0.78 : 0.95), l * 0.6, { teeth: 0.07, light: (i % 3) * 10 })
    })
  },
  needle(ctx, r) {
    for (const [turn, reach, from] of [[0, 0.95, 0], [-0.6, 0.62, 0.16], [0.6, 0.62, 0.2], [-0.62, 0.42, 0.42], [0.62, 0.42, 0.46], [-0.75, 0.45, 0.02], [0.75, 0.45, 0.04]]) {
      const a = UP + turn
      const y0 = C * (0.98 - from)
      const length = C * reach * 0.9
      stroke(ctx, C / 2, y0, C / 2 + Math.cos(a) * length, y0 + Math.sin(a) * length, 6)
      for (let i = 0; i < 62 * reach; i++) {
        const t = i / (62 * reach)
        for (const s of [-1, 1]) {
          const b = a + s * (0.8 + r() * 0.25)
          const l = C * 0.085 * (1 - t * 0.35)
          const x = C / 2 + Math.cos(a) * length * t
          const y = y0 + Math.sin(a) * length * t
          stroke(ctx, x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, 6, grey(140 + r() * 90), 0)
        }
      }
    }
  },
  scale(ctx, r) {
    const branch = (x: number, y: number, a: number, length: number, depth: number) => {
      const x1 = x + Math.cos(a) * length
      const y1 = y + Math.sin(a) * length
      stroke(ctx, x, y, x1, y1, 15 - depth * 3, grey(135 + depth * 28 + r() * 40), 0)
      if (depth > 1) return
      const n = depth ? 6 : 9
      for (let i = 1; i <= n; i++) branch(lerp(x, x1, i / n), lerp(y, y1, i / n), a + (i % 2 ? 1 : -1) * (0.5 + r() * 0.2), length * (0.42 - 0.2 * (i / n)), depth + 1)
    }
    for (const [turn, reach] of [[-0.5, 0.7], [0.5, 0.7], [0, 0.9]]) branch(C / 2, C * 0.98, UP + turn, C * reach, 0)
  },
  blade(ctx, r) {
    for (let i = 0; i < 24; i++) {
      const lean = ((i + 0.5) / 24 - 0.5) * 1.5
      const length = C * (0.95 - Math.abs(lean) * 0.35) * (0.8 + r() * 0.2)
      const x0 = C / 2 + lean * C * 0.12
      const width = 9 + r() * 5
      const tipX = x0 + Math.sin(lean) * length * 0.62
      const tipY = C - Math.cos(lean * 0.7) * length
      ctx.fillStyle = grey(140 + r() * 85)
      ctx.beginPath()
      ctx.moveTo(x0 - width / 2, C)
      ctx.quadraticCurveTo(x0 - width / 2 + lean * 20, C - length * 0.6, tipX, tipY)
      ctx.quadraticCurveTo(x0 + width / 2 + lean * 20, C - length * 0.55, x0 + width / 2, C)
      ctx.fill()
    }
  },
  big(ctx, r) {
    // One broad crinkled leaf, its stalk at the bottom.
    const points = Array.from({ length: 91 }, (_, i): [number, number] => {
      const a = (i / 90) * Math.PI * 2
      const heart = 0.36 + 0.1 * Math.cos(a) - 0.19 * Math.pow(Math.max(0, -Math.cos(a)), 7)
      const wave = 1 + 0.045 * Math.sin(a * 13) + 0.03 * Math.sin(a * 7 + 1)
      return [C / 2 + Math.sin(a) * heart * wave * C * 1.04, C * 0.56 - Math.cos(a) * heart * wave * C * 1.13]
    })
    trace(ctx, points)
    ctx.fillStyle = 'rgb(188,190,184)'
    ctx.fill()
    ctx.clip()
    for (let i = 0; i < 220; i++) {
      const x = r() * C
      const y = r() * C
      const radius = 10 + r() * 26
      const patch = ctx.createRadialGradient(x, y, 0, x, y, radius)
      patch.addColorStop(0, r() < 0.5 ? 'rgba(20,35,35,.20)' : 'rgba(255,255,230,.24)')
      patch.addColorStop(1, 'rgba(128,128,128,0)')
      ctx.fillStyle = patch
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    for (const [a, reach] of [[0, 0.78], [-0.52, 0.66], [0.52, 0.66], [-1.05, 0.5], [1.05, 0.5]]) {
      const x = (t: number) => C / 2 + Math.sin(a) * reach * C * t
      const y = (t: number) => C * 0.86 - Math.cos(a) * reach * C * t
      for (let k = 0; k < 9; k++) {
        stroke(ctx, x(k / 9), y(k / 9), x((k + 1) / 9), y((k + 1) / 9), 11 * (1 - k / 10), 'rgba(245,242,215,.7)', 0)
        if (k > 1) for (const s of [-1, 1]) stroke(ctx, x(k / 9), y(k / 9), x(k / 9) + Math.sin(a + s * 0.8) * C * 0.13, y(k / 9) - Math.cos(a + s * 0.8) * C * 0.13, 3, 'rgba(245,240,210,.5)', 0)
      }
    }
  },
  fern: (ctx, r) => pinnate(ctx, r, [[-0.75, 0.7], [0.75, 0.7], [-0.36, 0.95], [0.36, 0.95], [0, 1.1]], 13, 0.115, 0.34),
  herb(ctx, r) {
    // An upright stem, leaves in opposite pairs, smaller towards the top.
    for (const [x0, lean, reach] of [[0.5, -0.2, 0.78], [0.5, 0.22, 0.74], [0.5, 0, 0.95]]) {
      const x = (t: number) => C * x0 + Math.sin(lean) * C * reach * t
      const y = (t: number) => C - Math.cos(lean) * C * reach * t
      stroke(ctx, x(0), y(0), x(0.95), y(0.95), 6, grey(150))
      for (let i = 0; i < 8; i++) {
        const t = 0.12 + (i / 8) * 0.84
        const l = C * (0.23 - t * 0.12)
        for (const s of [-1, 1]) blade(ctx, r, x(t), y(t), UP + lean + s * (1.15 - t * 0.35), l, l * 0.52, { teeth: 0.05, light: t * 26 })
      }
      blade(ctx, r, x(0.93), y(0.93), UP + lean, C * 0.07, C * 0.045, { light: 30 })
    }
  },
  blossom: (ctx, r) => seeds(15, C / 2, C / 2, C * 0.36, (x, y) => petals(ctx, r, x, y, C * 0.085, 5, 0.44, 0.2)),
  umbel(ctx, r) {
    seeds(26, C / 2, C * 0.4, C * 0.34, (x, y) => stroke(ctx, C / 2, C * 0.98, x, y, 3, grey(150), 0))
    seeds(34, C / 2, C * 0.4, C * 0.36, (x, y) => petals(ctx, r, x, y, C * 0.055, 5, 0.44, 0.2))
  },
  catkin(ctx, r) {
    for (let k = 0; k < 7; k++) {
      const a = UP + (k - 3) * 0.33
      const length = C * (0.62 + r() * 0.25)
      for (let i = 0; i < 46; i++) {
        const t = i / 46
        const bend = t * t * 0.5 * Math.sign(k - 3 || 1)
        ctx.fillStyle = grey(205 + r() * 48)
        ctx.beginPath()
        ctx.arc(C / 2 + Math.cos(a + bend) * length * t + (r() - 0.5) * 12, C * 0.96 + Math.sin(a + bend) * length * t + (r() - 0.5) * 12, 7 + r() * 5, 0, 7)
        ctx.fill()
      }
    }
  },
  daisy(ctx, r) {
    const heads: [number, number, number][] = [[0.5, 0.2, 0.15], [0.24, 0.34, 0.12], [0.77, 0.36, 0.12], [0.4, 0.5, 0.1], [0.66, 0.56, 0.09]]
    for (const [x, y] of heads) stroke(ctx, C / 2, C, x * C, y * C, 5, grey(150))
    for (const [x, y, radius] of heads) petals(ctx, r, x * C, y * C, radius * C, 13, 0.16, 0.34)
  },
  spike(ctx, r) {
    for (const [lean, reach] of [[-0.3, 0.8], [0.32, 0.76], [0, 0.96]]) {
      const length = C * reach
      stroke(ctx, C / 2, C, C / 2 + Math.sin(lean) * length, C - Math.cos(lean) * length, 5, grey(150), 0)
      for (let i = 0; i < 80; i++) {
        const t = 0.4 + (i / 80) * 0.6
        const spread = C * 0.05 * (1.15 - (t - 0.4) * 1.4)
        ctx.fillStyle = grey(190 + r() * 65)
        ctx.beginPath()
        ctx.arc(C / 2 + Math.sin(lean) * length * t + (r() - 0.5) * 2 * spread, C - Math.cos(lean) * length * t, 8 + r() * 6 * (1.4 - t), 0, 7)
        ctx.fill()
      }
    }
  },
  berries(ctx) {
    // Hanging: the stalk is at the top of the cell.
    seeds(17, C / 2, C * 0.55, C * 0.32, (x, y) => stroke(ctx, C / 2, C * 0.03, x, y, 4, grey(130)))
    seeds(17, C / 2, C * 0.55, C * 0.32, (x, y) => {
      const radius = C * 0.082
      const ball = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, 0, x, y, radius)
      ball.addColorStop(0, grey(255))
      ball.addColorStop(0.4, grey(205))
      ball.addColorStop(1, grey(115))
      ctx.fillStyle = ball
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 7)
      ctx.fill()
    })
  },
  twigs(ctx, r) {
    const grow = (x: number, y: number, a: number, length: number, width: number, depth: number) => {
      const x1 = x + Math.cos(a) * length
      const y1 = y + Math.sin(a) * length
      stroke(ctx, x, y, x1, y1, width, grey(depth ? 205 : 175), (r() - 0.5) * length * 0.15)
      if (depth) return
      for (let i = 0; i < 7; i++) {
        const t = 0.25 + (i / 7) * 0.7
        grow(lerp(x, x1, t), lerp(y, y1, t), a + (i % 2 ? 1 : -1) * (0.55 + r() * 0.4), length * (0.58 - t * 0.25), width * 0.7, 1)
      }
    }
    grow(C / 2, C * 0.98, UP, C * 0.86, 13, 0)
  },
  bark(ctx, r) {
    ctx.fillStyle = grey(205)
    ctx.fillRect(0, 0, C, C)
    for (let i = 0; i < 420; i++) {
      const v = Math.round(r() < 0.6 ? 90 + r() * 60 : 225 + r() * 30)
      const x = r() * C
      const y = r() * C
      const length = 40 + r() * 130
      // Drawn twice across the edge, so that the bark closes round the trunk.
      for (const shift of [-C, 0, C]) stroke(ctx, x + shift, y, x + shift + (r() - 0.5) * 16, y + length, 3 + r() * 10, `rgba(${v},${v},${v},.35)`, 0)
    }
  },
  plain(ctx) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, C, C)
  },
}

/** The painted sheet: RGBA pixels, first row on top. */
export type AtlasSheet = { data: Uint8Array; width: number; height: number }

let sheet: AtlasSheet | null = null
let canvas: HTMLCanvasElement | null = null
let painted = 0

/**
 * Paints the next cell of the sheet (a few milliseconds), so that a caller
 * can spread the work between two images. Returns the sheet once all of them
 * are there, kept for the life of the page; null before that.
 */
export function paintAtlas(): AtlasSheet | null {
  if (sheet) return sheet
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = ATLAS_COLUMNS * ATLAS_CELL
    canvas.height = ATLAS_ROWS * ATLAS_CELL
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  if (painted < ATLAS_CELLS.length) {
    ctx.save()
    ctx.translate((painted % ATLAS_COLUMNS) * ATLAS_CELL, Math.floor(painted / ATLAS_COLUMNS) * ATLAS_CELL)
    ctx.scale(ATLAS_CELL / C, ATLAS_CELL / C)
    ctx.beginPath()
    ctx.rect(0, 0, C, C)
    ctx.clip()
    PAINT[ATLAS_CELLS[painted]](ctx, random(painted * 97 + 11))
    ctx.restore()
    painted++
    return null
  }
  const { width, height } = canvas
  const pixels = ctx.getImageData(0, 0, width, height).data
  // Under the transparent pixels, the spray's middle grey: seen from afar,
  // the averaged pixels keep no dark rim.
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3]
    if (alpha === 255) continue
    const share = alpha / 255
    for (let k = 0; k < 3; k++) pixels[i + k] = pixels[i + k] * share + 172 * (1 - share)
  }
  sheet = { data: new Uint8Array(pixels.buffer), width, height }
  canvas = null
  return sheet
}
