import { test } from 'node:test'
import assert from 'node:assert/strict'
import { comparable, costOf } from '../../../app/frontend/relief/ideas/costs.ts'

test('a sum says for how many plants it speaks, hedges included', () => {
  // The two ideas of the bench garden: 552 € against 581 €, for 48 and 46 plants only.
  const [one, other] = [costOf({ plants: 246, hedge_plants: 54, cost_cents: 55_200, without_price: 252 }), costOf({ plants: 183, hedge_plants: 54, cost_cents: 58_100, without_price: 191 })]
  assert.deepEqual([one, other], [{ cents: 55_200, priced: 48, all: 300 }, { cents: 58_100, priced: 46, all: 237 }])
  assert.equal(comparable(one, other), false, 'the one with more plants without a price is not the cheaper one')
})

test('two sums are weighed only when every plant of both has its price', () => {
  const whole = costOf({ plants: 20, hedge_plants: 0, cost_cents: 20_000, without_price: 0 })
  assert.equal(comparable(whole, costOf({ plants: 30, hedge_plants: 0, cost_cents: 25_000, without_price: 0 })), true)
  assert.equal(comparable(whole, costOf({ plants: 30, hedge_plants: 0, cost_cents: 25_000, without_price: 1 })), false)
  // Nothing to buy costs nothing; nothing priced costs one does not know what.
  assert.deepEqual(costOf({ plants: 0, hedge_plants: 0, cost_cents: 0, without_price: 0 }), { cents: 0, priced: 0, all: 0 })
  assert.equal(costOf({ plants: 3, hedge_plants: 0, cost_cents: 0, without_price: 3 }).cents, null)
})
