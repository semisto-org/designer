import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FreeHost } from '../../../app/frontend/relief/stroke/free.ts'
import type { Sight } from '../../../app/frontend/relief/stroke/sight.ts'
import { crossesItself, flatArea, type Shape } from '../../../app/frontend/relief/start/outline.ts'
import { StartHand, type Hint, type StartWork } from '../../../app/frontend/relief/start/StartHand.ts'
import type { Tool } from '../../../app/frontend/relief/start/session.ts'

/** Seen straight from above, two pixels a metre, on a relief of 300 m. */
const PX = 2
const SIDE = 300
const square = (): Shape => [[[{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }, { x: 100, y: 200 }]]]

function hand(tool: Tool, outline: Shape | null = null) {
  const said = { hint: null as Hint | null, drawn: [] as Array<{ shape: Shape; how: string }>, pointed: 0 }
  const host = {
    calm: true, ask: () => undefined,
    surface: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    sight: () => ({ at: (p: { x: number; y: number }) => ({ x: p.x * PX, y: p.y * PX }), metre: () => PX }) as unknown as Sight,
    land: {
      altitude: () => 0,
      groundPoint: (e: { clientX: number; clientY: number }) => {
        const [x, y] = [e.clientX / PX, e.clientY / PX]
        return x < 0 || y < 0 || x > SIDE || y > SIDE ? null : { x, y, lng: 0, lat: 0, altitude: 0 }
      },
    },
  } as unknown as FreeHost
  const work: StartWork = {
    tool: () => tool, outline: () => outline, worn: () => null, asking: () => null, circled: () => null, doing: () => undefined,
    walls: () => undefined, hedge: () => undefined, metres: String,
    drawn: (shape, how) => { outline = shape; said.drawn.push({ shape, how }) },
    pointed: () => { said.pointed++ },
    hint: (hint) => { said.hint = hint },
  }
  const it = new StartHand(host, work)
  let now = 0
  const event = (x: number, y: number) => ({ clientX: x * PX, clientY: y * PX, pointerType: 'pen', timeStamp: (now += 8) }) as unknown as PointerEvent
  /** Along a way given in metres, a point every metre. */
  const draw = (...way: Array<[number, number]>) => {
    const at = ([x, y]: [number, number]) => ({ x: x * PX, y: y * PX })
    it.down(event(...way[0]), 'draw', at(way[0]))
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]]
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))
      for (let k = 1; k <= steps; k++) {
        const p: [number, number] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
        it.move(event(...p), at(p))
      }
    }
    const end = way[way.length - 1]
    it.up(event(...end), at(end))
  }
  return { it, said, draw, tap: (x: number, y: number) => draw([x, y]) }
}

test('with the parcels in hand, a side touched is a corner more, never the neighbour', () => {
  const { said, tap } = hand('parcels', square())
  tap(202, 150)
  assert.equal(said.pointed, 0, 'no parcel is asked for')
  assert.deepEqual(said.drawn.map(({ how }) => how), ['added'])
  assert.equal(said.drawn[0].shape[0][0].length, 5)
  assert.ok(Math.abs(flatArea(said.drawn[0].shape[0][0]) - 10_000) < 1, 'the land is the same')
  // As near to a corner as to be seen with it, but not on it: still the side.
  tap(202, 120)
  assert.deepEqual([said.pointed, said.drawn.length], [0, 2])
  // Well inside, or well outside, a parcel is meant.
  tap(150, 140)
  tap(240, 150)
  assert.equal(said.pointed, 2)
})

test('a way that leaves the relief says so, while drawing and once closed', () => {
  const { said, draw } = hand('around')
  draw([200, 100], [298, 100], [330, 110])
  assert.equal(said.hint, 'edge')
  const whole = hand('around')
  whole.draw([200, 100], [320, 100], [320, 200], [200, 200], [200, 101])
  assert.equal(whole.said.drawn.length, 1)
  assert.equal(whole.said.hint, 'cut')
  // The next one, well inside, has nothing to be told.
  const inside = hand('around')
  inside.draw([100, 100], [200, 100], [200, 200], [100, 200], [100, 101])
  assert.equal(inside.said.hint, null)
  assert.equal(inside.said.drawn.length, 1)
})

test('drawn past the relief from end to end, it is said and nothing is begun', () => {
  const { it, said, draw } = hand('around')
  draw([310, 100], [330, 120], [340, 180])
  assert.equal(said.hint, 'edge')
  assert.equal(it.busy, false)
})

test('a figure of eight is not half a land: it is said, and to be drawn again', () => {
  const { it, said, draw } = hand('around')
  draw([100, 100], [203, 200], [200, 103], [100, 200], [100, 102])
  assert.equal(said.drawn.length, 0)
  assert.equal(said.hint, 'eight')
  assert.equal(it.busy, false)
})

test('crossed in several goes, only the last one is to be taken back', () => {
  const { it, said, draw } = hand('around')
  draw([100, 100], [203, 200])
  draw([203, 200], [200, 103])
  draw([200, 103], [100, 200], [100, 102])
  assert.equal(said.drawn.length, 0)
  assert.equal(said.hint, 'knot')
  assert.equal(it.busy, true)
  assert.equal(it.takeBack(), true)
  assert.equal(said.hint, null)
  draw([200, 103], [100, 101])
  assert.equal(said.drawn.length, 1)
})

test('ends that overshoot, or a small knot of a trembling hand, are no figure of eight', () => {
  const at = (...ps: number[][]) => ps.map(([x, y]) => ({ x, y }))
  assert.equal(crossesItself(at([100, 100], [200, 100], [200, 200], [104, 200], [104, 96])), false)
  assert.equal(crossesItself(at([100, 100], [150, 100], [152, 103], [150, 103], [152, 100], [200, 100], [200, 200], [100, 200])), false)
  assert.equal(crossesItself(at([100, 100], [200, 200], [200, 100], [100, 200])), true)
})
