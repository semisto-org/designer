import { strataKey } from '@/map/drawing/hidden'
import type { Editor } from '@/map/editor/EditorContext'
import { isPlannedPlant } from '@/map/scenario'
import { isPlant } from '@/map/plants/properties'
import { plantStrata, speciesStrata } from '@/map/plants/strata'
import { hedgeGrowth } from '@/relief/hedges'
import type { PlantingState } from '@/types/plants'
import { crownShadowUnder, leafyOn, type Season } from './growth.ts'
import { hedgeShadowUnder, hedgeSizeAtMoment } from './hedges.ts'
import { inMoment } from './moment.ts'
import { growingPlant, sizeAtMoment } from './plants.ts'

type Sun = { azimuth: number; altitude: number }
/** Something that throws a shadow at the moment shown, under any sun. */
export type Caster = { featureId: number; shadow: (sun: Sun) => [number, number][][]; leafy: (season: Season) => boolean }

const metres = (value: unknown) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null)

/** Every plant, hedge and tree already there that throws a shadow at the moment shown, less what « Calques » hides. */
export function shadowCasters(
  { features, moment, timeline, mode }: Pick<Editor, 'features' | 'moment' | 'timeline' | 'mode'>,
  data: PlantingState | null, hidden: string[] = [], hiddenStrata: string[] = [],
): Caster[] {
  const casters: Caster[] = []
  for (const feature of features) {
    const p = feature.properties
    if (p.status === 'rejected' || hidden.includes(p.layer) || !inMoment(p, moment, timeline.arrival, mode)) continue
    const { geometry } = feature
    if (geometry.type === 'LineString') {
      const growth = hedgeGrowth(p.kind, p)
      const size = growth && hedgeSizeAtMoment(p, growth, moment, timeline)
      if (!growth || !size) continue
      const line = geometry.coordinates as [number, number][]
      casters.push({
        featureId: p.id,
        shadow: (sun) => hedgeShadowUnder(line, size, sun),
        leafy: (season) => leafyOn({ strata: growth.strata, plantType: null, foliage: null }, season, line[0]?.[1] ?? 50),
      })
      continue
    }
    if (geometry.type !== 'Point') continue
    const at = geometry.coordinates as [number, number]
    if (p.kind === 'existing_tree') {
      const height = metres(p.height_m)
      const spread = metres(p.crown_diameter_m)
      if (!height || !spread) continue
      const tree = { strata: 'canopy' as const, plantType: null, foliage: null, training: 'free' as const, bearing: null, graft: null }
      casters.push({
        featureId: p.id,
        shadow: (sun) => { const ring = crownShadowUnder(at, tree, { height, spread }, sun); return ring ? [ring] : [] },
        leafy: (season) => leafyOn(tree, season, at[1]),
      })
      continue
    }
    if (!isPlant(feature)) continue
    const strata = plantStrata(feature, data)
    if (!strata || hiddenStrata.includes(strataKey(strata))) continue
    const plant = growingPlant(feature, data, speciesStrata(feature, data))
    // An idea throws no shadow today.
    if (moment === 'today' && isPlannedPlant(p)) continue
    const size = sizeAtMoment(feature, plant, moment, timeline)
    if (!plant || !size) continue
    casters.push({
      featureId: p.id,
      shadow: (sun) => { const ring = crownShadowUnder(at, plant, size, sun); return ring ? [ring] : [] },
      leafy: (season) => leafyOn(plant, season, at[1]),
    })
  }
  return casters
}
