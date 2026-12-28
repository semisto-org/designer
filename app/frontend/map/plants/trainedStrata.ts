// The strata a kept tree plays once it is cut back (Michael, December 2026:
// a pollarded Toona is no longer canopy). A pollard (« trogne ») is held at
// about 5 m on its head: a small tree, sub-canopy. A coppice (« cépée ») grows
// again from the ground: a bush, shrub layer. Other trainings keep the
// strata. Pure, no imports beyond types, so node:test can load it.
import type { Strata } from '../../types/plants.ts'

const LOWERED: Record<string, Partial<Record<Strata, Strata>>> = {
  pollard: { canopy: 'sub_canopy' },
  coppice: { canopy: 'shrub', sub_canopy: 'shrub' },
}

/** `strata` as the plant's training leaves it. */
export function trainedStrata<S extends Strata | null>(strata: S, training: string | null | undefined): S | Strata {
  if (!strata || !training) return strata
  return LOWERED[training]?.[strata] ?? strata
}
