import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heldMetres, heldSpread, heldTurn } from '../../../app/frontend/relief/repair/holds.ts'
import { alongWith, facing, isStill, placed, posed, STILL, tied } from '../../../app/frontend/relief/repair/pose.ts'
import { kinOf } from '../../../app/frontend/relief/repair/follow.ts'
import { CORNERS_MOST, gripNear, gripsOf, isSquare, pulled } from '../../../app/frontend/relief/repair/reshape.ts'
import { clearOf, dotted } from '../../../app/frontend/relief/stroke/clear.ts'
import { near, thingsOf, type Thing } from '../../../app/frontend/relief/stroke/near.ts'

const close = (a: number, b: number, within = 1e-6) => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`)
const grid = { toGrid: ([x, y]: number[]) => ({ x, y }), toLngLat: (p: { x: number; y: number }): [number, number] => [p.x, p.y] }
const feature = (id: number, layer: string, kind: string, geometry: object, more: object = {}) => ({ type: 'Feature', id, geometry, properties: { id, layer, kind, status: 'active', ...more } }) as never
const linesOf = (f: { geometry: { type: string; coordinates: never } }) => {
  const { type, coordinates } = f.geometry as { type: string; coordinates: never }
  const spots = (line: number[][]) => line.map(([x, y]) => ({ x, y }))
  return type === 'Point' ? [spots([coordinates])] : type === 'LineString' ? [spots(coordinates)] : (coordinates as number[][][]).map(spots)
}

test('a round distance holds the hand, and lets it go as soon as it insists', () => {
  assert.deepEqual(heldMetres(2.06, 30), { value: 2, held: true })
  assert.deepEqual(heldMetres(2.3, 30), { value: 2.3, held: false })
  // Seen from closer, every half metre; from far away, every ten.
  assert.equal(heldMetres(2.52, 60).value, 2.5)
  assert.equal(heldMetres(10.4, 3).value, 10)
  close(heldTurn(Math.PI / 4 + 0.03).value, Math.PI / 4)
  assert.equal(heldTurn(Math.PI / 4 + 0.09).held, false)
  assert.equal(heldSpread(1.26).value, 1.25)
  assert.equal(heldSpread(0.01).value, 0.2)
})

test('what did not move keeps its very coordinates', () => {
  const line = { type: 'LineString' as const, coordinates: [[4.123456789012, 50.1], [5, 51]] }
  assert.equal(placed(line, (p) => p, grid), line)
  const moved = placed(line, (p) => (p.x > 4.5 ? { x: 6, y: p.y } : p), grid)
  assert.equal(moved.coordinates[0], line.coordinates[0])
  assert.deepEqual(moved.coordinates[1], [6, 51])
  assert.ok(isStill(STILL))
})

test('a group turns around its middle, and spread apart each keeps its size', () => {
  const pivot = { x: 0, y: 0 }
  const turned = posed({ x: 1, y: 0 }, { ...STILL, turn: Math.PI / 2 }, pivot, { x: 1, y: 0 })
  // Clockwise seen from above: what stood east stands south (y goes south).
  close(turned.x, 0); close(turned.y, 1)
  const a = posed({ x: 9, y: 0 }, { ...STILL, spread: 2 }, pivot, { x: 10, y: 0 })
  const b = posed({ x: 11, y: 0 }, { ...STILL, spread: 2 }, pivot, { x: 10, y: 0 })
  close(b.x - a.x, 2); close((a.x + b.x) / 2, 20)
  assert.equal(facing(350, Math.PI / 9), 10)
})

test('a line tied at one end follows it there, and stays at the other', () => {
  const line = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }]
  const after = tied(line, (p) => ({ x: p.x, y: p.y + 4 }), null)
  assert.deepEqual(after, [{ x: 0, y: 4 }, { x: 5, y: 2 }, { x: 10, y: 0 }])
  const plant = alongWith(line, after)({ x: 2.5, y: 1 })
  close(plant.y, 4)
})

test('what goes with a pond: its spillway, its reeds, its ditch; never the swale it feeds', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
  const pond = feature(1, 'water', 'pond', { type: 'Polygon', coordinates: [square] })
  const all = [
    pond,
    feature(2, 'water', 'spillway', { type: 'Point', coordinates: [11, 5] }),
    feature(3, 'plants', 'plant', { type: 'Point', coordinates: [9, 9] }),
    feature(4, 'plants', 'plant', { type: 'Point', coordinates: [14, 9] }),
    feature(5, 'water', 'ditch', { type: 'LineString', coordinates: [[10, 5], [30, 5]] }, { from_id: 1 }),
    feature(6, 'water', 'swale', { type: 'LineString', coordinates: [[-30, 0], [0, 0]] }, { to_id: 1 }),
    feature(7, 'notes', 'infiltration_test', { type: 'Point', coordinates: [5, 5] }),
    feature(8, 'plants', 'plant', { type: 'Point', coordinates: [5, 5] }, { climbs_on: 4 }),
  ]
  const kin = kinOf([pond], all, linesOf as never)
  assert.deepEqual(kin.map((k) => [(k.feature as { id: number }).id, k.how]), [[2, 'rides'], [3, 'rides'], [8, 'rides'], [5, 'tied']])
  const tie = kin.find((k) => k.how === 'tied')
  assert.ok(tie && tie.how === 'tied' && tie.first === 1 && tie.last === null)
  // A plant that is not at home in water stays where it is, and is told so.
  assert.deepEqual(kinOf([pond], all, linesOf as never, (f) => (f as { id: number }).id !== 3).map((k) => (k.feature as { id: number }).id), [2, 8, 5])
  // The vine goes with its tree.
  assert.deepEqual(kinOf([all[3]], all, linesOf as never).map((k) => (k.feature as { id: number }).id), [8])
})

test('a corner bends a line of few points; a side makes a new one', () => {
  const line = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }]
  const outline = { line, closed: false, square: false }
  assert.equal(gripsOf(outline).length, 5)
  const bent = pulled(outline, { is: 'corner', index: 1, at: line[1] }, { x: 10, y: 3 })
  assert.equal(bent[0], line[0])
  assert.deepEqual(bent[1], { x: 10, y: 3 })
  assert.equal(pulled(outline, { is: 'side', index: 0, at: { x: 5, y: 0 } }, { x: 5, y: 2 }).length, 4)
  const { grip, metres } = gripNear(outline, { x: 14, y: 1 })
  assert.deepEqual([grip.is, grip.index, metres], ['side', 1, 1])
})

test('a pond drawn by hand gives way around the hand, and stays put on its other side', () => {
  const ring = Array.from({ length: 48 }, (_, i) => ({ x: 10 * Math.cos((i / 48) * 2 * Math.PI), y: 10 * Math.sin((i / 48) * 2 * Math.PI) }))
  assert.ok(ring.length > CORNERS_MOST)
  const outline = { line: ring, closed: true, square: false }
  assert.ok(gripsOf(outline).every((g) => g.is === 'bend'))
  const after = pulled(outline, { is: 'bend', index: 0, at: ring[0] }, { x: 14, y: 0 })
  close(after[0].x, 14)
  assert.equal(after[24], ring[24])
  assert.ok(after[2].x - ring[2].x > 2 && after[2].x - ring[2].x < 4)
})

test('a building keeps its square corners whatever is pulled', () => {
  const ring = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }]
  assert.ok(isSquare(ring))
  const outline = { line: ring, closed: true, square: true }
  const corner = pulled(outline, { is: 'corner', index: 0, at: ring[0] }, { x: -2, y: -1 })
  assert.ok(isSquare(corner))
  assert.equal(corner[2], ring[2])
  close(corner[0].x, -2); close(corner[0].y, -1)
  const side = pulled(outline, { is: 'edge', index: 1, at: { x: 4, y: 1.5 } }, { x: 6, y: 9 })
  assert.ok(isSquare(side))
  close(side[1].x, 6); close(side[1].y, 0)
  // Pushed through the other side, it stops at the least a room can be.
  close(pulled(outline, { is: 'edge', index: 1, at: ring[1] }, { x: -8, y: 0 })[1].x, 0.5)
})

// ---- Neighbours ------------------------------------------------------------------

const crowns = new Map([[10, { spread: 6, tall: true, strata: 'canopy' }], [11, { spread: 6, tall: true, strata: 'canopy' }], [12, { spread: 1, tall: false, strata: 'shrub' }]])
const things = (...features: never[]) => thingsOf(features, linesOf as never, crowns, (f) => `#${f.properties.id}`)
const pondAt = (x: number) => feature(1, 'water', 'pond', { type: 'Polygon', coordinates: [[[x, 0], [x + 10, 0], [x + 10, 10], [x, 10], [x, 0]]] })
const rules = (moving: Thing[], around: Thing[], more = {}) => near(moving, around, more).map((c) => [c.rule, c.tone, Math.round(c.metres * 10) / 10])

test('a pond under a crown gets its leaves; further away only the distance is said', () => {
  const apple = things(feature(10, 'plants', 'plant', { type: 'Point', coordinates: [0, 5] }))
  assert.deepEqual(rules(things(pondAt(1)), apple), [['leaves', 'bad', 1]])
  assert.deepEqual(rules(things(pondAt(2.5)), apple), [['leaves', 'warn', 2.5]])
  assert.deepEqual(rules(things(pondAt(6)), apple, { measure: ['tree'] }), [['far', 'far', 6]])
  assert.deepEqual(rules(things(pondAt(-4)), apple), [['in_pond', 'bad', 0]])
})

test('two crowns of the same storey too close are said, not a shrub under a tree', () => {
  const [a, b, shrub] = things(
    feature(10, 'plants', 'plant', { type: 'Point', coordinates: [0, 0] }), feature(11, 'plants', 'plant', { type: 'Point', coordinates: [3.5, 0] }), feature(12, 'plants', 'plant', { type: 'Point', coordinates: [1, 0] }),
  )
  assert.deepEqual(rules([a], [b, shrub]), [['tight', 'warn', 3.5]])
})

test('the nearest neighbour is named with the year their crowns come to it, whatever its storey', () => {
  // Half a metre more of crown every year, up to its adult width.
  const grows = (spread: number, strata: string, tall = true) => ({ spread, tall, strata, spreadIn: (year: number) => Math.min(spread, year / 2) })
  const guild = new Map([[10, grows(6, 'canopy')], [11, grows(4, 'shrub')], [12, grows(1, 'herbaceous', false)], [13, grows(2, 'vine')]])
  const at = (id: number, x: number) => thingsOf([feature(id, 'plants', 'plant', { type: 'Point', coordinates: [x, 0] })], linesOf as never, guild, (f) => `#${f.properties.id}`)
  const said = (moving: Thing[], around: Thing[]) => near(moving, around, { kindly: true, until: 30 }).map((c) => [c.rule, c.other.id, c.year])
  // A shrub 60 cm from a tree stands in its branches: said, though they are of two storeys.
  // The year is that of the first touch, as for any two crowns.
  assert.deepEqual(said(at(11, 0.6), at(10, 0)), [['tight', 10, 2]])
  // A little further, they are two layers: when they meet, and no warning.
  const [layer] = near(at(11, 2.4), at(10, 0), { kindly: true })
  assert.deepEqual([layer.rule, layer.tone, layer.year], ['touch', 'far', 5])
  assert.deepEqual(said(at(12, 0.6), [...at(11, 0), ...at(10, 2.7)]), [['touch', 11, 2]])
  assert.deepEqual(said(at(12, 9), at(10, 0)), [])
  // A row is not told one by one.
  assert.deepEqual(near([...at(12, 0.6)], at(11, 0)), [])
})

test('a tree near a buried tank is told of its roots; a herb, or a tank that stands on the ground, is not', () => {
  const tank = (props = {}) => thingsOf([feature(30, 'water', 'water_tank', { type: 'Point', coordinates: [0, 0] }, { capacity_l: 5000, ...props })], linesOf as never, crowns, () => 'Citerne')
  const at = (id: number, x: number) => things(feature(id, 'plants', 'plant', { type: 'Point', coordinates: [x, 0] }))
  assert.deepEqual(rules(at(10, 2.5), tank()), [['roots', 'warn', 1.6]])
  assert.deepEqual(rules(at(12, 2.5), tank()), [])
  assert.deepEqual(rules(at(10, 2.5), tank({ tank_type: 'above_ground' })), [])
  assert.deepEqual(rules(at(10, 4), tank()), [])
})

test('a climber beside its wall has what it needs; a tree there is told of its branches', () => {
  const wall = things(feature(22, 'structures', 'shelter', { type: 'Polygon', coordinates: [[[0, -2], [3, -2], [3, 2], [0, 2], [0, -2]]] }))
  const crown = { spread: 4, tall: true, spreadIn: (year: number) => Math.min(4, year / 4) }
  const at = (strata: string, x: number) => thingsOf([feature(9, 'plants', 'plant', { type: 'Point', coordinates: [x, 0] })], linesOf as never, new Map([[9, { ...crown, strata }]]), () => 'x')
  const said = (own: Thing[]) => near(own, wall, { kindly: true }).map((c) => [c.rule, c.tone])
  assert.deepEqual(said(at('vine', -0.33)), [['climbs', 'far']])
  assert.deepEqual(said(at('vine', -2)), [])
  assert.deepEqual(said(at('sub_canopy', -0.6)), [['crown', 'bad']])
  assert.equal(near(at('sub_canopy', -0.6), wall)[0].year, 5)
  assert.deepEqual(said(at('vine', 1)), [['in_building', 'bad']])
})

test('a line that crosses a pond, a house or a swale is told so; one that arrives there is not', () => {
  const pond = things(pondAt(0))
  const path = (coordinates: number[][]) => things(feature(20, 'access', 'path', { type: 'LineString', coordinates }, { width_m: 1.2 }))
  assert.deepEqual(rules(path([[-5, 5], [15, 5]]), pond), [['crosses_pond', 'bad', 0]])
  assert.deepEqual(rules(path([[-5, 5], [0.5, 5]]), pond), [])
  const swale = things(feature(21, 'water', 'swale', { type: 'LineString', coordinates: [[0, -10], [0, 10]] }, { width_m: 1 }))
  assert.deepEqual(rules(path([[-5, 0], [5, 0]]), swale), [['crosses_works', 'warn', 0]])
  assert.equal(near(path([[-5, 0], [5, 0]]), swale)[0].other.id, 21)
  const house = things(feature(22, 'structures', 'building', { type: 'Polygon', coordinates: [[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]] }))
  assert.deepEqual(rules(path([[-5, 0], [5, 0]]), house), [['crosses_building', 'bad', 0]])
  assert.deepEqual(rules(things(pondAt(2.5)), house), [['damp', 'warn', 1.5]])
})

test('digging beside a buried cable is told; an overhead line leaves the ground free', () => {
  const cable = (more: object) => things(feature(30, 'networks', 'electric_line', { type: 'LineString', coordinates: [[0, -10], [0, 20]] }, more))
  assert.deepEqual(rules(things(pondAt(0.5)), cable({ buried: true })), [['cable', 'bad', 0.5]])
  assert.equal(cable({ buried: false }).length, 0)
  assert.equal(cable({ height_m: 8 }).length, 0)
})

test('a card leaves the drawing and the hand in the clear, and stays where it was while that is good enough', () => {
  const frame = { left: 380, top: 20, right: 1270, bottom: 880 }
  const line = dotted([{ x: 500, y: 600 }, { x: 900, y: 560 }])
  const box = { w: 300, h: 150 }
  const at = clearOf(box, frame, { x: 900, y: 560 }, line)
  assert.ok(!line.some((p) => p.x > at.x && p.x < at.x + box.w && p.y > at.y && p.y < at.y + box.h), 'off the line')
  assert.ok(at.x >= frame.left && at.x + box.w <= frame.right && at.y >= frame.top && at.y + box.h <= frame.bottom)
  assert.deepEqual(clearOf(box, frame, { x: 904, y: 558 }, line, at), at)
})
