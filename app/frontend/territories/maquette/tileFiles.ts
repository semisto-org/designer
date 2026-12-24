import earcut from 'earcut'

/**
 * Reads the tiles of a commune's detailed model (Maquette::TileFiles, which
 * documents the format: change both together) and turns them into what the
 * graphics card draws (detailLayer.ts). No DOM here: tested with Node.
 */

export const DETAIL_ZOOM = 14
const UNITS = 16_384
/** Heights are kept in steps of 5 cm. */
const HEIGHT = 0.05
const NO_WALL = 0xffff
/** How far walls go into the ground, for the land that falls along them (metres). */
const FOOTING = 3

/** One corner of a wall or roof, in floats: place in the tile (0 to 1), height over the ground, the ground; then, on a wall, how far along it and up, its length and its eaves, and on a roof its rows of tiles, 0 and the depth under the ridge. */
export const BUILDING_FLOATS = 8
/** Then in bytes: normal (3 signed, 1 spare), colour (3) and what it is. */
export const BUILDING_BYTES = BUILDING_FLOATS * 4 + 8
export const ROOF = 0
export const HOME_WALL = 1
export const ANNEX_WALL = 2
export const WATER = 3

/** One tree: place in the tile, ground, height, radius, chance, then its colour and whether it keeps its needles. */
export const TREE_FLOATS = 6
export const TREE_BYTES = TREE_FLOATS * 4 + 4

/**
 * Façades of the region, seen from the street: the survey flies too high to
 * see them, so each building draws one of these (its official number decides,
 * always the same). Bricks first, then painted or rendered walls.
 */
const FACADES = [
  [150, 104, 86], [139, 95, 80], [160, 118, 97], [128, 92, 80], [146, 108, 92], [168, 130, 108], [134, 100, 88], [152, 122, 104],
  [214, 207, 193], [222, 217, 206], [203, 193, 176], [190, 178, 161], [176, 164, 148],
]
const ANNEXES = [[144, 108, 92], [164, 150, 134], [138, 126, 113], [184, 176, 164], [122, 110, 98]]

/** `count` corners of walls and roofs, then `water` corners of water. */
export type TileBuildings = { vertices: ArrayBuffer; count: number; water: number; lowest: number; highest: number }

/**
 * The walls, roofs and waters of a tile as triangles. `metres`: the tile's side on
 * the ground; `grade` corrects the colours read on the photo.
 */
export function readBuildings(bytes: ArrayBuffer, metres: number, grade: (rgba: Uint8ClampedArray) => void): TileBuildings {
  const view = new DataView(bytes)
  const total = view.getUint32(0, true)
  let at = 4
  // First pass: how many corners, so the memory is asked once.
  let count = 0
  let scan = 4
  for (let b = 0; b < total; b++) {
    const faces = view.getUint8(scan + 4)
    scan += 5
    for (let f = 0; f < faces; f++) {
      const points = view.getUint8(scan + 3)
      scan += 4
      count += Math.max(0, points - 2) * 3
      for (let p = 0; p < points; p++) {
        if (view.getUint16(scan + 6, true) !== NO_WALL) count += 6
        scan += 10
      }
    }
  }
  // Waters are cut into triangles first: only then are they counted.
  const waters = readWaters(view, scan)
  const vertices = new ArrayBuffer((count + waters.reduce((sum, { order }) => sum + order.length, 0)) * BUILDING_BYTES)
  const floats = new Float32Array(vertices)
  const signed = new Int8Array(vertices)
  const octets = new Uint8Array(vertices)
  const wide = BUILDING_BYTES / 4
  let n = 0
  let lowest = Infinity
  let highest = -Infinity
  const corner = (x: number, y: number, h: number, ground: number, wall: number[], normal: number[], colour: ArrayLike<number>, what: number) => {
    const f = n * wide
    floats[f] = x / UNITS
    floats[f + 1] = y / UNITS
    floats[f + 2] = h
    floats[f + 3] = ground
    floats.set(wall, f + 4)
    const o = n * BUILDING_BYTES + BUILDING_FLOATS * 4
    for (let k = 0; k < 3; k++) {
      signed[o + k] = Math.round(normal[k] * 127)
      octets[o + 4 + k] = colour[k]
    }
    octets[o + 7] = what
    n++
  }

  const scale = metres / UNITS
  for (let b = 0; b < total; b++) {
    const ground = view.getUint16(at, true) * HEIGHT
    const kind = view.getUint8(at + 2) >> 1
    const seed = view.getUint8(at + 3)
    const faces = view.getUint8(at + 4)
    at += 5
    const what = kind === 1 ? ANNEX_WALL : HOME_WALL
    const list = kind === 1 ? ANNEXES : FACADES
    const facade = list[(seed * 7) % list.length].map((v) => v + ((seed * 13) % 17) - 8)
    lowest = Math.min(lowest, ground)
    for (let f = 0; f < faces; f++) {
      const colour = new Uint8ClampedArray([view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), 255])
      grade(colour)
      const points = view.getUint8(at + 3)
      at += 4
      const xs: number[] = []
      const ys: number[] = []
      const hs: number[] = []
      const lows: [number, number][] = []
      const flat: number[] = []
      for (let p = 0; p < points; p++) {
        xs.push(view.getInt16(at, true))
        ys.push(view.getInt16(at + 2, true))
        hs.push(view.getUint16(at + 4, true) * HEIGHT)
        lows.push([view.getUint16(at + 6, true), view.getUint16(at + 8, true)])
        flat.push(xs[p], ys[p])
        at += 10
        highest = Math.max(highest, ground + hs[p])
      }
      const normal = roofNormal(xs, ys, hs, scale)
      const down = Math.hypot(normal[0], normal[1])
      // Rows of tiles follow the slope: `along` runs level, `up` climbs.
      const along = down > 0.02 ? [-normal[1] / down, normal[0] / down] : [1, 0]
      const peak = Math.max(...hs)
      const triangles = earcut(flat)
      for (let k = 0; k < (points - 2) * 3; k++) {
        const p = triangles[k] ?? 0
        const x = xs[p] * scale
        const y = ys[p] * scale
        corner(xs[p], ys[p], hs[p], ground, [x * along[0] + y * along[1], x * along[1] - y * along[0], 0, peak - hs[p]], normal, colour, ROOF)
      }
      // Which way the ring turns decides which side of a wall is outside.
      const turn = area(xs, ys) > 0 ? 1 : -1
      for (let p = 0; p < points; p++) {
        const q = (p + 1) % points
        const dx = (xs[q] - xs[p]) * scale
        const dy = (ys[q] - ys[p]) * scale
        const length = Math.hypot(dx, dy)
        if (lows[p][0] === NO_WALL) continue
        const low = lows[p].map((v) => (v === 0 ? -FOOTING : v * HEIGHT))
        const side = length > 0 ? [(dy / length) * turn, (-dx / length) * turn, 0] : [1, 0, 0]
        const eaves = Math.min(hs[p], hs[q])
        const tone = facade
        const a = (h: number) => corner(xs[p], ys[p], h, ground, [0, h, length, eaves], side, tone, what)
        const c = (h: number) => corner(xs[q], ys[q], h, ground, [length, h, length, eaves], side, tone, what)
        a(hs[p]); a(low[0]); c(hs[q]); c(hs[q]); a(low[0]); c(low[1])
      }
    }
  }
  const solid = n
  for (const { xs, ys, levels, order, colour } of waters) {
    for (const p of order) {
      corner(xs[p], ys[p], 0, levels[p], [xs[p] * scale, ys[p] * scale, 0, 0], [0, 0, 1], colour, WATER)
      lowest = Math.min(lowest, levels[p])
      highest = Math.max(highest, levels[p])
    }
  }
  return { vertices, count: solid, water: n - solid, lowest: n ? lowest : 0, highest: n ? highest : 0 }
}

type Water = { xs: number[]; ys: number[]; levels: number[]; order: number[]; colour: number[] }

function readWaters(view: DataView, from: number): Water[] {
  let at = from + 4
  return Array.from({ length: view.getUint32(from, true) }, () => {
    const water: Water = { xs: [], ys: [], levels: [], order: [], colour: [view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2)] }
    const rings = view.getUint8(at + 3)
    const flat: number[] = []
    const islands: number[] = []
    at += 4
    for (let r = 0; r < rings; r++) {
      if (r > 0) islands.push(water.xs.length)
      const points = view.getUint32(at, true)
      at += 4
      for (let p = 0; p < points; p++, at += 12) {
        const [x, y] = [view.getInt32(at, true), view.getInt32(at + 4, true)]
        water.xs.push(x)
        water.ys.push(y)
        water.levels.push(view.getUint32(at + 8, true) * HEIGHT)
        flat.push(x, y)
      }
    }
    water.order = earcut(flat, islands)
    return water
  })
}

/** The way a flat roof face looks (Newell), x east, y south, z up. */
function roofNormal(xs: number[], ys: number[], hs: number[], scale: number): number[] {
  let [nx, ny, nz] = [0, 0, 0]
  for (let i = 0; i < xs.length; i++) {
    const j = (i + 1) % xs.length
    const [ax, ay, az, bx, by, bz] = [xs[i] * scale, ys[i] * scale, hs[i], xs[j] * scale, ys[j] * scale, hs[j]]
    nx += (ay - by) * (az + bz)
    ny += (az - bz) * (ax + bx)
    nz += (ax - bx) * (ay + by)
  }
  const length = Math.hypot(nx, ny, nz) || 1
  const up = nz < 0 ? -1 : 1
  return [(nx * up) / length, (ny * up) / length, (nz * up) / length]
}

function area(xs: number[], ys: number[]): number {
  return xs.reduce((sum, x, i) => {
    const j = (i + 1) % xs.length
    return sum + x * ys[j] - xs[j] * ys[i]
  }, 0)
}

export type TreeCell = { trees: ArrayBuffer; count: number; lowest: number; highest: number }

/** The trees of a tile, sorted into `side` × `side` cells (row by row), so far ones are drawn simpler and those behind not at all. */
export function readTrees(bytes: ArrayBuffer, side: number, grade: (rgba: Uint8ClampedArray) => void): (TreeCell | null)[] {
  const view = new DataView(bytes)
  const total = view.getUint32(0, true)
  const cellOf = new Uint16Array(total)
  const counts = new Uint32Array(side * side)
  const share = (at: number) => Math.min(side - 1, Math.max(0, Math.floor((view.getInt16(at, true) / UNITS) * side)))
  for (let t = 0; t < total; t++) {
    cellOf[t] = share(4 + t * 12 + 2) * side + share(4 + t * 12)
    counts[cellOf[t]]++
  }
  const cells = Array.from(counts, (count) => (count ? { trees: new ArrayBuffer(count * TREE_BYTES), count: 0, lowest: Infinity, highest: -Infinity } : null))
  const colour = new Uint8ClampedArray(4)
  for (let t = 0; t < total; t++) {
    const cell = cells[cellOf[t]]
    if (!cell) continue
    const at = 4 + t * 12
    const ground = view.getUint16(at + 4, true) * HEIGHT
    const height = view.getUint8(at + 6) / 4
    const floats = new Float32Array(cell.trees, cell.count * TREE_BYTES, TREE_FLOATS)
    floats[0] = view.getInt16(at, true) / UNITS
    floats[1] = view.getInt16(at + 2, true) / UNITS
    floats[2] = ground
    floats[3] = height
    floats[4] = view.getUint8(at + 7) / 10
    // The same tree always leans and bulges the same way.
    floats[5] = ((view.getInt16(at, true) * 31 + view.getInt16(at + 2, true) * 17) & 1023) / 1024
    colour.set([view.getUint8(at + 8), view.getUint8(at + 9), view.getUint8(at + 10), 255])
    grade(colour)
    const octets = new Uint8Array(cell.trees, cell.count * TREE_BYTES + TREE_FLOATS * 4, 4)
    octets.set(colour.subarray(0, 3))
    octets[3] = view.getUint8(at + 11)
    cell.count++
    cell.lowest = Math.min(cell.lowest, ground)
    cell.highest = Math.max(cell.highest, ground + height)
  }
  return cells
}
