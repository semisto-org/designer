// A water tank by what it holds: how wide it stands on the land, and how much
// it holds once its edge is pulled. Pure, tested in test/frontend/relief.

import type { MapFeature } from '@/types'

type Props = Record<string, unknown>
export const LITRES = { min: 100, max: 1_000_000, first: 5000 } as const

const within = (value: unknown, otherwise: number, min: number, max: number) => {
  const number = Number(value)
  return Math.min(max, Math.max(min, value != null && value !== '' && Number.isFinite(number) ? number : otherwise))
}
const inCubes = (p: Props) => p.tank_type === 'ibc'

/** The litres of a tank set down at one place; null for anything else. */
export const litresOf = ({ geometry, properties }: MapFeature): number | null =>
  geometry.type === 'Point' && properties.kind === 'water_tank' ? within(properties.capacity_l, LITRES.first, LITRES.min, LITRES.max) : null

/** How deep its water is (m), as the 3D draws it when nobody measured. */
export const tankDepth = (p: Props) => within(p.depth_m, (p.tank_type ?? 'buried') === 'buried' ? 2 : 1.6, 0.3, 6)

/** Its width on the ground (m): a round of that depth; cubes of a thousand litres stand in a row. */
export function tankAcross(p: Props, litres = within(p.capacity_l, LITRES.first, 50, LITRES.max)): number {
  if (inCubes(p)) return Math.min(12, Math.max(1, Math.round(litres / 1000))) * 1.3
  return Math.min(14, Math.max(0.6, Math.sqrt((4 * litres) / 1000 / tankDepth(p) / Math.PI)))
}

/** Round figures, as tanks are sold; `free`: to the nearest hundred litres. */
const stepAt = (p: Props, litres: number, free = false) => (inCubes(p) ? 1000 : free || litres < 5000 ? 100 : litres < 20_000 ? 500 : 1000)
const rounded = (litres: number, step: number) => Math.min(LITRES.max, Math.max(step, Math.round(litres / step) * step))

/** Pulled `factor` times as wide, at the same depth: twice as wide holds four times as much. Back where it was, it is as it was. */
export function pulledLitres(p: Props, litres: number, factor: number, free = false): number {
  if (Math.abs(factor - 1) < 0.02) return litres
  const wanted = litres * (inCubes(p) ? factor : factor * factor)
  return rounded(wanted, stepAt(p, wanted, free))
}

/** One step more, or less, with the keys. */
export function steppedLitres(p: Props, litres: number, way: 1 | -1): number {
  const step = stepAt(p, way > 0 ? litres : litres - 1)
  return rounded(way > 0 ? (Math.floor(litres / step) + 1) * step : (Math.ceil(litres / step) - 1) * step, step)
}
