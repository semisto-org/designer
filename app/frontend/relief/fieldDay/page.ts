// The notebook page one takes outside: an A4 sheet, both sides, laid out in
// millimetres. In front the sketch, the two fixed points and the table of the
// stakes, with empty columns for what is measured there; behind, the order
// of work, what the map does not know, and room to write. Pure: the words
// come in the reader's language, and any pen can draw it (pagePen.ts, for
// the screen, the printer and the PDF). Tested in test/frontend/relief.

import type { Doubt, SketchData, SketchThing, Staking } from './types.ts'

export const SHEET = { width: 210, height: 297, margin: 13 } as const

export type Font = 'serif' | 'hand' | 'sans'
/** By role, not by colour: the pen has the notebook's colours. */
export type Ink = 'ink' | 'soft' | 'faint' | 'rule' | 'ground' | 'water' | 'leaf' | 'roof' | 'path' | 'stake' | 'a' | 'b' | 'paper' | 'wash'
type XY = [number, number]
export type Op =
  | { op: 'text'; x: number; y: number; text: string; font: Font; size: number; ink: Ink; bold?: boolean; align?: 'left' | 'center' | 'right'; turn?: number; halo?: boolean }
  | { op: 'line'; points: XY[]; ink: Ink; width: number; dash?: number[]; closed?: boolean; fill?: Ink; alpha?: number; soft?: boolean }
  | { op: 'disc'; x: number; y: number; r: number; fill?: Ink; ink?: Ink; width?: number; alpha?: number }

export type Measure = (text: string, font: Font, size: number, bold: boolean) => number

export type PageWords = {
  title: string
  /** « Samedi 2 janvier 2027 · Le jardin ». */
  when: string
  count: string
  fixed: { none: string; between: string | null; measured: string }
  head: { stake: string; a: string; b: string; level: string; along: string; plant: string; measured: string; seen: string }
  metres: (m: number) => string
  level: (m: number) => string
  foot: string[]
  downhill: string | null
  contours: string | null
  north: string
  order: { title: string; steps: string[] }
  doubts: { title: string }
  notes: { title: string; back: string }
  brand: string
}
export type PageInput = { staking: Staking; sketch: SketchData; doubts: Doubt[]; words: PageWords; /** The rows of the QR code that leads back to the plan. */ code?: boolean[][] }

const { width: W, height: H, margin: M } = SHEET
const INNER = W - 2 * M

/** Lines no wider than `width`; a sign keeps the word it goes with. */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const words = text.replace(/ (?=[:;?!»%])/g, '\u00a0').replace(/(?<=[«\d]) (?=\S)/g, '\u00a0').split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const more = line ? `${line} ${word}` : word
    if (line && measure(more) > width) { lines.push(line); line = word } else line = more
  }
  return line ? [...lines, line] : lines
}

export function frontPage({ staking, sketch, words }: PageInput, measure: Measure): Op[] {
  const ops: Op[] = []
  const rows = staking.stakes.length
  const rowHeight = rows <= 13 ? 7.4 : rows <= 18 ? 6 : 4.9
  const title = wrap(words.title, INNER - 34, (text) => measure(text, 'serif', 8.6, true)).slice(0, 2)
  title.forEach((line, i) => ops.push({ op: 'text', x: M, y: M + 7 + i * 9, text: line, font: 'serif', size: 8.6, ink: 'ink', bold: true }))
  let y = M + 7 + title.length * 9 - 2
  ops.push({ op: 'text', x: M, y, text: words.when, font: 'hand', size: 6.4, ink: 'soft' })
  ops.push({ op: 'text', x: W - M, y: M + 4, text: words.brand, font: 'serif', size: 4, ink: 'faint', align: 'right' })
  y += 5.6
  ops.push({ op: 'text', x: M, y, text: words.count, font: 'sans', size: 3.7, ink: 'ink' })
  y += 3.4

  // The table, its heading, the two fixed points and the foot keep their room; the sketch takes the rest.
  const table = 8 + rows * rowHeight
  const below = 21 + table + 5 + words.foot.length * 4.4
  const frame = { x: M, y, w: INNER, h: Math.max(62, H - M - y - below) }
  ops.push(...drawSketch(sketch, staking, frame, words, measure))
  y += frame.h + 7

  const { a, b } = staking.fixed
  if (a && b) {
    const half = INNER / 2 - 3
    ;[{ mark: 'A', point: a, ink: 'a' as const, x: M }, { mark: 'B', point: b, ink: 'b' as const, x: M + half + 6 }].forEach(({ mark, point, ink, x }) => {
      ops.push(...flag(mark, x + 3.4, y - 1.4, ink))
      const [first, second] = wrap(point.label, half - 10, (text) => measure(text, 'serif', 4.8, true))
      ops.push({ op: 'text', x: x + 9, y, text: second ? `${first}…` : first, font: 'serif', size: 4.8, ink: 'ink', bold: true })
    })
    y += 7.5
    ops.push({ op: 'text', x: M, y, text: words.fixed.between ?? '', font: 'sans', size: 3.7, ink: 'ink' })
    const right = M + measure(words.fixed.between ?? '', 'sans', 3.7, false) + 6
    ops.push({ op: 'text', x: right, y, text: words.fixed.measured, font: 'sans', size: 3.7, ink: 'ink' })
    const from = right + measure(words.fixed.measured, 'sans', 3.7, false) + 2
    ops.push({ op: 'line', points: [[from, y + 0.6], [Math.min(W - M, from + 34), y + 0.6]], ink: 'soft', width: 0.25, dash: [0.6, 1] })
  } else {
    wrap(words.fixed.none, INNER, (text) => measure(text, 'sans', 3.7, false)).slice(0, 2).forEach((line, i) => ops.push({ op: 'text', x: M, y: y + i * 5, text: line, font: 'sans', size: 3.7, ink: 'ink' }))
    y += 7.5
  }
  y += 5

  ops.push(...drawTable(staking, words, y, rowHeight, measure))
  y += table + 5
  words.foot.forEach((line, i) => ops.push({ op: 'text', x: M, y: y + i * 4.4, text: line, font: 'sans', size: 3.2, ink: 'soft' }))
  return ops
}

type Column = { key: string; label: string; width: number; align: 'left' | 'right' | 'center' }

function drawTable(staking: Staking, words: PageWords, top: number, rowHeight: number, measure: Measure): Op[] {
  const ops: Op[] = []
  const plants = staking.shape === 'points'
  const taped = !!staking.fixed.a && !!staking.fixed.b
  const levels = staking.stakes.some((s) => s.level != null)
  const columns: Column[] = [
    { key: 'n', label: words.head.stake, width: 14, align: 'center' },
    ...(plants ? [{ key: 'plant', label: words.head.plant, width: 40, align: 'left' as const }] : []),
    ...(taped ? [{ key: 'a', label: words.head.a, width: 23, align: 'right' as const }, { key: 'b', label: words.head.b, width: 23, align: 'right' as const }] : []),
    ...(plants ? [] : [{ key: 'along', label: words.head.along, width: 23, align: 'right' as const }]),
    ...(levels ? [{ key: 'level', label: words.head.level, width: 22, align: 'right' as const }, { key: 'measured', label: words.head.measured, width: 27, align: 'center' as const }] : []),
  ]
  const used = columns.reduce((sum, c) => sum + c.width, 0)
  columns.push({ key: 'seen', label: words.head.seen, width: INNER - used, align: 'left' })
  const size = Math.min(4.4, rowHeight * 0.68)
  const bottom = top + 8 + staking.stakes.length * rowHeight

  let x = M
  for (const column of columns) {
    const at = column.align === 'right' ? x + column.width - 2 : column.align === 'center' ? x + column.width / 2 : x + 2
    const ink = column.key === 'a' ? 'a' : column.key === 'b' ? 'b' : 'soft'
    ops.push({ op: 'text', x: at, y: top + 5.2, text: fitted(column.label, column.width - 3, (text) => measure(text, 'sans', 3.3, true)), font: 'sans', size: 3.3, ink, bold: true, align: column.align })
    // Where one writes outside: a paler wash, and its own edge.
    if (column.key === 'measured' || column.key === 'seen') ops.push({ op: 'line', points: [[x, top + 8], [x + column.width, top + 8], [x + column.width, bottom], [x, bottom]], ink: 'rule', width: 0.2, closed: true, fill: 'wash', alpha: 0.6 })
    x += column.width
  }
  ops.push({ op: 'line', points: [[M, top + 8], [W - M, top + 8]], ink: 'ink', width: 0.4 })
  staking.stakes.forEach((stake, i) => {
    const base = top + 8 + (i + 1) * rowHeight
    const y = base - (rowHeight - size) / 2 - size * 0.12
    let x = M
    for (const { key, width, align } of columns) {
      const at = align === 'right' ? x + width - 2 : align === 'center' ? x + width / 2 : x + 2
      const value = key === 'n' ? String(stake.n)
        : key === 'a' ? tape(stake.a, words)
          : key === 'b' ? tape(stake.b, words)
            : key === 'along' ? words.metres(stake.along)
              : key === 'level' && stake.level != null ? words.level(stake.level)
                : key === 'plant' ? fitted(stake.label ?? '', width - 3, (text) => measure(text, 'sans', size * 0.9, false)) : ''
      if (value) ops.push({ op: 'text', x: at, y, text: value, font: key === 'n' ? 'hand' : 'sans', size: key === 'n' ? size * 1.5 : key === 'plant' ? size * 0.9 : size, ink: key === 'n' ? 'stake' : 'ink', bold: key === 'n' || key === 'a' || key === 'b', align })
      x += width
    }
    ops.push({ op: 'line', points: [[M, base], [W - M, base]], ink: 'rule', width: 0.2 })
  })
  return ops
}

/** Pulled tight down the slope a tape reads more: that figure is the one to pull. */
const tape = (tape: { m: number; taut?: number; hidden?: true } | undefined, words: PageWords) => (tape ? `${tape.hidden ? '* ' : ''}${words.metres(tape.m)}` : '')

function fitted(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text
  let cut = text
  while (cut.length > 1 && measure(`${cut}…`) > width) cut = cut.slice(0, -1).trimEnd()
  return `${cut}…`
}

function flag(mark: string, x: number, y: number, ink: 'a' | 'b'): Op[] {
  return [
    { op: 'line', points: [[x - 3.2, y - 3.2], [x + 3.2, y - 3.2], [x + 3.2, y + 3.2], [x - 3.2, y + 3.2]], ink, width: 0.3, closed: true, fill: ink },
    { op: 'text', x, y: y + 1.75, text: mark, font: 'sans', size: 4.8, ink: 'paper', bold: true, align: 'center' },
  ]
}

const THING_INK: Record<string, Ink> = { building: 'roof', wall: 'roof', boundary_stone: 'roof', existing_tree: 'leaf', existing_hedge: 'leaf', hedge: 'leaf', windbreak: 'leaf', raised_bed: 'leaf', path_existing: 'path' }
const inkOf = (thing: SketchThing): Ink => THING_INK[thing.kind] ?? (thing.layer === 'water' ? 'water' : thing.layer === 'access' ? 'path' : 'roof')

function drawSketch(sketch: SketchData, staking: Staking, frame: { x: number; y: number; w: number; h: number }, words: PageWords, measure: Measure): Op[] {
  const ops: Op[] = []
  const [x0, y0, x1, y1] = sketch.box
  const pad = 5
  const fit = (w: number, h: number) => Math.min((frame.w - 2 * pad) / w, (frame.h - 2 * pad) / h)
  // North stays up, unless the sheet turned a quarter shows the work much larger.
  const turned = fit(y1 - y0, x1 - x0) > fit(x1 - x0, y1 - y0) * 1.25
  const scale = turned ? fit(y1 - y0, x1 - x0) : fit(x1 - x0, y1 - y0)
  const [cx, cy] = [frame.x + frame.w / 2, frame.y + frame.h / 2]
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2]
  const at = ([x, y]: XY): XY => (turned ? [cx - (y - my) * scale, cy - (x - mx) * scale] : [cx + (x - mx) * scale, cy - (y - my) * scale])
  const inside = ([x, y]: XY) => x > frame.x + 1 && x < frame.x + frame.w - 1 && y > frame.y + 1 && y < frame.y + frame.h - 1
  const box = { x0: frame.x, y0: frame.y, x1: frame.x + frame.w, y1: frame.y + frame.h }

  ops.push({ op: 'line', points: [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]], ink: 'rule', width: 0.3, closed: true, fill: 'paper' })
  for (const { points } of sketch.contours) for (const piece of clipped(points.map(at), box)) ops.push({ op: 'line', points: piece, ink: 'ground', width: 0.25, alpha: 0.7, soft: true })
  const named: Array<{ text: string; at: XY }> = []
  for (const thing of sketch.things) {
    const ink = inkOf(thing)
    const points = thing.points.map(at)
    if (thing.shape === 'dot') {
      const [x, y] = points[0]
      if (!inside([x, y])) continue
      if (thing.radius) ops.push({ op: 'disc', x, y, r: Math.min(thing.radius * scale, 26), fill: ink, alpha: 0.13, ink, width: 0.2 })
      ops.push({ op: 'disc', x, y, r: 0.7, fill: ink })
      if (thing.name) named.push({ text: thing.name, at: [x, y - Math.min((thing.radius ?? 0) * scale, 26) - 1.2] })
      continue
    }
    if (thing.shape === 'area' && points.every(inside)) {
      ops.push({ op: 'line', points, ink, width: 0.35, closed: true, fill: ink, alpha: 0.16 })
      if (thing.name) named.push({ text: thing.name, at: [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length] })
    } else for (const piece of clipped(points, box)) ops.push({ op: 'line', points: piece, ink, width: 0.35 })
  }

  const line = sketch.line.map(at)
  const stakes = sketch.stakes.map(at)
  if (sketch.closed) ops.push({ op: 'line', points: line, ink: 'water', width: 0, closed: true, fill: staking.features[0].layer === 'water' ? 'water' : 'roof', alpha: 0.1 })
  // The first stake's two tapes: the gesture, once, and the rest follows.
  const [a, b] = [sketch.a && at(sketch.a), sketch.b && at(sketch.b)]
  ;([[a, staking.stakes[0]?.a, 'a'], [b, staking.stakes[0]?.b, 'b']] as const).forEach(([from, first, ink]) => {
    if (!from || !first) return
    ops.push({ op: 'line', points: [from, stakes[0]], ink, width: 0.35, dash: ink === 'a' ? undefined : [2.2, 1.2] })
    ops.push(...onLine(words.metres(first.m), from, stakes[0], ink))
  })
  if (staking.shape !== 'points') ops.push({ op: 'line', points: line, ink: 'ink', width: 0.7, soft: staking.shape !== 'corners' })
  for (const { text, at: [x, y] } of placed(named, stakes, (one) => measure(one, 'hand', 4.6, false), box)) ops.push({ op: 'text', x, y, text, font: 'hand', size: 4.6, ink: 'soft', align: 'center', halo: true })
  stakes.forEach(([x, y], i) => {
    ops.push({ op: 'disc', x, y, r: 0.9, fill: 'stake', ink: 'paper', width: 0.25 })
    const away = beside(stakes, i)
    const crowded = i > 0 && i < stakes.length - 1 && Math.hypot(x - stakes[i - 1][0], y - stakes[i - 1][1]) < 5 && i % 2 === 1
    if (!crowded) ops.push({ op: 'text', x: x + away[0] * 4, y: y + away[1] * 4 + 1.7, text: String(i + 1), font: 'hand', size: 5.6, ink: 'stake', bold: true, align: 'center', halo: true })
  })
  if (a) ops.push(...flag('A', a[0], a[1], 'a'))
  if (b) ops.push(...flag('B', b[0], b[1], 'b'))

  // North, the scale, and which way the ground goes down.
  const [nx, ny] = [box.x1 - 8, box.y0 + 13]
  const north: XY = turned ? [-1, 0] : [0, -1]
  const across: XY = turned ? [0, 1] : [1, 0]
  ops.push({ op: 'line', points: [[nx + north[0] * 6, ny + north[1] * 6], [nx + across[0] * 2 - north[0] * 2, ny + across[1] * 2 - north[1] * 2], [nx, ny], [nx - across[0] * 2 - north[0] * 2, ny - across[1] * 2 - north[1] * 2]], ink: 'soft', width: 0.3, closed: true, fill: 'paper' })
  ops.push({ op: 'text', x: nx + north[0] * 8.6, y: ny + north[1] * 8.6 + 1.4, text: words.north, font: 'hand', size: 5, ink: 'soft', align: 'center', bold: true, halo: true })
  const metres = [1, 2, 5, 10, 20, 50].reduce((best, m) => (m * scale <= 42 ? m : best), 1)
  const [sx, sy] = [box.x0 + 5, box.y1 - 5]
  ops.push({ op: 'line', points: [[sx, sy - 1.6], [sx, sy], [sx + metres * scale, sy], [sx + metres * scale, sy - 1.6]], ink: 'soft', width: 0.35 })
  ops.push({ op: 'text', x: sx + metres * scale + 2, y: sy + 0.4, text: `${metres} m`, font: 'hand', size: 5, ink: 'soft', halo: true })
  if (sketch.downhill && words.downhill) {
    const b = (sketch.downhill.bearing * Math.PI) / 180
    const way: XY = turned ? [-Math.cos(b), -Math.sin(b)] : [Math.sin(b), -Math.cos(b)]
    const wide = measure(words.downhill, 'hand', 5, false)
    const [ax, ay] = [box.x1 - 9 - wide, box.y1 - 7]
    ops.push({ op: 'text', x: box.x1 - 4, y: ay + 1.6, text: words.downhill, font: 'hand', size: 5, ink: 'soft', align: 'right', halo: true })
    ops.push(...arrow([ax - way[0] * 4 - 2, ay - way[1] * 4], [ax + way[0] * 4 - 2, ay + way[1] * 4], 'soft'))
  }
  if (words.contours && sketch.contours.length) ops.push({ op: 'text', x: box.x0 + 4, y: box.y0 + 6, text: words.contours, font: 'hand', size: 4.6, ink: 'soft', halo: true })
  return ops
}

function arrow(from: XY, to: XY, ink: Ink): Op[] {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
  const [ux, uy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  return [
    { op: 'line', points: [from, to], ink, width: 0.4 },
    { op: 'line', points: [[to[0] - ux * 2.4 - uy * 1.6, to[1] - uy * 2.4 + ux * 1.6], to, [to[0] - ux * 2.4 + uy * 1.6, to[1] - uy * 2.4 - ux * 1.6]], ink, width: 0.4 },
  ]
}

/** Names that would lie on a stake or on one another step aside, or stay out. */
function placed(names: Array<{ text: string; at: XY }>, stakes: XY[], width: (text: string) => number, box: { x0: number; y0: number; x1: number; y1: number }) {
  const taken = stakes.map(([x, y]) => ({ x0: x - 3, x1: x + 3, y0: y - 5, y1: y + 3 }))
  return names.flatMap(({ text, at: [x, y] }) => {
    const half = width(text) / 2
    for (const down of [0, 6, -5, 11]) {
      const spot = { x0: x - half, x1: x + half, y0: y + down - 3.4, y1: y + down + 1 }
      if (spot.x0 < box.x0 + 1 || spot.x1 > box.x1 - 1 || spot.y0 < box.y0 + 1 || spot.y1 > box.y1 - 1) continue
      if (taken.some((t) => t.x0 < spot.x1 && t.x1 > spot.x0 && t.y0 < spot.y1 && t.y1 > spot.y0)) continue
      taken.push(spot)
      return [{ text, at: [x, y + down] as XY }]
    }
    return []
  })
}

/** Which way a stake's number stands: off the line. */
function beside(points: XY[], i: number): XY {
  const [before, after] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
  const long = Math.hypot(after[0] - before[0], after[1] - before[1])
  if (!long) return [0, -1]
  const [x, y] = [(after[1] - before[1]) / long, -(after[0] - before[0]) / long]
  return y > 0.3 ? [-x, -y] : [x, y]
}

/** A length written along its tape, readable from below. */
function onLine(text: string, from: XY, to: XY, ink: Ink): Op[] {
  const [x, y] = [from[0] + (to[0] - from[0]) * 0.45, from[1] + (to[1] - from[1]) * 0.45]
  let turn = Math.atan2(to[1] - from[1], to[0] - from[0])
  if (turn > Math.PI / 2) turn -= Math.PI
  if (turn < -Math.PI / 2) turn += Math.PI
  return [{ op: 'text', x: x + Math.sin(turn) * 1.4, y: y - Math.cos(turn) * 1.4, text, font: 'hand', size: 5, ink, bold: true, align: 'center', turn, halo: true }]
}

/** The pieces of a line that lie in the frame. */
export function clipped(points: XY[], box: { x0: number; y0: number; x1: number; y1: number }): XY[][] {
  const pieces: XY[][] = []
  let piece: XY[] = []
  for (let i = 1; i < points.length; i++) {
    const cut = segment(points[i - 1], points[i], box)
    if (!cut) { if (piece.length > 1) pieces.push(piece); piece = []; continue }
    const last = piece[piece.length - 1]
    if (!last || last[0] !== cut[0][0] || last[1] !== cut[0][1]) { if (piece.length > 1) pieces.push(piece); piece = [cut[0]] }
    piece.push(cut[1])
  }
  if (piece.length > 1) pieces.push(piece)
  return pieces
}

function segment([ax, ay]: XY, [bx, by]: XY, box: { x0: number; y0: number; x1: number; y1: number }): [XY, XY] | null {
  let [t0, t1] = [0, 1]
  const [dx, dy] = [bx - ax, by - ay]
  for (const [p, q] of [[-dx, ax - box.x0], [dx, box.x1 - ax], [-dy, ay - box.y0], [dy, box.y1 - ay]]) {
    if (!p) { if (q < 0) return null; continue }
    const t = q / p
    if (p < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return null
  }
  return [[t0 ? ax + dx * t0 : ax, t0 ? ay + dy * t0 : ay], [t1 < 1 ? ax + dx * t1 : bx, t1 < 1 ? ay + dy * t1 : by]]
}

/** Lines to write on, far enough apart for cold hands (mm). */
const RULE = 9
const CODE = 20

/** Behind: the words set a little tighter when there are many, and a sheet more rather than no room to write. */
export function backPages(input: PageInput, measure: Measure): Op[][] {
  for (const tight of [1, 0.94, 0.88]) {
    const { ops, y } = instructions(input, measure, tight)
    if (H - M - CODE - y > RULE * 5) return [[...ops, ...room(input, y, measure)]]
  }
  return [instructions(input, measure, 1).ops, room(input, M + 6, measure)]
}

function instructions({ doubts, words }: PageInput, measure: Measure, k: number): { ops: Op[]; y: number } {
  const ops: Op[] = []
  let y = M + 6
  const heading = (text: string) => {
    ops.push({ op: 'text', x: M, y, text, font: 'serif', size: 6.4, ink: 'ink', bold: true })
    y += 7.4
  }
  const block = (text: string, { font = 'sans' as Font, size = 3.7, ink = 'ink' as Ink, bold = false, step = 5 } = {}) => {
    for (const line of wrap(text, INNER - 9, (one) => measure(one, font, size * k, bold))) {
      ops.push({ op: 'text', x: M + 9, y, text: line, font, size: size * k, ink, bold })
      y += step * k
    }
  }
  heading(words.order.title)
  words.order.steps.forEach((step, i) => {
    ops.push({ op: 'text', x: M + 3, y: y + 0.6, text: String(i + 1), font: 'hand', size: 7, ink: 'stake', bold: true, align: 'center' })
    block(step)
    y += 1.4 * k
  })
  if (doubts.length) {
    y += 4.5 * k
    heading(words.doubts.title)
    for (const doubt of doubts) {
      ops.push({ op: 'line', points: [[M + 1, y - 3.2], [M + 5, y - 3.2], [M + 5, y + 0.8], [M + 1, y + 0.8]], ink: 'ink', width: 0.35, closed: true })
      block(doubt.title, { size: 3.9, bold: true })
      block(doubt.body, { size: 3.5, step: 4.7 })
      block(doubt.moment, { font: 'hand', size: 5, ink: 'leaf', step: 5.4 })
      y += 1.2 * k
    }
  }
  return { ops, y: y + 4.5 * k }
}

/** Room for the hand, and the way back to the plan. */
function room({ words, code }: PageInput, top: number, measure: Measure): Op[] {
  const ops: Op[] = [{ op: 'text', x: M, y: top, text: words.notes.title, font: 'serif', size: 6.4, ink: 'ink', bold: true }]
  for (let line = top + 10; line < H - M - CODE - 3; line += RULE) ops.push({ op: 'line', points: [[M, line], [W - M, line]], ink: 'rule', width: 0.25 })
  if (code) {
    const cell = CODE / code.length
    code.forEach((row, r) => row.forEach((dark, c) => {
      if (!dark) return
      const [x, y] = [W - M - CODE + c * cell, H - M - CODE + r * cell]
      ops.push({ op: 'line', points: [[x, y], [x + cell, y], [x + cell, y + cell], [x, y + cell]], ink: 'ink', width: 0, closed: true, fill: 'ink' })
    }))
  }
  wrap(words.notes.back, INNER - CODE - 8, (one) => measure(one, 'hand', 5.6, false)).slice(0, 3).forEach((line, i) => ops.push({ op: 'text', x: M, y: H - M - 11 + i * 6, text: line, font: 'hand', size: 5.6, ink: 'soft' }))
  return ops
}
