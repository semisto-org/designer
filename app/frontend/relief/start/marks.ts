// The first marks on a land: the house, a tall tree, a hedge, as elements
// that are already there. What to write for each, what the map has of them
// already, and what the finer relief says of those set down before it came.
// Pure, tested in test/frontend/relief.

import type { LineString, Position } from 'geojson'
import type { MapFeature } from '@/types'
import { edited, stateOf, type Change, type ElementState } from '../../map/editor/steps.ts'
import { heightAt as groundAt } from '../design.ts'
import { toGrid, toLngLat, type GridMeta } from '../grid.ts'
import type { Spot } from '../stroke/drain.ts'
import type { BuildingData } from '../buildings.ts'
import { usualHeight } from '../hedges.ts'
import { contains, gripAt, shapeOf } from './outline.ts'
import { DEFAULT_CROWN_M, heightAt, hedgeHeight, treeAt, type Canopy, type Standing } from './treeAt.ts'

export type Marks = { house: MapFeature | null; tree: MapFeature | null; hedge: MapFeature | null }

const lastOf = <T,>(list: readonly T[]): T | null => list[list.length - 1] ?? null

/** The last of each kind already on the map: a building one lives in first. */
export function marksOf(elements: readonly MapFeature[]): Marks {
  const there = elements.filter(({ properties: p }) => p.layer === 'existing' && p.status === 'active')
  const last = (kind: string) => lastOf(there.filter((f) => f.properties.kind === kind))
  const homes = there.filter((f) => f.properties.kind === 'building')
  return { house: lastOf(homes.filter((f) => f.properties.dwelling === true)) ?? lastOf(homes), tree: last('existing_tree'), hedge: last('existing_hedge') }
}

const existing = (kind: string, geometry: ElementState['geometry'], properties: Record<string, unknown>, name: string | null = null): ElementState =>
  ({ geometry, layer: 'existing', kind, name, notes: null, status: 'active', variant_id: null, style: {}, tags: [], properties })

/** Its height and its roof stay what the relief measured: only what a person sets by hand is written. */
export const houseState = (rings: Position[][], name: string): ElementState => existing('building', { type: 'Polygon', coordinates: rings }, { dwelling: true }, name)

export function wallsState(meta: GridMeta, corners: readonly Spot[], name: string): ElementState {
  const ring = corners.map((corner) => toLngLat(meta, corner))
  return houseState([[...ring, ring[0]]], name)
}

/**
 * On a tree or a hedge set down before the relief could tell its height: the
 * element itself says that it waits, so a page closed, loaded again or opened
 * on another machine still knows it (useMeasured). Gone once the relief was read.
 */
export const AWAITED = 'height_awaited'

const sizes = ({ heightM, crownM }: Pick<Standing, 'heightM' | 'crownM'>) => ({ height_m: heightM, crown_diameter_m: crownM })

/** `awaited`: the relief under the hand is too coarse to show a tree; a finer one will say. */
export const treeState = (meta: GridMeta, at: Spot, standing: Standing | null, awaited = false): ElementState =>
  existing('existing_tree', { type: 'Point', coordinates: toLngLat(meta, standing?.at ?? at) }, { health: 'good', keep: true, ...(standing ? sizes(standing) : awaited ? { [AWAITED]: true } : {}) })

export const hedgeState = (meta: GridMeta, line: readonly Spot[], heightM: number | null, awaited = false): ElementState =>
  existing('existing_hedge', { type: 'LineString', coordinates: line.map((p) => toLngLat(meta, p)) }, heightM != null ? { height_m: heightM } : awaited ? { [AWAITED]: true } : {})

export const lengthM = (line: readonly Spot[]): number => line.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) : 0), 0)
export const hedgeLine = (meta: GridMeta, feature: MapFeature): Spot[] => (feature.geometry.type === 'LineString' ? (feature.geometry as LineString).coordinates.map((p) => toGrid(meta, p)) : [])

/** The trees and hedges that wait for the relief to tell their height; `held`: something of them is still on its way to the map. */
export const awaiting = (elements: readonly MapFeature[], held: (id: number) => boolean): MapFeature[] =>
  elements.filter(({ properties: p }) => p[AWAITED] === true && p.id > 0 && !held(p.id))

/**
 * The heights the first relief could not give, read on the finer one. The
 * elements stay where the hand put them, and what someone wrote meanwhile (a
 * height, the width of a crown) stays too. None of them waits any more,
 * whether the relief saw something there or not.
 */
export function measuredOn(land: Canopy, waiting: readonly MapFeature[]): Array<Extract<Change, { is: 'edited' }>> {
  return waiting.flatMap((feature) => {
    const { id, kind, height_m: height, crown_diameter_m: crown } = feature.properties
    const before = stateOf(feature)
    const { [AWAITED]: _, ...properties } = before.properties
    // They come back from the server with the usual height, the usual crown: those were no one's.
    if (height == null || (kind === 'existing_hedge' && height === usualHeight(kind))) {
      if (kind === 'existing_tree' && feature.geometry.type === 'Point') {
        const at = toGrid(land.meta, feature.geometry.coordinates)
        const standing = treeAt(land, at)
        const crownM = Number(crown) && Number(crown) !== DEFAULT_CROWN_M ? Number(crown) : standing?.crownM
        if (standing) Object.assign(properties, { crown_diameter_m: crownM, height_m: heightAt(land, at, crownM) ?? standing.heightM })
      } else if (kind === 'existing_hedge') {
        const top = hedgeHeight(land, hedgeLine(land.meta, feature))
        if (top != null) properties.height_m = top
      }
    }
    return edited(id, before, { ...before, properties }) ?? []
  })
}

/** The building one means when the hand comes down beside its walls, `reach` metres away at most. */
export function buildingNear(buildings: readonly BuildingData[], meta: GridMeta, at: Spot, reach: number): BuildingData | null {
  let near: { building: BuildingData; metres: number } | null = null
  for (const building of buildings) {
    if (building.planned) continue
    const shape = shapeOf(meta, { type: 'Polygon', coordinates: building.rings })
    const metres = contains(shape, at) ? 0 : gripAt(shape, at, reach)?.metres ?? Infinity
    if (metres <= reach && metres < (near?.metres ?? Infinity)) near = { building, metres }
  }
  return near?.building ?? null
}

/** Share of the land in shade at this instant: `lit`, 1 where the sun comes; `inside`, 1 on the land. */
export function shadedShare(lit: ArrayLike<number>, inside: ArrayLike<number>): number | null {
  let [all, dark] = [0, 0]
  for (let i = 0; i < inside.length; i++) {
    if (!inside[i]) continue
    all++
    if (!lit[i]) dark++
  }
  return all ? dark / all : null
}

/**
 * How far the top of something at `at` throws its shadow (m), on the land as it
 * is: shorter where the ground rises behind it, longer where it falls. Null
 * when it ends past the relief, or when the sun is down.
 */
export function shadowReach({ meta, ground }: { meta: GridMeta; ground: ArrayLike<number> }, at: Spot, heightM: number, sun: { azimuth: number; altitude: number }): number | null {
  if (sun.altitude <= 0) return null
  const { cols, rows, cellSizeM: cell } = meta
  const level = (x: number, y: number) => groundAt(ground, cols, rows, cell, x, y)
  // Azimuths turn from the north by the east; y goes south.
  const [dx, dy] = [-Math.sin(sun.azimuth), Math.cos(sun.azimuth)]
  const [top, fall, step] = [level(at.x, at.y) + heightM, Math.tan(sun.altitude), cell / 2]
  let above = heightM
  for (let d = step; ; d += step) {
    const [x, y] = [at.x + dx * d, at.y + dy * d]
    if (x < 0 || y < 0 || x > (cols - 1) * cell || y > (rows - 1) * cell) return null
    const next = top - fall * d - level(x, y)
    if (next <= 0) return d - step * (next / (next - above))
    above = next
  }
}
