import { tf as t } from '@/lib/content'
import { elementName } from '@/relief/keep/names'
import type { GrowingPlantsData } from '@/relief/growth'
import type { MapFeature } from '@/types'
import { plantsAnd } from './marks.ts'

export type NameOf = (feature: MapFeature) => string
/** Names said one by one; past that, how many more. */
const NAMED = 2

/** How an element is called: its own name, its species, what it is. */
export function namesOn(mapId: number, growing: GrowingPlantsData): NameOf {
  const grown = new Map(growing.plants.map((plant) => [plant.id, plant]))
  return (feature) => elementName(mapId, feature, grown.get(feature.properties.id) ?? null)
}

/** « 108 plantes, La mare et Haie gourmande »; one plant is called by its name. */
export function said(features: readonly MapFeature[], nameOf: NameOf): string {
  const { plants, things } = plantsAnd(features)
  const named = [...new Set(things.map(nameOf))]
  const parts = [
    ...(plants ? [plants === 1 ? nameOf(features.find((one) => !things.includes(one))!) : t('relief_ideas.differ.plants', { count: plants })] : []),
    ...named.slice(0, NAMED), ...(named.length > NAMED ? [t('relief_ideas.differ.others', { count: named.length - NAMED })] : []),
  ]
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${t('relief_ideas.differ.and')} ${parts[parts.length - 1]}`
}
