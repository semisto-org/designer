import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MODEL_EXAGGERATION, NEAR_EXAGGERATION, VOLUME_EXAGGERATION, gradePhoto, gradeRoof, layFineGround, modelCamera, neighbourhood, raiseGround, stretchAt, summerPhoto, tilePixel } from '../../../app/frontend/territories/modelView.ts'

test('the maquette opens on the latest whole summer photo', () => {
  assert.equal(summerPhoto([
    { key: 'ortho_2026', options: { year: 2026, season: 'spring', default: true } },
    { key: 'ortho_2025_ete', options: { year: 2025, season: 'summer', partial: true } },
    { key: 'ortho_2020_ete', options: { year: 2020, season: 'summer' } },
    { key: 'ortho_2023_ete', options: { year: 2023, season: 'summer' } },
    { key: 'ortho_2023_ete_ir', options: { year: 2023, season: 'summer', infrared_of: 'ortho_2023_ete' } },
  ]), 'ortho_2023_ete')
  assert.equal(summerPhoto([{ key: 'ortho', options: {} }]), null)
})

test('only places close to the commune are named', () => {
  const [ring] = neighbourhood([4, 50, 5, 51]).coordinates
  assert.ok(ring[0][0] < 4 && ring[0][0] > 3.5)
  assert.ok(ring[2][1] > 51 && ring[2][1] < 51.5)
  assert.deepEqual(ring[0], ring[4])
})

test('a place falls on its pixel of a map tile', () => {
  assert.deepEqual(tilePixel([0, 0], 1, 0, 0, 256), [256, 256])
  assert.deepEqual(tilePixel([-180, 0], 0, 0, 0, 256), [0, 128])
  const [x, y] = tilePixel([4.14, 50.61], 13, 4190, 2756, 256)
  assert.ok(x > 0 && x < 256 && y > 0 && y < 256, `${x}, ${y}`)
})

test('the photo is lit without touching what is cut away', () => {
  // A dark bluish meadow, a pale field, a pixel outside the commune.
  const data = new Uint8ClampedArray([40, 70, 60, 255, 180, 165, 150, 255, 10, 20, 30, 0])
  gradePhoto(data)
  assert.ok(data[1] > 70 && data[1] > data[0] && data[0] > data[2], 'the meadow is a lighter, warmer green')
  assert.ok(data[4] > data[5] && data[5] > data[6], 'the field stays an ochre')
  assert.deepEqual([...data.slice(8)], [10, 20, 30, 0])
})

// MapLibre's projection over flat ground, to check the frame it gives.
function project([lng, lat]: number[], camera: { center: [number, number]; zoom: number }, width: number, height: number, pitch: number, bearing: number, fov: number) {
  const rad = Math.PI / 180
  const size = 512 * 2 ** camera.zoom
  const [px, py] = tilePixel([lng, lat], 0, 0, 0, size)
  const [cx, cy] = tilePixel(camera.center, 0, 0, 0, size)
  const [dx, dy] = [px - cx, cy - py]
  const x = dx * Math.cos(bearing * rad) - dy * Math.sin(bearing * rad)
  const y = dx * Math.sin(bearing * rad) + dy * Math.cos(bearing * rad)
  const distance = height / 2 / Math.tan((fov * rad) / 2)
  const depth = distance + y * Math.sin(pitch * rad)
  return [width / 2 + (x * distance) / depth, height / 2 - (y * Math.cos(pitch * rad) * distance) / depth]
}

for (const [name, width, height] of [['a computer', 960, 900], ['a phone', 390, 380]] as const) {
  test(`the tilted commune fills the frame of ${name}`, () => {
    const boundary = { type: 'MultiPolygon' as const, coordinates: [[[[4.02, 50.62], [4.2, 50.68], [4.28, 50.6], [4.12, 50.56], [4.02, 50.62]]]] }
    const frame = { width, height, top: 90, bottom: 40, left: 20, right: 20 }
    const camera = modelCamera(boundary, frame, 50, -12, 36.87)
    const seen = boundary.coordinates[0][0].map((point) => project(point, camera, width, height, 50, -12, 36.87))
    const xs = seen.map(([x]) => x)
    const ys = seen.map(([, y]) => y)
    assert.ok(Math.min(...xs) > 18 && Math.max(...xs) < width - 18, `x ${Math.min(...xs)} to ${Math.max(...xs)}`)
    assert.ok(Math.min(...ys) > 88 && Math.max(...ys) < height - 38, `y ${Math.min(...ys)} to ${Math.max(...ys)}`)
    const filled = Math.max((Math.max(...xs) - Math.min(...xs)) / (width - 40), (Math.max(...ys) - Math.min(...ys)) / (height - 130))
    assert.ok(filled > 0.97, `fills ${filled}`)
  })
}

test('trees stand on the relief, less stretched than it', () => {
  // 2 × 2 terrarium tiles, all at 100 m; a 25 m tree in the first pixel.
  const relief = new Uint8ClampedArray([1, 2, 3, 4].flatMap(() => [0, 100, 0, 255]))
  const canopy = new Uint8ClampedArray(16)
  canopy[0] = 25
  const raised = raiseGround(relief, 2, 2, { parts: 1, column: 0, row: 0 }, canopy)
  // 25 m × 1.6 once MapLibre has stretched everything by 2.5.
  assert.equal(raised[1] + raised[2] / 256, 116)
  assert.deepEqual([...raised.slice(4, 8)], [0, 100, 0, 255])
})

test('closer than the relief goes, a tile is a smooth corner of its ancestor', () => {
  // West at 0 m, east at 200 m.
  const relief = new Uint8ClampedArray([0, 0, 0, 255, 0, 200, 0, 255, 0, 0, 0, 255, 0, 200, 0, 255])
  const corner = raiseGround(relief, 2, 2, { parts: 2, column: 0, row: 1 }, null)
  assert.deepEqual([corner[1], corner[5]], [0, 50])
  // The same into a finer picture: still smooth, from 0 to 200 m.
  const finer = raiseGround(relief, 2, 4, { parts: 1, column: 0, row: 0 }, null)
  assert.deepEqual([0, 1, 2, 3].map((i) => finer[i * 4 + 1]), [0, 50, 150, 200])
})

test('the fine relief takes over as much as its last four bits say', () => {
  const height = (pixels: Uint8ClampedArray, i: number) => pixels[i] * 256 + pixels[i + 1] + pixels[i + 2] / 256 - 32768
  const coarse = raiseGround(new Uint8ClampedArray([1, 2, 3].flatMap(() => [128, 100, 0, 255]).concat([128, 100, 0, 255])), 2, 2, { parts: 1, column: 0, row: 0 }, null, 90)
  assert.equal(height(coarse, 0), 10)
  // 104.5 m: all of it, about half of it, none of it.
  layFineGround(coarse, new Uint8ClampedArray([128, 104, 128 + 15, 255, 128, 104, 128 + 8, 255, 128, 104, 128, 255, 128, 104, 128, 255]), null, 90)
  assert.equal(height(coarse, 0), 14.5)
  assert.ok(Math.abs(height(coarse, 4) - 12.4) < 0.01)
  assert.equal(height(coarse, 8), 10)
})

test('the closer one comes, the truer the relief and what stands on it', () => {
  assert.deepEqual(stretchAt(11), { relief: MODEL_EXAGGERATION, volume: VOLUME_EXAGGERATION })
  assert.ok(Math.abs(stretchAt(17).relief - NEAR_EXAGGERATION) < 1e-9)
  assert.ok(stretchAt(14).relief < MODEL_EXAGGERATION && stretchAt(14).relief > NEAR_EXAGGERATION)
})

test('a roof keeps the red of its tiles, never a green', () => {
  const tiles = new Uint8ClampedArray([150, 95, 80, 255])
  const mossy = new Uint8ClampedArray([90, 110, 90, 255])
  gradeRoof(tiles)
  gradeRoof(mossy)
  assert.ok(tiles[0] > tiles[1] + 40)
  assert.ok(Math.abs(mossy[1] - mossy[0]) < 4)
})
