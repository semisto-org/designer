// The empty hand: with no ink held, what it touches it takes, and moves
// (relief/repair, fetched on its own). StrokeHand gives it the pointers, the
// sheet to draw on and the images; it says what it does with each. Types only.

import type { Frame } from './clear.ts'
import type { DrainField } from './drain.ts'
import type { Drawings, Words } from './drawings.ts'
import type { Role } from './handRules.ts'
import type { StrokeLand } from './land.ts'
import type { Paper } from './paper.ts'
import type { Px } from './recognise.ts'
import type { Sight } from './sight.ts'

/**
 * `hold`: the pointer is the hand's until it lifts. `watch`: the view keeps
 * it, a tap is the hand's. `leave`: none of its business.
 */
export type Grip = 'hold' | 'watch' | 'leave'

export type FreeHand = {
  down: (event: PointerEvent, role: Role, px: Px, now: number) => Grip
  /** A pointer it holds, or watches. */
  move: (event: PointerEvent, px: Px, now: number) => void
  up: (event: PointerEvent, px: Px, now: number) => void
  /** The system took the pointer, or two fingers move the land: what it did not finish goes back. */
  cancel: () => void
  /** Something is under way: what others change waits. */
  busy: boolean
  /** Something to draw at each image. */
  showing: boolean
  /** The page has drawn the map again. */
  landed: () => void
  /** One image; true while there is more to come by itself. */
  step: (now: number) => boolean
  paint: (paper: Paper, drawings: Drawings, sight: Sight, now: number) => void
  /** Escape, the arrows, Delete… true when it took the key. */
  key: (event: KeyboardEvent) => boolean
  cursor: (px: Px) => string
  /** What must stay in reach of what it holds. */
  handles: () => Px[]
  /** « Annuler » asks first what is begun and not on the map yet: true when it took something of it back. */
  takeBack?: () => boolean
}

/** What StrokeHand lends it. */
export type FreeHost = {
  land: StrokeLand
  surface: HTMLElement
  calm: boolean
  words: Words
  /** Draws once more. */
  ask: () => void
  /** A pointer it watched is now its own: the view stops following it. */
  seize: (event: PointerEvent) => void
  /** It took a pointer it should not have: the view follows it again, from where it is. */
  giveBack: (event: PointerEvent) => void
  /** The Pencil is in the hand: what rests on the glass may be the palm that holds it. */
  pencil: () => boolean
  /** Where each drop goes: null while it is still being read. */
  drain: () => DrainField | null
  /** The eye of the view as it is now. */
  sight: () => Sight | null
  /** The picture between the panels of the page (px). */
  room: () => Frame
  /** A tap of the Pencil on the bare ground is the page's: it says what is there. */
  tap: (event: PointerEvent) => void
}
