// The elevation profile along a measured line, read in the browser on the
// map's imported relief: the ground as it is and, in « Projet » mode, the
// same relief dug with the design's works (relief/design.ts). Pure
// functions, tested in test/frontend/drawing. The slopes are those of
// Relief::Profile (get_section, for an AI): change both together.
import type { Position } from 'geojson'
import { heightAt } from '../../relief/design.ts'
import { toGrid, type GridMeta } from '../../relief/grid.ts'

export type ProfileSample = {
  /** Distance from the start of the line (m). */
  d: number
  at: [number, number]
  /** The ground as it is (m), null off the relief. */
  z: number | null
  /** The ground once the design is dug (m), null off the relief or without works. */
  project: number | null
}

export type LineProfile = {
  lengthM: number
  samples: ProfileSample[]
  /** How far the works lower and raise the ground along the line (m), null when they leave it as it is. */
  change: { lowest: number; highest: number } | null
}

export type ProfileSlopes = {
  startM: number
  endM: number
  /** Start to end (m), negative when the line goes down. */
  riseM: number
  meanPct: number
  /** The steepest stretch, up or down, with where it lies along the line (m). */
  steepest: { pct: number; from: number; to: number }
}

const MAX_SAMPLES = 300
/** A slope is read over a few steps, never from one cell of the relief to the next. */
export const SLOPE_WINDOW_M = 5
/** Under this, the works do not change the ground along the line (m). */
const CHANGE_MIN_M = 0.03

function readHeight(meta: GridMeta, heights: ArrayLike<number>, x: number, y: number): number | null {
  const half = meta.cellSizeM / 2
  // heightAt() clamps to the edge: off the relief, there is no ground to draw.
  if (x < -half || y < -half || x > (meta.cols - 1) * meta.cellSizeM + half || y > (meta.rows - 1) * meta.cellSizeM + half) return null
  const z = heightAt(heights, meta.cols, meta.rows, meta.cellSizeM, x, y)
  return Number.isFinite(z) ? z : null
}

/** The profile along the line, or null for a line of no length. */
export function lineProfile(meta: GridMeta, line: Position[], ground: ArrayLike<number>, project: ArrayLike<number> | null = null): LineProfile | null {
  const points = line.map((p) => toGrid(meta, p))
  const cumulative = [0]
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  const lengthM = cumulative[cumulative.length - 1]
  if (points.length < 2 || !(lengthM > 0.5)) return null

  const count = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(lengthM / (meta.cellSizeM / 2))))
  const samples: ProfileSample[] = []
  let lowest = 0
  let highest = 0
  let i = 0
  for (let k = 0; k <= count; k++) {
    const d = (lengthM * k) / count
    while (i < points.length - 2 && cumulative[i + 1] < d) i++
    const span = cumulative[i + 1] - cumulative[i]
    const share = span ? Math.min(1, (d - cumulative[i]) / span) : 0
    const mix = (a: number, b: number) => a + (b - a) * share
    const x = mix(points[i].x, points[i + 1].x)
    const y = mix(points[i].y, points[i + 1].y)
    const z = readHeight(meta, ground, x, y)
    const dug = project && z != null ? readHeight(meta, project, x, y) : null
    if (z != null && dug != null) {
      lowest = Math.min(lowest, dug - z)
      highest = Math.max(highest, dug - z)
    }
    samples.push({ d, at: [mix(line[i][0], line[i + 1][0]), mix(line[i][1], line[i + 1][1])], z, project: dug })
  }
  const changed = -lowest > CHANGE_MIN_M || highest > CHANGE_MIN_M
  return { lengthM, samples, change: changed ? { lowest, highest } : null }
}

/** The slopes of the ground as it is; null when the line leaves the relief. */
export function profileSlopes(samples: readonly { d: number; z: number | null }[]): ProfileSlopes | null {
  const known = samples.filter((s): s is { d: number; z: number } => s.z != null)
  if (known.length < 2) return null
  const start = known[0]
  const end = known[known.length - 1]
  if (end.d <= start.d) return null
  const riseM = end.z - start.z
  const meanPct = (riseM / (end.d - start.d)) * 100
  let steepest = { pct: meanPct, from: start.d, to: end.d }
  let j = 0
  for (let i = 0; i < known.length; i++) {
    while (j < known.length && known[j].d - known[i].d < SLOPE_WINDOW_M - 1e-6) j++
    if (j >= known.length) break
    const pct = ((known[j].z - known[i].z) / (known[j].d - known[i].d)) * 100
    if (Math.abs(pct) > Math.abs(steepest.pct) + 1e-9) steepest = { pct, from: known[i].d, to: known[j].d }
  }
  return { startM: start.z, endM: end.z, riseM, meanPct, steepest }
}

/** The sample nearest a distance along the line. */
export function sampleAt(profile: LineProfile, d: number): ProfileSample {
  const last = profile.samples.length - 1
  return profile.samples[Math.max(0, Math.min(last, Math.round((d / profile.lengthM) * last)))]
}

/** The least height the drawing spans (m), so that a flat meadow does not look like a mountain. */
const MIN_SPAN_M = 2

export type ProfileScale = { x: (d: number) => number; y: (z: number) => number; exaggeration: number }

/** Scales of the drawing: heights stretched to the box, and by how much. */
export function profileScale(profile: LineProfile, box: { left: number; right: number; top: number; bottom: number }): ProfileScale | null {
  const levels = profile.samples.flatMap((s) => [s.z, profile.change ? s.project : null]).filter((z): z is number => z != null)
  if (!levels.length) return null
  const low = Math.min(...levels)
  const high = Math.max(...levels)
  const span = Math.max(MIN_SPAN_M, high - low)
  const floor = (low + high) / 2 - span / 2
  const sx = (box.right - box.left) / profile.lengthM
  const sy = (box.bottom - box.top) / span
  return { x: (d) => box.left + d * sx, y: (z) => box.bottom - (z - floor) * sy, exaggeration: sy / sx }
}

/** SVG path of a ground line, broken where the line leaves the relief. */
export function profilePath(samples: readonly ProfileSample[], scale: ProfileScale, level: 'z' | 'project'): string {
  let pen = 'M'
  const out: string[] = []
  for (const sample of samples) {
    const z = sample[level]
    if (z == null) {
      pen = 'M'
      continue
    }
    out.push(`${pen}${scale.x(sample.d).toFixed(1)} ${scale.y(z).toFixed(1)}`)
    pen = 'L'
  }
  return out.join(' ')
}
