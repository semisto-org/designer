import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildingLayer, drawnBuildings, mergeBuildings, postsOf, sunlitSurface, taggedHeight, type BuildingData } from '../../../app/frontend/relief/buildings.ts'
import { fromMercator, type GridMeta } from '../../../app/frontend/relief/grid.ts'

// A 20 × 20 grid of 1 m cells (at the equator a Mercator metre is a metre).
const meta: GridMeta = { west: 0, north: 20, step: 1, cols: 20, rows: 20, cellSizeM: 1 }
const lngLat = (x: number, y: number) => fromMercator(x, 20 - y) as [number, number]

function building(overrides: Partial<BuildingData> = {}): BuildingData {
  // A 6 m × 4 m footprint, x 5→11, y 5→9.
  const ring = [[5, 5], [11, 5], [11, 9], [5, 9], [5, 5]].map(([x, y]) => lngLat(x, y))
  return { id: 'w1', kind: 'house', rings: [ring], height: null, minHeight: null, levels: null, ...overrides }
}

test('tagged heights: height, then levels, then the kind of building', () => {
  assert.deepEqual(taggedHeight(building({ height: 12 })), { height: 12, source: 'tags' })
  assert.deepEqual(taggedHeight(building({ levels: 2 })), { height: 7.5, source: 'tags' })
  assert.equal(taggedHeight(building({ kind: 'shed' })).height, 3)
  assert.equal(taggedHeight(building()).source, 'guess')
})

test('the height is measured on the surface model, and the base is the lowest ground under it', () => {
  const ground = new Float32Array(400).map((_, i) => 100 + (i % 20) * 0.1)
  const surface = Float32Array.from(ground)
  for (let r = 5; r <= 9; r++) for (let c = 5; c <= 11; c++) surface[r * 20 + c] += 8.4
  const layer = buildingLayer(meta, [building({ levels: 1 })], { original: ground, ground, surface })
  const [volume] = layer.volumes
  assert.equal(volume.source, 'surface')
  assert.equal(volume.roof.type, 'flat', 'a 6 % tilt of the ground is no roof slope')
  // Measured from the lowest ground under it: 8.4 m + half the tilt.
  assert.ok(Math.abs(volume.height - 8.7) < 0.05, String(volume.height))
  assert.ok(Math.abs(volume.base - 100.5) < 1e-3)
  assert.equal(layer.covered[7 * 20 + 8], 1, 'inside')
  assert.equal(layer.covered[4 * 20 + 8], 1, 'one cell around')
  assert.equal(layer.covered[2 * 20 + 8], 0, 'further away')
  assert.ok(layer.roofs[7 * 20 + 8] > 108)
})

test('a surface model that does not see the building keeps the tags', () => {
  const ground = new Float32Array(400).fill(50)
  const layer = buildingLayer(meta, [building({ levels: 2 })], { original: ground, ground, surface: ground })
  assert.equal(layer.volumes[0].source, 'tags')
  assert.equal(layer.volumes[0].height, 7.5)
})

test('buildings off the grid are left out', () => {
  const far = [[50, 50], [55, 50], [55, 55], [50, 55], [50, 50]].map(([x, y]) => lngLat(x, y))
  const ground = new Float32Array(400).fill(50)
  const layer = buildingLayer(meta, [building({ rings: [far] })], { original: ground, ground, surface: null })
  assert.equal(layer.volumes.length, 0)
})

test('drawn buildings: active ones of a building kind, at the height of their card, planned or not', () => {
  const ring = building().rings[0]
  const drawn = drawnBuildings([
    { geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 7, kind: 'building', status: 'active', height_m: 9, planned: true } },
    { geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 8, kind: 'greenhouse', status: 'active' } },
    { geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 9, kind: 'pond', status: 'active' } },
    { geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 10, kind: 'shed', status: 'draft' } },
  ])
  assert.deepEqual(drawn.map((b) => [b.id, b.kind, b.height, b.planned]), [['drawn-7', 'building', 9, true], ['drawn-8', 'greenhouse', null, false]])
  assert.equal(taggedHeight(drawn[1]).height, 3)
})

test('a drawn building replaces the OpenStreetMap footprint it covers, and keeps its own height whatever the surface model says', () => {
  const ring = building().rings[0]
  const far = [[14, 14], [18, 14], [18, 18], [14, 18], [14, 14]].map(([x, y]) => lngLat(x, y))
  const [drawn] = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 1, kind: 'building', height_m: 5, planned: true } }])
  const merged = mergeBuildings([building({ id: 'osm-same' }), building({ id: 'osm-far', rings: [far] })], [drawn])
  assert.deepEqual(merged.map((b) => b.id), ['osm-far', 'drawn-1'])

  const ground = new Float32Array(400).fill(50)
  const surface = Float32Array.from(ground)
  for (let r = 5; r <= 9; r++) for (let c = 5; c <= 11; c++) surface[r * 20 + c] += 12
  const layer = buildingLayer(meta, [drawn], { original: ground, ground, surface })
  assert.equal(layer.volumes[0].height, 5)
  assert.equal(layer.volumes[0].planned, true)
  assert.equal(layer.volumes[0].source, 'tags')
  assert.ok(layer.roofs[7 * 20 + 8] >= 55, 'its roof is there for the shadows')
})

test('a drawn building wears the roof of its card: shape, gutters, ridge and side', () => {
  const ring = building().rings[0]
  const [drawn] = drawnBuildings([{
    geometry: { type: 'Polygon', coordinates: [ring] },
    properties: { id: 3, kind: 'building', height_m: 8, roof: 'pitched', eaves_m: 5, ridge: 'long' },
  }])
  assert.deepEqual(drawn.roof, { shape: 'gable', eaves: 5, ridge: 'long', flip: false })
  const ground = new Float32Array(400).fill(50)
  const [volume] = buildingLayer(meta, [drawn], { original: ground, ground, surface: null }).volumes
  assert.equal(volume.roof.type, 'gable')
  assert.equal(volume.drawn, true)
  assert.ok(Math.abs(volume.height - 8) < 1e-6)
  assert.ok(Math.abs(volume.eaves - 5) < 1e-6)

  const hip = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 4, kind: 'shed', height_m: 2, roof: 'hip' } }])[0]
  assert.equal(hip.roof?.shape, 'hip')
  // A green roof is flat; a card without roof keeps the flat volume of before.
  assert.equal(drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 5, kind: 'building', roof: 'green' } }])[0].roof?.shape, 'flat')
  assert.equal(drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 6, kind: 'building' } }])[0].roof, undefined)
})

test('a low drawn shed keeps its own height under the guessed minimum', () => {
  const ring = building().rings[0]
  const [drawn] = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 3, kind: 'poultry_house', height_m: 1.5 } }])
  const ground = new Float32Array(400).fill(50)
  const [volume] = buildingLayer(meta, [drawn], { original: ground, ground, surface: null }).volumes
  assert.ok(Math.abs(volume.height - 1.5) < 1e-6)
})

test('a wall drawn as a line stands as thin blocks at its height, beside the buildings', () => {
  const line = [[4.9, 50.3], [4.9001, 50.3], [4.9001, 50.3001]]
  const walls = drawnBuildings([{ geometry: { type: 'LineString', coordinates: line }, properties: { id: 7, kind: 'wall', height_m: 1.6, material: 'dry_stone' } }])
  assert.equal(walls.length, 2, 'one block per segment')
  assert.ok(walls.every((w) => w.kind === 'wall' && w.height === 1.6 && w.id.startsWith('drawn-wall-7-')))
  // Half a metre thick (dry stone): the first segment runs east, its block is 0.5 m north-south.
  const lats = walls[0].rings[0].map((p) => p[1])
  assert.ok(Math.abs((Math.max(...lats) - Math.min(...lats)) * 110_540 - 0.5) < 0.01)
  const house = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [[[4.9, 50.3], [4.9002, 50.3], [4.9002, 50.3002], [4.9, 50.3002], [4.9, 50.3]]] }, properties: { id: 8, kind: 'building' } }])
  const merged = mergeBuildings([], [...house, ...walls])
  assert.equal(merged.length, 3, 'a wall never replaces a building')
})

test('a greenhouse keeps its covering, to be drawn see-through', () => {
  const ring = [[4.9, 50.3], [4.9001, 50.3], [4.9001, 50.3001], [4.9, 50.3001], [4.9, 50.3]]
  const [glass] = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 9, kind: 'greenhouse', covering: 'glass' } }])
  assert.equal(glass.glazing, 'glass')
  const [plain] = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 10, kind: 'greenhouse' } }])
  assert.equal(plain.glazing, 'polycarbonate', 'its default covering')
  const [shed] = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: 11, kind: 'shed' } }])
  assert.equal(shed.glazing, undefined)
})

test('a shelter is a roof on posts, on the ground levelled for it', () => {
  const closed = [lngLat(4, 4), lngLat(12, 4), lngLat(12, 9), lngLat(4, 9), lngLat(4, 4)]
  const [data] = drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [closed] }, properties: { id: 9, kind: 'shelter', traced_in: '3d' } }])
  assert.equal(data.height, 2.5)
  assert.deepEqual([data.roof?.shape, data.open, data.unseen], ['gable', true, true])
  assert.equal(data.roof?.eaves, 2)
  // The roof of its card wins, and a shed keeps its walls.
  assert.equal(drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [closed] }, properties: { id: 9, kind: 'shelter', roof: 'flat' } }])[0].roof?.shape, 'flat')
  assert.equal(drawnBuildings([{ geometry: { type: 'Polygon', coordinates: [closed] }, properties: { id: 9, kind: 'shed' } }])[0].open, undefined)
  const posts = postsOf([{ x: 0, y: 0, top: 2 }, { x: 8, y: 0, top: 2 }, { x: 8, y: 3, top: 3 }, { x: 0, y: 3, top: 3 }])
  assert.equal(posts.length, 6, 'one at each corner, one in the middle of each long side')
  assert.ok(posts.some((p) => p.x === 4 && p.y === 0))
})

test('the sun goes through the glass of a greenhouse, drawn or already in the surface model, and not through a house', () => {
  const relief = new Float32Array(400).fill(50)
  const [inside, beside, far] = [7 * 20 + 8, 7 * 20 + 12, 7 * 20 + 16]
  const house = { ...building({ kind: 'building', height: 3 }), drawn: true }
  const greenhouse = { ...building({ kind: 'greenhouse', height: 2.6 }), drawn: true, glazing: 'glass' as const }
  const layerOf = (one: BuildingData, surface: Float32Array) => buildingLayer(meta, [one], { original: relief, ground: relief, surface })

  const lawn = new Float32Array(400).fill(50.1)
  assert.ok(Math.abs(layerOf(greenhouse, lawn).roofs[inside] - 52.6) < 1e-3, 'it still has a roof')
  assert.equal(sunlitSurface(lawn, relief, layerOf(greenhouse, lawn))[inside], lawn[inside])
  assert.ok(sunlitSurface(lawn, relief, layerOf(house, lawn))[inside] > 52.9)

  // Seen from the plane, its walls blurred over the cell beside them; a tree stands further on.
  const seen = Float32Array.from(lawn)
  for (let r = 5; r <= 9; r++) for (let c = 5; c <= 11; c++) seen[r * 20 + c] = 52.5
  seen[beside] = 51.3
  seen[far] = 58
  const lit = sunlitSurface(seen, relief, layerOf(greenhouse, seen))
  assert.deepEqual([lit[inside], lit[beside], lit[far]], [50, 50, 58])
  // A crown above the glass still shades it.
  seen[inside] = 57
  assert.equal(sunlitSurface(seen, relief, layerOf(greenhouse, seen))[inside], 57)
})
