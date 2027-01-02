import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changedKeys, OpenElement, putBack, same, UNREAD_MS } from '../../../app/frontend/relief/clash/clashModel.ts'

const never = () => false
const tank = (lockVersion: number, properties: Record<string, unknown> = {}, at = [4.9, 50.3]) => ({
  geometry: { type: 'Point', coordinates: at },
  properties: { id: 7, kind: 'tank', lockVersion, updatedAt: `t${lockVersion}`, capacity_l: 5000, name: 'Citerne', ...properties },
})

test('an emptied field and one never filled are the same', () => {
  assert.equal(same(null, ''), true)
  assert.equal(same([], undefined), true)
  assert.equal(same(0, null), false)
  assert.equal(same({ color: 'a' }, { color: 'a', other: null }), true)
})

test('only what a person changes is named: never the lock nor the date', () => {
  assert.deepEqual(changedKeys(tank(1), tank(2)), [])
  assert.deepEqual(changedKeys(tank(1), tank(2, { capacity_l: 9000 })), ['capacity_l'])
  assert.deepEqual(changedKeys(tank(1), tank(2, { name: 'Cuve' }, [4.91, 50.3])), ['geometry', 'name'])
})

test('their change is told by field, against the copy that came before it', () => {
  const open = new OpenElement<ReturnType<typeof tank>>()
  open.holds(tank(1), 0)
  assert.deepEqual(open.hears(tank(2, { capacity_l: 9000 }), 'Dominique', tank(1), never, 10), ['capacity_l'])
  assert.deepEqual(open.hears(tank(3, { capacity_l: 9000, name: 'Cuve' }), 'Dominique', tank(2, { capacity_l: 9000 }), never, 20), ['name'])
})

test('a value written over theirs without having seen it is said', () => {
  const open = new OpenElement<ReturnType<typeof tank>>()
  open.holds(tank(1), 0)
  open.hears(tank(2, { capacity_l: 9000 }), 'Dominique', tank(1), (key) => key === 'capacity_l', 0)
  // Their copy is laid first, when the save meets it: that replaces nothing.
  assert.equal(open.holds(tank(2, { capacity_l: 9000 }), 60_000), null)
  const over = open.holds(tank(3, { capacity_l: 8000 }), 60_100)
  assert.equal(over?.key, 'capacity_l')
  assert.equal(over?.who, 'Dominique')
  assert.equal(over?.theirs.properties.capacity_l, 9000)
  // Said once.
  assert.equal(open.holds(tank(4, { capacity_l: 7000 }), 60_200), null)
})

test('their word that comes after one has saved over it is said too', () => {
  const open = new OpenElement<ReturnType<typeof tank>>()
  open.holds(tank(1), 0)
  open.holds(tank(3, { capacity_l: 8000 }), 40)
  open.hears(tank(2, { capacity_l: 9000 }), 'Dominique', tank(3, { capacity_l: 8000 }), never, 60)
  assert.equal(open.over(tank(3, { capacity_l: 8000 }), 60)?.key, 'capacity_l')
})

test('what one changes knowing, or in another field, is no clash', () => {
  const open = new OpenElement<ReturnType<typeof tank>>()
  open.holds(tank(1), 0)
  open.hears(tank(2, { capacity_l: 9000 }), 'Dominique', tank(1), never, 0)
  assert.equal(open.holds(tank(3, { capacity_l: 8000 }), UNREAD_MS + 1), null)
  open.hears(tank(4, { capacity_l: 9500 }), 'Dominique', tank(3, { capacity_l: 8000 }), never, 10_000)
  assert.equal(open.holds(tank(5, { capacity_l: 9500, name: 'Cuve' }), 10_050), null)
})

test('someone else over someone else is not mine to settle, nor what I chose', () => {
  const open = new OpenElement<ReturnType<typeof tank>>()
  open.holds(tank(1), 0)
  open.hears(tank(2, { capacity_l: 9000 }), 'Dominique', tank(1), never, 0)
  open.hears(tank(3, { capacity_l: 7000 }), 'Camille', tank(2, { capacity_l: 9000 }), never, 5)
  assert.equal(open.holds(tank(3, { capacity_l: 7000 }), 10), null)
  open.settled('capacity_l')
  assert.equal(open.holds(tank(4, { capacity_l: 6000 }), 20), null)
})

test('putting theirs back touches that field only', () => {
  const now = tank(3, { capacity_l: 8000, depth_m: 2 })
  assert.deepEqual(putBack(now, tank(2, { capacity_l: 9000 }), 'capacity_l'), { properties: { capacity_l: 9000, depth_m: 2 } })
  assert.deepEqual(putBack(now, tank(2, { capacity_l: null }), 'capacity_l'), { properties: { depth_m: 2 } })
  assert.deepEqual(putBack(now, tank(2, { name: 'Cuve' }), 'name'), { name: 'Cuve' })
})
