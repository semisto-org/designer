// A page small enough for Node: a surface with a canvas in it, a window above
// them, and pointers that go down and come up through them as in a browser.
// Under it, a flat land of 100 m seen from above. The real hands (StrokeHand,
// RepairHand) and the real camera controls of three.js run on it.

import './app.ts'
import { ContourField } from '../../../app/frontend/relief/contourTrace.ts'
import { toGrid, toLngLat, type GridMeta } from '../../../app/frontend/relief/grid.ts'
import type { Spot } from '../../../app/frontend/relief/stroke/drain.ts'
import type { StrokeLand } from '../../../app/frontend/relief/stroke/land.ts'
import type { Change } from '../../../app/frontend/map/editor/steps.ts'
import type { MapFeature } from '../../../app/frontend/types/index.ts'

type Listener = { run: (event: Pointer) => void; capture: boolean }

class Pointer {
  type = ''
  timeStamp = performance.now()
  target: unknown = null
  button = 0
  buttons = 1
  width = 20
  height = 20
  clientX = 0
  clientY = 0
  screenX = 0
  screenY = 0
  pointerId = 1
  pointerType = 'touch'
  isPrimary = true
  shiftKey = false
  altKey = false
  key = ''
  cancelable = true
  stopped = false
  constructor(type: string, own: Partial<Pointer> = {}) { Object.assign(this, own, { type }) }
  get pageX() { return this.clientX }
  get pageY() { return this.clientY }
  getCoalescedEvents() { return [] }
  preventDefault() {}
  stopPropagation() { this.stopped = true }
  stopImmediatePropagation() { this.stopped = true }
}

class Node {
  readonly listeners = new Map<string, Listener[]>()
  readonly style = Object.assign({}, { setProperty() {} }) as Record<string, unknown>
  readonly captured = new Set<number>()
  readonly clientWidth = 800
  readonly clientHeight = 600
  width = 800
  height = 600
  readonly parent: Node | null
  child: Node | null = null
  constructor(parent: Node | null) {
    this.parent = parent
    if (parent) parent.child = this
  }
  get ownerDocument(): Node { return this.parent?.ownerDocument ?? this }
  getRootNode() { return this.ownerDocument }
  getBoundingClientRect() { return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 } }
  getContext() { return new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 10 }) : () => new Proxy({}, { get: () => () => {} })), set: () => true }) }
  querySelector() { return this.child }
  querySelectorAll() { return [] }
  closest() { return null }
  getElementById() { return null }
  contains(other: unknown): boolean { return other === this || !!this.child?.contains(other) }
  setPointerCapture(id: number) { this.captured.add(id) }
  releasePointerCapture(id: number) { this.captured.delete(id) }
  addEventListener(type: string, run: Listener['run'], options?: boolean | { capture?: boolean }) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), { run, capture: typeof options === 'object' ? !!options.capture : !!options }])
  }
  removeEventListener(type: string, run: Listener['run']) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter((one) => one.run !== run)) }
  dispatchEvent(event: Pointer) {
    event.target = this
    const path: Node[] = []
    for (let node: Node | null = this; node; node = node.parent) path.push(node)
    for (const [nodes, capture] of [[[...path].reverse(), true], [path, false]] as const) {
      for (const node of nodes) {
        for (const one of [...(node.listeners.get(event.type) ?? [])]) if (one.capture === capture) one.run(event)
        if (event.stopped) return
      }
    }
  }
}

/** Seen from 100 m above its middle: one metre takes four pixels across, three down. */
const eye = { matrix: [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, -1, -50, 50, 0, 100], width: 800, height: 600, rise: 1 }
export const px = (x: number, y: number) => ({ x: 400 + (x - 50) * 4, y: 300 + (y - 50) * 3 })

const N = 201
const heights = new Float32Array(N * N)
const contours = new ContourField(heights, N, N, 0.5)
const meta: GridMeta = { west: 540_000, north: 6_520_000, step: 0.5 * 1.569, cols: N, rows: N, cellSizeM: 0.5 }
export const lngLat = (p: Spot) => toLngLat(meta, p)

export function feature(id: number, geometry: MapFeature['geometry'], kind: string, layer: string, own: Record<string, unknown> = {}): MapFeature {
  return { type: 'Feature', id, geometry, properties: { id, kind, layer, name: null, status: 'active', properties: {}, tags: [], style: {}, lockVersion: 0, ...own } } as unknown as MapFeature
}
export const bench = (id: number, at: Spot) => feature(id, { type: 'Point', coordinates: lngLat(at) }, 'bench', 'structures')

const win = new Node(null)
const surface = new Node(win)
const canvas = new Node(surface)
Object.assign(globalThis, {
  window: Object.assign(win, { setTimeout, clearTimeout, devicePixelRatio: 1 }), document: Object.assign(win, { activeElement: null, documentElement: { lang: 'fr' } }),
  requestAnimationFrame: (run: (now: number) => void) => setTimeout(() => run(performance.now()), 4), cancelAnimationFrame: clearTimeout,
  PointerEvent: Pointer, HTMLElement: Node, getComputedStyle: () => ({ getPropertyValue: () => '' }),
})
const { StrokeHand } = await import('../../../app/frontend/relief/stroke/hand.ts')
const { RepairHand } = await import('../../../app/frontend/relief/repair/RepairHand.ts')
const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js')
const { PerspectiveCamera } = await import('three')

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class Glass {
  /** Each gesture saved: its name, and the elements it changed. */
  readonly did: { label: string; ids: number[]; changes: Change[] }[] = []
  readonly said: string[] = []
  readonly stroke: InstanceType<typeof StrokeHand>
  readonly hand: InstanceType<typeof RepairHand>
  readonly camera = new PerspectiveCamera(40, 800 / 600, 1, 1000)
  readonly controls: InstanceType<typeof OrbitControls>
  /** What stands in 3D follows the hand: which elements. */
  lifted: number[] | null = null

  constructor(features: MapFeature[], own: Partial<StrokeLand> = {}) {
    this.camera.position.set(0, 100, 60)
    this.controls = new OrbitControls(this.camera, canvas as unknown as HTMLElement)
    const land = {
      meta, heights, contours: () => contours, location: [4.9, 50.3], altitude: () => 0, eye: () => eye, hold: (on: boolean) => { this.controls.enabled = !on }, year: () => 0,
      features: () => features, lift: (ids: ReadonlySet<number> | null) => { this.lifted = ids && [...ids] }, carry() {}, standing: () => null, planted: () => null, grown: () => new Map(), suits: () => null, plants: () => [], ghosts() {}, read: async () => {},
      groundPoint: ({ clientX, clientY }: { clientX: number; clientY: number }) => {
        const at = { x: 50 + (clientX - 400) / 4, y: 50 + (clientY - 300) / 3 }
        const [lng, lat] = lngLat(at)
        return { ...at, lng, lat, altitude: 0 }
      },
      under: ({ clientX, clientY }: { clientX: number; clientY: number }) => features.flatMap((one) => {
        if (one.geometry.type !== 'Point') return []
        const at = toGrid(meta, one.geometry.coordinates as [number, number])
        const on = px(at.x, at.y)
        return Math.hypot(on.x - clientX, on.y - clientY) < 24 ? [one.properties.id] : []
      }),
      ...own,
    } as unknown as StrokeLand
    this.stroke = new StrokeHand({
      land, surface: surface as unknown as HTMLElement, paper: new Node(null) as unknown as HTMLCanvasElement, calm: true, words: {} as never,
      nameOf: String, metres: String, today: () => 0, send: () => [],
    })
    this.hand = this.stroke.lend((host) => new RepairHand(host, () => ({
      nameOf: (one) => `Banc ${one.properties.id}`, do: (label, changes, { says }) => { this.did.push({ label, ids: changes.map((one) => one.id), changes }); if (says) this.said.push(says) }, idOf: (id) => id, fresh: () => -1, today: 0, held: () => {}, said: (text) => { this.said.push(text) },
    }))) as InstanceType<typeof RepairHand>
  }

  dispose() { this.stroke.dispose(); this.controls.dispose() }

  fire(type: string, id: number, at: { x: number; y: number }, own: Partial<Pointer> = {}) {
    canvas.dispatchEvent(new Pointer(type, { pointerId: id, clientX: at.x, clientY: at.y, buttons: type === 'pointerup' ? 0 : 1, ...own }))
  }
  down(id: number, at: { x: number; y: number }, own: Partial<Pointer> = {}) { this.fire('pointerdown', id, at, own) }
  move(id: number, at: { x: number; y: number }, own: Partial<Pointer> = {}) { this.fire('pointermove', id, at, own) }
  up(id: number, at: { x: number; y: number }, own: Partial<Pointer> = {}) { this.fire('pointerup', id, at, own) }

  /** How far the camera is from what it looks at. */
  get distance() { this.controls.update(); return this.camera.position.distanceTo(this.controls.target) }
  /** The fingers the camera follows. */
  get followed(): number[] { return [...(this.controls as unknown as { _pointers: number[] })._pointers] }
}
