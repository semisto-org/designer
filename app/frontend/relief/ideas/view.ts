// From where two ideas are looked at (relief/ideas): the land aslant, from
// above, or on foot from where one lives. The eye is one, for both halves.

import type { Geometry } from 'geojson'
import type { ReliefController } from '../controller.ts'
import { polygonRings, toGrid } from '../grid.ts'
import { Look } from '../start/look.ts'
import type { OverlayFeature } from '../overlay.ts'

type XY = { x: number; y: number }
export type Stand = { from: 'terrace' | 'house'; geometry: Geometry }

/** Where one stands to look at one's garden: its terrace, else its house. */
export function standOf(features: readonly OverlayFeature[]): Stand | null {
  const of = (kind: string) => features.find((one) => one.properties?.kind === kind && one.geometry)?.geometry
  const [terrace, house] = [of('terrace'), of('building')]
  return terrace ? { from: 'terrace', geometry: terrace } : house ? { from: 'house', geometry: house } : null
}

const middle = (spots: readonly XY[]): XY => ({ x: spots.reduce((sum, p) => sum + p.x, 0) / spots.length, y: spots.reduce((sum, p) => sum + p.y, 0) / spots.length })

/** Past this slant (degrees from straight down), one no longer looks from above. */
const ABOVE_DEG = 12

export class IdeasEye {
  private readonly look: Look
  private readonly controller: () => ReliefController | null

  constructor(controller: () => ReliefController | null, root: HTMLElement) {
    this.controller = controller
    // The names of the ideas lie at the top of each half, the hand at its foot.
    this.look = new Look(controller, root, ({ width, height }) => ({ width, height, left: 28, right: 28, top: 72, bottom: 40 }))
  }

  /** The whole land in each half, at the slant one had. */
  land(pitch = 48) {
    const spots = this.outline()
    if (spots) this.look.at(spots, { pitch })
  }

  above() { this.land(3) }

  /** On foot, from the side of the house or the middle of the terrace, towards the garden. */
  stand({ from, geometry }: Stand) {
    const view = this.controller()
    const spots = this.outline()
    if (!view || !spots) return
    this.look.stop()
    const garden = middle(spots)
    const ring = polygonRings(view.meta, geometry)[0] ?? (geometry.type === 'Point' ? [toGrid(view.meta, geometry.coordinates)] : [])
    if (!ring.length) return
    const at = middle(ring)
    const away = Math.hypot(garden.x - at.x, garden.y - at.y) || 1
    // Outside its walls, two steps into the garden.
    const step = from === 'house' ? Math.max(...ring.map((p) => ((p.x - at.x) * (garden.x - at.x) + (p.y - at.y) * (garden.y - at.y)) / away)) + 2 : 0
    view.standAt({ x: at.x + ((garden.x - at.x) / away) * step, y: at.y + ((garden.y - at.y) / away) * step }, garden)
  }

  /** Whether one looks straight down now; null on foot. */
  isAbove(): boolean | null {
    const view = this.controller()?.sharedView()
    return view ? view.pitch < ABOVE_DEG : null
  }

  private outline(): XY[] | null {
    const view = this.controller()
    const ring = view && polygonRings(view.meta, view.options.boundary as Geometry | null)[0]
    return ring?.length ? ring : null
  }

  dispose() { this.look.dispose() }
}
