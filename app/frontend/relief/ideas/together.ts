// Two ideas looked at together (relief/ideas): what one asks of the view, the
// year, the light, the rain, the other land gets too. What each idea draws on
// the land stays its own.

import type { ReliefController } from '../controller.ts'

const BOTH = [
  'setPlantYear', 'setPlantMonth', 'setPlantsOn', 'setPlantDetail', 'setPlantDots', 'setPlantStrataColors',
  'setSun', 'setNight', 'setColdAir', 'setColdNight',
  'setRain', 'setDig', 'play', 'pause', 'resetRain', 'setParticles',
  'setBase', 'setDroneView', 'setExaggeration', 'setContour', 'setOverlay', 'setBuildings', 'setRoads', 'setSurface', 'setXray', 'setBoundary',
] as const satisfies ReadonlyArray<keyof ReliefController>

type Asked = Record<string, (...args: unknown[]) => unknown>

/** Has `beside` follow `main`; the function returned lets it go. */
export function together(main: ReliefController, beside: ReliefController): () => void {
  const [lead, follow] = [main, beside] as unknown as [Asked, Asked]
  for (const name of BOTH) {
    const own = lead[name]
    lead[name] = (...args) => {
      const answer = own.apply(main, args)
      follow[name](...args)
      return answer
    }
  }
  return () => { for (const name of BOTH) delete lead[name] }
}
