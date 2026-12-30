// The first marks on a land: the house, a tall tree, a hedge, as elements
// that are already there. What to write for each, what the map has of them
// already, and what the finer relief says of those set down before it came.
// Pure, tested in test/frontend/relief.

import type { LineString, Position } from 'geojson'
import type { MapFeature } from '@/types'
import { edited, stateOf, type Change, type ElementState } from '../../map/editor/steps.ts'
import { toGrid, toLngLat, type GridMeta } from '../grid.ts'
import type { Spot } from '../stroke/drain.ts'
import type { BuildingData } from '../buildings.ts'
import { usualHeight } from '../hedges.ts'
import { contains, gripAt, shapeOf } from './outline.ts'
import { heightAt, hedgeHeight, treeAt, type Canopy, type Standing } from './treeAt.ts'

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

const sizes = ({ heightM, crownM }: Pick<Standing, 'heightM' | 'crownM'>) => ({ height_m: heightM, crown_diameter_m: crownM })

export const treeState = (meta: GridMeta, at: Spot, standing: Standing | null): ElementState =>
  existing('existing_tree', { type: 'Point', coordinates: toLngLat(meta, standing?.at ?? at) }, { health: 'good', keep: true, ...(standing ? sizes(standing) : {}) })

export const hedgeState = (meta: GridMeta, line: readonly Spot[], heightM: number | null): ElementState =>
  existing('existing_hedge', { type: 'LineString', coordinates: line.map((p) => toLngLat(meta, p)) }, heightM != null ? { height_m: heightM } : {})

export const lengthM = (line: readonly Spot[]): number => line.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y) : 0), 0)
export const hedgeLine = (meta: GridMeta, feature: MapFeature): Spot[] => (feature.geometry.type === 'LineString' ? (feature.geometry as LineString).coordinates.map((p) => toGrid(meta, p)) : [])

/**
 * The heights the first relief could not give, read on the finer one: `ids`
 * are the elements set down before it came. They stay where the hand put
 * them, and what someone wrote meanwhile stays too.
 */
export function measuredOn(land: Canopy, elements: readonly MapFeature[], ids: ReadonlySet<number>): Change[] {
  return elements.flatMap((feature) => {
    const { id, kind, height_m: height } = feature.properties
    // A hedge comes back from the server with the usual height: that one was no one's.
    if (!ids.has(id) || (height != null && !(kind === 'existing_hedge' && height === usualHeight(kind)))) return []
    const before = stateOf(feature)
    let found: Record<string, number> | null = null
    if (kind === 'existing_tree' && feature.geometry.type === 'Point') {
      const at = toGrid(land.meta, feature.geometry.coordinates)
      const standing = treeAt(land, at)
      if (standing) found = { ...sizes(standing), height_m: heightAt(land, at, standing.crownM) ?? standing.heightM }
    } else if (kind === 'existing_hedge') {
      const top = hedgeHeight(land, hedgeLine(land.meta, feature))
      if (top != null) found = { height_m: top }
    }
    const change = found && edited(id, before, { ...before, properties: { ...before.properties, ...found } })
    return change ? [change] : []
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

/** How far the top of something throws its shadow on level ground (m); `altitude` of the sun in radians. */
export const shadowLength = (heightM: number, altitude: number): number => heightM / Math.tan(Math.max(0.02, altitude))
