import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { LAYER_COLORS } from '@/map/layers/features'
import { STRATA_COLORS } from '@/map/plants/strataColors'
import { ReliefController } from '@/relief/controller'
import { credits } from '@/relief/credits'
import { featuresOf, grownIn } from '@/relief/scenario'
import { SOIL, type Garden } from '../edition.ts'

export type LandState = 'coming' | 'there' | 'failed'

/**
 * The relief of the walk, one renderer, fed by the frozen copy alone. It
 * draws when something moves and nothing otherwise (renderLoop.ts); a phone
 * gets the coarser ground.
 */
export function useLand(garden: Garden, { container, buildingsUrl, roadsUrl, off }: { container: RefObject<HTMLDivElement | null>; buildingsUrl: string | null; roadsUrl: string | null; /** The drawn plan was asked for. */ off: boolean }) {
  const land = useRef<ReliefController | null>(null)
  const [state, setState] = useState<LandState>('coming')
  const [credit, setCredit] = useState<{ buildings: string | null; roads: string | null }>({ buildings: null, roads: null })
  const existing = useMemo(() => featuresOf(garden.features, 'existing'), [garden])
  const project = useMemo(() => featuresOf(garden.features, 'project'), [garden])
  const today = useRef(true)

  useEffect(() => {
    if (off || !container.current) return
    setState('coming')
    let instance: ReliefController | null = null
    const failed = (error: unknown) => {
      if (instance?.disposed) return
      console.error(error)
      setState('failed')
    }
    try {
      const small = window.matchMedia('(max-width: 640px), (pointer: coarse) and (max-width: 1100px)').matches
      instance = new ReliefController({
        container: container.current, terrain: garden.terrain, features: today.current ? existing : project, boundary: garden.boundary,
        landcoverClasses: garden.classes, soil: SOIL, location: garden.location, timezone: garden.timezone, layerColors: LAYER_COLORS,
        buildingsUrl, roadsUrl, growingPlants: grownIn(garden.growing, today.current ? existing : project), strataColors: STRATA_COLORS, compact: small,
        onBuildings: (info) => setCredit((now) => ({ ...now, buildings: info.attribution })),
        onRoads: (info) => setCredit((now) => ({ ...now, roads: info.attribution })),
      })
    } catch (error) { return failed(error) }
    const c = instance
    // Nothing passes on its own: at rest, not one image is drawn.
    c.view.carsOn = false
    land.current = c
    c.load().then(() => {
      if (c.disposed) return
      c.setOverlay({ axes: false, hollows: false })
      if (garden.exaggeration) c.setExaggeration(garden.exaggeration)
      setState('there')
    }).catch(failed)
    return () => {
      c.dispose()
      if (land.current === c) land.current = null
    }
  }, [garden, container, buildingsUrl, roadsUrl, off, existing, project])

  return {
    land, state,
    credit: credits(garden.terrain.attribution, credit.buildings, credit.roads),
    /** The land as it is, or the garden drawn on it. */
    show(asItIs: boolean) {
      if (today.current === asItIs) return
      today.current = asItIs
      const c = land.current
      const features = asItIs ? existing : project
      c?.setFeatures(features)
      c?.setGrowingPlants(grownIn(garden.growing, features))
    },
  }
}
