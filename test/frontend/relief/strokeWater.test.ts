import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ContourField, lineLength } from '../../../app/frontend/relief/contourTrace.ts'
import { SwaleStroke, heldLevel } from '../../../app/frontend/relief/stroke/swale.ts'
import { DrainField, POINT_GATE_M } from '../../../app/frontend/relief/stroke/drain.ts'
import { roundly, waterFigures } from '../../../app/frontend/relief/stroke/figures.ts'
import { toLngLat } from '../../../app/frontend/relief/grid.ts'

// A slope falling 5 cm per metre to the south, waved a little so that its contours meander.
function meanders(cols = 160, rows = 120): Float32Array {
  const z = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) z[r * cols + c] = 100 - r * 0.05 + Math.sin(c / 9) * 0.3 + Math.cos(r / 13) * 0.05
  return z
}
function hill(n = 80): Float32Array {
  const z = new Float32Array(n * n)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) z[r * n + c] = 100 - Math.hypot(c - 40, r - 40) * 0.1
  return z
}
function built(heights: ArrayLike<number>, cols: number, rows: number, cell = 1): DrainField {
  const work = DrainField.build(heights, cols, rows, cell)
  for (;;) { const step = work.next(); if (step.done) return step.value }
}

test('the swale runs along the level of its first point and grows with the hand', () => {
  const field = new ContourField(meanders(), 160, 120, 0.5)
  const swale = SwaleStroke.from(field, { c: 40, r: 60 }, 0.5)
  assert.ok(swale)
  assert.equal(swale.lengthM, 0)
  let before = 0
  for (let c = 42; c <= 120; c += 2) {
    // The hand draws straight, the line meanders.
    swale.follow({ c, r: 60 })
    assert.ok(swale.lengthM > before, `at ${c}`)
    before = swale.lengthM
  }
  const line = swale.trace()
  for (const p of line) assert.ok(Math.abs(field.heightAt(p.c, p.r)! - swale.level) < 0.055)
  assert.ok(Math.abs(lineLength(line) * 0.5 - swale.lengthM) < 1e-6)
  // Drawn taut, the line may leave the hand's first point by its five centimetres of height.
  assert.ok(Math.hypot(line[0].c - 40, line[0].r - 60) < 2)
  // And comes back with it.
  swale.follow({ c: 60, r: 60 })
  assert.ok(swale.lengthM < before / 2)
})

test('a swale round a hill never leaps across it, and never closes on itself', () => {
  const field = new ContourField(hill(), 80, 80, 1)
  const swale = SwaleStroke.from(field, { c: 60, r: 40 }, 1)
  assert.ok(swale)
  let before = 0
  for (let a = 4; a <= 380; a += 4) {
    const angle = (a * Math.PI) / 180
    swale.follow({ c: 40 + 22 * Math.cos(angle), r: 40 + 22 * Math.sin(angle) })
    assert.ok(Math.abs(swale.lengthM - before) < 4, `at ${a}`)
    before = swale.lengthM
  }
  assert.ok(before <= 2 * Math.PI * 20 * 0.97 && before > 2 * Math.PI * 20 * 0.9)
  const line = swale.trace()
  for (const p of line) assert.ok(Math.abs(Math.hypot(p.c - 40, p.r - 40) - 20) < 0.6)
  // The other way round, past the start.
  const back = SwaleStroke.from(field, { c: 60, r: 40 }, 1)!
  for (let a = 0; a >= -90; a -= 4) back.follow({ c: 40 + 20 * Math.cos((a * Math.PI) / 180), r: 40 + 20 * Math.sin((a * Math.PI) / 180) })
  assert.ok(Math.abs(back.lengthM - (20 * Math.PI) / 2) < 2)
})

test('flat ground has no level line to follow', () => {
  assert.equal(SwaleStroke.from(new ContourField(new Float32Array(900).fill(12), 30, 30, 1), { c: 15, r: 15 }, 1), null)
})

test('the line kept in the map has few points and stays level to a few centimetres', () => {
  const field = new ContourField(meanders(), 160, 120, 0.5)
  const swale = SwaleStroke.from(field, { c: 20, r: 60 }, 0.5)!
  for (let c = 22; c <= 140; c += 2) swale.follow({ c, r: 60 })
  const line = swale.trace()
  const kept = heldLevel(line, (c, r) => field.heightAt(c, r), swale.level)
  assert.ok(kept.length < line.length / 2, `${kept.length} of ${line.length}`)
  assert.deepEqual(kept[0], line[0])
  assert.deepEqual(kept[kept.length - 1], line[line.length - 1])
  // Everywhere between two points, not only on them.
  let worst = 0
  for (let k = 0; k + 1 < kept.length; k++) {
    for (let t = 0; t <= 1; t += 0.1) {
      const z = field.heightAt(kept[k].c + (kept[k + 1].c - kept[k].c) * t, kept[k].r + (kept[k + 1].r - kept[k].r) * t)!
      worst = Math.max(worst, Math.abs(z - swale.level))
    }
  }
  assert.ok(worst < 0.07, `${worst}`)
})

test('a swale across a slope gathers the land above it, to its width', () => {
  // A plain slope to the south: what stands above the line drains to it.
  const z = new Float32Array(100 * 100)
  for (let r = 0; r < 100; r++) for (let c = 0; c < 100; c++) z[r * 100 + c] = 50 - r * 0.1
  const land = built(z, 100, 100)
  const swale = land.upstream(land.under([{ x: 30, y: 60 }, { x: 50, y: 60 }], false, 1))
  assert.ok(Math.abs(swale.areaM2 - 21 * 60) < 25, `${swale.areaM2}`)
  // The slope goes on above the relief: the figure is a minimum.
  assert.equal(swale.beyond, true)
  const longer = land.upstream(land.under([{ x: 30, y: 60 }, { x: 70, y: 60 }], false, 1))
  assert.ok(longer.areaM2 > swale.areaM2 * 1.8)
  // Its outline is one ring, round the land counted.
  assert.equal(swale.rings.length, 1)
  assert.ok(swale.rings[0].every((p) => p.x >= 29 && p.x <= 51 && p.y <= 61.5))
})

test('a pond in a hollow gathers the whole hollow, whose water spills over nowhere else', () => {
  const n = 60
  const z = new Float32Array(n * n)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) z[r * n + c] = Math.min(3, Math.hypot(c - 30, r - 30) * 0.15)
  const land = built(z, n, n)
  const ring = Array.from({ length: 24 }, (_, k) => ({ x: 30 + 3 * Math.cos((k / 24) * 2 * Math.PI), y: 30 + 3 * Math.sin((k / 24) * 2 * Math.PI) }))
  const pond = land.upstream(land.under(ring, true))
  // The flat ground just round the rim leans into it too.
  assert.ok(pond.areaM2 > Math.PI * 400 && pond.areaM2 < Math.PI * 21.5 ** 2, `${pond.areaM2}`)
  assert.equal(pond.beyond, false)
})

test('a large relief is read by blocks, in the same metres', () => {
  const n = 1200
  const z = new Float32Array(n * n)
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) z[r * n + c] = 500 - r * 0.05
  const land = built(z, n, n, 0.5)
  assert.equal(land.cell, 1.5)
  const swale = land.upstream(land.under([{ x: 200, y: 300 }, { x: 260, y: 300 }], false, 1))
  assert.ok(Math.abs(swale.areaM2 - 60 * 300) < 60 * 300 * 0.06, `${swale.areaM2}`)
})

test('the water held while drawing is the water of the sheet: half the section, on the saved line', () => {
  const meta = { west: 540000, north: 6520000, step: 1.56, cols: 200, rows: 200, cellSizeM: 1 }
  const line = { type: 'LineString' as const, coordinates: [toLngLat(meta, { x: 20, y: 50 }), toLngLat(meta, { x: 56, y: 50 })] }
  const swale = waterFigures(line, { width_m: 1, depth_m: 0.4 })
  assert.ok(Math.abs(swale.lengthM! - 36) < 0.4)
  assert.ok(Math.abs(swale.holdsM3! - swale.lengthM! * 0.2) < 1e-9)
  const at = (x: number, y: number) => toLngLat(meta, { x, y })
  const pond = waterFigures({ type: 'Polygon', coordinates: [[at(0, 0), at(10, 0), at(10, 10), at(0, 10), at(0, 0)]] }, { depth_m: 1 })
  assert.ok(Math.abs(pond.holdsM3! - pond.areaM2! * 0.5) < 1e-9)
  assert.ok(Math.abs(pond.areaM2! - 100) < 2)
})

test('a figure that moves says two digits', () => {
  assert.equal(roundly(3.24), 3.2)
  assert.equal(roundly(47.4), 47)
  assert.equal(roundly(343), 340)
  assert.equal(roundly(1234), 1200)
  assert.equal(roundly(48_760), 49_000)
})

test('the water at a point is what passes within two metres, whatever the zoom and the lane', () => {
  // The slope of the server's own test (test/services/relief/catchment_test.rb): 10 % to the south, lanes a metre wide.
  const [cols, rows] = [91, 131]
  const z = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) z[r * cols + c] = 200 + (65 - r) * 0.1 + Math.sin((c - 45) * 2.1) * 0.03
  const field = built(z, cols, rows)
  const passing = [0, 1, 2, 3, 4, 5, 6].map((m) => field.passing({ x: 45 + m, y: 65 }).areaM2)
  const lane = [0, 1, 2, 3, 4, 5, 6].map((m) => field.upstream(field.under([{ x: 45 + m, y: 65 }], false)).areaM2)
  // 65 m of slope above, about 4 m wide, a neighbouring lane more or less.
  for (const area of passing) assert.ok(area > 65 * 3 && area < 65 * 6.5, `${passing}`)
  assert.ok(Math.max(...passing) < Math.min(...passing) * 2, `${passing}`)
  assert.ok(Math.max(...lane) > Math.min(...lane) * 5, `one lane at a time, it was the luck of the metre: ${lane}`)
  assert.equal(POINT_GATE_M, 2)
})

test('anywhere in a cell, a point drains the same land: nine cells on a metre grid, as get_catchment takes', () => {
  const [cols, rows] = [80, 80]
  const heights = Float32Array.from({ length: cols * rows }, (_, i) => 200 + (rows - Math.floor(i / cols)) * 0.1 + Math.sin((i % cols) * 2.1) * 0.03 + Math.sin(Math.floor(i / cols) * 1.3) * 0.04)
  const field = built(heights, cols, rows)
  const areas = [[0, 0], [0.45, 0], [-0.45, 0.4], [0.3, -0.45], [-0.1, 0.2]].map(([x, y]) => field.passing({ x: 40 + x, y: 50 + y }).areaM2)
  assert.equal(new Set(areas).size, 1, `${areas}`)
  const flat = built(new Float32Array(cols * rows).fill(200), cols, rows)
  assert.equal(flat.passing({ x: 40, y: 40 }).areaM2 >= 9, true)
})
