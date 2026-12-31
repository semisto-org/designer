// What the plants of an idea cost, and how far that sum can be trusted: the
// palette does not know every price, so a sum always says for how many plants
// it speaks. Pure, tested in test/frontend/relief.

/** What an idea has to buy (Ideas::Needs). `without_price`: of all its plants, hedges included. */
export type Needs = { plants: number; hedge_plants: number; cost_cents: number; without_price: number }

export type Cost = {
  /** Null when no plant has a price. */
  cents: number | null
  priced: number
  all: number
}

export function costOf({ plants, hedge_plants, cost_cents, without_price }: Needs): Cost {
  const all = plants + hedge_plants
  const priced = Math.max(0, all - without_price)
  return { cents: priced > 0 || all === 0 ? cost_cents : null, priced, all }
}

/** Two sums are weighed against each other only when each speaks for all its plants. */
export const comparable = (one: Cost, other: Cost): boolean => [one, other].every(({ cents, priced, all }) => cents != null && priced === all)
