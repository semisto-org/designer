import { useMemo } from 'react'
import { anchor } from '@/map/photos/PhotosInspector'
import { useEditor } from '@/map/editor/EditorContext'
import { isPlant, numberProperty } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { speciesStrata } from '@/map/plants/strata'
import { plantSizeAt } from '@/map/time/growth'
import { plantAge, plantedLongAgo, plantedOn, yearsBetween, type Timeline } from '@/map/time/moment'
import { growingPlant } from '@/map/time/plants'
import { isPlannedPlant, removedOn } from '@/map/scenario'
import { useVariants, shownVariantId } from '@/map/variants/store'
import { inVariant } from '@/map/variants/variants'
import type { MapFeature } from '@/types'
import type { PlantingState } from '@/types/plants'
import { crownsMeeting, type Crown } from './logic'

/** The plants of the plan as the map shows it: active, in the variant shown. */
export function usePlantsShown(): MapFeature[] {
  const editor = useEditor()
  const variant = useVariants((s) => shownVariantId(s))
  return useMemo(
    () => editor.features.filter((f) => isPlant(f) && f.properties.status !== 'rejected' && inVariant(f.properties, variant)),
    [editor.features, variant],
  )
}

export type Size = { height: number; spread: number }

/** A plant's age (years) `years` from now for one in the ground, or `years` after its planting for one on paper. */
function ageIn(feature: MapFeature, years: number, timeline: Timeline): number | 'adult' {
  const p = feature.properties
  if (plantedLongAgo(p)) return 'adult'
  const on = plantedOn(p)
  return on ? Math.max(0, yearsBetween(on, timeline.today)) + years : years
}

/**
 * The size of a plant, in the ground today (`year` null) or at a year of its
 * life on paper; undefined when its growth is unknown, null once a support
 * plant has given way.
 */
export function plantSize(feature: MapFeature, data: PlantingState | null, year: number | null, timeline: Timeline): Size | null | undefined {
  const plant = growingPlant(feature, data, speciesStrata(feature, data))
  if (!plant) return undefined
  return plantSizeAt(plant, year == null ? plantAge(feature.properties, 'today', timeline) ?? 'adult' : ageIn(feature, year, timeline))
}

const METRES_PER_DEGREE = 111_320

/** The plants and trees whose crown meets this one's, today or at a year of its life on paper. */
export function useCrownsMeeting(feature: MapFeature, year: number | null): MapFeature[] {
  const editor = useEditor()
  const { data } = usePlanting(editor.map.id)
  const variant = useVariants((s) => shownVariantId(s))
  return useMemo(() => {
    const size = plantSize(feature, data, year, editor.timeline)
    const centre = anchor(feature.geometry)
    if (!size || !centre) return []
    const east = METRES_PER_DEGREE * Math.cos((centre.lat * Math.PI) / 180)
    const crownOf = (f: MapFeature, s: Size): Crown | null => {
      const at = anchor(f.geometry)
      return at && { id: f.properties.id, x: (at.lng - centre.lng) * east, y: (at.lat - centre.lat) * METRES_PER_DEGREE, radius: s.spread / 2, height: s.height }
    }
    const others = editor.features.flatMap((f) => {
      const p = f.properties
      if (p.id === feature.properties.id || p.status !== 'active' || removedOn(p) || !inVariant(p, variant)) return []
      let own: Size | null | undefined
      if (p.kind === 'existing_tree') {
        const spread = numberProperty(f, 'crown_diameter_m')
        const height = numberProperty(f, 'height_m')
        own = spread && height ? { spread, height } : null
      } else if (isPlant(f)) {
        // Today, only what is in the ground beside it counts.
        if (year == null && isPlannedPlant(p)) return []
        own = plantSize(f, data, year, editor.timeline)
      }
      const crown = own && crownOf(f, own)
      return crown ? [crown] : []
    })
    const byId = new Map(editor.features.map((f) => [f.properties.id, f]))
    return crownsMeeting(crownOf(feature, size)!, others).map((o) => byId.get(o.id)!)
  }, [feature, data, year, editor.timeline, editor.features, variant])
}
