// A gutter, a pipe or a ditch whose tank or pond is not on the map any more:
// its water arrives nowhere, or comes from nothing. The map keeps the tie (the
// element put back finds it again), so the hand says it. Pure, tested in
// test/frontend/relief.

import type { MapFeature } from '@/types'

export type Loose = { feature: MapFeature; end: 'from' | 'to' }

const numbered = (value: unknown) => (value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value))
const active = ({ properties }: MapFeature) => properties.status === 'active'

/** The end of a line that is tied to something `there` does not know; where the water should arrive first. */
function looseEnd(feature: MapFeature, there: (id: number) => boolean): Loose['end'] | null {
  if (feature.geometry.type !== 'LineString' || !active(feature)) return null
  const ends = feature.properties as { from_id?: unknown; to_id?: unknown }
  const [from, to] = [numbered(ends.from_id), numbered(ends.to_id)]
  if (to != null && !there(to)) return 'to'
  return from != null && !there(from) ? 'from' : null
}

/** Taken away, these elements leave lines behind them that were tied to them. */
export function loosened(features: readonly MapFeature[], gone: ReadonlySet<number>): Loose[] {
  return features.flatMap((feature) => {
    if (gone.has(feature.properties.id)) return []
    const end = looseEnd(feature, (id) => !gone.has(id))
    return end ? [{ feature, end }] : []
  })
}

/** Whether this line hangs from something that is not on the map now. */
export function looseOn(feature: MapFeature, features: readonly MapFeature[]): Loose['end'] | null {
  return looseEnd(feature, (id) => features.some((one) => one.properties.id === id && active(one)))
}
