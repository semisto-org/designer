// The gentle hold: near a round distance or a round angle, what the hand
// carries settles on it, and leaves it as soon as the hand insists. The rounder
// the figure, the further one looks from. Pure, tested in test/frontend/relief.

const STEPS_M = [0.1, 0.5, 1, 2, 5, 10, 20, 50, 100]
/** Two round distances are never closer than this on the screen: between them the hand is free. */
const APART_PX = 26
/** It holds within this (px), and never more than this share of the way to the next one. */
const HOLD_PX = 5
const HOLD_SHARE = 0.16

export type Held = { value: number; held: boolean }

/** A distance walked, `scale` pixels a metre. Back where it started is a round distance too. */
export function heldMetres(metres: number, scale: number): Held {
  const step = STEPS_M.find((s) => s * scale >= APART_PX) ?? STEPS_M[STEPS_M.length - 1]
  const near = Math.round(metres / step) * step
  const reach = Math.min(step * HOLD_SHARE, HOLD_PX / Math.max(1e-6, scale))
  return Math.abs(metres - near) <= reach ? { value: near, held: true } : { value: metres, held: false }
}

/** An angle turned (rad): every fifteen degrees, within three. */
export function heldTurn(angle: number): Held {
  const step = Math.PI / 12
  const near = Math.round(angle / step) * step
  return Math.abs(angle - near) <= Math.PI / 60 ? { value: near, held: true } : { value: angle, held: false }
}

/** How far apart a group is spread: as it was, then by quarters. */
export function heldSpread(factor: number): Held {
  const near = Math.round(factor * 4) / 4
  return near > 0 && Math.abs(factor - near) <= 0.03 ? { value: near, held: true } : { value: Math.max(0.2, factor), held: false }
}
