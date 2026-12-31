// The place a plant is offered may be behind a card, or out of the picture:
// the eye goes there, as little as it takes, and never when it already shows.

import { useCallback, type RefObject } from 'react'
import type { ReliefController } from '@/relief/controller'
import { toLngLat } from '@/relief/grid'
import type { StrokeHand } from '@/relief/stroke/hand'
import { useGlide } from '@/relief/walk/page/useGlide.ts'
import type { Place } from './places.ts'

/** From this close (zoom) a ring on the ground is easy to touch. */
const NEAR_ZOOM = 19.4
/** The ring keeps this far (px) from the edges and the cards. */
const MARGIN = 56

export function useSee(controller: RefObject<ReliefController | null>, hand: StrokeHand): (place: Place, behind: DOMRect | null) => void {
  const glide = useGlide(controller, hand.calm)
  return useCallback((place: Place, behind: DOMRect | null) => {
    const c = controller.current
    const from = c?.sharedView()
    if (!c || !from) return
    const center = toLngLat(hand.land.meta, place)
    const spot = c.spotOf(center)
    const px = spot && c.nameOnScreen(spot)
    const free = hand.clearRoom()
    const inside = !!px && px.x > free.left + MARGIN && px.x < free.right - MARGIN && px.y > free.top + MARGIN && px.y < free.bottom - MARGIN
    const land = hand.box
    const hidden = !!px && [behind, ...[...document.querySelectorAll('[data-keeps-clear]')].map((card) => card.getBoundingClientRect())].some((box) => {
      const [x, y] = [px.x + land.left, px.y + land.top]
      return !!box && x > box.left - MARGIN && x < box.right + MARGIN && y > box.top - MARGIN && y < box.bottom + MARGIN
    })
    if (inside && !hidden && from.zoom >= NEAR_ZOOM - 1) return
    void glide.to({ ...from, center, zoom: Math.max(from.zoom, NEAR_ZOOM), pitch: Math.max(35, from.pitch) })
  }, [controller, glide, hand])
}
