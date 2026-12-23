// The light and the air of the 3D view: the colour of the sky from the
// horizon to the zenith, the sun's colour and strength as it climbs, the haze
// that swallows the distance, and how much of it a machine can afford
// (projected shadows, soft contact shade). Read from the sun's real position
// when the person picks a day and an hour: a December 10 o'clock is low,
// long-shadowed and golden, a June noon is high, white and short-shadowed.
// No import (neither three.js nor the DOM) so it can be exercised alone; the
// scene turns these numbers into its sky dome, lights and fog.

export type Rgb = [number, number, number]

export type SkyLight = {
  /** Straight up, and along the horizon. */
  zenith: Rgb
  horizon: Rgb
  /** The sun's light and its strength (three.js units, before tone mapping). */
  sun: Rgb
  sunIntensity: number
  /** The light of the whole sky (hemisphere): from above, and bounced off the ground. */
  sky: Rgb
  ground: Rgb
  skyIntensity: number
  /** A soft glow around the sun in the dome, 0 when there is none. */
  glow: number
}

/** How much the scene draws: `high` on a computer, `low` on a phone. */
export type LightQuality = 'high' | 'medium' | 'low'

export type QualitySettings = {
  /** Shadows projected by the sun (trees, buildings, the relief itself). */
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

// The palette of the field notebook: a paper horizon, a washed blue zenith,
// a golden hour that stays soft, never a saturated postcard.
const ZENITH_DAY = hex('#8fb1c5')
const ZENITH_LOW = hex('#a9b6c6')
const HORIZON_DAY = hex('#eef0e8')
const HORIZON_GOLD = hex('#f3d9b4')
const HORIZON_DUSK = hex('#e7b99a')
const SUN_WHITE = hex('#fff7ec')
const SUN_GOLD = hex('#ffd29c')
const SUN_RED = hex('#ffad7a')
const SKY_BLUE = hex('#e8f0f7')
const GROUND_BOUNCE = hex('#6b5f48')

/**
 * The sky and its light for a sun `altitude` (radians above the horizon), or
 * null for the view's usual light: a bright overcast day lit from the
 * north-west, the convention of relief shading. Below the horizon the night
 * takes over (scene.setNight); this only fades towards it.
 */
export function skyLight(altitude: number | null): SkyLight {
  if (altitude === null) {
    return {
      zenith: ZENITH_DAY, horizon: HORIZON_DAY, sun: SUN_WHITE, sunIntensity: 2.6,
      sky: SKY_BLUE, ground: GROUND_BOUNCE, skyIntensity: 0.8, glow: 0,
    }
  }
  const degrees = altitude / RAD
  // 0 at the horizon, 1 from about 25° up: the golden hour fades out.
  const day = smooth(-2, 25, degrees)
  const gold = 1 - smooth(4, 22, degrees)
  const dusk = 1 - smooth(-1, 6, degrees)
  const horizon = mix(mix(HORIZON_DAY, HORIZON_GOLD, gold), HORIZON_DUSK, dusk)
  const zenith = mix(ZENITH_LOW, ZENITH_DAY, day)
  const sun = mix(mix(SUN_WHITE, SUN_GOLD, gold), SUN_RED, dusk)
  // Less light through more air when the sun is low; never black before sunset.
  const strength = 0.55 + 0.45 * Math.sqrt(Math.max(0, Math.sin(Math.max(altitude, 0))))
  return {
    zenith,
    horizon,
    sun,
    sunIntensity: 3.2 * strength,
    sky: mix(hex('#f2e4d4'), SKY_BLUE, day),
    ground: GROUND_BOUNCE,
    skyIntensity: 0.55 + 0.25 * day,
    glow: 0.25 + 0.55 * gold,
  }
}

/**
 * What this machine draws. A phone or a machine already found too slow for
 * the detailed plants (livingDetail.ts) skips the projected shadows; a
 * modest computer keeps them without the contact shade.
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
  return { near: span * 1.2, far: span * 6 }
}
