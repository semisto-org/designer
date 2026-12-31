import { useMemo } from 'react'
import type { MapVariant } from '@/map/variants/variants'
import type { MapFeature } from '@/types'
import { howMany, sideOf } from './marks.ts'
import { differences } from './pair.ts'

/** What is not the same in two ideas, seen from each. `rootOf`: the element each was first copied from. */
export function useDiffer(elements: readonly MapFeature[], rootOf: (id: number) => number, [first, second]: readonly [MapVariant | null, MapVariant | null]) {
  const [a, b] = [first?.id, second?.id]
  return useMemo(() => {
    const ownOf = (id: number | undefined) => elements.filter(({ properties: p }) => id != null && p.variant_id === id && p.status === 'active' && p.layer !== 'networks')
    const differ = differences(ownOf(a), ownOf(b), rootOf)
    return { differ, sides: { first: sideOf(differ, 'first'), second: sideOf(differ, 'second') }, count: howMany(differ) }
  }, [elements, rootOf, a, b])
}
