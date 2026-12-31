// What an AI proposes on the land: each one waits, in pencil, for a person to
// accept it, move it first, or refuse it. What becomes of one is a step of the
// history like any other. Pure, tested in test/frontend/relief.

import type { Position } from 'geojson'
import { linesOf } from '../arrange.ts'
import { stateOf, type Change } from '../../map/editor/steps.ts'
import { sizeAt, type PlantStrata, type ScenePlant } from '../growth.ts'
import type { MapFeature } from '@/types'

export const isProposal = ({ properties, geometry }: MapFeature): boolean => properties.status === 'draft' && properties.layer !== 'networks' && geometry != null

/** It enters the plan as it stands now. */
export const accepted = ({ properties: { id } }: MapFeature): Change => ({ is: 'edited', id, from: { status: ['draft'] }, to: { status: ['active'] } })

/** It leaves the land; the map keeps that it was refused, for the AI to read (Arrangement#take_away). */
export const refused = (feature: MapFeature): Change => ({ is: 'taken', id: feature.properties.id, state: stateOf(feature) })

/** Its place, for what only needs one: the middle of its points. */
export function middleOf(feature: MapFeature): Position {
  const points = linesOf(feature.geometry, ([lng, lat]) => ({ x: lng, y: lat })).flat()
  return [points.reduce((sum, p) => sum + p.x, 0) / points.length, points.reduce((sum, p) => sum + p.y, 0) / points.length]
}

/** The one to look at after this one: the nearest of those left. */
export function nextAfter(left: readonly MapFeature[], from: MapFeature): MapFeature | null {
  const [lng, lat] = middleOf(from)
  const wide = Math.cos((lat * Math.PI) / 180)
  let best: { feature: MapFeature; far: number } | null = null
  for (const feature of left) {
    if (feature.properties.id === from.properties.id) continue
    const [x, y] = middleOf(feature)
    const far = Math.hypot((x - lng) * wide, y - lat)
    if (!best || far < best.far) best = { feature, far }
  }
  return best?.feature ?? null
}

/** A circle on the ground (grid metres): how wide a tree will stand once grown. */
export function circleAt({ x, y }: { x: number; y: number }, radius: number, points = 26): { x: number; y: number }[] {
  return Array.from({ length: points + 1 }, (_, k) => {
    const angle = (k / points) * 2 * Math.PI
    return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius }
  })
}

export type Sketched = { x: number; y: number }

/** The years a proposal is sketched ahead: a tree one can walk under, not the stick that is planted. */
export const SKETCH_YEARS = 15
/** What stays at one's feet has only its ring on the ground. */
const LOW = new Set<PlantStrata>(['herbaceous', 'ground_cover', 'root', 'aquatic', 'vine'])

/** How it will stand then; null: nothing to draw above the ground. */
export function grownIn(plant: Parameters<typeof sizeAt>[0] & Pick<ScenePlant, 'strata'>, years = SKETCH_YEARS): { height: number; spread: number } | null {
  const size = LOW.has(plant.strata) ? null : sizeAt(plant, years)
  return size && size.height >= 1.2 ? size : null
}

/**
 * A tree in a few strokes of the pencil, from its foot to its top on the screen (px): the trunk, then
 * a crown in curls. `trunk`: the share of its height below the crown (none for a bush). Its hand never
 * changes with the view: the same tree is drawn the same from everywhere.
 */
export function treeSketch(foot: Sketched, top: Sketched, width: number, trunk: number): string {
  const tall = Math.hypot(top.x - foot.x, top.y - foot.y)
  if (tall < 6 || width < 4) return ''
  const up = { x: (top.x - foot.x) / tall, y: (top.y - foot.y) / tall }
  const at = (across: number, high: number) => `${(foot.x + up.x * high * tall - up.y * across * width).toFixed(1)} ${(foot.y + up.y * high * tall + up.x * across * width).toFixed(1)}`
  const middle = trunk + (1 - trunk) / 2
  const half = (1 - trunk) / 2
  const curls = 9
  const round = (k: number, out: number) => { const a = (k / curls) * 2 * Math.PI - Math.PI / 2; return at(Math.cos(a) * 0.5 * out, middle + Math.sin(a) * half * out) }
  let d = trunk > 0.05 ? `M${at(-0.035, 0)}Q${at(-0.02, trunk * 0.6)} ${at(-0.05, trunk + half * 0.5)}M${at(0.04, 0)}Q${at(0.025, trunk * 0.6)} ${at(0.06, trunk + half * 0.45)}` : ''
  d += `M${round(0, 0.9)}`
  for (let k = 0; k < curls; k++) d += `Q${round(k + 0.5, k % 3 === 1 ? 1.22 : 1.12)} ${round(k + 1, k % 2 ? 0.9 : 0.94)}`
  return d
}
