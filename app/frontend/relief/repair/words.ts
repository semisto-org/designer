// What the hand says while it carries, turns and pulls: how far, which way on
// the slope, what stands too close and why. Whole figures, short sentences.

import { t } from '@/lib/i18n'
import { formatNumber } from '@/relief/format'
import { eighthOf } from '@/relief/heading'
import type { PlantFit } from '@/relief/plantFit'
import type { Spot } from '@/relief/stroke/drain'
import type { StrokeLand } from '@/relief/stroke/land'
import type { Close } from '@/relief/stroke/near'
import { aboutOf } from '@/relief/stroke/notes'
import { heightOf } from '@/relief/stroke/shelterStroke'
import { fit as fitReasons, joined, metres as whole, surface, type Lines } from '@/relief/stroke/words'
import type { Pose } from './pose'

export { madeLines, noteLines, type Lines } from '@/relief/stroke/words'
export { surface }
export const count = (value: number) => formatNumber(value)

/** To the centimetre under a metre, the decimetre under ten: a round distance reads as one. */
export const metres = (m: number) => (m < 0.995 ? `${formatNumber(Math.round(m * 100), 0)} cm` : whole(Math.round(m * 10) / 10))

/** Under this (%), one walks on the flat: the compass says which way, not the slope. */
const FLAT = 0.02
const AROUND_M = 3
const EIGHTHS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const

export type Way = 'up' | 'down' | 'across' | null

/** Which way a step goes on the slope; null on the flat. */
export function wayOn(heightAt: (p: Spot) => number | null, from: Spot, by: Spot): Way {
  const at = (x: number, y: number) => heightAt({ x: from.x + x, y: from.y + y })
  const [e, w, s, n] = [at(AROUND_M, 0), at(-AROUND_M, 0), at(0, AROUND_M), at(0, -AROUND_M)]
  if (e == null || w == null || s == null || n == null) return null
  const [gx, gy] = [(e - w) / (2 * AROUND_M), (s - n) / (2 * AROUND_M)]
  const steep = Math.hypot(gx, gy)
  if (steep < FLAT) return null
  const climbs = (gx * by.x + gy * by.y) / (steep * (Math.hypot(by.x, by.y) || 1))
  return climbs > 0.6 ? 'up' : climbs < -0.6 ? 'down' : 'across'
}

/** « 2 m vers le haut de la pente », « 30 cm plus haut ». */
export function movedLines(land: StrokeLand, from: Spot, { dx, dy }: Pose): Lines {
  const far = Math.hypot(dx, dy)
  if (far < 0.005) return { title: t('relief_repair.move.still'), more: [] }
  const heightAt = heightOf(land)
  const [was, is] = [heightAt(from), heightAt({ x: from.x + dx, y: from.y + dy })]
  const way = wayOn(heightAt, from, { x: dx, y: dy })
  const compass = t(`relief.page.compass.towards.${EIGHTHS[eighthOf((Math.atan2(dx, -dy) * 180) / Math.PI)]}`)
  const title = way ? t(`relief_repair.move.${way}`, { distance: metres(far) }) : t('relief_repair.move.flat', { distance: metres(far), where: compass })
  if (was == null || is == null) return { title: joined(title), more: [] }
  const rise = is - was
  const height = Math.abs(rise) < 0.05 ? t('relief_repair.move.level') : t(rise > 0 ? 'relief_repair.move.higher' : 'relief_repair.move.lower', { height: metres(Math.abs(rise)) })
  return { title: joined(title), more: [joined(height)] }
}

/** How a plant does there in fifteen years: well or not, why, and its light. */
export function fitLines(fit: PlantFit | { level: PlantFit['level']; about: string | null; partly: boolean }): Lines {
  const about = 'notes' in fit ? aboutOf(fit) : fit.about
  const light = 'notes' in fit ? fit.notes.find((note) => note.key === 'sun' || note.key === 'shade_ok') : null
  return {
    title: t(`relief.planting.fit.${fit.level}`),
    more: [...fitReasons({ about, partly: 'partly' in fit && fit.partly }), ...(light && light.key !== about ? [t(`relief.planting.fit.${light.key}`)] : [])],
  }
}

/** What stands too close, how far, and why it matters. */
export function closeLine({ rule, metres: far, other }: Close): string {
  return joined(t(`relief_repair.near.${rule}`, { name: other.name, distance: metres(far) }))
}
