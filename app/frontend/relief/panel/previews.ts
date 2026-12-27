// The small pictures of the grounds in the « Vue » tab: this very place, as
// each ground paints it, computed from its own grids at the size of a stamp.
// Pure functions; the controller turns the pixels into images.
import { CANOPY_MAX, CANOPY_RAMP, FROST_RAMP, HYPSOMETRY, WETNESS_RAMP, ramp } from '../colors.ts'
import { analyzeDrainage, downsample } from '../hydro.ts'
import { boxBlur, frostRisk, slopeAspect, spreadAccumulation, wetnessIndex, wetnessThresholdsFor } from '../station.ts'

type RGB = [number, number, number]
export type PreviewBase = 'altitude' | 'canopy' | 'aspect' | 'wetness' | 'frost' | 'landcover' | 'blocks'
export type Preview = { cols: number; rows: number; rgb: Uint8ClampedArray }

/** From north (blue) to south (orange) through east and west; a gentle slope tends to grey. */
export function aspectColor(aspect: number, slope: number): RGB {
  const southness = -Math.cos(aspect)
  const strength = Math.min(1, Math.tan(slope) / 0.25)
  const tone: RGB = southness >= 0 ? [232, 119, 46] : [59, 111, 182]
  const neutral: RGB = [222, 216, 200]
  const share = Math.abs(southness) * strength
  return neutral.map((v, j) => Math.round(v + (tone[j] - v) * share)) as RGB
}

/** The longest side of a preview, in cells; blocks are drawn far coarser. */
const SIDE = 110
const BLOCKS = 22

export function groundPreviews({ heights, surface, landcover, landcoverColor, cols, rows, cell }: {
  heights: ArrayLike<number>
  surface: ArrayLike<number> | null
  landcover: ArrayLike<number> | null
  landcoverColor: (code: number) => RGB
  cols: number
  rows: number
  cell: number
}): Partial<Record<PreviewBase, Preview>> {
  const factor = Math.max(1, Math.ceil(Math.max(cols, rows) / SIDE))
  const small = downsample(heights, cols, rows, factor)
  const size = cell * factor
  const n = small.cols * small.rows
  let low = Infinity
  let high = -Infinity
  for (let i = 0; i < n; i++) {
    low = Math.min(low, small.heights[i])
    high = Math.max(high, small.heights[i])
  }
  const span = Math.max(1, high - low)
  const { slope, aspect } = slopeAspect(small.heights, small.cols, small.rows, size)

  // Lit from the north-west, as on a paper map, a little stronger than nature.
  const light = Float32Array.from(slope, (value, i) => {
    const steep = Math.atan(Math.tan(value) * 2.5)
    return 0.62 + 0.42 * (Math.cos(steep) * Math.SQRT1_2 + Math.sin(steep) * Math.SQRT1_2 * Math.cos(aspect[i] - (7 * Math.PI) / 4)) * Math.SQRT2
  })
  const paint = (color: (i: number) => RGB, at: Preview = { cols: small.cols, rows: small.rows, rgb: new Uint8ClampedArray(n * 3) }, lit: ArrayLike<number> = light): Preview => {
    for (let i = 0; i < at.cols * at.rows; i++) color(i).forEach((v, j) => { at.rgb[i * 3 + j] = v * lit[i] })
    return at
  }

  const drainage = analyzeDrainage(small.heights, small.cols, small.rows, size)
  const wetness = boxBlur(wetnessIndex(spreadAccumulation(drainage, small.cols, small.rows, size), slope, size), small.cols, small.rows, 1)
  const frost = boxBlur(frostRisk(small.heights, drainage), small.cols, small.rows, 1)
  const [dry] = wetnessThresholdsFor(size)
  const code = (c: number, r: number, step: number) => landcover![Math.min(rows - 1, Math.floor((r + 0.5) * step)) * cols + Math.min(cols - 1, Math.floor((c + 0.5) * step))]

  const previews: Partial<Record<PreviewBase, Preview>> = {
    altitude: paint((i) => ramp((small.heights[i] - low) / span, HYPSOMETRY)),
    aspect: paint((i) => aspectColor(aspect[i], slope[i])),
    wetness: paint((i) => ramp((wetness[i] - (dry - 1.5)) / 9, WETNESS_RAMP)),
    frost: paint((i) => ramp(frost[i], FROST_RAMP)),
  }
  if (surface) {
    const tops = downsample(surface, cols, rows, factor)
    previews.canopy = paint((i) => ramp(Math.max(0, tops.heights[i] - small.heights[i]) / CANOPY_MAX, CANOPY_RAMP))
  }
  if (landcover) previews.landcover = paint((i) => landcoverColor(code(i % small.cols, Math.floor(i / small.cols), factor)))

  const step = Math.max(1, Math.ceil(Math.max(cols, rows) / BLOCKS))
  const cubes = downsample(heights, cols, rows, step)
  // One cube in two a shade darker, and the ones in front of a rise too: a building set.
  const cubeLight = Float32Array.from(cubes.heights, (h, i) => {
    const c = i % cubes.cols
    const r = Math.floor(i / cubes.cols)
    const behind = r > 0 ? cubes.heights[i - cubes.cols] : h
    return ((c + r) % 2 ? 0.96 : 1.04) + Math.max(-0.22, Math.min(0.12, (h - behind) / (span * 0.4)))
  })
  previews.blocks = paint(
    (i) => (landcover ? landcoverColor(code(i % cubes.cols, Math.floor(i / cubes.cols), step)) : ramp((cubes.heights[i] - low) / span, HYPSOMETRY)),
    { cols: cubes.cols, rows: cubes.rows, rgb: new Uint8ClampedArray(cubes.cols * cubes.rows * 3) }, cubeLight,
  )
  return previews
}
