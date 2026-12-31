// Where the eye goes so that a few spots of the land show beside a card, not
// under it. Pure, tested in test/frontend/relief.

type Px = { x: number; y: number }
export type Room = { left: number; top: number; right: number; bottom: number }

/** The spots a box hides, `margin` px around it included. */
export const hides = (box: Room, spots: readonly Px[], margin: number): boolean => spots.some(({ x, y }) => x > box.left - margin && x < box.right + margin && y > box.top - margin && y < box.bottom + margin)

/** The part of the picture a card leaves free: beside it, on its wider side, when that holds enough; else all of it. */
export function beside(room: Room, card: Room | null, least = 320): Room {
  if (!card || card.right <= room.left || card.left >= room.right || card.bottom <= room.top || card.top >= room.bottom) return room
  const [left, right] = [card.left - room.left, room.right - card.right]
  if (Math.max(left, right) < least) return card.top - room.top > 220 ? { ...room, bottom: card.top } : room
  return right >= left ? { ...room, left: card.right } : { ...room, right: card.left }
}

/**
 * The view that shows `spots` (metres, y south) in the middle of `free`:
 * its centre, and how much closer than now. `metre`: pixels a metre takes at
 * zoom `zoom`; `bearing`, `pitch` in degrees.
 */
export function framed(spots: readonly Px[], free: Room, picture: { width: number; height: number }, view: { zoom: number; bearing: number; pitch: number }, metreAt: (zoom: number) => number, most: number): Px & { zoom: number } {
  const [xs, ys] = [spots.map((p) => p.x), spots.map((p) => p.y)]
  const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  const span = Math.max(1, Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)))
  // Room around them: three quarters of the free part at most.
  const holds = Math.min(free.right - free.left, free.bottom - free.top) * 0.72
  let zoom = Math.max(view.zoom, most)
  if (metreAt(zoom) * span > holds) zoom += Math.log2(holds / (metreAt(zoom) * span))
  // They sit in the middle of what is free, not of the picture: the centre moves the other way.
  const off = { x: (free.left + free.right - picture.width) / 2, y: (free.top + free.bottom - picture.height) / 2 }
  const metre = metreAt(zoom)
  const [right, down] = [off.x / metre, off.y / metre / Math.max(0.35, Math.cos((view.pitch * Math.PI) / 180))]
  const turn = (view.bearing * Math.PI) / 180
  return { x: middle.x - (right * Math.cos(turn) - down * Math.sin(turn)), y: middle.y - (right * Math.sin(turn) + down * Math.cos(turn)), zoom }
}
