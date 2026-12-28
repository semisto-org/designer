import { INK, PAPER, WASH, mix } from './palette'
import { points, type Pt, type Sheet } from './sheet'

/** A part of a figure: its points, its wash (or 'ink' for a line), and how strong. */
type Part = [pts: string, color: string, o?: number]
type Figure = { high: number; wide: number; parts: Part[] }

const COW_LEGS: Part[] = [
  ['63 36 70 36 69 50 68 62 64 62 64 50', WASH.patch, 0.5], ['22 38 30 38 28 50 27 62 23 62 23 50', WASH.patch, 0.5],
]
const COW_MARKS: Part[] = [
  ['69 34 78 33 77 48 77 63 72 63 72 50', WASH.hide], ['10 28 24 34 22 44 18 50 19 63 14 63 13 50 9 42', WASH.hide],
  ['26 41 34 41 33 46 28 47', WASH.blossom, 0.7],
  ['28 15 45 15 48 25 40 33 30 29', WASH.patch, 0.85], ['59 15 70 14 75 23 66 31 57 25', WASH.patch, 0.85], ['9 20 16 17 18 26 12 32 8 27', WASH.patch, 0.8],
  ['9 18 5 26 6 40 4 47', 'ink'],
]

/** Drawn on a small grid, feet on the bottom line, all looking to the right. */
const FIGURES = {
  cow: { high: 64, wide: 100, parts: [
    ...COW_LEGS, ['10 17 24 14 42 15 60 14 71 12 80 7 88 5 94 9 99 17 97 21 91 21 86 20 82 27 79 36 71 40 56 42 40 43 28 41 17 42 10 34 8 25', WASH.hide], ...COW_MARKS,
    ['86 5 92 7 94 13 88 14', WASH.patch, 0.85], ['85 8 79 5 78 9', 'ink'], ['90 11 91 11.5', 'ink'],
  ] },
  grazing: { high: 64, wide: 100, parts: [
    ...COW_LEGS, ['10 17 24 14 42 15 60 14 72 14 81 21 88 33 93 47 96 57 92 62 86 59 83 49 78 41 71 40 56 42 40 43 28 41 17 42 10 34 8 25', WASH.hide], ...COW_MARKS,
    ['85 42 91 43 93 52 87 53', WASH.patch, 0.85], ['85 41 79 42 80 46', 'ink'],
  ] },
  sheep: { high: 40, wide: 60, parts: [
    ['13 26 17 26 16 40 13 40', INK, 0.7], ['20 27 24 27 23 40 20 40', INK, 0.55], ['33 27 37 27 36 40 33 40', INK, 0.55], ['40 26 44 26 43 40 40 40', INK, 0.7],
    ['4 16 7 9 13 9 17 4 24 6 30 3 36 6 42 5 46 11 48 17 45 23 40 28 33 27 27 31 20 28 13 30 8 25 4 23', PAPER, 1],
    ['12 24 22 26 34 24 45 18 45 23 40 28 33 27 27 31 20 28 13 30 8 25', WASH.stone, 0.4],
    ['44 8 50 6 55 10 60 18 57 22 51 20 46 17', INK, 0.75], ['47 9 42 9 43 12', 'ink'],
  ] },
  deer: { high: 80, wide: 80, parts: [
    ['49 44 53 44 50 60 53 79 51 79 47 60', WASH.bark, 0.6], ['22 44 28 46 28 57 32 66 32 79 30 79 28 67 22 57', WASH.bark, 0.6],
    ['11 38 20 33 38 34 50 32 56 26 60 15 62 9 67 6 72 8 79 14 77 18 70 18 66 28 62 40 56 48 42 48 28 49 18 51 11 46', WASH.fawn, 0.95],
    ['54 43 60 42 59 60 62 79 59 79 56 61', WASH.fawn, 0.95], ['11 40 25 44 21 56 24 66 21 79 18 79 19 67 13 55', WASH.fawn, 0.95],
    ['10 38 15 37 16 45 11 47', PAPER, 0.95], ['66 8 60 1 62 9', WASH.fawn, 0.9],
    ['68 6 67 -4 71 -10', 'ink'], ['67 -3 63 -7', 'ink'], ['71 6 73 -3 76 -8', 'ink'], ['71 11 72 11.4', 'ink'],
  ] },
  hedgehog: { high: 22, wide: 40, parts: [
    ['26 11 33 12 40 18 35 21 26 21', WASH.fawn, 0.7], ['3 21 3 11 10 3 21 1 30 7 32 15 28 21', WASH.bark, 0.8],
    ['5 13 1 9', 'ink'], ['8 8 4 3', 'ink'], ['13 5 10 -1', 'ink'], ['19 4 18 -3', 'ink'], ['25 6 27 -1', 'ink'], ['11 12 8 7', 'ink'], ['17 11 15 5', 'ink'], ['23 12 23 6', 'ink'], ['29 11 32 6', 'ink'],
    ['36 15.6 36.8 16', 'ink'], ['9 21 9 23', 'ink'], ['25 21 25 23', 'ink'],
  ] },
  robin: { high: 20, wide: 24, parts: [
    ['10 16 9 21', 'ink'], ['13 16 13 21', 'ink'], ['5 13 -5 18 -3 20 8 16', WASH.bark, 0.8],
    ['3 13 8 8 13 3 18 2 22 5 21 10 18 15 12 17 6 17', WASH.bark, 0.75], ['15 6 21 5 20 11 16 15 13 12', WASH.mango, 0.95], ['22 5 26 6', 'ink'],
  ] },
  heron: { high: 80, wide: 56, parts: [
    ['17 42 18 60 16 80', 'ink'], ['22 42 22 61 25 80', 'ink'],
    ['0 42 8 33 18 28 27 31 30 37 22 44 10 44', WASH.night, 0.6], ['26 33 32 25 27 17 29 8 34 4 37 7 33 11 32 17 36 25 30 37', PAPER, 1],
    ['26 33 32 25 27 17 29 8 34 4', 'ink'], ['36 6 52 10', 'ink'], ['33 4 25 5 20 9', 'ink'], ['30 37 36 25 32 17 34 10', 'ink'],
  ] },
  person: { high: 60, wide: 24, parts: [
    ['7 35 12 35 11 47 11 60 7 60 6 48', INK, 0.7], ['12 35 18 34 18 46 20 60 16 60 14 48', INK, 0.8],
    ['7 14 12 11 17 14 19 26 18 37 6 37 6 24', WASH.red, 0.8], ['16 15 21 23 24 30', 'ink'], ['8 6 9 2 13 1 16 4 16 8 12 11 9 10', WASH.wall, 1], ['7 4 10 0 15 1 18 4 12 3', WASH.bark, 0.8],
  ] },
  picker: { high: 60, wide: 34, parts: [
    ['7 35 12 35 11 47 11 60 7 60 6 48', INK, 0.7], ['12 35 18 34 18 46 20 60 16 60 14 48', INK, 0.8],
    ['7 14 12 11 17 14 19 26 18 37 6 37 6 24', WASH.plum, 0.75], ['16 15 23 14 30 6', 'ink'], ['15 18 23 19 31 14', 'ink'], ['8 6 9 2 13 1 16 4 16 8 12 11 9 10', WASH.wall, 1], ['4 4 9 0 15 0 20 3 12 3', WASH.straw, 1],
  ] },
  digger: { high: 50, wide: 46, parts: [
    ['8 26 14 25 13 38 14 50 10 50 9 38', INK, 0.7], ['14 26 20 25 21 38 23 50 19 50 17 38', INK, 0.8],
    ['8 26 10 14 18 8 25 9 26 15 20 20 20 28 9 29', WASH.night, 0.8], ['24 13 30 20 33 26', 'ink'], ['24 26 45 49 49 46', 'ink'], ['25 4 29 1 33 4 33 9 29 12 25 9', WASH.wall, 1], ['22 5 27 -1 33 0 37 5', WASH.straw, 1],
  ] },
  umbrella: { high: 72, wide: 32, parts: [
    ['11 47 16 47 15 59 15 72 11 72 10 60', INK, 0.7], ['16 47 22 46 22 58 24 72 20 72 18 60', INK, 0.8],
    ['11 26 16 23 21 26 23 38 22 49 10 49 10 36', WASH.mango, 0.85], ['12 18 13 14 17 13 20 16 20 20 16 23 13 22', WASH.wall, 1], ['20 27 24 32 24 26 23 4', 'ink'],
    ['2 13 8 3 20 -1 34 2 42 12 34 9 28 12 22 9 14 12 8 10', WASH.red, 0.85],
  ] },
  tractor: { high: 70, wide: 100, parts: [
    ['17 1 49 1 53 28 47 44 20 42 13 28', PAPER, 1], ['17 1 49 1 53 28 47 44 20 42 13 28', WASH.sky, 0.6], ['12 -1 52 -1 53 3 12 3', WASH.red, 0.9], ['33 2 34 28', 'ink'], ['16 3 13 28', 'ink'], ['49 3 53 27', 'ink'],
    ['46 25 86 28 92 33 91 49 46 51', WASH.red, 0.85], ['12 28 40 27 46 40 30 36 10 42', WASH.red, 0.85], ['70 27 70 9', 'ink'], ['70 9 74 7', 'ink'], ['82 33 82 45', 'ink'], ['86 33 86 45', 'ink'],
    ['27 27 42 33 48 48 42 63 27 70 12 63 6 48 12 33', INK, 0.8], ['27 38 36 42 37 52 29 58 20 55 17 46 20 41', WASH.straw, 0.95],
    ['80 46 89 50 92 58 88 67 80 70 72 67 68 58 71 50', INK, 0.8], ['80 53 85 56 84 62 79 63 75 59', WASH.straw, 0.95],
  ] },
  front: { high: 70, wide: 54, parts: [
    ['1 26 13 26 13 70 1 70', INK, 0.82], ['41 26 53 26 53 70 41 70', INK, 0.82], ['11 48 43 48 43 56 11 56', INK, 0.6],
    ['11 3 43 3 45 32 9 32', PAPER, 1], ['11 3 43 3 45 32 9 32', WASH.sky, 0.65], ['8 -2 46 -2 47 4 7 4', WASH.red, 0.95], ['27 4 27 26', 'ink'],
    ['15 26 39 26 41 58 13 58', WASH.red, 0.9], ['20 36 34 36 34 52 20 52', INK, 0.55], ['11 4 9 31', 'ink'], ['43 4 45 31', 'ink'],
  ] },
  harvester: { high: 74, wide: 120, parts: [
    ['16 34 34 34 34 72 16 72', INK, 0.85], ['86 34 104 34 104 72 86 72', INK, 0.85],
    ['32 14 88 14 91 56 29 56', WASH.mango, 0.9], ['40 2 80 2 83 32 37 32', PAPER, 1], ['40 2 80 2 83 32 37 32', WASH.sky, 0.7], ['36 -4 84 -4 85 2 35 2', WASH.mango, 0.95], ['60 3 60 31', 'ink'],
    ['1 58 119 58 119 74 1 74', WASH.red, 0.75], ['3 57 117 57', 'ink'], ['3 65 117 65', 'ink'],
    ['14 57 8 73', 'ink'], ['30 57 24 73', 'ink'], ['46 57 40 73', 'ink'], ['62 57 56 73', 'ink'], ['78 57 72 73', 'ink'], ['94 57 88 73', 'ink'], ['110 57 104 73', 'ink'],
  ] },
  spade: { high: 90, wide: 20, parts: [
    ['3 62 17 62 17 80 10 92 3 80', WASH.night, 0.8], ['8.6 6 11.4 6 11.4 63 8.6 63', WASH.straw, 1], ['4 0 16 0 16 7 4 7', WASH.straw, 1],
  ] },
  crate: { high: 14, wide: 26, parts: [
    ['3 3 7 0 12 3 16 0 21 3 23 5 3 5', WASH.red, 0.9], ['1 4 25 4 23 14 3 14', WASH.straw, 1], ['2 9 24 9', 'ink'],
  ] },
  bale: { high: 30, wide: 40, parts: [
    ['8 3 30 3 38 14 32 28 10 30 1 16', WASH.straw, 1], ['6 6 15 3 20 14 17 27 8 29 2 17', WASH.mango, 0.4], ['9 10 13 10 14 18 9 22 6 16', 'ink'],
  ] },
} satisfies Record<string, Figure>

type FigureName = keyof typeof FIGURES

/** A figure standing at x, `high` its height on the sheet at the cut. */
export function figure(s: Sheet, name: FigureName, x: number, high: number, { z = 0, flip = false, up = 0, on }: { z?: number; flip?: boolean; up?: number; on?: Pt } = {}) {
  const { high: grid, wide, parts }: Figure = FIGURES[name]
  const [px, py] = on ?? s.at(x, z, up)
  const k = (high * s.scale(z)) / grid
  s.seed(x + z * 3 + high)
  const place = (text: string) => points(text).map(([a, b]) => [px + (flip ? -1 : 1) * (a - wide / 2) * k, py + (b - grid) * k] as Pt)
  const stout = Math.min(1, 0.45 + high / 60)
  for (const [text, color, o = 0.7] of parts) {
    const pts = place(text)
    if (color === 'ink') { s.strokes([pts], 0.9 * stout, INK, 0.85); continue }
    s.wash(pts, color, o, { loose: 0.25 * stout, knock: 0.95, edge: 0 })
    s.strokes([[...pts, pts[0]]], 0.65 * stout, INK, 0.72)
  }
}

/** Swallows and others far up: two strokes of the pen each. */
export function birds(s: Sheet, at: Pt[], size = 6) {
  s.strokes(at.flatMap(([x, y]) => [[[x - size, y - size * 0.35], [x - size * 0.45, y - size * 0.55], [x, y]], [[x, y], [x + size * 0.5, y - size * 0.62], [x + size, y - size * 0.5]]] as Pt[][]), 1.1, INK, 0.75)
}

/** A house of the Condroz: stone walls, a slate roof, its long side going back. Lit when it rains. */
export function house(s: Sheet, x: number, wide: number, high: number, { z = 0, long = wide * 0.9, y }: { z?: number; long?: number; y?: number } = {}) {
  const k = s.scale(z)
  const [px, py] = s.at(x, z, 0, y ?? s.ground(x))
  s.seed(x * 2 + z)
  const [w, h, l] = [wide * k, high * k, long * k]
  const eaves = h * 0.56
  const q = (a: number, b: number): Pt => [px + a, py - b]
  const front = [q(0, 0), q(w, 0), q(w, eaves), q(w / 2, h), q(0, eaves)]
  const side = [q(w, 0), q(w + l, l * 0.05), q(w + l, eaves * 0.97), q(w, eaves)]
  const roof = [q(w / 2 - 1, h + 0.6), q(w / 2 + l + 1, h * 0.985), q(w + l + 2, eaves * 0.95), q(w + 1.5, eaves * 0.94)]
  s.wash(side, mix(WASH.wall, WASH.night, 0.25), 0.75, { sharp: true, knock: 1, loose: 0.3 })
  s.wash(front, WASH.wall, 0.75, { sharp: true, knock: 1, loose: 0.3 })
  s.wash(roof, WASH.slate, 0.78, { sharp: true, knock: 1, loose: 0.4 })
  s.strokes([0.25, 0.5, 0.75].map((t) => [[roof[0][0] + (roof[3][0] - roof[0][0]) * t, roof[0][1] + (roof[3][1] - roof[0][1]) * t], [roof[1][0] + (roof[2][0] - roof[1][0]) * t, roof[1][1] + (roof[2][1] - roof[1][1]) * t]]), 0.5, INK, 0.4)
  const pane = (a: number, b: number, pw: number, ph: number) => {
    const pts = [q(a, b), q(a + pw, b), q(a + pw, b + ph), q(a, b + ph)]
    s.wash(pts, s.flood ? WASH.sun : WASH.night, s.flood ? 1 : 0.55, { sharp: true, knock: 1, loose: 0.15, edge: 0 })
    s.strokes([[...pts, pts[0]]], 0.55, INK, 0.7)
  }
  pane(w * 0.16, eaves * 0.42, w * 0.2, eaves * 0.36)
  pane(w * 0.62, eaves * 0.42, w * 0.2, eaves * 0.36)
  pane(w * 0.4, eaves * 0.98, w * 0.18, eaves * 0.3)
  pane(w + l * 0.2, eaves * 0.42, l * 0.18, eaves * 0.34)
  pane(w + l * 0.62, eaves * 0.42, l * 0.18, eaves * 0.34)
  const chimney = [q(w / 2 + l * 0.7, h * 0.97), q(w / 2 + l * 0.7, h * 1.16), q(w / 2 + l * 0.86, h * 1.16), q(w / 2 + l * 0.86, h * 0.96)]
  s.wash(chimney, WASH.red, 0.5, { sharp: true, knock: 1, loose: 0.2 })
  const pen = Math.max(0.7, k * 1.05)
  s.pen([...front, front[0]], pen)
  s.pen([side[0], side[1], side[2]], pen)
  s.pen([...roof, roof[0]], pen)
  s.pen(chimney, pen * 0.8)
}

/** The village far off: a slate spire and a few roofs. */
export function village(s: Sheet, x: number, y: number, k = 1) {
  s.seed(x)
  const put = (pts: string, color: string) => {
    const p = points(pts).map(([a, b]) => [x + a * k, y + b * k] as Pt)
    s.wash(p, color, 0.7, { sharp: true, knock: 0.95, loose: 0.3 })
    s.strokes([[...p, p[0]]], 0.6, INK, 0.6)
  }
  put('-24 0 -24 -7 -8 -7 -8 0', WASH.wall)
  put('-26 -6 -21 -12 -10 -12 -6 -6', WASH.slate)
  put('6 1 6 -7 24 -7 24 1', WASH.wall)
  put('4 -6 9 -12 21 -12 26 -6', WASH.slate)
  put('-6 1 -6 -16 3 -16 3 1', WASH.wall)
  put('-7 -15 -1.5 -31 4 -15', WASH.slate)
  put('3 1 3 -8 9 -8 9 1', WASH.wall)
}
