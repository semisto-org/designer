// What the 3D bench (script/relief_bench.mjs) reads of a running view and asks
// of it, on `window.__relief.bench`. Development only: the page imports this
// file in that mode alone (pages/maps/reliefs/show.tsx), so a production build
// leaves it out. It looks inside the scene on purpose, with brackets: TypeScript
// still checks the names.

import type { ReliefController } from './controller.ts'
import { detailGovernor } from './livingPlants.ts'

/** What the scene is made of at the moment. */
export type BenchCounts = {
  /** Images drawn since the start, and those where more than a car had changed. */
  images: number
  whole: number
  /** When the last whole image was done (ms since the page opened). */
  wholeAt: number
  geometries: number
  textures: number
  programs: number
  /** The drawing buffer (px) and the pixels drawn per CSS pixel. */
  width: number
  height: number
  pixelRatio: number
  /** Light and shade: high | medium | low, and the triangles the detailed plants may use. */
  quality: string
  plantBudget: number
  plants: number
}

export type ReliefBench = {
  keepUp(): boolean
  counts(): BenchCounts | null
  state(): { drawing: boolean; plantsSettled: boolean; cars: number }
  nextImage(patience?: number): Promise<boolean>
  sendCar(): void
  stand(at: { distance: number; bearing: number; pitch: number }): void
  dragIds(): Array<{ id: number; x: number; y: number }>
}

export function benchOf(relief: ReliefController): ReliefBench {
  let whole = 0
  let wholeAt = 0
  let watched: unknown = null
  let waiting: Array<() => void> = []
  const scene = () => {
    const current = relief['scene']
    if (current && current !== watched) {
      watched = current
      const { loop } = current
      const draw = loop['draw']
      loop['draw'] = (changed) => {
        const moving = draw(changed)
        if (changed) {
          whole++
          wholeAt = performance.now()
        }
        for (const done of waiting.splice(0)) done()
        return moving
      }
    }
    return current
  }

  return {
    /**
     * Full quality whatever the pace, as on a machine that keeps up: without a
     * graphics card every image takes a second, and the view would give up its
     * sharpness, its plants and its cars before anything could be counted.
     * False until there is a scene.
     */
    keepUp() {
      const view = scene()
      if (!view) return false
      const sharpness = view['sharpness']
      sharpness.frame = () => 1
      sharpness.owes = () => false
      const governor = detailGovernor()
      governor.reset()
      governor.frame = () => false
      relief.trafficMinPace = 0
      return true
    },

    counts() {
      const view = scene()
      if (!view) return null
      const { renderer } = view
      const { width, height } = renderer.domElement
      return {
        images: view.loop.frames, whole, wholeAt,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0,
        width, height, pixelRatio: renderer.getPixelRatio(),
        quality: view.quality, plantBudget: detailGovernor().budget, plants: relief.plants.length,
      }
    },

    /** `drawing`: an image is already asked for. */
    state() {
      const view = scene()
      return { drawing: !!view && !view.loop.idle, plantsSettled: !!view?.plantsSettled(), cars: relief['traffic']?.cars.length ?? 0 }
    },

    /** Once the next image is drawn; false when none was needed after `patience` ms. */
    nextImage(patience = 1000) {
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting = waiting.filter((one) => one !== done)
          resolve(false)
        }, patience)
        const done = () => {
          clearTimeout(timer)
          resolve(true)
        }
        waiting.push(done)
      })
    },

    /** The next car sets off now, instead of within a minute or so. */
    sendCar() {
      const traffic = relief['traffic']
      if (traffic) traffic['nextAt'] = 0
    },

    /** The eye at so many metres of the middle of the land: the same view on every run. */
    stand(at) {
      const view = scene()
      view?.setPose({ x: view.size.width / 2, y: view.size.depth / 2, ...at })
    },

    /** The map's plants one can press on where they stand, the nearest to the middle of the view first. */
    dragIds() {
      const view = scene()
      const data = relief['options'].growingPlants
      if (!view || !data) return []
      const { left, top, width, height } = view.renderer.domElement.getBoundingClientRect()
      const middle = { x: left + width / 2, y: top + height / 2 }
      return data.plants.flatMap(({ id }) => {
        const plant = relief.plantOfFeature(id)?.plant
        const index = plant ? relief.plants.indexOf(plant) : -1
        const foot = relief['plantAltitudes']?.[index]
        const at = plant && foot != null ? view.screenOf(plant.x, plant.y, foot + 0.6) : null
        if (!at || document.elementFromPoint(at.x, at.y) !== view.renderer.domElement) return []
        return [{ id, ...at, away: Math.hypot(at.x - middle.x, at.y - middle.y) }]
      }).sort((a, b) => a.away - b.away).slice(0, 40)
        .filter(({ id, x, y }) => relief.plantAt({ clientX: x, clientY: y })?.featureId === id)
        .map(({ id, x, y }) => ({ id, x, y }))
    },
  }
}
