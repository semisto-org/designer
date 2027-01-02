// Two people with the hand that draws, on the same relief: what travels between
// them besides the camera. Pure, tested in test/frontend/relief.

import type { Moment } from '@/collab/presence/presence'

export type Together = {
  /** The year and the season one looks at: they go with « Suivre sa vue ». */
  moment: Moment
  goTo: (moment: Moment) => void
}

/** Those whose cursor is to be asked for: each once, so that putting one away lasts. */
export function newcomers(here: readonly string[], greeted: Set<string>, shown: readonly string[]): string[] {
  const fresh = here.filter((client) => !greeted.has(client))
  for (const client of fresh) greeted.add(client)
  return fresh.filter((client) => !shown.includes(client))
}

/**
 * Whether a move of the pointer says where one points. A mouse does while it
 * hovers. With the hand that draws, so does a Pencil on the land and a press:
 * where a finger lands, and what a hand carries; a finger that slides turns the view.
 */
export function saysCursor({ type, buttons, pointerType }: Pick<PointerEvent, 'type' | 'buttons' | 'pointerType'>, drawing: boolean): boolean {
  if (type === 'pointerdown') return drawing
  return !buttons || (drawing && pointerType !== 'touch')
}
