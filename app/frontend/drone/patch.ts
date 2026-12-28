// Which tiles of a drone view cover a piece of land, and at what zoom, to be
// painted in one canvas (the ground of the 3D relief). Web Mercator metres
// throughout: the tiles and the relief's grid share that frame, so nothing
// is ever reprojected. Pure, no import: tested with node:test.

const HALF_WORLD = Math.PI * 6378137
export const TILE_PX = 256

/** Web Mercator metres. */
export type Area = { west: number; south: number; east: number; north: number }

/** What the patch reads and how large it is painted. */
export type PatchPlan = {
  z: number
  /** First and last tile, both included. */
  x0: number
  x1: number
  y0: number
  y1: number
  /** Canvas size, in pixels. */
  width: number
  height: number
  /** Top-left tile's corner on the canvas, and the size a tile is painted at. */
  left: number
  top: number
  tileSize: number
}

/** The part two areas share, or null. */
export function intersect(a: Area, b: Area): Area | null {
  const area = { west: Math.max(a.west, b.west), south: Math.max(a.south, b.south), east: Math.min(a.east, b.east), north: Math.min(a.north, b.north) }
  return area.east > area.west && area.north > area.south ? area : null
}

/**
 * The finest zoom of the view at which the area holds in `maxPx` pixels a
 * side: the tiles are then painted at their own size, sharp. An area too
 * wide for the coarsest zoom is painted smaller.
 */
export function planPatch(area: Area, zooms: { min: number; max: number }, maxPx: number): PatchPlan {
  const side = Math.max(area.east - area.west, area.north - area.south)
  const world = (z: number) => TILE_PX * 2 ** z
  const fits = Math.floor(Math.log2((maxPx * 2 * HALF_WORLD) / (side * TILE_PX)))
  const z = Math.max(zooms.min, Math.min(zooms.max, fits))
  const perMetre = world(z) / (2 * HALF_WORLD)
  const scale = Math.min(1, maxPx / (side * perMetre))
  const px = (area.west + HALF_WORLD) * perMetre
  const py = (HALF_WORLD - area.north) * perMetre
  const x0 = Math.floor(px / TILE_PX + 1e-6)
  const y0 = Math.floor(py / TILE_PX + 1e-6)
  // A hair within the edges, so that an area lying on a tile's border does not ask for the next one.
  const last = (edge: number) => Math.ceil(edge / TILE_PX - 1e-6) - 1
  return {
    z, x0, y0,
    x1: Math.max(x0, last((area.east + HALF_WORLD) * perMetre)),
    y1: Math.max(y0, last((HALF_WORLD - area.south) * perMetre)),
    width: Math.max(1, Math.round((area.east - area.west) * perMetre * scale)),
    height: Math.max(1, Math.round((area.north - area.south) * perMetre * scale)),
    left: (x0 * TILE_PX - px) * scale,
    top: (y0 * TILE_PX - py) * scale,
    tileSize: TILE_PX * scale,
  }
}
