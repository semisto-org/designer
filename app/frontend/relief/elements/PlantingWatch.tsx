// The 3D draws a patch from its composition, and hedges from the palette's
// « Haie » species: neither is an element of the map, so nothing else tells
// the page that they changed.

import { useEffect, useRef } from 'react'
import { usePlanting } from '@/map/plants/store'
import { grownFrom } from './grownFrom'

export function PlantingWatch({ mapId, onChange }: { mapId: number; onChange: () => void }) {
  const { data } = usePlanting(mapId)
  const now = data ? grownFrom(data) : null
  const seen = useRef(now)
  const changed = useRef(onChange)
  changed.current = onChange
  useEffect(() => {
    const before = seen.current
    seen.current = now
    // The first state read is not a change.
    if (before != null && now != null && before !== now) changed.current()
  }, [now])
  return null
}
