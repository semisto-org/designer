// The light and the air of the 3D view, as numbers: the sun's colour and
// strength as it climbs, the light of the open sky that fills the shadows, the
// colours of the sky, and what a machine can afford of it all. Read from the
// sun's real position: a December 10 o'clock is low, long-shadowed and golden,
// a June noon is high, white and short-shadowed.
//
// The eye adapts, and so does this light: open level ground always comes out
// close to the brightness of its aerial photograph (`groundLight`), and only
// the share between the sun and the sky changes. A winter afternoon then
// shows long soft shadows on a readable garden, not a dark one.
//
// No import (neither three.js nor the DOM) so it can be exercised alone; the
// scene turns these numbers into its sky, lights and fog.

export type Rgb = [number, number, number]

export type SkyLight = {
  /** Straight up, along the horizon, and the paper the model stands on. */
  zenith: Rgb
  horizon: Rgb
  paper: Rgb
  /** The sun's light and its strength (three.js units). */
  sun: Rgb
  sunIntensity: number
  /** The light of the whole sky (hemisphere): from above, and bounced off the ground. */
  sky: Rgb
  ground: Rgb
  skyIntensity: number
  /** A soft glow around the sun in the sky, 0 when there is none. */
  glow: number
}

/** How much the scene draws: `high` on a computer, `low` on a phone. */
export type LightQuality = 'high' | 'medium' | 'low'

export type QualitySettings = {
  /** Shadows projected by the sun (trees, buildings, fences). */
  shadows: boolean
  /** Shadow map side, in texels. */
  shadowSize: number
  /** Soft shade where things meet the ground (ambient occlusion). */
  contactShade: boolean
}

export const QUALITY: Record<LightQuality, QualitySettings> = {
  high: { shadows: true, shadowSize: 4096, contactShade: true },
  medium: { shadows: true, shadowSize: 2048, contactShade: false },
  low: { shadows: false, shadowSize: 0, contactShade: false },
}

const RAD = Math.PI / 180

/**
 * The strongest sun: past it, a wall facing a sun low on the horizon would
 * burn white while the ground stays dim. The sky gives the rest.
 */
export const SUN_MAX = 3.3

function hex(value: string): Rgb {
  const n = parseInt(value.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.min(1, Math.max(0, t))
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

// The palette of the field notebook: washes on paper, a golden hour that
// stays soft, never a saturated postcard.
const ZENITH_DAY = hex('#7fa9c4')
const ZENITH_LOW = hex('#93a8c0')
const ZENITH_DUSK = hex('#7583a3')
const HORIZON_DAY = hex('#e6ece8')
const HORIZON_GOLD = hex('#f4dcb8')
const HORIZON_DUSK = hex('#dfb3a2')
const PAPER_DAY = hex('#ebe7db')
const PAPER_GOLD = hex('#ecdfc8')
const PAPER_DUSK = hex('#c9b9b4')
const SUN_WHITE = hex('#fff8ee')
const SUN_GOLD = hex('#ffdcae')
const SUN_RED = hex('#ffb98c')
const SKY_BLUE = hex('#e9f0f8')
const SKY_GOLD = hex('#e6e8f2')
const SKY_DUSK = hex('#c9cbe2')
const GROUND_BOUNCE = hex('#7d7059')

/** Light received by open level ground, 1 being the photograph as it is. */
export function groundLight(altitude: number): number {
  const degrees = altitude / RAD
  return 0.5 + 0.18 * smooth(-4, 8, degrees) + 0.08 * smooth(8, 45, degrees)
}

/** How much of that light comes straight from the sun; the rest is what a shadow keeps. */
export function sunShare(altitude: number): number {
  const degrees = altitude / RAD
  return 0.4 * smooth(0, 9, degrees) + 0.24 * smooth(9, 50, degrees)
}

/** The sky and its light for a sun `altitude` (radians above the horizon; negative once it is set). */
export function skyLight(altitude: number): SkyLight {
  const degrees = altitude / RAD
  // 1 near the horizon, 0 from 22° up: the golden hour fades out.
  const gold = 1 - smooth(5, 24, degrees)
  const dusk = 1 - smooth(-3, 6, degrees)
  const total = groundLight(altitude) * Math.PI
  const climb = Math.sin(Math.max(altitude, 0))
  const sunIntensity = climb > 0 ? Math.min(SUN_MAX, (total * sunShare(altitude)) / climb) : 0
  return {
    zenith: mix(mix(ZENITH_DAY, ZENITH_LOW, gold), ZENITH_DUSK, dusk),
    horizon: mix(mix(HORIZON_DAY, HORIZON_GOLD, gold), HORIZON_DUSK, dusk),
    paper: mix(mix(PAPER_DAY, PAPER_GOLD, gold), PAPER_DUSK, dusk),
    sun: mix(mix(SUN_WHITE, SUN_GOLD, gold), SUN_RED, dusk),
    sunIntensity,
    sky: mix(mix(SKY_BLUE, SKY_GOLD, gold), SKY_DUSK, dusk),
    ground: GROUND_BOUNCE,
    skyIntensity: total - sunIntensity * climb,
    glow: climb > 0 ? 0.25 + 0.55 * gold : 0,
  }
}

/**
 * What this machine draws. A phone skips the projected shadows; a modest
 * computer keeps them without the contact shade.
 */
export function lightQuality({ phone, modest }: { phone: boolean; modest: boolean }): LightQuality {
  if (phone) return 'low'
  return modest ? 'medium' : 'high'
}

/**
 * The haze: where it starts and where it has swallowed everything, from the
 * size of the terrain (m). The near edge stays beyond the terrain seen from
 * above, so the place itself is never veiled; only the far side, seen low
 * from across the land, takes a little of the horizon's air.
 */
export function hazeRange(span: number): { near: number; far: number } {
  return { near: span * 1.4, far: span * 7 }
}

/** The square a shadow map covers, snapped to a coarse grid so it stays still while the plants change detail. */
export function shadowSquare(box: { minX: number; maxX: number; minY: number; maxY: number }): { x: number; y: number; half: number } {
  const size = Math.max(box.maxX - box.minX, box.maxY - box.minY, 1)
  // Steps of an eighth to a quarter of the size.
  const step = 2 ** Math.floor(Math.log2(size / 4))
  const x = Math.round((box.minX + box.maxX) / 2 / step) * step
  const y = Math.round((box.minY + box.maxY) / 2 / step) * step
  const reach = Math.max(box.maxX - x, x - box.minX, box.maxY - y, y - box.minY)
  return { x, y, half: Math.ceil(reach / step) * step }
}
