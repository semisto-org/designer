import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Guild, Member } from '../../../app/frontend/relief/guild/guild.ts'
import { canClimb, supportFar, heldBy, movedAsOne, placeFor, sideOf, type Ground } from '../../../app/frontend/relief/guild/places.ts'
import type { PlantFit, PlantNeeds } from '../../../app/frontend/relief/plantFit.ts'

const SUN: PlantNeeds = { exposures: ['sun'], soilMoisture: [], strata: 'shrub' }
const member = (roles: Member['roles'], strata: Member['strata'], x: number, y: number, radius: number, name = 'Pommier'): Member => ({ id: x * 100 + y, roles, strata, x, y, radius, name, speciesId: 1, plant: null as never })
const guildOf = (members: Member[], carpets: Guild['carpets'] = []): Guild => ({ ids: [], members, carpets, layers: {}, missing: [], soil: { areaM2: 1, bare: [], closes: null } })
const good: PlantFit = { level: 'good', notes: [{ key: 'sun', tone: 'good' }], checks: [] }
const poor: PlantFit = { level: 'poor', notes: [{ key: 'shade_for_sun', tone: 'bad' }], checks: [] }
const everywhere: Ground = { fit: () => good, supports: [] }
const apple = member(['tree'], 'sub_canopy', 50, 50, 2.5)
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

test('the side of the compass, y going south', () => {
  assert.equal(sideOf({ x: 0, y: 0 }, { x: 0, y: 3 }), 's')
  assert.equal(sideOf({ x: 0, y: 0 }, { x: 3, y: 0 }), 'e')
  assert.equal(sideOf({ x: 0, y: 0 }, { x: -2, y: -2 }), 'nw')
  assert.equal(sideOf({ x: 0, y: 0 }, { x: 0, y: 0 }), null)
})

test('a feeder of the soil stands beside the grown crown of the apple, on its sunny side', () => {
  const place = placeFor('nitrogen', 2.4, SUN, guildOf([apple]), everywhere)!
  assert.ok(Math.abs(apart(place, apple) - (2.5 + 1.2) * 0.95) < 0.01, 'the two crowns just meet once grown')
  assert.equal(place.side, 's')
  assert.equal(place.of, 'Pommier')
  assert.equal(place.light, 'sun')
})

test('where the walnut takes the sun it is not offered: the other side is', () => {
  const place = placeFor('nitrogen', 2.4, SUN, guildOf([apple]), { fit: (p) => (p.y > 49 ? poor : good), supports: [] })!
  assert.ok(place.y <= 49 && place.side!.includes('n'))
  assert.equal(placeFor('nitrogen', 2.4, SUN, guildOf([apple]), { fit: () => poor, supports: [] }), null, 'nowhere suits it: nothing is offered')
})

test('what stands there keeps its room', () => {
  const goumi = member(['nitrogen'], 'shrub', 50, 53.5, 1.2, 'Goumi')
  const place = placeFor('shrub', 1.5, SUN, guildOf([apple, goumi]), everywhere)!
  assert.ok(apart(place, goumi) >= (1.2 + 0.75) * 0.8, `${apart(place, goumi)} m from the goumi`)
  assert.ok(apart(place, apple) >= 2.4, 'at the edge of the crown, not against the trunk')
})

test('what covers the soil gets a carpet under the crown, clear of the patch already there', () => {
  const ring = [{ x: 48, y: 50 }, { x: 52, y: 50 }, { x: 52, y: 54 }, { x: 48, y: 54 }]
  const place = placeFor('ground', 0.3, { ...SUN, strata: 'ground_cover' }, guildOf([apple], [{ id: 9, ring, lines: [] }]), everywhere)!
  assert.ok(place.ring!.length > 12)
  assert.ok(place.y < 50, 'on the side still bare')
})

test('a climber is offered against a wall, on its outside, never without one', () => {
  const needs: PlantNeeds = { ...SUN, strata: 'vine' }
  assert.equal(placeFor('climber', 3, needs, guildOf([apple]), everywhere), null)
  const shed = { id: 9, name: 'Abri', closed: true, line: [{ x: 56, y: 48 }, { x: 60, y: 48 }, { x: 60, y: 51 }, { x: 56, y: 51 }] }
  const place = placeFor('climber', 3, needs, guildOf([apple]), { fit: () => good, supports: [shed] })!
  assert.equal(place.of, 'Abri')
  assert.equal(place.side, 'w', 'the wall that looks at the apple is the nearest')
  assert.ok(Math.abs(place.x - 55.6) < 1e-6 && place.y > 48 && place.y < 51)
  // In the shade on that side, it goes round the corner.
  const round = placeFor('climber', 3, needs, guildOf([apple]), { fit: (p) => (p.y > 51 ? good : poor), supports: [shed] })!
  assert.equal(round.side, 's')
  // The card asks for a climber only where one could hold on.
  assert.ok(canClimb(guildOf([apple]), [shed]))
  // A shed 19.5 m away is named with its distance, and offered; one at 45 m only named.
  const moved = (by: number) => ({ ...shed, line: shed.line.map(({ x, y }) => ({ x: x + by, y })) })
  const farther = placeFor('climber', 3, needs, guildOf([apple]), { fit: () => good, supports: [moved(13.5)] })!
  assert.deepEqual([farther.of, Math.round(farther.away!)], ['Abri', 19])
  assert.equal(farther.wall!.length, 2)
  assert.ok(!canClimb(guildOf([apple]), [moved(39)]))
  assert.equal(placeFor('climber', 3, needs, guildOf([apple]), { fit: () => good, supports: [moved(39)] }), null)
  const named = supportFar(guildOf([apple]), [moved(39), moved(50)])!
  assert.deepEqual([named.name, Math.round(named.far)], ['Abri', 45])
  // One already climbs there: not a second one in the same hole.
  const kiwi = member(['climber'], 'vine', place.x, place.y, 1.5, 'Kiwaï')
  assert.ok(apart(placeFor('climber', 3, needs, guildOf([apple, kiwi]), { fit: () => good, supports: [shed] })!, kiwi) >= 1.5)
  // Planted there, it goes up that wall; further off it holds on to nothing.
  assert.equal(heldBy(place, [{ ...shed, id: 4, line: shed.line.map(({ x, y }) => ({ x: x + 3, y })) }, shed]), 9)
  assert.equal(heldBy({ x: 54, y: 49 }, [shed]), null)
})

test('the guild moves as one, its climber stays on a wall that does not move', () => {
  const shed = { id: 9, name: 'Abri', closed: true, line: [{ x: 56, y: 48 }, { x: 60, y: 48 }, { x: 60, y: 51 }, { x: 56, y: 51 }] }
  const kiwi = { ...member(['climber'], 'vine', 55.6, 49, 1.5, 'Kiwaï'), id: 77 }
  const own = { ids: [apple.id, 77], members: [apple, kiwi] }
  assert.deepEqual(movedAsOne(own, [shed]), { ids: [apple.id], stay: [kiwi] })
  // Nothing holds it there, or its pergola goes along: it goes with the others.
  assert.deepEqual(movedAsOne(own, []).ids, [apple.id, 77])
  assert.deepEqual(movedAsOne({ ...own, ids: [apple.id, 77, 9] }, [shed]).ids, [apple.id, 77, 9])
})
