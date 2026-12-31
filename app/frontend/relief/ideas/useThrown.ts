import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { MapVariant } from '@/map/variants/variants'

/** An idea thrown away that can still be taken back, until that day. */
export type ThrownIdea = { id: number; name: string; until: string }

/** The ideas thrown away, the last first; asked again each time an idea comes or goes. */
export function useThrown(mapId: number, ideas: readonly MapVariant[]): { thrown: ThrownIdea[]; ask: () => Promise<ThrownIdea[]>; sure: () => Promise<ThrownIdea[]> } {
  const [thrown, setThrown] = useState<ThrownIdea[]>([])
  const ask = useCallback(async () => {
    const { thrown: found } = await api<{ thrown: ThrownIdea[] }>(`/maps/${mapId}/ideas/thrown`)
    setThrown(found)
    return found
  }, [mapId])
  const which = ideas.map((idea) => idea.id).join(' ')
  const answer = useRef<Promise<ThrownIdea[]>>(null)
  // Without network, the menu keeps what it knew.
  useEffect(() => { (answer.current = ask()).catch(() => {}) }, [ask, which])
  /** The list as it stands, once it has arrived: a press can come before it. */
  const sure = useCallback(() => (answer.current ?? ask()).catch(() => []), [ask])
  return { thrown, ask, sure }
}
