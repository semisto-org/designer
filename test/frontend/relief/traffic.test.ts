import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toLngLat, toMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import { layRoads, type RoadData } from '../../../app/frontend/relief/roads.ts'
import { drivable, laneOffset, MAX_CARS, meets, plan, poseAt, Traffic } from '../../../app/frontend/relief/traffic.ts'

const [west, north] = toMercator(4.9, 50.34)
const meta: GridMeta = { west, north, step: 1 / Math.cos((50.34 * Math.PI) / 180), cols: 301, rows: 301, cellSizeM: 1 }
function road(kind: string, points: Array<[number, number]>, nodes: number[], more: Partial<RoadData> = {}): RoadData {
  return {
    id: `w${nodes.join('-')}`, kind, name: null, ref: null, points: points.map(([x, y]) => toLngLat(meta, { x, y })), nodes, width: null, lanes: null,
    oneway: 0, surface: null, maxspeed: null, bridge: false, tunnel: false, ...more,
  }
}
function seeded(seed: number) {
  let a = seed * 7919
  return () => (a = (a * 16807) % 2147483647) / 2147483647
}
const across = (more: Partial<RoadData> = {}) => layRoads(meta, { roads: [road('tertiary', [[-50, 150], [350, 150]], [1, 2], more)], edges: [] })

test('a car crosses the terrain on the right-hand side, at the speed of the road', () => {
  for (let seed = 1; seed < 12; seed++) {
    const journey = new Traffic(across(), { random: seeded(seed) }).journey()!
    const half = poseAt(journey, journey.duration / 2)
    // y runs south: eastwards, the right is south.
    assert.ok(half.heading.x > 0 ? half.y > 151 : half.y < 149, `${half.heading.x} ${half.y}`)
    assert.ok(half.speed > 8 && half.speed < 17)
    assert.ok(Math.abs(journey.along[journey.along.length - 1] - 304) < 8)
  }
})

test('one way only, and never on a farm track', () => {
  for (let seed = 1; seed < 8; seed++) {
    const journey = new Traffic(across({ oneway: -1 }), { random: seeded(seed) }).journey()!
    assert.ok(poseAt(journey, 5).heading.x < 0)
  }
  assert.equal(new Traffic(layRoads(meta, { roads: [road('track', [[-50, 150], [350, 150]], [1, 2])], edges: [] })).possible, false)
  // A street that never leaves the terrain: no car appears in the middle of it.
  assert.equal(new Traffic(layRoads(meta, { roads: [road('residential', [[50, 150], [250, 150]], [1, 2])], edges: [] })).possible, false)
})

test('a car slows down for a corner', () => {
  const journey = plan([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], [15, 15, 15])
  const corner = journey.points.reduce((best, p, i) => (Math.hypot(p.x - 100, p.y) < Math.hypot(journey.points[best].x - 100, journey.points[best].y) ? i : best), 0)
  assert.ok(journey.speeds[corner] < 7, `${journey.speeds[corner]}`)
  assert.ok(Math.max(...journey.speeds) > 11)
  assert.ok(journey.times.every((t, i) => i === 0 || t > journey.times[i - 1]))
})

test('cars come now and then, a few at most, and never into one another', () => {
  const traffic = new Traffic(across(), { random: seeded(3) })
  assert.ok(traffic.wait(0) > 0)
  let set = 0
  let empty = 0
  let last = 0
  for (let now = 0; now < 1800; now += 0.5) {
    traffic.update(now)
    assert.ok(traffic.cars.length <= MAX_CARS)
    if (!traffic.cars.length) empty++
    const [a, b] = traffic.cars
    if (b) assert.equal(meets(a.journey, a.from, b.journey, b.from), false)
    const newest = traffic.cars[traffic.cars.length - 1]
    if (newest && newest.id !== last) { set++; last = newest.id }
  }
  assert.ok(set >= 20 && set <= 60, `${set} cars in half an hour`)
  assert.ok(empty > 1000, 'the road is empty most of the time')
})

test('a narrow lane is driven in its middle', () => {
  assert.equal(laneOffset(1.1, false), 0)
  assert.equal(laneOffset(3, true), 0)
  assert.equal(laneOffset(3, false), 1.5)
})

test('a path with a point out of place gives no car to drive', () => {
  const line = Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: i === 4 ? Number.NaN : 0 }))
  assert.equal(drivable(plan(line, line.map(() => 15))), false)
  assert.equal(drivable(plan([{ x: 0, y: 0 }, { x: 100, y: 0 }], [15, 15])), true)
})
