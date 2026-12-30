import { useEffect, useRef, useState, type RefObject } from 'react'
import { ReliefController } from '@/relief/controller'
import { together } from './together.ts'
import type { IdeaLand } from './types.ts'

/**
 * The other idea in the other half of the picture: it stands as soon as
 * `pane` is on the page, follows what is drawn in it, and goes with it.
 */
export function useBeside(main: RefObject<ReliefController | null>, pane: RefObject<HTMLDivElement | null>, idea: IdeaLand | null): { beside: ReliefController | null; standing: boolean } {
  const [beside, setBeside] = useState<ReliefController | null>(null)
  const [standing, setStanding] = useState(false)
  const latest = useRef(idea)
  latest.current = idea
  const there = idea != null

  useEffect(() => {
    const lead = main.current
    if (!there || !lead || !pane.current || !latest.current) return
    const guest = new ReliefController({
      ...lead.options, container: pane.current, features: latest.current.features, growingPlants: latest.current.growing,
      onLoading: undefined, onStats: undefined, onSun: undefined, onDesigns: undefined, onNiva: undefined, onBuildings: undefined, onRoads: undefined, onWalk: undefined, onDrone: undefined,
    })
    const letGo = together(lead, guest)
    setBeside(guest)
    void guest.loadBeside(lead).then(() => { if (!guest.disposed) setStanding(true) })
    return () => {
      letGo()
      guest.dispose()
      setBeside(null)
      setStanding(false)
    }
  }, [main, pane, there])

  useEffect(() => {
    if (!beside || !idea) return
    beside.setFeatures(idea.features)
    beside.setGrowingPlants(idea.growing)
  }, [beside, idea])

  return { beside, standing }
}
