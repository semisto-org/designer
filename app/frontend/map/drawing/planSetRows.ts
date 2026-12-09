import type { Polygon, Position } from 'geojson'
import type { MapFeature } from '../../types/index.ts'
import { insideRing, type PlantListRow } from './plantList.ts'

/**
 * « Jeu de plans » (Eric, 2026-12-09): several framed views of one map,
 * each at its own scale, gathered in one PDF after a cover page. Pure
 * helpers (no React, no MapLibre), tested in test/frontend/drawing.
 */

/** A view as the server keeps it (MapPrintView#as_json). */
export type PrintView = {
  id: number
  title: string
  scale: number
  paper: 'A4' | 'A3'
  orientation: 'portrait' | 'landscape'
  center: [number, number]
  position: number
  zoneId: number | null
  zoneName: string | null
}

/** Whether a point lies in a polygon or multipolygon (holes left out). */
export function insideArea(point: Position, geometry: MapFeature['geometry']): boolean {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  return polygons.some((rings) => rings.length > 0 && insideRing(point, rings[0]) && !rings.slice(1).some((hole) => insideRing(point, hole)))
}

/**
 * A view narrowed to a zone or patch: the plants standing outside it are
 * left out of its sheet and its list (their ids), the rest of the design
 * stays as context. Without a zone, nothing is left out.
 */
export function plantsOutside(features: MapFeature[], zone: MapFeature | null): number[] {
  if (!zone) return []
  return features
    .filter((f) => f.properties.layer === 'plants' && f.properties.kind === 'plant' && f.geometry.type === 'Point' && !insideArea(f.geometry.coordinates, zone.geometry))
    .map((f) => f.properties.id)
}

/** One line of the summary list: the plant, and the views (by their number in the set) that show it. */
export type SummaryRow = PlantListRow & { views: number[] }

/**
 * The summary list after the set: every plant of every view once, by
 * number, with the views it appears on (a plant on the edge of two frames
 * is listed once, « 1, 3 »).
 */
export function summaryRows(perView: PlantListRow[][]): SummaryRow[] {
  const byId = new Map<number, SummaryRow>()
  perView.forEach((rows, index) => {
    for (const row of rows) {
      const known = byId.get(row.featureId)
      if (known) {
        if (!known.views.includes(index + 1)) known.views.push(index + 1)
      } else {
        byId.set(row.featureId, { ...row, views: [index + 1] })
      }
    }
  })
  return [...byId.values()].sort((a, b) => a.number - b.number || a.featureId - b.featureId)
}

/** [west, south, east, north] around every frame, for the key map of the cover. */
export function framesBounds(frames: Polygon[]): [number, number, number, number] | null {
  const points = frames.flatMap((f) => f.coordinates[0])
  if (points.length === 0) return null
  const lngs = points.map((p) => p[0])
  const lats = points.map((p) => p[1])
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]
}
