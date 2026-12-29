// The element of the map a stroke becomes: its layer and the library's own
// defaults (config/map_elements.yml). Pure, tested in test/frontend/relief.

import type { Geometry } from 'geojson'
import type { PathKind } from './climb.ts'
import { SUPPLE } from './curve.ts'
import { PATHS } from './pathStroke.ts'
import { SHELTER } from './shelterStroke.ts'
import { WORKS, type WaterKind } from './waterStroke.ts'

/** Water, a path, a shelter: one element, one shape. `level`: the contour a swale is laid on (m). */
export type LaidWork =
  | { kind: WaterKind; geometry: Geometry; level: number | null }
  | { kind: PathKind; geometry: Geometry }
  | { kind: 'shelter'; geometry: Geometry }

export function elementOf(work: LaidWork): { layer: 'water' | 'access' | 'structures'; kind: LaidWork['kind']; geometry: Geometry; properties: Record<string, unknown> } {
  const { kind, geometry } = work
  if (kind === 'path' || kind === 'track') return { layer: 'access', kind, geometry, properties: { ...PATHS[kind], ...SUPPLE, traced_in: '3d' } }
  if (kind === 'shelter') return { layer: 'structures', kind, geometry, properties: { ...SHELTER, traced_in: '3d' } }
  const level = 'level' in work ? work.level : null
  return {
    layer: 'water', kind, geometry,
    properties: { ...WORKS[kind], ...(level != null ? { contour_level_m: Math.round(level * 100) / 100 } : {}), traced_in: '3d' },
  }
}
