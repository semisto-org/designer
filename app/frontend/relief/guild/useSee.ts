// The place a plant is offered may be behind a card, or out of the picture:
// the eye goes there, as little as it takes, and never when it already shows.

import { useCallback, type RefObject } from 'react'
import type { ReliefController } from '@/relief/controller'
import { toLngLat } from '@/relief/grid'
import type { StrokeHand } from '@/relief/stroke/hand'
import { useGlide } from '@/relief/walk/page/useGlide.ts'
import { beside, framed, hides, type Room } from './clear.ts'
import type { Place } from './places.ts'

/** From this close (zoom) a ring on the ground is easy to touch. */
const NEAR_ZOOM = 19.4
/** The ring keeps this far (px) from the edges and the cards. */
const MARGIN = 56

export function useSee(controller: RefObject<ReliefController | null>, hand: StrokeHand): (place: Place, behind: DOMRect | null, gently?: boolean) => void {
  const glide = useGlide(controller, hand.calm)
  return useCallback((place: Place, behind: DOMRect | null, gently = false) => {
    const c = controller.current
    const from = c?.sharedView()
    if (!c || !from) return
    // The ring, and the wall it climbs: both are named, both must show.
    const spots = [place, ...(place.wall ?? [])]
    const seen = spots.map((p) => { const spot = c.spotOf(toLngLat(hand.land.meta, p)); return spot && c.nameOnScreen(spot) })
    const free = hand.clearRoom()
    const inside = seen.every((px) => !!px && px.x > free.left + MARGIN && px.x < free.right - MARGIN && px.y > free.top + MARGIN && px.y < free.bottom - MARGIN)
    const land = hand.box
    const here = (box: DOMRect): Room => ({ left: box.left - land.left, right: box.right - land.left, top: box.top - land.top, bottom: box.bottom - land.top })
    const cards = [behind, ...[...document.querySelectorAll('[data-keeps-clear]')].map((card) => card.getBoundingClientRect())].flatMap((box) => (box ? [here(box)] : []))
    const hidden = cards.some((card) => hides(card, seen.flatMap((px) => px ?? []), MARGIN))
    // Only pointed at: the land slides from under the card, no closer.
    if (inside && !hidden && (gently || from.zoom >= NEAR_ZOOM - 1)) return
    const pitch = gently ? from.pitch : Math.max(35, from.pitch)
    const { x, y, zoom } = framed(spots, beside(free, behind && here(behind)), { width: land.width, height: land.height }, { ...from, pitch }, (at) => (2 ** at * 512) / (40_075_017 * Math.cos((from.center[1] * Math.PI) / 180)), gently ? from.zoom : NEAR_ZOOM)
    void glide.to({ ...from, center: toLngLat(hand.land.meta, { x, y }), zoom, pitch })
  }, [controller, glide, hand])
}
