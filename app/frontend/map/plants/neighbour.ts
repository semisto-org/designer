import { booleanPointInPolygon, pointToLineDistance, polygonToLine } from '@turf/turf'
import type { Feature, LineString, MultiLineString, MultiPolygon, Point } from 'geojson'

/**
 * A tree « chez le voisin » (twin of MapFeature::Neighbour): it shades the
 * land and stands in the 3D view, but the palette, the counts and the
 * budget leave it out. Outside the boundary by more than a metre, unless
 * its sheet says otherwise (`neighbour: true` or `false`).
 */
export const NEIGHBOUR_KINDS: readonly string[] = ['plant', 'existing_tree']
export const NEIGHBOUR_TOLERANCE_M = 1

type Tree = { geometry: { type: string; coordinates?: unknown } | null; properties: { kind?: string | null; neighbour?: unknown } }

/** Whether the tree stands outside the boundary (by more than the tolerance); false without a boundary. */
export function outsideBoundary(tree: Tree, boundary: MultiPolygon | null): boolean {
  if (!boundary || tree.geometry?.type !== 'Point') return false
  const point = tree.geometry as Point
  if (booleanPointInPolygon(point.coordinates, boundary)) return false
  const edges = polygonToLine(boundary) as Feature<LineString | MultiLineString> | { features: Feature<LineString | MultiLineString>[] }
  const lines = 'features' in edges ? edges.features : [edges]
  const near = lines.some((line) => {
    const parts = line.geometry.type === 'MultiLineString' ? line.geometry.coordinates : [line.geometry.coordinates]
    return parts.some((coordinates) => pointToLineDistance(point.coordinates, { type: 'LineString', coordinates }, { units: 'meters' }) <= NEIGHBOUR_TOLERANCE_M)
  })
  return !near
}

/** What the sheet says, if it says anything. */
export function neighbourOverride(tree: Tree): boolean | null {
  const value = tree.properties.neighbour
  return value === true || value === false ? value : null
}

/** A neighbour's tree: the sheet's word, else outside the boundary. */
export function isNeighbour(tree: Tree, boundary: MultiPolygon | null): boolean {
  if (!NEIGHBOUR_KINDS.includes(tree.properties.kind ?? '')) return false
  return neighbourOverride(tree) ?? outsideBoundary(tree, boundary)
}

/** The value to store when the person ticks or unticks « Chez le voisin »: nothing when it matches the boundary. */
export function neighbourToStore(wanted: boolean, tree: Tree, boundary: MultiPolygon | null): boolean | null {
  return wanted === outsideBoundary(tree, boundary) ? null : wanted
}
