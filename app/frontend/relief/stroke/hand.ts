// The hand that draws on the land. It listens to the pointers over the 3D
// view, turns a stroke into water, a path, a shelter or plants while it is
// drawn, and hands what it made to be saved. React only hears of whole figures (`subscribe`): what
// moves with the pointer is drawn on the sheet over the view (paper.ts).

import type { Geometry, Position } from 'geojson'
import type { MapFeature } from '@/types'
import { insideRing, standsAt, type ScenePlant } from '../growth.ts'
import { onImage } from '../renderLoop.ts'
import type { FitLevel, PlantFit, PlantNeeds } from '../plantFit.ts'
import type { LaidWork } from './element.ts'
import type { Frame } from './clear.ts'
import { DrainField, type Catchment, type Spot } from './drain.ts'
import { Drawings, type Words } from './drawings.ts'
import { roundly } from './figures.ts'
import { HandRules, pointerKind, type Role } from './handRules.ts'
import type { GroundSpot, StrokeLand } from './land.ts'
import type { Close, Thing } from './near.ts'
import { drawnThing, Neighbours, paintCloses, plantThings } from './neighbours.ts'
import { aboutOf, alsoOf, among, levelOf, pathNote, shelterNote, waterNote, worst, type Hint, type Note } from './notes.ts'
import { Paper } from './paper.ts'
import { PathStroke, PATHS, type PathInk, type PathShape } from './pathStroke.ts'
import { patchShape, PlantStroke, type PlantInk, type PlantShape } from './plantStroke.ts'
import { PAUSE_MS, travelOf, type Px } from './recognise.ts'
import { GODET_ID, lengthOf } from './room.ts'
import type { FreeHand, FreeHost } from './free.ts'
import { ShelterStroke, tapped, type ShelterInk, type ShelterShape } from './shelterStroke.ts'
import { cornersOf } from './shelter.ts'
import { Sight, type Spot3 } from './sight.ts'
import { SwaleStroke } from './swale.ts'
import { WaterStroke, WORKS, type WaterShape } from './waterStroke.ts'

export type WaterInk = { kind: 'water'; key: 'water' }
export type Ink = WaterInk | PathInk | ShelterInk | PlantInk
export const WATER_INK: WaterInk = { kind: 'water', key: 'water' }
export type { Note }

/** What a stroke becomes in the map. */
export type Work =
  | LaidWork
  | { kind: 'plants'; ink: PlantInk; positions: Position[] }
  | { kind: 'patch'; ink: PlantInk; geometry: Geometry }

/** Where something of the page hangs from a drawing: its two sides on the screen when the hand lifted. */
export type Sides = { left: Spot3; right: Spot3 }

/** The last thing drawn: its tag hangs from it for a moment. */
export type Made = {
  id: number
  at: Sides
  /** All along it: its tag leaves it clear. */
  along: Spot3[]
  /** What it stands too close to, or cuts. */
  closes: Close[]
  note: Exclude<Note, { kind: 'hint' | 'gathers' }>
  ink: Ink
  /** Its elements of the map: numbers of their own until the server gives them theirs (relief/keep). */
  ids: number[]
}

export type HandState = {
  ink: Ink | null
  drawing: boolean
  note: Note | null
  /** What the stroke in hand comes too close to. */
  closes: Close[]
  made: Made | null
  /** The plant whose years can be pulled. */
  budding: Focus | null
}

/** Drawn, not yet seen on the map: it stays wet on the land until then. */
type Wet = {
  id: number
  at: Sides
  /** Water, a path, a shelter: laid on the land, it dries once the 3D shows it. */
  laid: WaterShape | PathShape | ShelterShape | null
  plants: { ink: PlantInk; spots: Spot[]; levels: FitLevel[] } | null
  patch: { ink: PlantInk; ring: Spot[]; spots: Spot[] } | null
  ids: number[]
  /** The 3D has shown the map with it. */
  seen: boolean
  /** Since when it has been leaving. */
  fading: number | null
}

type Drawing = {
  pointerId: number
  pointerType: string
  at: number
  last: PointerEvent
  /** One of them, by the ink. */
  water: WaterStroke | null
  path: PathStroke | null
  shelter: ShelterStroke | null
  plant: PlantStroke | null
}

/** A place offered for the ink `key`: its grown crown, or the carpet it would make. */
export type Offered = Spot & { key: string; radius: number; ring: Spot[] | null }

/** A plant that shows its halo and its bud: just set, or chosen with the empty hand. */
export type Focus = { plant: ScenePlant; needs: PlantNeeds; spot: Spot }

export type HandHost = {
  land: StrokeLand
  /** The element that holds the 3D picture. */
  surface: HTMLElement
  paper: HTMLCanvasElement
  calm: boolean
  words: Words
  /** The name of an element, for those too close to what one draws. */
  nameOf: (feature: MapFeature) => string
  /** « 1,4 m ». */
  metres: (m: number) => string
  /** The year of the plan one is in: a tree is judged fifteen years on. */
  today: () => number
  /** A work goes to the map: the numbers of what it made there. */
  send: (work: Work, about: Pick<Made, 'note' | 'ink'>) => number[]
}

/** A stroke, saved, dries this long (ms). */
const DRY_MS = 420
const HINT_MS = 3200
/** What a step of the history changed is marked this long (ms). */
const TRAIL_MS = 1600
/** Narrower than this on the screen (px), a dug swale is hard to find. */
const THIN_PX = 8
/** An image of the 3D that keeps the page longer than this (ms) makes the plant see-through wait for the hand to rest, this long. */
const SLOW_IMAGE_MS = 60
const REST_MS = 130
/** A finger that came down and went this fast, this near (ms, px): a tap. */
const TAP_MS = 350
const TAP_PX = 10
/** While a finger draws, the note stays clear of the hand above it (px). */
const OVER_FINGER = 68
/** The note glides to its place in about this long (ms). */
const NOTE_LAG_MS = 45

export class StrokeHand {
  private readonly host: HandHost
  readonly land: StrokeLand
  private readonly paper: Paper
  private readonly drawings: Drawings
  private readonly rules = new HandRules()
  private readonly neighbours: Neighbours
  private drain: DrainField | null = null
  private drainAsked = false

  private ink: Ink | null = null
  private active = true
  private drawing: Drawing | null = null
  private hover: { px: Px; ground: GroundSpot | null } | null = null
  private wets: Wet[] = []
  private focus: Focus | null = null
  private wash: { catchment: Catchment; until: number | null } | null = null
  /** The pencil of a stroke that made nothing, fading. */
  private spent: { points: Spot[]; since: number } | null = null

  /** Fingers and buttons that move the view, palms, Pencils that only point. */
  private readonly movers = new Set<number>()
  /** The fingers on the glass, as each was last seen. */
  private readonly fingers = new Map<number, PointerEvent>()
  private readonly palms = new Set<number>()
  /** A finger alone that moves the land while an ink is in hand, the Pencil being the one that draws: a mere tap is told so. */
  private lone: { id: number; at: number; px: Px } | null = null
  private readonly pens = new Set<number>()
  private quiet = new Set<number>()
  private relaying = false
  private space = false
  private shift = false

  private frame = 0
  private restTimer = 0
  private hintTimer = 0
  private ghostTimer = 0
  /** What an image of the 3D keeps from the page (ms), of late. */
  private imageMs = 0
  private movedAt = -Infinity
  private count = 0
  private ghostKey = ''
  private ghostSpots: Spot[] = []
  private noteKey = '[null,[]]'
  private tip: HTMLElement | null = null
  /** The corners of the building under the hand (px): its note keeps clear of them. */
  private built: Px[] | null = null
  private readonly pins = new Map<HTMLElement, (sight: Sight) => void>()
  private readonly listeners = new Set<() => void>()
  private state: HandState = { ink: null, drawing: false, note: null, closes: [], made: null, budding: null }
  private readonly leave: () => void
  private hoverFit: { at: Spot; fit: PlantFit; shade: ReturnType<StrokeLand['shaded']>; key: string } | null = null
  private hoverWater: { at: Spot; guide: Spot[]; catchment: Catchment | null } | null = null
  private hoverShelter: { at: Spot; corners: Spot[] } | null = null

  constructor(host: HandHost) {
    this.host = host
    this.land = host.land
    this.paper = new Paper(host.paper)
    this.drawings = new Drawings(host.land)
    this.neighbours = new Neighbours(host.land, host.nameOf)
    const { surface } = host
    surface.addEventListener('pointerdown', this.onDown, true)
    surface.addEventListener('pointerdown', this.onBubble)
    surface.addEventListener('pointerleave', this.onLeave)
    surface.addEventListener('wheel', this.onWheel, { capture: true, passive: false })
    surface.addEventListener('touchstart', this.onTouch, { passive: false })
    window.addEventListener('pointermove', this.onMove, true)
    window.addEventListener('pointerup', this.onUp, true)
    window.addEventListener('pointercancel', this.onCancel, true)
    window.addEventListener('keydown', this.onKey, true)
    window.addEventListener('keyup', this.onKeyUp, true)
    window.addEventListener('blur', this.onBlur)
    window.addEventListener('pagehide', this.onHide)
    const quiet = onImage(this.onImage)
    this.leave = () => {
      quiet()
      surface.removeEventListener('pointerdown', this.onDown, true)
      surface.removeEventListener('pointerdown', this.onBubble)
      surface.removeEventListener('pointerleave', this.onLeave)
      surface.removeEventListener('wheel', this.onWheel, true)
      surface.removeEventListener('touchstart', this.onTouch)
      window.removeEventListener('pointermove', this.onMove, true)
      window.removeEventListener('pointerup', this.onUp, true)
      window.removeEventListener('pointercancel', this.onCancel, true)
      window.removeEventListener('keydown', this.onKey, true)
      window.removeEventListener('keyup', this.onKeyUp, true)
      window.removeEventListener('blur', this.onBlur)
      window.removeEventListener('pagehide', this.onHide)
    }
  }

  dispose() {
    this.lay()
    this.leave()
    this.lend(null)
    cancelAnimationFrame(this.frame)
    window.clearTimeout(this.restTimer)
    window.clearTimeout(this.hintTimer)
    window.clearTimeout(this.ghostTimer)
    this.drawing = null
    this.hover = null
    this.wets = []
    this.standGhosts()
    this.paper.put()
    for (const id of this.pens) this.pens.delete(id)
    this.land.hold(false)
    this.cursor(null)
  }

  // ---- What React sees ------------------------------------------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  get = () => this.state

  private emit(patch: Partial<HandState>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  /** Something in hand: what others change waits, or it would move the ground under it. */
  get busy(): boolean { return this.drawing != null || !!this.free?.busy }

  /** The empty hand (relief/repair), once fetched; null takes it back. */
  lend(make: ((host: FreeHost) => FreeHand) | null): FreeHand | null {
    this.free?.cancel()
    this.free = make?.({
      land: this.land, surface: this.host.surface, calm: this.host.calm, words: this.host.words,
      ask: () => this.ask(), seize: this.seize, giveBack: (event) => this.toTheView(event), pencil: () => this.rules.pencilAbout(performance.now()), drain: () => { this.readDrain(); return this.drain },
      sight: () => { const eye = this.land.eye(); return eye && new Sight(eye) },
      room: () => this.room(),
      tap: (event) => { this.relay(event); this.relay(event, 'pointerup') },
    }) ?? null
    this.ask()
    return this.free
  }
  private free: FreeHand | null = null
  /** The pointer the empty hand holds, as it was last seen, and those whose tap is its own. */
  private held: PointerEvent | null = null
  private readonly watched = new Set<number>()

  /** Take an ink, or none: « Main libre ». */
  take(ink: Ink | null) {
    this.lay()
    this.cancel()
    if (this.held || ink) this.release()
    this.ink = ink
    this.hover = null
    this.forgetHover()
    this.letGo()
    this.show(null)
    if (ink?.kind === 'water' || ink?.kind === 'path') this.readDrain()
    if (ink?.kind === 'plant') void this.land.read().then(() => { this.hoverFit = null; this.ask() })
    this.say(null)
    this.cursor()
    this.emit({ ink })
    this.ask()
  }

  /** Another tool holds the pointer, or the view is walked: this hand waits. */
  setActive(active: boolean) {
    if (this.active === active) return
    this.active = active
    if (!active) {
      this.cancel()
      this.release()
      this.hover = null
      this.say(null)
    }
    this.cursor()
    this.ask()
  }

  /** The plant whose halo shows, with its bud; null takes them away. */
  show(focus: Focus | null) {
    this.focus = focus
    this.emit({ budding: focus })
    this.ask()
  }

  /** The tag of the last thing drawn goes, and the water it gathers with it. */
  letGo() {
    if (this.wash && this.wash.until == null) this.wash.until = performance.now() + DRY_MS
    if (this.state.made) this.emit({ made: null })
    this.ask()
  }

  /** The note beside the tip. */
  tipRef = (el: HTMLElement | null) => { this.tip = el; this.ask() }

  /** Keeps an element of the page on a spot of the land, at every image. */
  pin(el: HTMLElement, place: (sight: Sight) => void): () => void {
    this.pins.set(el, place)
    this.ask()
    return () => { this.pins.delete(el) }
  }

  /** Lines in pencil on the land, until others take their place: someone's own version of what another changed. */
  sketch(lines: readonly Spot[][]) {
    if (!lines.length && !this.sketched.length) return
    this.sketched = lines
    this.ask()
  }
  private sketched: readonly Spot[][] = []

  /** Where a plant would do well, in pencil on the land (relief/guild): one plants there, or anywhere else. */
  offer(place: Offered | null) {
    if (!place && !this.place) return
    this.place = place
    this.ask()
  }
  private place: Offered | null = null

  /** A touch in the carpet the place offers fills it: null, one plants where one touched. */
  private carpetAt(ink: PlantInk, p: Spot): Extract<PlantShape, { kind: 'patch' }> | null {
    const { place } = this
    if (!place?.ring || place.key !== ink.key || !insideRing(place.ring, p.x, p.y)) return null
    if (this.carpet?.of !== place) this.carpet = { of: place, shape: patchShape(this.land, ink, place.ring) }
    return this.carpet.shape.kind === 'patch' ? this.carpet.shape : null
  }
  private carpet: { of: Offered; shape: PlantShape } | null = null

  /** What « Annuler » just changed, in pencil, fading: the eye finds it. */
  trail(lines: readonly Spot[][]) {
    this.trailed = lines.length ? { lines: lines.slice(0, 80), since: performance.now() } : null
    this.ask()
  }
  private trailed: { lines: readonly Spot[][]; since: number } | null = null

  /** The page has drawn the map again: what was made until now is in the 3D. */
  landed() {
    this.shown = this.count
    this.drawings.forget()
    this.free?.landed()
    this.ask()
  }
  private shown = 0

  /** For what is pinned on the land: how high its ground is, and the year shown. */
  altitude(p: Spot): number { return this.land.altitude(p) }
  year(): number { return this.land.year() }

  /** The plants now standing in the 3D: those drawn are no longer needed see-through. */
  grown(has: (id: number) => boolean) {
    let changed = false
    for (const wet of this.wets) {
      if (wet.laid || wet.fading != null || !wet.ids.length || !wet.ids.every(has)) continue
      wet.fading = performance.now()
      changed = true
    }
    if (changed) this.ask()
  }

  /** « Annuler » reaches first what is still in the hand: the stroke being drawn, the thing being carried. True when it did. */
  takeBack(): boolean {
    this.lay()
    if (this.drawing) { this.cancel(); return true }
    if (this.held) { this.release(); return true }
    if (!this.free?.takeBack?.()) return false
    this.ask()
    return true
  }

  // ---- The pointers ------------------------------------------------------------------

  private here(event: { clientX: number; clientY: number }): Px {
    const rect = this.host.surface.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  private onDown = (event: PointerEvent) => {
    if (this.relaying) return
    const now = performance.now()
    if (event.pointerType === 'pen') {
      this.rules.pen(now, true)
      this.palmDown()
    }
    if (event.pointerType === 'touch') this.fingers.set(event.pointerId, event)
    const holding = this.active && this.ink != null
    const role = this.rules.roleOf(event, now, { holding, space: this.space })
    if (!holding && this.active && this.free && this.offered(event, role, now)) return
    if (role === 'point') {
      // The Pencil chooses; it never turns the land.
      this.pens.add(event.pointerId)
      this.land.hold(true)
      return
    }
    if (!this.active) return
    if (role === 'ignore') {
      this.palms.add(event.pointerId)
      return swallow(event)
    }
    const drawing = this.drawing
    if (role === 'move' || (event.pointerType === 'touch' && this.movers.size > 0)) {
      this.movers.add(event.pointerId)
      this.hover = null
      if (!holding) return
      this.quiet.add(event.pointerId)
      this.lone = event.pointerType === 'touch' && this.rules.penSeen && this.movers.size === 1 ? { id: event.pointerId, at: now, px: this.here(event) } : null
      this.say(null)
      this.cursor('grabbing')
      this.ask()
      return
    }
    if (drawing) {
      const began = { ms: now - drawing.at, px: travelOf(this.strokeOf(drawing).points) }
      if (event.pointerType === 'touch' && drawing.pointerType === 'touch' && HandRules.pinches(began)) {
        // Two fingers: the land moves. The first one is given back to the view, then the second goes there by itself.
        this.cancel()
        this.movers.add(drawing.pointerId).add(event.pointerId)
        this.quiet.add(drawing.pointerId).add(event.pointerId)
        this.relay(drawing.last)
        return
      }
      this.palms.add(event.pointerId)
      return swallow(event)
    }
    swallow(event)
    this.begin(event, now)
  }

  /** The empty hand is asked first: true when the pointer needs no one else here. */
  private offered(event: PointerEvent, role: Role, now: number): boolean {
    const finger = event.pointerType === 'touch' && role !== 'ignore'
    const first = this.held ?? [...this.watched].flatMap((id) => this.fingers.get(id) ?? [])[0]
    if (finger && first?.pointerType === 'touch') {
      // Two fingers are the view's, always: what the first one had begun goes back, and it follows them both.
      this.toTheView(first)
      this.movers.add(event.pointerId)
      this.quiet.add(event.pointerId)
      return true
    }
    if (this.held) {
      this.palms.add(event.pointerId)
      swallow(event)
      return true
    }
    if (role === 'ignore' || (event.pointerType === 'touch' && this.movers.size > 0)) return false
    const grip = this.free!.down(event, role, this.here(event), now)
    if (grip === 'leave') return false
    if (grip === 'watch') {
      this.watched.add(event.pointerId)
      this.quiet.add(event.pointerId)
      return false
    }
    swallow(event)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    this.hold(event)
    return true
  }

  private hold(event: PointerEvent) {
    try { this.host.surface.setPointerCapture(event.pointerId) } catch { /* already gone */ }
    this.held = event
    this.ask()
  }

  /** A finger that rested on something takes it: the view forgets that pointer. */
  private seize = (event: PointerEvent) => {
    if (!this.watched.delete(event.pointerId)) return
    this.relay(event, 'pointercancel')
    this.hold(event)
  }

  /** A finger of the empty hand is the view's from here on, and what it had begun goes back. */
  private toTheView(finger: PointerEvent) {
    // One that is only watched, the view follows already.
    const taken = this.held?.pointerId === finger.pointerId
    this.release()
    this.watched.delete(finger.pointerId)
    this.movers.add(finger.pointerId)
    this.quiet.add(finger.pointerId)
    if (taken) this.relay(finger)
  }

  /** The Pencil comes down: what already lies on the glass is the hand that holds it. It takes nothing, and moves nothing. */
  private palmDown() {
    if (this.drawing?.pointerType === 'touch') this.cancel()
    if (this.watched.size || this.held?.pointerType === 'touch') this.release()
    for (const finger of [...this.fingers.values()]) this.isPalm(finger)
  }

  private isPalm(finger: PointerEvent) {
    const id = finger.pointerId
    const followed = this.movers.delete(id)
    const viewed = this.watched.delete(id) || followed
    this.palms.add(id)
    if (viewed) this.relay(finger, 'pointercancel')
  }

  /** What the empty hand was doing goes back as it was. */
  private release() {
    this.held = null
    this.free?.cancel()
    this.ask()
  }

  /** The click that ends a drag of the view opens no sheet while an ink is held, nor one the empty hand answers. */
  private onBubble = (event: PointerEvent) => { if (this.quiet.has(event.pointerId)) event.stopPropagation() }

  /** The magnifier of iPadOS, and its text selection, have nothing to do under a drawing finger. */
  private onTouch = (event: TouchEvent) => { if (this.active && this.ink && event.cancelable) event.preventDefault() }

  private onWheel = (event: WheelEvent) => { if (this.drawing) { event.preventDefault(); event.stopImmediatePropagation() } }

  private onLeave = () => {
    if (!this.hover) return
    this.hover = null
    if (!this.drawing) this.say(null)
    this.ask()
  }

  private onMove = (event: PointerEvent) => {
    const now = performance.now()
    if (event.pointerType === 'pen') this.rules.pen(now, event.buttons > 0)
    if (this.fingers.has(event.pointerId)) this.fingers.set(event.pointerId, event)
    const { drawing } = this
    if (drawing && event.pointerId === drawing.pointerId) {
      event.stopPropagation()
      this.shift = event.shiftKey
      const all = event.getCoalescedEvents?.() ?? []
      for (const one of all.length ? all : [event]) this.trace(drawing, one, now)
      drawing.last = event
      this.movedAt = now
      this.ask()
      return
    }
    if (this.held?.pointerId === event.pointerId) {
      event.stopPropagation()
      this.held = event
      this.free?.move(event, this.here(event), now)
      this.ask()
      return
    }
    if (this.palms.has(event.pointerId)) return void event.stopPropagation()
    if (this.watched.has(event.pointerId)) {
      if (event.pointerType === 'touch' && HandRules.wide(event)) {
        // It came down on its edge, now it lies flat: the side of a hand.
        event.stopPropagation()
        this.free?.cancel()
        this.isPalm(event)
        return
      }
      this.free?.move(event, this.here(event), now)
    }
    else if (this.active && !this.ink && this.free?.showing && !event.buttons && event.pointerType === 'mouse' && this.host.surface.contains(event.target as Node)) {
      const cursor = this.free.cursor(this.here(event))
      if (this.host.surface.style.cursor !== cursor) this.host.surface.style.cursor = cursor
    }
    if (!this.active || !this.ink || drawing || event.buttons || event.pointerType === 'touch' || this.space) return
    if (!this.host.surface.contains(event.target as Node)) return this.onLeave()
    this.hover = { px: this.here(event), ground: this.land.groundPoint(event) }
    this.movedAt = now
    this.ask()
  }

  private onUp = (event: PointerEvent) => {
    if (this.relaying) return
    const now = performance.now()
    if (event.pointerType === 'pen') this.rules.pen(now, false)
    const { drawing } = this
    if (drawing && event.pointerId === drawing.pointerId) {
      event.stopPropagation()
      this.shift = event.shiftKey
      this.trace(drawing, event, now)
      drawing.last = event
      this.finish(now)
    } else if (this.held?.pointerId === event.pointerId) {
      event.stopPropagation()
      this.held = null
      this.free?.up(event, this.here(event), now)
      this.ask()
    } else if (this.watched.has(event.pointerId)) {
      this.free?.up(event, this.here(event), now)
      this.ask()
    } else if (this.palms.has(event.pointerId)) {
      event.stopPropagation()
    } else if (this.lone) {
      this.tapped(event, now)
    }
    this.gone(event.pointerId)
  }

  private onCancel = (event: PointerEvent) => {
    if (this.relaying) return
    const { drawing } = this
    if (drawing && event.pointerId === drawing.pointerId) {
      // The system took the pointer away: a stroke already drawn is kept, « Annuler » is one tap away.
      if (travelOf(this.strokeOf(drawing).points) > 60) this.finish(performance.now())
      else this.cancel()
    }
    // Nor does one it was about to take anything with stay in wait.
    if (this.held?.pointerId === event.pointerId || this.watched.has(event.pointerId)) this.release()
    if (event.pointerType === 'pen') this.rules.pen(performance.now(), false)
    this.gone(event.pointerId)
  }

  /** The Pencil draws, a finger moves the land: said when a finger only taps, and gets nothing for it. */
  private tapped(event: PointerEvent, now: number) {
    const { lone } = this
    this.lone = null
    const px = this.here(event)
    if (!lone || lone.id !== event.pointerId || !this.ink || now - lone.at > TAP_MS || Math.hypot(px.x - lone.px.x, px.y - lone.px.y) > TAP_PX) return
    this.lastTip = px
    this.hint('finger')
  }

  private gone(id: number) {
    this.fingers.delete(id)
    this.watched.delete(id)
    this.palms.delete(id)
    this.movers.delete(id)
    if (this.quiet.has(id)) window.setTimeout(() => this.quiet.delete(id), 0)
    if (this.pens.delete(id) && !this.pens.size) this.land.hold(false)
    if (!this.movers.size) this.cursor()
  }

  private relay(first: PointerEvent, type: 'pointerdown' | 'pointerup' | 'pointercancel' = 'pointerdown') {
    const canvas = this.host.surface.querySelector('canvas')
    this.relaying = true
    canvas?.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: first.pointerId, pointerType: first.pointerType, isPrimary: first.isPrimary,
      clientX: first.clientX, clientY: first.clientY, screenX: first.screenX, screenY: first.screenY, button: 0, buttons: type === 'pointerdown' ? 1 : 0,
    }))
    this.relaying = false
  }

  // ---- The keys -----------------------------------------------------------------------

  private onKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null
    if (target?.closest?.('input, textarea, select, [contenteditable], dialog, [role="dialog"]')) return
    if (event.key === 'Shift' && this.drawing) { this.shift = true; this.ask() }
    if (this.active && !this.ink && this.free) {
      if (event.key === 'Escape' && this.held) this.release()
      else if (target?.closest?.('button, a, [role="slider"]') && event.key !== 'Escape' || !this.free.key(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      this.ask()
      return
    }
    if (!this.active || !this.ink) return
    if (event.code === 'Space' && !target?.closest?.('button, a, [role="slider"]')) {
      event.preventDefault()
      if (this.space || this.drawing) return
      this.space = true
      this.hover = null
      this.say(null)
      this.cursor()
      this.ask()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (this.drawing) this.cancel()
      else this.take(null)
    }
  }

  private onKeyUp = (event: KeyboardEvent) => {
    if (event.key === 'Shift') { this.shift = false; if (this.drawing) this.ask() }
    if (event.code === 'Space' && this.space) { this.space = false; this.cursor() }
  }

  private onHide = () => this.lay()

  private onBlur = () => {
    this.space = this.shift = false
    this.cursor()
  }

  private cursor(now?: 'grabbing' | null) {
    const { surface } = this.host
    surface.style.cursor = now === 'grabbing' ? 'grabbing' : now === null || !this.active || !this.ink ? '' : this.space ? 'grab' : 'crosshair'
    const held = now !== null && this.active && this.ink != null
    surface.style.setProperty('user-select', held ? 'none' : '')
    surface.style.setProperty('-webkit-user-select', held ? 'none' : '')
    surface.style.setProperty('-webkit-touch-callout', held ? 'none' : '')
  }

  // ---- A stroke ------------------------------------------------------------------------

  private strokeOf({ water, path, shelter, plant }: Drawing) { return (water ?? path ?? shelter ?? plant)!.stroke }

  private begin(event: PointerEvent, now: number) {
    const ground = this.land.groundPoint(event)
    const { ink } = this
    if (!ground || !ink) return
    this.lay()
    // The land takes the focus back from the button of the ink: Space moves the view again.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    try { this.host.surface.setPointerCapture(event.pointerId) } catch { /* already gone */ }
    this.letGo()
    this.show(null)
    this.spent = null
    this.hover = null
    this.shift = event.shiftKey
    const kind = pointerKind(event.pointerType)
    const px = this.here(event)
    this.drawing = {
      pointerId: event.pointerId, pointerType: event.pointerType, at: now, last: event,
      water: ink.kind === 'water' ? new WaterStroke(this.land, () => this.drain, kind, px, ground, now) : null,
      path: ink.kind === 'path' ? new PathStroke(this.land, ink, () => this.drain, kind, px, ground, now, this.finest(ground)) : null,
      shelter: ink.kind === 'shelter' ? new ShelterStroke(this.land, kind, px, ground, now) : null,
      plant: ink.kind === 'plant' ? new PlantStroke(this.land, ink, kind, px, ground, now) : null,
    }
    this.say(null)
    this.emit({ drawing: true })
    this.ask()
  }

  /** The least one can tell apart where the hand is (m): two pixels and a half. */
  private finest(at: GroundSpot): number {
    const eye = this.land.eye()
    return eye ? 2.5 / Math.max(1e-6, new Sight(eye).metre({ x: at.x, y: at.y, z: at.altitude })) : 0.15
  }

  private trace({ water, path, shelter, plant }: Drawing, event: PointerEvent, now: number) {
    const stroke = water ?? path ?? shelter ?? plant
    stroke?.add(this.here(event), this.land.groundPoint(event), now)
  }

  /** The stroke in hand is given up: nothing of it stays. */
  private cancel() {
    if (!this.drawing) return
    this.drawing = null
    window.clearTimeout(this.restTimer)
    this.say(null)
    this.emit({ drawing: false })
    this.ask()
  }

  private finish(now: number) {
    const { drawing } = this
    if (!drawing) return
    window.clearTimeout(this.restTimer)
    this.drawing = null
    if (drawing.water) this.keepWater(drawing.water, now)
    else if (drawing.path) this.keepPath(drawing.path, now)
    else if (drawing.shelter) this.keepShelter(drawing.shelter, now)
    else if (drawing.plant) this.keepPlants(drawing.plant, now)
    this.emit({ drawing: false })
    this.ask()
  }

  private keepWater(stroke: WaterStroke, now: number) {
    const why = stroke.refusal()
    const shape = why ? null : stroke.shape(true)
    if (!shape) return this.spend(stroke.pencil(now, false), why ?? 'short', now)
    const gathers = stroke.gathers()
    this.wash = gathers ? { catchment: gathers, until: null } : null
    this.keep({ laid: shape, plants: null, patch: null, at: this.sides(shape.points) }, {
      kind: shape.kind, geometry: shape.geometry, level: shape.level,
    }, waterNote(shape, gathers), waterThing(shape), shape.points)
  }

  private keepPath(stroke: PathStroke, now: number) {
    const why = stroke.refusal()
    const shape = stroke.shape()
    if (why || !shape) return this.spend(shape?.points ?? [], why ?? 'short', now)
    this.keep({ laid: shape, plants: null, patch: null, at: this.sides(shape.points) }, { kind: shape.kind, geometry: shape.geometry }, pathNote(shape, stroke.crossing()), pathThing(shape), shape.points)
  }

  private keepShelter(stroke: ShelterStroke, now: number) {
    const why = stroke.refusal()
    const shape = stroke.shape()
    if (why || !shape) return this.spend(stroke.pencil, why ?? 'loop_shelter', now)
    this.keep({ laid: shape, plants: null, patch: null, at: this.sides(shape.points) }, { kind: 'shelter', geometry: shape.geometry }, shelterNote(shape), [drawnThing('building', 'shelter', shape.points, true)], shape.points)
  }

  /** A stroke that makes nothing fades, and says why. */
  private spend(points: Spot[], why: Hint, now: number) {
    this.spent = { points, since: now }
    this.hint(why)
  }

  private keepPlants(stroke: PlantStroke, now: number) {
    stroke.settle(now, this.shift)
    const { ink } = stroke
    const drawn = stroke.shape()
    const shape = (drawn.kind === 'plants' && drawn.spots.length === 1 && this.carpetAt(ink, drawn.spots[0])) || drawn
    if (shape.kind === 'patch') {
      const at = this.sides(this.drawings.up(shape.ring))
      this.keep({ laid: null, plants: null, patch: { ink, ring: shape.ring, spots: shape.spots }, at }, { kind: 'patch', ink, geometry: shape.geometry }, this.plantNote(ink, shape), plantThings(ink.plant, shape.spots, this.judged()), this.drawings.up(shape.ring))
      return
    }
    const levels = this.fits(ink, shape).map(levelOf)
    const at = this.sides(this.drawings.up(shape.spots))
    const note = this.plantNote(ink, shape)
    this.keep({ laid: null, patch: null, plants: { ink, spots: shape.spots, levels }, at }, { kind: 'plants', ink, positions: shape.positions }, note, plantThings(ink.plant, shape.spots, this.judged()), this.drawings.up(shape.spots))
    if (shape.spots.length === 1) this.show({ plant: { ...ink.plant, ...shape.spots[0] }, needs: ink.needs, spot: shape.spots[0] })
  }

  /** The ends of a drawing, left and right as it shows now: what hangs from them leaves it clear. */
  sides(points: readonly Spot3[]): Sides {
    const eye = this.land.eye()
    const sight = eye && new Sight(eye)
    const across = points.map((p) => sight?.at(p)?.x ?? 0)
    return { left: points[across.indexOf(Math.min(...across))], right: points[across.indexOf(Math.max(...across))] }
  }

  private keep(drawn: Pick<Wet, 'laid' | 'plants' | 'patch' | 'at'>, work: Work, note: Made['note'], things: Thing[], along: readonly Spot3[]) {
    const id = ++this.count
    const ink = this.ink ?? WATER_INK
    const closes = this.neighbours.closes(things, this.judged(), this.host.today())
    // What hangs from it leaves the wall it climbs clear too.
    const walls = closes.flatMap(({ rule, other }) => (rule === 'climbs' ? this.drawings.up(other.line) : []))
    const at = walls.length ? this.sides([...along, ...walls]) : drawn.at
    const wet: Wet = { ...drawn, at, id, ids: [], seen: false, fading: null }
    const made: Made = { id, at, along: sample(along, 60), closes, note: among(note, closes), ink, ids: [] }
    this.wets.push(wet)
    // Its tag first, then the map; where images are slow, the plant see-through after both.
    this.movedAt = performance.now()
    this.say(null)
    this.emit({ made })
    // What is known is said at once; the 3D stands hundreds of plants right after, and would keep it waiting.
    this.laying = () => {
      wet.ids = this.host.send(work, { note, ink })
      if (this.state.made?.id === id) this.emit({ made: { ...made, ids: wet.ids } })
    }
    afterPaint(() => this.lay())
  }

  /** What was just drawn goes to the map now: before the next gesture, « Annuler », or leaving. */
  lay() {
    const { laying } = this
    this.laying = null
    laying?.()
  }
  private laying: (() => void) | null = null

  // ---- What it says ------------------------------------------------------------------------

  /** What the page calls an element. */
  named(feature: MapFeature): string { return this.host.nameOf(feature) }

  /** The year a neighbour is judged at: fifteen years on, or the one shown when it is later. */
  private judged(): number { return Math.max(this.land.year(), this.host.today() + 15) }

  private say(said: Note | null, things: Thing[] = []) {
    this.closes = said && things.length ? this.neighbours.closes(things, this.judged(), this.host.today()) : []
    const note = said && among(said, this.closes)
    const near = this.closes.map(({ rule, other, metres, year }) => [rule, other.id, Math.round(metres * 10), year])
    const key = JSON.stringify([note, near])
    if (key === this.noteKey) return
    this.noteKey = key
    window.clearTimeout(this.hintTimer)
    this.emit({ note, closes: this.closes })
  }

  private closes: Close[] = []

  private hint(hint: Hint) {
    this.say({ kind: 'hint', hint })
    this.hintTimer = window.setTimeout(() => { if (this.state.note?.kind === 'hint') this.say(null) }, HINT_MS)
  }

  /** How each plant of a row suits its place; of a patch, a few here and there. Read once per shape and year. */
  private fits(ink: PlantInk, shape: PlantShape): (PlantFit | null)[] {
    const kept = this.read.get(shape)
    const when = this.when()
    if (kept?.when === when) return kept.fits
    const fits = (shape.kind === 'patch' ? sample(shape.spots, 12) : shape.spots).map((spot) => this.land.fit(spot, ink.needs))
    if (fits.every(Boolean)) this.read.set(shape, { when, fits })
    return fits
  }
  private readonly read = new WeakMap<PlantShape, { when: string; fits: (PlantFit | null)[] }>()

  /** What a verdict was read with: the year shown, and the plants of that moment. Another one, and it is read again. */
  private when(): string {
    const plants = this.land.plants()
    if (this.stood.plants !== plants) this.stood = { plants, count: this.stood.count + 1 }
    return `${this.land.year().toFixed(1)} ${this.stood.count}`
  }
  private stood: { plants: readonly ScenePlant[]; count: number } = { plants: [], count: 0 }

  private plantNote(ink: PlantInk, shape: PlantShape): Extract<Note, { kind: 'plant' | 'row' | 'patch' }> {
    if (shape.kind === 'patch') return { kind: 'patch', count: shape.count, areaM2: roundly(shape.areaM2), ...worst(this.fits(ink, shape)) }
    if (shape.spots.length > 1) {
      const lengthM = Math.round((shape.spots.length - 1) * ink.spacing * 10) / 10
      return { kind: 'row', count: shape.spots.length, lengthM, full: shape.full, ...worst(this.fits(ink, shape)) }
    }
    const read = this.fitAt(ink, shape.spots[0])
    return { kind: 'plant', level: read?.fit.level ?? 'unknown', about: read ? aboutOf(read.fit) ?? read.fit.notes[0]?.key ?? null : null, also: alsoOf(read?.fit ?? null), shade: read?.shade ?? null }
  }

  /** Read again when the hand moved, and when the year or what grows there changed: a verdict never outlives the picture it was given on. */
  private fitAt(ink: PlantInk, at: Spot): { fit: PlantFit; shade: ReturnType<StrokeLand['shaded']> } | null {
    const kept = this.hoverFit
    const key = `${ink.key} ${this.when()}`
    if (kept?.key === key && Math.hypot(kept.at.x - at.x, kept.at.y - at.y) < 0.12) return kept
    const fit = this.land.fit(at, ink.needs)
    this.hoverFit = fit && { at: { x: at.x, y: at.y }, fit, shade: this.land.shaded(at, ink.needs), key }
    return this.hoverFit
  }

  /** The picture, between the panels of the page and above its cards (px). */
  room(): Frame {
    const { clientWidth, clientHeight } = this.host.surface
    const styles = getComputedStyle(this.host.paper)
    const bottom = lengthOf(styles.getPropertyValue('--card-bottom'))
    return { left: lengthOf(styles.getPropertyValue('--scene-left')), top: 12, right: clientWidth - lengthOf(styles.getPropertyValue('--scene-right')), bottom: clientHeight - bottom }
  }

  /** What hangs from the land changed size: it is placed again. */
  redraw() { this.ask() }

  get calm(): boolean { return this.host.calm }

  /** The picture of the land, on the page. */
  get box(): DOMRect { return this.host.surface.getBoundingClientRect() }

  /** The picture, above the godet too where it stands over the years (an upright tablet). */
  clearRoom(): Frame {
    const room = this.room()
    const godet = document.getElementById(GODET_ID)?.getBoundingClientRect()
    const top = this.host.surface.getBoundingClientRect().top
    return godet?.height ? { ...room, bottom: Math.min(room.bottom, godet.top - top - 10) } : room
  }

  /** The handles of what is in hand: a card that asks something leaves them free. */
  handles(): Px[] { return this.free?.handles() ?? [] }

  // ---- Reading the relief ------------------------------------------------------------------

  /** Where each drop goes, read by small pieces between two images. */
  private readDrain() {
    if (this.drainAsked) return
    this.drainAsked = true
    const { cols, rows, cellSizeM } = this.land.meta
    const work = DrainField.build(this.land.heights, cols, rows, cellSizeM)
    const piece = () => {
      const until = performance.now() + 7
      while (performance.now() < until) {
        const step = work.next()
        if (!step.done) continue
        this.drain = step.value
        this.hoverWater = null
        this.ask()
        return
      }
      window.setTimeout(piece, 4)
    }
    piece()
  }

  private forgetHover() { this.hoverFit = null; this.hoverWater = null; this.hoverShelter = null }

  private waterUnder(at: GroundSpot) {
    const kept = this.hoverWater
    if (kept && Math.hypot(kept.at.x - at.x, kept.at.y - at.y) < 0.02) return kept
    const cell = this.land.meta.cellSizeM
    const swale = SwaleStroke.from(this.land.contours(), { c: at.x / cell, r: at.y / cell }, cell)
    const guide = swale?.guide(45).map((p) => ({ x: p.c * cell, y: p.r * cell })) ?? []
    const catchment = this.drain?.passing(at) ?? null
    return (this.hoverWater = { at, guide, catchment })
  }

  // ---- Drawing it ---------------------------------------------------------------------------

  private ask() { if (!this.frame) this.frame = requestAnimationFrame(this.turn) }

  private turn = () => {
    this.frame = 0
    const now = performance.now()
    const more = this.step(now)
    this.paint(now)
    if (more) this.ask()
  }

  private onImage = () => {
    // What was drawn now shows in the 3D: the wet ink may dry.
    for (const wet of this.wets) if (wet.laid && !wet.seen && wet.id <= this.shown) { wet.seen = true; this.ask() }
    if (this.showing || this.pins.size) this.paint(performance.now())
    // How long this image keeps the page: what was asked meanwhile waits behind it.
    const from = performance.now()
    window.setTimeout(() => {
      const took = Math.min(1000, performance.now() - from)
      this.imageMs += (took - this.imageMs) * (took > this.imageMs ? 0.6 : 0.08)
    }, 0)
  }

  private get showing(): boolean {
    return this.drawing != null || this.wets.length > 0 || this.focus != null || this.wash != null || this.spent != null || (this.hover != null && this.ink != null) || !!this.free?.showing || this.sketched.length > 0 || this.place != null || this.trailed != null || !!this.state.made?.closes.length
  }

  /** One image: what still slides, dries or fades. True while there is more to come. */
  private step(now: number): boolean {
    let more = this.free?.step(now) ?? false
    const { drawing } = this
    if (drawing?.water) {
      more = drawing.water.step(now, this.host.calm)
    } else if (drawing?.plant) {
      const plant = drawing.plant
      plant.settle(now, this.shift)
      window.clearTimeout(this.restTimer)
      if (plant.stroke.reading === 'line' && !plant.straight) this.restTimer = window.setTimeout(() => this.ask(), Math.max(20, PAUSE_MS + 10 - plant.stroke.rested(now)))
    }
    for (const wet of this.wets) {
      if (wet.laid && wet.seen && wet.fading == null && !this.thin(wet)) wet.fading = now
      if (wet.fading != null) more = true
    }
    this.wets = this.wets.filter((wet) => wet.fading == null || now - wet.fading <= (wet.laid ? DRY_MS : 60))
    if (this.wash?.until != null) {
      more = true
      if (now > this.wash.until) this.wash = null
    }
    if (this.trailed) {
      more = true
      if (now - this.trailed.since > TRAIL_MS) this.trailed = null
    }
    if (this.spent) {
      more = true
      if (now - this.spent.since > DRY_MS) this.spent = null
    }
    return more
  }

  /** A swale or a path seen from afar is a hair in the 3D: its ink stays as long as its tag, so that the eye finds it. */
  private thin(wet: Wet): boolean {
    const eye = this.land.eye()
    const width = widthOf(wet.laid)
    return width != null && this.state.made?.id === wet.id && !!eye && new Sight(eye).metre(wet.at.right) * width < THIN_PX
  }

  private paint(now: number) {
    const eye = this.land.eye()
    if (!eye) return
    const sight = new Sight(eye)
    if (this.showing) {
      this.paper.begin(sight)
      this.dry(now)
      this.water(now)
      this.path()
      this.shelter(sight)
      this.plants(now)
      const closes = this.state.note ? this.closes : this.state.made?.closes
      if (closes?.length) paintCloses(this.paper, sight, closes, (p) => this.drawings.up([p])[0], this.host.metres)
      if (this.free?.showing) this.free.paint(this.paper, this.drawings, sight, now)
    } else {
      this.paper.put()
    }
    this.ghosts()
    this.placeTip(now)
    for (const place of this.pins.values()) place(sight)
  }

  /** What was drawn and is not on the map yet, or just now; a stroke that made nothing. */
  private dry(now: number) {
    const { paper, drawings } = this
    if (this.wash && !this.drawing?.water) drawings.wash(paper, this.wash.catchment, this.wash.until == null ? 1 : Math.max(0, (this.wash.until - now) / DRY_MS))
    for (const { laid, fading } of this.wets) {
      if (!laid) continue
      const alpha = fading == null ? 1 : Math.max(0, 1 - (now - fading) / DRY_MS)
      if (laid.kind === 'shelter') drawings.shelter(paper, laid, null, alpha)
      else if (isPath(laid)) drawings.path(paper, laid, alpha)
      else drawings.work(paper, laid, alpha)
    }
    for (const line of this.sketched) drawings.trace(paper, line)
    if (this.place && !this.drawing) drawings.offered(paper, this.place)
    if (this.trailed) for (const line of this.trailed.lines) drawings.trace(paper, line, Math.min(1, 2.4 * (1 - (now - this.trailed.since) / TRAIL_MS)))
    if (this.spent) drawings.pencil(paper, this.spent.points, Math.max(0, 1 - (now - this.spent.since) / DRY_MS))
  }

  private path() {
    const { paper, drawings, drawing, hover } = this
    if (drawing?.path) {
      const shape = drawing.path.shape()
      if (shape) drawings.path(paper, shape)
      this.say(shape ? pathNote(shape, null) : null, shape ? pathThing(shape) : [])
    } else if (!drawing && this.ink?.kind === 'path' && hover?.ground) {
      paper.dot(drawings.up([hover.ground])[0], 3.5, 'white')
      this.quietly()
    }
  }

  private shelter(sight: Sight) {
    const { paper, drawings, drawing, hover } = this
    const stroke = drawing?.shelter
    if (stroke) {
      const shape = stroke.shape()
      if (!shape || stroke.round) drawings.pencil(paper, stroke.pencil, shape ? 0.55 : 1)
      this.built = shape && drawings.shelter(paper, shape, this.host.words).flatMap((p) => sight.at(p) ?? [])
      this.say(shape ? shelterNote(shape) : null, shape ? [drawnThing('building', 'shelter', shape.points, true)] : [])
    } else if (!drawing && this.ink?.kind === 'shelter' && hover?.ground) {
      const at = hover.ground
      const kept = this.hoverShelter
      if (!kept || Math.hypot(kept.at.x - at.x, kept.at.y - at.y) > 0.1) this.hoverShelter = { at, corners: cornersOf(tapped(this.land, at)) }
      // What a tap would set, in pencil.
      drawings.outline(paper, this.hoverShelter!.corners)
      this.quietly()
    }
  }

  /** Nothing to say under a hand that only points; a hint keeps its time. */
  private quietly() { if (this.state.note?.kind !== 'hint') this.say(null) }

  private water(now: number) {
    const { paper, drawings, drawing, hover } = this
    const stroke = drawing?.water
    if (stroke) {
      const shape = stroke.shape()
      const gathers = stroke.gathers()
      const reading = stroke.stroke.reading
      if (gathers && !stroke.curling) drawings.wash(paper, gathers)
      if (!stroke.curling) drawings.guide(paper, stroke.guide())
      if (shape && reading !== 'tap' && !stroke.curling) drawings.work(paper, shape)
      drawings.pencil(paper, stroke.pencil(now, this.host.calm))
      const end = stroke.leash()
      const sight = this.land.eye()
      if (end && sight) {
        const at = new Sight(sight).at(drawings.up([end])[0])
        if (at) drawings.leash(paper, stroke.stroke.tip, at)
      }
      this.say(reading === 'tap' || stroke.curling || !shape ? (stroke.flat && !stroke.down && reading === 'line' ? { kind: 'hint', hint: 'flat' } : null) : waterNote(shape, gathers), shape && !stroke.curling && reading !== 'tap' ? waterThing(shape) : [])
    } else if (!drawing && this.ink?.kind === 'water' && hover?.ground) {
      const under = this.waterUnder(hover.ground)
      if (!this.wash && under.catchment) drawings.wash(paper, under.catchment, 0.7)
      drawings.guide(paper, under.guide)
      paper.dot(drawings.up([hover.ground])[0], 3.5, 'white')
      if (this.state.note?.kind !== 'hint') this.say(under.catchment ? { kind: 'gathers', gathersM2: roundly(under.catchment.areaM2), beyond: under.catchment.beyond } : null)
    }
  }

  private plants(now: number) {
    const { paper, drawings, drawing, hover, focus } = this
    const year = this.land.year()
    const stroke = drawing?.plant
    for (const wet of this.wets) {
      const alpha = wet.fading == null ? 1 : Math.max(0, 1 - (now - wet.fading) / 60)
      if (wet.patch) drawings.patch(paper, wet.patch.ink.plant, wet.patch.ring, wet.plants ? [] : wet.patch.spots, year, alpha)
      else if (wet.plants && wet.plants.spots.length > 1) drawings.halo(paper, wet.plants.ink.plant, wet.plants.spots, year, { level: (i) => wet.plants!.levels[i], alpha })
    }
    // Its halo gives way to the one under the hand; its bud stays.
    if (focus && !stroke && !(hover?.ground && this.ink?.kind === 'plant' && !this.nearBud(hover.px))) {
      drawings.halo(paper, focus.plant, [focus.spot], year, { level: () => levelOf(this.land.fit(focus.spot, focus.needs, true)), words: this.host.words })
    }
    if (stroke) {
      const { ink } = stroke
      const shape = stroke.shape()
      if (shape.kind === 'patch') {
        drawings.patch(paper, ink.plant, shape.ring, shape.spots, year)
      } else {
        const levels = this.fits(ink, shape).map(levelOf)
        if (shape.spots.length > 1) drawings.row(paper, stroke.trace())
        drawings.halo(paper, ink.plant, shape.spots, year, { level: (i) => levels[i], words: this.host.words })
      }
      this.say(this.plantNote(ink, shape), plantThings(ink.plant, shape.spots, this.judged()))
    } else if (!drawing && this.ink?.kind === 'plant' && hover?.ground && !this.nearBud(hover.px)) {
      const { ink } = this
      const carpet = this.carpetAt(ink, hover.ground)
      if (carpet) {
        drawings.patch(paper, ink.plant, carpet.ring, carpet.spots, year)
        this.say(this.plantNote(ink, carpet), plantThings(ink.plant, carpet.spots, this.judged()))
        return
      }
      const fit = this.fitAt(ink, hover.ground)
      drawings.halo(paper, ink.plant, [hover.ground], year, { level: () => fit?.fit.level ?? 'unknown', words: this.host.words })
      if (fit) this.say(this.plantNote(ink, { kind: 'plants', spots: [hover.ground], positions: [], full: false }), plantThings(ink.plant, [hover.ground], this.judged()))
    } else if (!drawing && this.ink?.kind === 'plant') {
      this.quietly()
    }
  }

  /** Beside the bud of the plant just set, the hand goes for the bud. */
  private nearBud(px: Px): boolean {
    const eye = this.focus && this.land.eye()
    if (!this.focus || !eye) return false
    const sight = new Sight(eye)
    const foot = this.drawings.up([this.focus.spot])[0]
    const size = standsAt(this.focus.plant, Math.max(0, this.land.year() - this.focus.plant.start))
    const at = sight.at(foot)
    const top = sight.above(foot, size?.height ?? 1)
    return !!at && !!top && Math.abs(px.x - at.x) < 44 && px.y > top.y - 90 && px.y < at.y + 26
  }

  /** The plants see-through: those just drawn until the map has them, the one or the row in hand. */
  private ghosts() {
    // Where each image is slow, the verdict and the halo go first: the plant itself comes under the hand once it rests.
    const wait = this.imageMs > SLOW_IMAGE_MS ? this.movedAt + REST_MS - performance.now() : 0
    window.clearTimeout(this.ghostTimer)
    if (wait > 0) this.ghostTimer = window.setTimeout(() => this.standGhosts(), wait)
    else this.standGhosts()
  }

  private standGhosts() {
    const plants: ScenePlant[] = []
    for (const wet of this.wets) {
      if (!wet.plants) continue
      const { ink, spots } = wet.plants
      spots.forEach((spot, i) => plants.push({ ...ink.plant, x: spot.x, y: spot.y, seed: (wet.ids[i] ?? i) * 7919 }))
    }
    const { ink } = this
    const shape = this.drawing?.plant?.shape()
    const spots = shape?.kind === 'plants' ? shape.spots
      : !this.drawing && ink?.kind === 'plant' && this.hover?.ground && !this.nearBud(this.hover.px) ? [this.hover.ground] : []
    if (ink?.kind === 'plant') spots.forEach((spot, i) => plants.push({ ...ink.plant, x: spot.x, y: spot.y, seed: ink.plant.seed + i * 7919 }))
    const key = plants.map((p) => `${p.seed}:${p.heightM}`).join(' ')
    if (key !== this.ghostKey) {
      this.ghostKey = key
      this.ghostSpots = plants.map(({ x, y }) => ({ x, y }))
      this.land.ghosts(plants)
      return
    }
    plants.forEach((p, i) => {
      const was = this.ghostSpots[i]
      if (Math.abs(was.x - p.x) < 1e-3 && Math.abs(was.y - p.y) < 1e-3) return
      this.ghostSpots[i] = { x: p.x, y: p.y }
      this.land.moveGhost(i, p)
    })
  }

  /** The note rides beside the tip, on the side the hand leaves free; beside the loop while the hand draws round. */
  private placeTip(now: number) {
    const { tip, drawing, hover } = this
    if (!tip || !this.state.note) { this.tipAt = null; return }
    const at = drawing ? this.strokeOf(drawing).tip : hover?.px ?? this.lastTip
    if (!at) return
    this.lastTip = at
    const pointer = drawing?.pointerType ?? (this.rules.penSeen ? 'pen' : 'mouse')
    const { offsetWidth: w, offsetHeight: h } = tip
    const { clientWidth, clientHeight } = this.host.surface
    const styles = getComputedStyle(tip)
    // Never under the hand, never out of the picture, nor over the panels.
    const left = lengthOf(styles.getPropertyValue('--scene-left'))
    // While it draws, the page steps back: the whole width is free.
    const right = clientWidth - (drawing ? 12 : lengthOf(styles.getPropertyValue('--scene-right')))
    let { x, y } = beside(at, pointer, w, h)
    if (x < left) x = pointer === 'touch' ? left : at.x + 28
    if (x + w > right) {
      // No room beside the tip: lower, clear of the line the hand just drew.
      x = right - w
      if (pointer !== 'touch' && at.x + 12 > x) y = Math.max(y, at.y + 48)
    }
    if (y < 12) y = at.y + (pointer === 'touch' ? 46 : 24)
    // Above the years: a little higher under the tip, or over it.
    const floor = clientHeight - lengthOf(styles.getPropertyValue('--card-bottom'))
    if (y + h > floor) y = floor - h > at.y + 14 ? floor - h : at.y - h - 24
    const loop = drawing && (drawing.water?.curling || (this.strokeOf(drawing).reading === 'loop' && !drawing.path)) ? this.strokeOf(drawing).points : null
    const round = drawing?.shelter && this.built?.length ? boxOf(this.built, 26) : loop && boxOf(loop)
    if (round) {
      const middle = Math.max(12, Math.min(floor - h, (round.top + round.bottom - h) / 2))
      if (pointer !== 'mouse' && round.top - 24 - h > 12) {
        x = Math.max(left, Math.min(right - w, (round.left + round.right - w) / 2))
        y = round.top - 24 - h
      } else if (round.right + 24 + w < right) { x = round.right + 24; y = middle } else if (round.left - 24 - w > left) { x = round.left - 24 - w; y = middle }
    }
    // It glides to its new side instead of jumping there.
    const was = this.tipAt
    if (was && !this.host.calm) {
      const share = 1 - Math.exp(-Math.min(80, now - was.at) / NOTE_LAG_MS)
      const [dx, dy] = [x - was.x, y - was.y]
      if (Math.abs(dx) + Math.abs(dy) > 0.6) {
        x = was.x + dx * share
        y = was.y + dy * share
        this.ask()
      }
    }
    this.tipAt = { x, y, at: now }
    tip.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
  }
  private tipAt: { x: number; y: number; at: number } | null = null
  private lastTip: Px | null = null
}

/** Where the note stands for a tip: clear of the hand that holds it. */
function beside(at: Px, pointer: string, w: number, h: number): Px {
  if (pointer === 'touch') return { x: at.x - w / 2, y: at.y - OVER_FINGER - h }
  if (pointer === 'pen') return { x: at.x - w - 26, y: at.y - h - 24 }
  return { x: at.x + 26, y: at.y + 22 }
}

function boxOf(points: readonly Px[], around = 0) {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const p of points) {
    box.left = Math.min(box.left, p.x - around)
    box.top = Math.min(box.top, p.y - around)
    box.right = Math.max(box.right, p.x + around)
    box.bottom = Math.max(box.bottom, p.y + around)
  }
  return box
}

/** Once the page has drawn what it was just told; soon all the same when it is not shown. */
function afterPaint(then: () => void) {
  let done = false
  const once = () => { if (!done) { done = true; then() } }
  requestAnimationFrame(() => window.setTimeout(once, 0))
  window.setTimeout(once, 150)
}

function swallow(event: PointerEvent) {
  event.stopImmediatePropagation()
  if (event.cancelable) event.preventDefault()
}

const waterThing = (shape: WaterShape): Thing[] => [shape.kind === 'pond' ? drawnThing('pond', 'pond', shape.points, true) : drawnThing('works', shape.kind, shape.points, false, WORKS[shape.kind].width_m)]
const pathThing = (shape: PathShape): Thing[] => [drawnThing('path', shape.kind, shape.points, false, PATHS[shape.kind].width_m)]

const isPath = (laid: Wet['laid']): laid is PathShape => laid?.kind === 'path' || laid?.kind === 'track'

/** How wide a line lies on the land (m); null for what is no line. */
function widthOf(laid: Wet['laid']): number | null {
  if (isPath(laid)) return PATHS[laid.kind].width_m
  return laid?.kind === 'swale' || laid?.kind === 'ditch' ? WORKS[laid.kind].width_m : null
}

const sample = <T>(list: readonly T[], count: number): T[] => (list.length <= count ? [...list] : Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)]))
