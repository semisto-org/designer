// The drone view laid on the relief: the whole view at once, and where one
// looks from close by, a second patch read at the view's own detail (a few
// centimetres a pixel). It only paints canvases: the scene lays them on the
// ground (scene.ts `setDronePatch`), over the aerial photo that stays around.

import { intersect, planPatch, type Area, type PatchPlan } from '../drone/patch.ts'
import type { TileReader } from '../drone/tiles.ts'
import type { AerialView } from '../types/drone.ts'
import type { GridMeta } from './grid.ts'

/** Where one looks on the ground: metres from the north-west corner, and how wide a piece is seen. */
export type Look = { x: number; y: number; span: number }
/** A patch's place on the ground, in metres from the north-west corner. */
export type PatchPlace = { x: number; y: number; width: number; height: number }
export type PatchName = 'whole' | 'near'
/** `outside`: the flight covers no part of this relief; `failed`: its tiles do not answer. */
export type DroneStatus = 'loading' | 'ready' | 'outside' | 'failed'

const WHOLE_PX = { compact: 1536, full: 3072 }
const NEAR_PX = { compact: 1024, full: 2048 }
/** Tiles read at the same time. */
const PARALLEL = 10
/** The near patch waits for the camera to settle a little. */
const NEAR_WAIT_MS = 220

/** Whether the patch around `current` still serves someone looking at `next`. */
export function stillServes(current: Look, next: Look): boolean {
  const ratio = next.span / current.span
  const reach = current.span * 0.2
  return ratio > 0.55 && ratio < 1.3 && Math.abs(next.x - current.x) < reach && Math.abs(next.y - current.y) < reach
}

export class DroneGround {
  private reader: TileReader | null = null
  private wholeZoom = 0
  private near: Look | null = null
  private wanted: Look | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  /** Raised to drop the near patch being read. */
  private nearRun = 0
  private stopped = false

  private view: AerialView
  private meta: GridMeta
  private compact: boolean
  private paint: (name: PatchName, canvas: HTMLCanvasElement | null, place: PatchPlace) => void

  constructor(view: AerialView, meta: GridMeta, compact: boolean, paint: DroneGround['paint']) {
    this.view = view
    this.meta = meta
    this.compact = compact
    this.paint = paint
  }

  /** Reads and lays the whole view. */
  async load(): Promise<Exclude<DroneStatus, 'loading'>> {
    try {
      const { openTiles } = await import('../drone/tiles.ts')
      this.reader = await openTiles(this.view)
    } catch {
      return 'failed'
    }
    const area = this.covered({ x: 0, y: 0, width: (this.meta.cols - 1) * this.meta.cellSizeM, height: (this.meta.rows - 1) * this.meta.cellSizeM })
    if (!area) return 'outside'
    const plan = planPatch(area, { min: this.reader.minZoom, max: this.reader.maxZoom }, this.compact ? WHOLE_PX.compact : WHOLE_PX.full)
    this.wholeZoom = plan.z
    const { canvas, painted, failed } = await this.draw(plan, () => this.stopped)
    if (this.stopped) return 'ready'
    if (!painted) return failed ? 'failed' : 'outside'
    this.paint('whole', canvas, this.placeOf(area))
    this.follow()
    return 'ready'
  }

  /** Called at each image with where the camera looks: reads the detail there once it settles. */
  look(at: Look) {
    this.wanted = at
    this.follow()
  }

  stop() {
    this.stopped = true
    this.nearRun++
    if (this.timer) clearTimeout(this.timer)
  }

  private follow() {
    if (this.stopped || !this.wholeZoom || !this.wanted || this.timer) return
    if (this.near && stillServes(this.near, this.wanted)) return
    this.timer = setTimeout(() => {
      this.timer = null
      if (this.wanted && !(this.near && stillServes(this.near, this.wanted))) void this.loadNear(this.wanted)
    }, NEAR_WAIT_MS)
  }

  private async loadNear(look: Look) {
    const run = ++this.nearRun
    this.near = look
    const half = look.span / 2
    const area = this.covered({ x: look.x - half, y: look.y - half, width: look.span, height: look.span })
    if (!area || !this.reader) return
    const plan = planPatch(area, { min: this.reader.minZoom, max: this.reader.maxZoom }, this.compact ? NEAR_PX.compact : NEAR_PX.full)
    // From far away the whole view already shows as much.
    if (plan.z <= this.wholeZoom) return
    const { canvas, painted, failed } = await this.draw(plan, () => run !== this.nearRun)
    if (run !== this.nearRun) return
    // A tile that did not answer: the whole view shows there; the next move tries again.
    if (failed) this.near = null
    if (painted) this.paint('near', canvas, this.placeOf(area))
  }

  /** The part of a piece of ground the relief and the view share. */
  private covered(place: PatchPlace): Area | null {
    const { west, north, step, cellSizeM, cols, rows } = this.meta
    const perMetre = step / cellSizeM
    const land = { west, north, east: west + (cols - 1) * step, south: north - (rows - 1) * step }
    const piece = {
      west: west + place.x * perMetre, east: west + (place.x + place.width) * perMetre,
      north: north - place.y * perMetre, south: north - (place.y + place.height) * perMetre,
    }
    const area = intersect(land, piece)
    return area && this.reader?.bounds ? intersect(area, this.reader.bounds) : area
  }

  private placeOf(area: Area): PatchPlace {
    const metres = this.meta.cellSizeM / this.meta.step
    return {
      x: (area.west - this.meta.west) * metres, y: (this.meta.north - area.north) * metres,
      width: (area.east - area.west) * metres, height: (area.north - area.south) * metres,
    }
  }

  private async draw(plan: PatchPlan, dropped: () => boolean) {
    const canvas = document.createElement('canvas')
    canvas.width = plan.width
    canvas.height = plan.height
    const context = canvas.getContext('2d')
    const tiles: Array<[number, number]> = []
    for (let y = plan.y0; y <= plan.y1; y++) for (let x = plan.x0; x <= plan.x1; x++) tiles.push([x, y])
    let painted = 0
    let failed = 0
    const read = async () => {
      for (let tile = tiles.pop(); tile && !dropped(); tile = tiles.pop()) {
        const [x, y] = tile
        try {
          const picture = await this.reader!.tile(plan.z, x, y)
          if (!picture || !context) continue
          context.drawImage(picture, plan.left + (x - plan.x0) * plan.tileSize, plan.top + (y - plan.y0) * plan.tileSize, plan.tileSize, plan.tileSize)
          painted++
        } catch {
          failed++
        }
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, read))
    return { canvas, painted, failed }
  }
}
