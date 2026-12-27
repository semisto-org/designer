// Which surface a click on the terrain opens. A pond, a terrace or a bed is
// what one points at; a zone, a paddock or the land cover lies under
// everything else: a click there asks about the ground, and its sheet waits
// on the ground's card.

import type { MapFeature } from '@/types'

const BACKGROUND_KINDS = new Set(['land_cover', 'paddock'])
const BACKGROUND_LAYERS = new Set(['drawings', 'notes'])

export function isBackground({ properties }: Pick<MapFeature, 'properties'>): boolean {
  return BACKGROUND_LAYERS.has(properties.layer) || BACKGROUND_KINDS.has(properties.kind)
}

/** Among the surfaces around the point (the smallest first), the one whose sheet opens, or null. */
export function surfaceToOpen(around: readonly number[], features: readonly MapFeature[]): number | null {
  const byId = new Map(features.map((f) => [f.properties.id, f]))
  return around.find((id) => {
    const feature = byId.get(id)
    return feature != null && !isBackground(feature)
  }) ?? null
}
