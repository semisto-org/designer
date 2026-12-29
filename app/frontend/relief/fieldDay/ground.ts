// The undug relief read between its nodes, as the server reads it
// (Relief::Heights#between). Pure.

import { toGrid, type GridMeta } from '../grid.ts'
import { travel, type LngLat } from './geodesy.ts'

type Relief = { meta: GridMeta; heights: ArrayLike<number> }

export function levelAt({ meta, heights }: Relief, at: LngLat): number | null {
  const { cols, rows, cellSizeM } = meta
  const p = toGrid(meta, at)
  const [c, r] = [p.x / cellSizeM, p.y / cellSizeM]
  if (c < 0 || r < 0 || c > cols - 1 || r > rows - 1) return null
  const [c0, r0] = [Math.min(cols - 2, Math.floor(c)), Math.min(rows - 2, Math.floor(r))]
  const [u, v] = [c - c0, r - r0]
  const z = (dc: number, dr: number) => heights[(r0 + dr) * cols + c0 + dc]
  const value = (z(0, 0) * (1 - u) + z(1, 0) * u) * (1 - v) + (z(0, 1) * (1 - u) + z(1, 1) * u) * v
  return Number.isFinite(value) ? value : null
}

/** Which way the ground goes down there and by how much: metres per metre, [east, north], over four metres. */
export function fallAt(relief: Relief, at: LngLat): [number, number] | null {
  const [east, west, north, south] = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([x, y]) => levelAt(relief, travel(at, x, y)))
  if (east == null || west == null || north == null || south == null) return null
  return [(west - east) / 4, (south - north) / 4]
}
