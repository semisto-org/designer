// Who draws and who moves the view, pointer by pointer. With an ink in hand
// the mouse, the finger or the Pencil draws; two fingers, the right button or
// Space move the land. Once a Pencil has been seen, fingers only move the
// land, and none counts while the Pencil writes: that one is the palm.
// The Pencil never turns the land. Pure, tested in test/frontend/relief.

import type { PointerKind } from './recognise.ts'

export type Down = { pointerType: string; button: number; width?: number; height?: number }
/** `draw`: the ink's. `move`: the view's. `point`: the Pencil with an empty hand, it chooses. `ignore`: a palm. */
export type Role = 'draw' | 'move' | 'point' | 'ignore'

/** After the Pencil lifts, the hand that held it is still on the glass (ms). */
export const PALM_MS = 400
/** A contact this wide (px across) is no fingertip. */
export const PALM_PX = 64
/** A second finger this soon, or before the stroke got this long, means the two move the land. */
export const PINCH_MS = 180
export const PINCH_PX = 24
/** So long after it was last near the glass (ms), the Pencil is still in the hand: what rests there may be its palm. */
export const PENCIL_MS = 60_000

export const pointerKind = (type: string): PointerKind => (type === 'touch' || type === 'pen' ? type : 'mouse')

export class HandRules {
  /** A Pencil was seen: from now on fingers move the land. */
  penSeen = false
  private penDown = false
  private penAt = -Infinity

  /** The Pencil writes, or hovers above the glass. */
  pen(at: number, down: boolean) {
    this.penSeen = true
    this.penDown = down
    this.penAt = at
  }

  /** The Pencil writes, hovers, or did not long ago. */
  pencilAbout(at: number): boolean { return this.penDown || at - this.penAt < PENCIL_MS }

  /** Too wide for a fingertip: the side of a hand lying down. */
  static wide({ width, height }: Pick<Down, 'width' | 'height'>): boolean { return Math.max(width ?? 0, height ?? 0) > PALM_PX }

  roleOf(event: Down, at: number, { holding, space }: { holding: boolean; space: boolean }): Role {
    if (event.pointerType === 'pen') return holding ? 'draw' : 'point'
    if (event.pointerType === 'touch') {
      const palm = this.penDown || at - this.penAt < PALM_MS || HandRules.wide(event)
      if (this.penSeen) return palm ? 'ignore' : 'move'
      return holding ? 'draw' : 'move'
    }
    return holding && event.button === 0 && !space ? 'draw' : 'move'
  }

  /** A finger comes down while another draws: the two were a pinch, not a stroke, if the stroke had barely begun. */
  static pinches(stroke: { ms: number; px: number }): boolean {
    return stroke.ms < PINCH_MS || stroke.px < PINCH_PX
  }
}
