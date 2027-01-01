// The empty hand: what it touches it takes, where it stands on the land. It
// carries it, turns it, pulls its outline, circles several of them, and the
// land answers while it moves. The Pencil does it at once; a finger first
// chooses, then carries what it chose: anywhere else it moves the land.

import type { Geometry } from 'geojson'
import { t } from '@/lib/i18n'
import { elementFor } from '@/map/drawing/catalog'
import type { Change } from '@/map/editor/steps'
import { eighthOf } from '@/relief/heading'
import { GROWTH_YEARS, sizeAt, standsAt } from '@/relief/growth'
import { isBackground } from '@/relief/elements/surfaces'
import type { FitLevel, PlantFit, PlantNeeds } from '@/relief/plantFit'
import { inside } from '@/relief/shapeTool'
import { dotted } from '@/relief/stroke/clear'
import { EARTH, LEAF_LIGHT, PAPER, PENCIL, WATER } from '@/relief/stroke/colours'
import type { Catchment, Spot } from '@/relief/stroke/drain'
import type { Drawings } from '@/relief/stroke/drawings'
import type { Made } from '@/relief/stroke/hand'
import type { FreeHand, FreeHost, Grip as Hold } from '@/relief/stroke/free'
import { ringAround } from '@/relief/stroke/halo'
import { pointerKind, type Role } from '@/relief/stroke/handRules'
import type { StrokeLand } from '@/relief/stroke/land'
import { near, thingsOf, type Close, type Sort, type Thing } from '@/relief/stroke/near'
import { paintCloses } from '@/relief/stroke/neighbours'
import { aboutOf, levelOf, pathNote, shelterNote, waterNote, worst } from '@/relief/stroke/notes'
import type { Paper } from '@/relief/stroke/paper'
import { between, thinned, type PointerKind, type Px } from '@/relief/stroke/recognise'
import { winterNoon } from '@/relief/stroke/shelterStroke'
import type { Sight, Spot3 } from '@/relief/stroke/sight'
import { heldLevel, SwaleStroke } from '@/relief/stroke/swale'
import { WORKS } from '@/relief/stroke/waterStroke'
import { fit as fitReasons } from '@/relief/stroke/words'
import { linesOf } from '@/relief/arrange'
import { isProposal } from '@/relief/proposals/proposals.ts'
import type { SunPosition } from '@/relief/sun'
import { litresOf, pulledLitres, steppedLitres, tankAcross, tankDepth } from '@/relief/tank'
import type { MapFeature } from '@/types'
import { dottedSeats } from './arc'
import { copied, deleted } from './edits'
import { heldMetres, heldSpread, heldTurn } from './holds'
import { Holding, type Act, type Item } from './hold'
import { STILL, type Pose } from './pose'
import { looseOn, loosened } from './loose'
import { gripNear, gripsOf, pulled, type Grip, type Outline } from './reshape'
import { firstOf, Rest } from './rest'
import { gridOf, lookOf, pointsOf, type Look } from './shapes'
import { closeLine, count, fitLines, metres, movedLines, madeLines, noteLines, surface, type Lines } from './words'

export type RepairPage = {
  nameOf: (feature: MapFeature) => string
  /** `says`: once the map has done it, or keeps it for later; nothing when it could not. */
  do: (label: string, changes: Change[], options: { readsEnds: boolean; says?: string }) => void
  idOf: (id: number) => number
  fresh: () => number
  today: number
  /** Something is in hand: the page's own cards close. */
  held: () => void
  said: (text: string) => void
  /** What an AI proposes leaves by a refusal, not by the bin (relief/proposals). */
  refuse: (proposal: MapFeature) => void
}

export type Warning = { tone: 'bad' | 'warn'; text: string }
export type HeldState = {
  /** What one holds; empty: nothing. */
  ids: readonly number[]
  /** The one element held, when it is alone. */
  alone: MapFeature | null
  /** Under way: the ring steps back. */
  moving: boolean
  lines: Lines | null
  warnings: Warning[]
  /** What else is there, under the same touch. */
  beneath: string | null
  /** The outline has handles; a swale only at its ends; a tank by what it holds. */
  pulls: 'line' | 'ends' | 'litres' | null
  /** Circling: how many are caught. */
  circling: { count: number; stays: boolean } | null
  /** The next stroke of a finger circles, instead of moving the land. */
  circles: boolean
}
const EMPTY: HeldState = { ids: [], alone: null, moving: false, lines: null, warnings: [], beneath: null, pulls: null, circling: null, circles: false }

/** Where the ring stands on the screen: its middle, its radius, what one takes on it. */
export type RingAt = { at: Px; radius: number; knobs: { turn: Px | null; spread: Px | null }; grips: { px: Px; grip: Grip }[] }

type Press = { event: PointerEvent; px: Px; pointer: PointerKind; under: number[]; mine: boolean; adds: boolean; circles: boolean; grip: Hold }
type Doing =
  /** `from`: the spot of the land that goes with the hand, `off`: how far from it the pointer took it (px). */
  | { is: 'carry'; from: Spot; off: Px }
  | { is: 'nudge'; pose: Pose }
  | { is: 'turn'; from: number; last: number; total: number; base: number }
  | { is: 'spread'; from: number }
  /** A tank filled more or less: `from` where the hand took its knob (px), null with the keys. */
  | { is: 'size'; from: number | null; litres: number }
  | { is: 'pull'; outline: Outline; grip: Grip; off: Px; swale: SwaleStroke | null }
  /** `armed`: by the button of the lasso, not by the Pencil or a key. */
  | { is: 'circle'; armed: boolean; trail: Px[]; spots: { id: number; px: Px[]; existing: boolean }[]; caught: number[]; stays: boolean }

const SLOP: Record<PointerKind, number> = { mouse: 4, pen: 5, touch: 9 }
/** How far from a handle (px) one still takes it. */
const REACH: Record<PointerKind, number> = { mouse: 13, pen: 18, touch: 26 }
/** The outline itself is a handle for a fine tip (px). */
const EDGE: Record<PointerKind, number> = { mouse: 7, pen: 11, touch: 0 }
const RING_MIN = 46
const RING_MAX = 150
/** Too large for a ring around it, an element is held by a smaller one where it was touched. */
const RING_THERE = 54
const KNOB_PX = 15
/** So many points of a line, for a card that looks for its place. */
const HANDLE_WEIGHS = 8
/** What the buttons and their names take outside the ring (px). */
const AROUND_PX = 90
/** Shade is drawn again this often while something moves (ms). */
const SHADE_MS = 140
/** The keys are at rest: what they moved is set down (ms). */
const KEYS_MS = 700
/** Grips closer than this on the screen (px) would be one under the finger. */
const GRIPS_PX = 34
/** Pulled onto its neighbour (px), a corner goes. */
const MERGE_PX = 13
const FADE_MS = 380
/** A surface that takes this share of the picture is ground to draw on, not a thing to carry. */
const WIDE = 0.3
const DEG = 180 / Math.PI

export class RepairHand implements FreeHand {
  private readonly host: FreeHost
  private readonly land: StrokeLand
  private readonly page: () => RepairPage
  private readonly sun: SunPosition

  private holding: Holding | null = null
  /** Asked for, not on the map yet: a copy just made. */
  private wanted: number[] = []
  /** The spot of the land where it was touched. */
  private touch: Spot | null = null
  private under: number[] = []
  private press: Press | null = null
  private readonly rest = new Rest()
  /** What the finger rested on is carried, but the page may still hear that it had not rested. */
  private taken: Press | null = null
  /** What was in hand before the gesture took something else: given up, the gesture gives it back. */
  private before: { ids: readonly number[]; touch: Spot | null; under: readonly number[] } | null = null
  private keys = 0
  private doing: Doing | null = null
  /** Set down, the map not drawn again yet; then what was drawn fades. */
  private wet: { looks: Look[]; since: number | null } | null = null
  private settling = false
  private stirred = false
  private told = false
  private shadeAt = 0
  private shadeDue = false
  private ring: RingAt | null = null
  private around: { features: readonly MapFeature[]; year: number; things: Thing[] } | null = null
  private closes: Close[] = []
  private looks = new Map<number, Look>()
  private gathered: { key: string; catchment: Catchment | null } | null = null
  private state = EMPTY
  private known = ''
  private readonly listeners = new Set<() => void>()

  constructor(host: FreeHost, page: () => RepairPage) {
    this.host = host
    this.land = host.land
    this.page = page
    this.sun = winterNoon(host.land.location)
  }

  // ---- What React sees ---------------------------------------------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  get = () => this.state

  private emit(next: HeldState) {
    const key = JSON.stringify({ ...next, alone: next.alone && [next.alone.properties.id, next.alone.properties.lockVersion, next.alone.properties.kind, next.alone.properties.species_id, next.alone.properties.status] })
    if (key === this.known) return
    this.known = key
    this.state = next
    for (const listener of this.listeners) listener()
  }

  /** For what hangs from the ring, at each image. */
  get at(): RingAt | null { return this.state.moving ? null : this.ring }

  /** Where the buttons of the ring stand now (px). */
  seats: readonly Px[] = []

  /** Near what the card stays (px). */
  near(sight: Sight): Px | null {
    if (this.doing && this.doing.is !== 'nudge' && this.hand) return this.hand.px
    const { holding } = this
    // Under the keys nothing is in the way but the thing itself.
    if (this.doing?.is === 'nudge' && holding) return sight.at(this.laid({ x: holding.pivot.x + this.doing.pose.dx, y: holding.pivot.y + this.doing.pose.dy }))
    return this.ring?.at ?? (holding && sight.at(this.laid(holding.pivot)))
  }

  /** What a card keeps clear of: the thing itself, its ring, and the hand. */
  clear(sight: Sight): Px[] {
    const points = [...this.looks.values()].flatMap((look) => {
      const line = pointsOf(look).flatMap((p) => sight.at(this.laid(p)) ?? [])
      const closed = look.is === 'area' || look.is === 'building' || (look.is === 'water' && look.shape.kind === 'pond')
      return line.length > 1 ? dotted(line, 18, closed) : line
    })
    const { hand, doing, holding } = this
    if ((doing?.is === 'carry' || doing?.is === 'nudge') && holding?.act.is === 'moved') {
      // The way it came.
      const { act: { grab, pose } } = holding
      points.push(...dotted([grab, { x: grab.x + pose.dx, y: grab.y + pose.dy }].flatMap((p) => sight.at(this.laid(p)) ?? []), 12))
    }
    if (hand && doing && doing.is !== 'nudge') {
      // The hand itself lies below and to the right of its tip.
      const [wide, tall] = hand.pointer === 'mouse' ? [24, 24] : hand.pointer === 'pen' ? [190, 220] : [120, 200]
      for (let x = hand.pointer === 'touch' ? -60 : -20; x <= wide; x += 24) for (let y = -44; y <= tall; y += 24) points.push({ x: hand.px.x + x, y: hand.px.y + y })
    }
    if (this.ring && !this.state.moving) {
      points.push(...this.handles())
      points.push(...dottedSeats(this.seats))
    }
    return points
  }

  /** The ring and its handles, in points: a card over one puts it out of reach, so a handle weighs more than the line it is on. */
  handles(): Px[] {
    if (!this.ring) return []
    const { at, radius, grips, knobs } = this.ring
    return [
      ...[...grips.map((one) => one.px), knobs.turn, knobs.spread].flatMap((p) => (p ? Array<Px>(HANDLE_WEIGHS).fill(p) : [])),
      ...Array.from({ length: 16 }, (_, k) => ({ x: at.x + Math.cos((k / 16) * 2 * Math.PI) * radius, y: at.y + Math.sin((k / 16) * 2 * Math.PI) * radius })),
    ]
  }

  // ---- Taking and letting go ------------------------------------------------------------

  private get features(): readonly MapFeature[] { return this.land.features() }

  /** These elements are in hand; those not on the map yet are taken as soon as they are. */
  take(ids: readonly number[], touch: Spot | null = null, under: readonly number[] = []) {
    this.flush()
    const known = ids.map((id) => this.page().idOf(id))
    const byId = new Map(this.features.map((feature) => [feature.properties.id, feature]))
    const held = known.flatMap((id) => byId.get(id) ?? [])
    this.wanted = held.length < known.length ? [...known] : []
    this.touch = touch
    this.under = [...under]
    this.around = null
    this.gathered = null
    if (!held.length) {
      this.holding = null
      return this.tell()
    }
    this.holding = new Holding(this.land, this.features, held)
    this.page().held()
    if (this.holding.own.some((item) => item.standing)) void this.land.read().then(() => { this.told = false; this.host.ask() })
    this.told = false
    this.tell()
    this.host.ask()
  }

  /** The page knows more now (the names of what was just planted). */
  refresh() {
    if (!this.holding) return
    this.around = null
    this.told = false
    this.host.ask()
  }

  letGo() {
    this.flush()
    this.wanted = []
    if (!this.holding && !this.state.circles) return
    this.holding = null
    this.closes = []
    this.looks.clear()
    this.ring = null
    this.emit(EMPTY)
    this.host.ask()
  }

  /** The next stroke of a finger or of the mouse circles. */
  circle(on: boolean) {
    this.flush()
    if (on) this.letGo()
    this.emit({ ...this.state, circles: on })
    this.host.ask()
  }

  // ---- The pointers ------------------------------------------------------------------------

  get busy(): boolean { return this.doing != null || this.settling }
  get showing(): boolean { return this.holding != null || this.doing != null || this.wet != null }

  down(event: PointerEvent, role: Role, px: Px): Hold {
    if (role === 'ignore' || this.settling || (event.pointerType === 'mouse' && event.button !== 0)) return 'leave'
    this.flush()
    const pointer = pointerKind(event.pointerType)
    if (this.takeHandle(event, px, pointer)) return 'hold'
    const under = this.land.under(event)
    const adds = event.shiftKey && pointer === 'mouse'
    const mine = !!this.holding && !adds && (this.holding.own.some(({ id }) => under.includes(id)) || this.inRing(px))
    const circles = this.state.circles
    const grip: Hold = role === 'point' || mine || adds || circles ? 'hold' : under.length || this.holding ? 'watch' : 'leave'
    this.press = grip === 'leave' ? null : { event, px, pointer, under, mine, adds, circles, grip }
    this.taken = this.before = null
    // Not with the Pencil in the hand: what rests there may be the palm that holds it.
    if (grip === 'watch' && pointer === 'touch' && under.length && !this.host.pencil()) this.rest.start(event.timeStamp, () => this.rested())
    return grip
  }

  /** A finger that stays on something takes it: it need not be chosen first. */
  private rested() {
    const { press } = this
    if (!press || this.doing) return
    this.press = null
    this.taken = press
    this.host.seize(press.event)
    this.takes([press.under[0]], press)
    this.carry(press.event, press.px)
    this.host.ask()
  }

  /** Into the hand, as the beginning of a gesture. */
  private takes(ids: readonly number[], { event, under }: Press) {
    this.before = { ids: this.state.ids, touch: this.touch, under: this.under }
    this.take(ids, this.spotAt(event), under)
  }

  /** It was no rest: the finger already moved, the page hears of it only now. */
  private hurried(event: PointerEvent, px: Px): boolean {
    const { taken } = this
    if (!taken || taken.event.pointerId !== event.pointerId) return false
    if (!this.rest.early(firstOf(event))) { this.taken = null; return false }
    return between(px, taken.px) >= SLOP.touch
  }

  move(event: PointerEvent, px: Px) {
    if (this.hurried(event, px)) return this.host.giveBack(event)
    const { press } = this
    if (press && !this.doing) {
      if (between(px, press.px) < SLOP[press.pointer]) return
      const rested = this.rest.late(event)
      this.rest.stop()
      if (rested) {
        this.rested()
        return this.follow(event, px)
      }
      this.press = null
      if (press.grip === 'watch') return
      const [first] = press.under
      if (press.adds || press.circles || (!press.mine && (first == null || this.wide(first)))) {
        this.startCircle(press.px, press)
      } else {
        if (!press.mine) this.takes([first], press)
        this.carry(press.event, press.px)
      }
    }
    this.follow(event, px)
  }

  up(event: PointerEvent, px: Px) {
    this.rest.stop()
    const { press, doing, taken } = this
    this.press = null
    if (taken && this.rest.early(event.timeStamp)) {
      // A tap, heard late.
      this.cancel()
      if (between(px, taken.px) < SLOP.touch) this.tap(taken)
      return
    }
    this.taken = this.before = null
    if (doing) {
      this.follow(event, px)
      this.finish()
    } else if (press) {
      this.tap(press)
    }
  }

  cancel() {
    this.rest.stop()
    window.clearTimeout(this.keys)
    const { doing, before } = this
    this.press = this.taken = this.before = null
    this.doing = null
    if (!doing) return
    if (doing.is !== 'circle') {
      this.holding?.set({ is: 'moved', pose: STILL, grab: { x: 0, y: 0 } })
      this.land.lift(null)
    } else if (doing.armed) {
      // The lasso put away unfinished is still in hand.
      return this.emit({ ...EMPTY, circles: true })
    }
    // What the gesture had just taken leaves the hand with it.
    if (before) return before.ids.length ? this.take(before.ids, before.touch, before.under) : this.letGo()
    this.told = false
    this.tell()
  }

  private tap({ event, under, mine, adds, grip, px }: Press) {
    if (adds) {
      const [id] = under
      if (id == null) return
      const ids = this.state.ids
      const next = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
      return next.length ? this.take(next, this.spotAt(event), []) : this.letGo()
    }
    if (under.length) {
      // The same place touched again: what lies under it comes next.
      const [held] = this.state.ids
      const again = mine && this.state.ids.length === 1 && this.tapped && between(this.tapped, px) < 24 ? under.indexOf(held) : -1
      const id = again >= 0 ? under[(again + 1) % under.length] : mine && under.includes(held) ? held : under[0]
      this.tapped = px
      return this.take([id], this.spotAt(event), under)
    }
    if (mine) return
    this.tapped = null
    if (this.holding || this.state.circles) this.letGo()
    else if (grip === 'hold') this.host.tap(event)
  }
  private tapped: Px | null = null
  /** Where the hand is, to keep what it reads out from under it. */
  private hand: { px: Px; pointer: PointerKind } | null = null

  /** What else is under the same touch comes into the hand. */
  beneath() {
    const [held] = this.state.ids
    const at = this.under.indexOf(held)
    if (this.under.length > 1) this.take([this.under[(at + 1) % this.under.length]], this.touch, this.under)
  }

  private spotAt(event: { clientX: number; clientY: number }): Spot | null {
    const ground = this.land.groundPoint(event)
    return ground && { x: ground.x, y: ground.y }
  }

  private inRing(px: Px): boolean { return !!this.ring && between(px, this.ring.at) <= this.ring.radius }

  private get sight(): Sight | null { return this.host.sight() }
  private laid(p: Spot): Spot3 { const z = this.land.altitude(p); return { x: p.x, y: p.y, z: Number.isFinite(z) ? z : 0 } }

  /** A surface that fills the picture is not carried by a Pencil that wants to circle what stands on it. */
  private wide(id: number): boolean {
    const feature = this.features.find((one) => one.properties.id === id)
    const { sight } = this
    if (!sight || !feature?.geometry.type.endsWith('Polygon')) return false
    const shown = linesOf(feature.geometry, gridOf(this.land).toGrid)[0].flatMap((p) => sight.at(this.laid(p)) ?? [])
    const [x, y] = [shown.map((p) => p.x), shown.map((p) => p.y)]
    return (Math.max(...x) - Math.min(...x)) * (Math.max(...y) - Math.min(...y)) > WIDE * sight.width * sight.height
  }

  // ---- A gesture --------------------------------------------------------------------------------

  private takeHandle(event: PointerEvent, px: Px, pointer: PointerKind): boolean {
    const { ring, holding } = this
    if (!ring || !holding || this.state.moving) return false
    const reach = REACH[pointer]
    const { turn, spread } = ring.knobs
    if (turn && between(px, turn) <= reach + 4) return this.begin({ is: 'turn', from: angleOf(px, ring.at), last: angleOf(px, ring.at), total: 0, base: this.heading() })
    if (spread && between(px, spread) <= reach + 4) {
      const [from, { litres }] = [Math.max(20, between(px, ring.at)), holding]
      return this.begin(litres == null ? { is: 'spread', from } : { is: 'size', from, litres })
    }
    const outline = holding.outline
    if (!outline) return false
    let best: { px: Px; grip: Grip } | null = null
    // Seen from afar its handles touch one another: its middle is there to carry it.
    const middle = between(ring.at, px)
    for (const one of ring.grips) if (between(one.px, px) <= reach && between(one.px, px) < middle && (!best || between(one.px, px) < between(best.px, px))) best = one
    const { sight } = this
    if (!best && EDGE[pointer] && outline.closed && sight) {
      const ground = this.spotAt(event)
      const on = ground && gripNear(outline, ground)
      const at = on && sight.at(this.laid(on.grip.at))
      if (on && at && between(at, px) <= Math.min(EDGE[pointer], middle)) best = { px: at, grip: on.grip }
    }
    if (!best) return false
    let { grip } = best
    let shape: Outline = outline
    if (grip.is === 'side') {
      // Between two corners, a new one: there from now on.
      const line = [...outline.line.slice(0, grip.index + 1), grip.at, ...outline.line.slice(grip.index + 1)]
      shape = { ...outline, line }
      grip = { is: 'corner', index: grip.index + 1, at: grip.at }
    }
    const cell = this.land.meta.cellSizeM
    const fixed = outline.line[grip.index === 0 ? outline.line.length - 1 : 0]
    const swale = outline.level ? SwaleStroke.from(this.land.contours(), { c: fixed.x / cell, r: fixed.y / cell }, cell) : null
    if (swale) swale.follow({ c: grip.at.x / cell, r: grip.at.y / cell })
    return this.begin({ is: 'pull', outline: shape, grip, off: { x: best.px.x - px.x, y: best.px.y - px.y }, swale })
  }

  private begin(doing: Doing): true {
    this.doing = doing
    if (doing.is !== 'circle' && this.holding) this.land.lift(this.holding.ids)
    this.stirred = true
    this.host.ask()
    return true
  }

  private carry(event: PointerEvent, px: Px) {
    const { holding, sight } = this
    if (!holding || !sight) return
    const ground = this.spotAt(event)
    // A surface or a line is taken where one touches it; a tree by its foot, a group by its middle.
    const alone = holding.own.length === 1 && holding.own[0].feature.geometry.type !== 'Point'
    const from = alone && ground ? ground : holding.pivot
    const at = sight.at(this.laid(from)) ?? px
    this.begin({ is: 'carry', from, off: { x: at.x - px.x, y: at.y - px.y } })
  }

  private groundUnder(event: PointerEvent, off: Px): Spot | null { return this.spotAt({ clientX: event.clientX + off.x, clientY: event.clientY + off.y }) }

  private follow(event: PointerEvent, px: Px) {
    const { doing, holding, sight, ring } = this
    this.hand = { px, pointer: pointerKind(event.pointerType) }
    if (!doing || !sight) return
    if (doing.is === 'circle') {
      if (between(doing.trail[doing.trail.length - 1], px) >= 5) { doing.trail.push(px); this.catchUp(doing) }
      return
    }
    if (!holding) return
    let act: Act | null = null
    if (doing.is === 'carry') {
      const ground = this.groundUnder(event, doing.off)
      if (!ground) return
      const [dx, dy] = [ground.x - doing.from.x, ground.y - doing.from.y]
      const far = Math.hypot(dx, dy)
      const { value } = event.altKey ? { value: far } : heldMetres(far, sight.metre(this.laid(ground)))
      const share = far > 1e-6 ? value / far : 0
      act = { is: 'moved', pose: { ...STILL, dx: dx * share, dy: dy * share }, grab: doing.from }
    } else if (doing.is === 'turn' && ring) {
      const now = angleOf(px, ring.at)
      doing.total += Math.atan2(Math.sin(now - doing.last), Math.cos(now - doing.last))
      doing.last = now
      const turn = event.altKey ? doing.total : heldTurn(doing.base + doing.total).value - doing.base
      act = { is: 'moved', pose: { ...STILL, turn }, grab: holding.pivot }
    } else if (doing.is === 'spread' && ring) {
      act = { is: 'moved', pose: { ...STILL, spread: heldSpread(between(px, ring.at) / doing.from).value }, grab: holding.pivot }
    } else if (doing.is === 'size' && ring && doing.from) {
      act = { is: 'sized', litres: pulledLitres(holding.own[0].feature.properties, doing.litres, between(px, ring.at) / doing.from, event.altKey) }
    } else if (doing.is === 'pull') {
      const ground = this.groundUnder(event, doing.off)
      if (!ground) return
      act = { is: 'shaped', before: doing.outline.line as Spot[], line: this.pull(doing, ground, sight) }
    }
    if (!act) return
    holding.set(act)
    this.stirred = true
  }

  private pull({ outline, grip, swale }: Extract<Doing, { is: 'pull' }>, to: Spot, sight: Sight): Spot[] {
    if (swale) {
      const cell = this.land.meta.cellSizeM
      const field = this.land.contours()
      swale.follow({ c: to.x / cell, r: to.y / cell })
      const line = heldLevel(swale.trace(), (c, r) => field.heightAt(c, r), swale.level).map((p) => ({ x: p.c * cell, y: p.r * cell }))
      if (line.length > 1) return grip.index === 0 ? line.reverse() : line
      return outline.line as Spot[]
    }
    const line = pulled(outline, grip, to)
    // Brought onto its neighbour, a corner goes.
    if (grip.is !== 'corner' || outline.square || line.length <= (outline.closed ? 3 : 2)) return line
    const at = sight.at(this.laid(to))
    const n = line.length
    const beside = [grip.index - 1, grip.index + 1].map((i) => (outline.closed ? line[(i + n) % n] : line[i])).filter(Boolean)
    const merged = at && beside.some((p) => { const q = sight.at(this.laid(p)); return q && between(q, at) < MERGE_PX })
    return merged ? line.filter((_, i) => i !== grip.index) : line
  }

  private heading(): number {
    const [one] = this.holding?.own ?? []
    if (!one || this.holding!.own.length > 1 || one.feature.geometry.type !== 'Point') return 0
    return Number(one.feature.properties.rotation_deg ?? elementFor(one.feature.properties.kind)?.defaults.rotation_deg ?? 180) / DEG
  }

  private finish() {
    const { doing, holding } = this
    if (!doing) return
    if (doing.is === 'circle') {
      this.doing = null
      const { caught } = doing
      this.emit({ ...this.state, circling: null, circles: false })
      if (caught.length) this.take([...new Set([...(this.adding ? this.state.ids : []), ...caught])])
      else { this.letGo(); this.page().said(t('relief_repair.circle.none')) }
      return
    }
    if (!holding) { this.doing = null; return }
    const label = this.labelOf(doing)
    this.doing = null
    this.commit(label)
  }
  private adding = false

  /** What was under way with the keys is set down now. */
  private flush() {
    window.clearTimeout(this.keys)
    if (this.doing?.is === 'nudge' || (this.doing?.is === 'size' && this.doing.from == null)) this.finish()
  }

  private labelOf(doing: Doing): string {
    const { own } = this.holding!
    const name = own.length === 1 ? this.page().nameOf(own[0].feature) : ''
    if (doing.is === 'size') return t('relief_repair.did.sized', { name, litres: count(this.holding!.act.is === 'sized' ? this.holding!.act.litres : doing.litres) })
    const what = doing.is === 'pull' ? 'pulled' : doing.is === 'spread' ? 'spread' : doing.is === 'turn' ? 'turned' : 'moved'
    return own.length === 1 ? t(`relief_repair.did.${what}`, { name }) : t(`relief_repair.did.${what}_many`, { count: own.length })
  }

  private commit(label: string) {
    const holding = this.holding!
    const { changes, readsEnds } = holding.changes()
    this.told = false
    if (!changes.length) {
      holding.set({ is: 'moved', pose: STILL, grab: { x: 0, y: 0 } })
      this.land.lift(null)
      return this.tell()
    }
    if (this.touch) this.touch = holding.own.length === 1 ? holding.place(holding.own[0].id, this.touch) : null
    this.wet = { looks: [...this.looks.values()].filter((look) => look.is !== 'plant' && look.is !== 'spot'), since: null }
    this.settling = true
    this.land.lift(null, false)
    this.page().do(label, changes, { readsEnds })
    this.host.ask()
  }

  /** The page has drawn the map again: what is in hand is read again there. */
  landed() {
    const down = this.settling
    if (this.settling) {
      this.settling = false
      if (this.wet) this.wet.since = performance.now()
    }
    const { holding, doing } = this
    this.around = null
    this.gathered = null
    if (!holding) {
      if (this.wanted.length) this.take(this.wanted, this.touch)
      return
    }
    const byId = new Map(this.features.map((feature) => [feature.properties.id, feature]))
    const held = holding.own.flatMap(({ id }) => byId.get(this.page().idOf(id)) ?? [])
    if (!held.length) {
      // Taken away meanwhile, by a step back or by someone else.
      this.doing = null
      this.land.lift(null, false)
      return this.letGo()
    }
    const act = holding.act
    this.under = this.under.map((id) => this.page().idOf(id))
    this.holding = new Holding(this.land, this.features, held)
    if (doing && doing.is !== 'circle') {
      this.land.lift(this.holding.ids)
      this.holding.set(act)
      this.stirred = true
    }
    this.told = false
    // Just set down: the map was laid again a moment ago, what the land answers there comes with the next image.
    if (!down) this.tell()
    this.host.ask()
  }

  // ---- What the ring does ----------------------------------------------------------------------

  remove() {
    this.flush()
    const { holding } = this
    if (!holding) return
    const { own, parts } = holding
    if (own.length === 1 && isProposal(own[0].feature)) return this.page().refuse(own[0].feature)
    const name = this.page().nameOf(own[0].feature)
    const all = [...own, ...parts]
    const left = loosened(this.features, new Set(all.map(({ id }) => id)))
    const says = [
      own.length === 1 ? t('relief_repair.gone', { name }) : t('relief_repair.gone_many', { count: own.length }),
      ...(left.length === 1 ? [t(`relief_repair.loose.${left[0].end}`, { name: this.page().nameOf(left[0].feature) })] : left.length ? [t('relief_repair.loose.many', { count: left.length })] : []),
    ].join(' ')
    const changes = deleted(all.map(({ feature }) => feature)).map((change, i) => {
      const leader = holding.leaderOf(all[i])
      return leader == null ? change : { ...change, with: leader }
    })
    this.page().do(own.length === 1 ? t('undo.labels.delete', { name }) : t('undo.labels.delete_all', { count: own.length }), changes, { readsEnds: false, says })
    this.letGo()
  }

  /** A copy stands beside, to the right as one looks, and comes into the hand. */
  duplicate() {
    this.flush()
    const { holding, sight } = this
    if (!holding || !sight || holding.own.some(({ feature }) => isProposal(feature))) return
    const { own, parts } = holding
    const spots = own.flatMap(({ lines, standing }) => {
      const around = standing ? Math.max(0.4, (sizeAt(standing.plant, Math.max(0, this.year - standing.plant.start))?.spread ?? 1) / 2) : 0
      return lines.flat().flatMap((p) => (around ? [{ x: p.x - around, y: p.y }, { x: p.x + around, y: p.y }, { x: p.x, y: p.y - around }, { x: p.x, y: p.y + around }] : [p]))
    })
    const to = this.across(sight, holding.pivot)
    const along = spots.map((p) => p.x * to.x + p.y * to.y)
    const by = Math.max(...along) - Math.min(...along) + 0.8
    const pose: Pose = { ...STILL, dx: to.x * by, dy: to.y * by }
    const copy = new Holding(this.land, own.map(({ feature }) => feature), own.map(({ feature }) => feature))
    copy.set({ is: 'moved', pose, grab: own[0].middle })
    const all = [...own, ...parts]
    const geometries = new Map<number, Geometry>(copy.own.map((item) => [item.id, copy.geometryOf(item)]))
    const beside = (feature: MapFeature): Geometry => geometries.get(feature.properties.id) ?? new HoldingOf(this.land, feature).moved(pose)
    const changes = copied(all.map(({ feature }) => feature), beside, this.page().fresh)
    const name = this.page().nameOf(own[0].feature)
    const twins = changes.filter((change) => change.is === 'made' && own.some(({ id }) => id === change.making?.copyOf)).map((change) => change.id)
    this.holding = null
    this.touch = null
    this.wanted = twins
    this.page().do(own.length === 1 ? t('relief_repair.did.copied', { name }) : t('relief_repair.did.copied_many', { count: own.length }), changes, { readsEnds: true })
  }

  /** Something of its sheet changed on the land: a species, a kind. */
  change(label: string, changes: Change[]) {
    this.flush()
    if (changes.length) this.page().do(label, changes, { readsEnds: false })
  }

  /** One way on the ground, as a direction of the picture. */
  private across(sight: Sight, from: Spot): Spot {
    const at = sight.at(this.laid(from))
    const [e, s] = [[1, 0], [0, 1]].map(([x, y]) => sight.at({ ...this.laid(from), x: from.x + x, y: from.y + y }))
    if (!at || !e || !s) return { x: 1, y: 0 }
    // The way on the ground that goes straight to the right of the screen.
    const [a, b, c, d] = [e.x - at.x, s.x - at.x, e.y - at.y, s.y - at.y]
    const det = a * d - b * c
    if (Math.abs(det) < 1e-9) return { x: 1, y: 0 }
    const [x, y] = [d / det, -c / det]
    const long = Math.hypot(x, y) || 1
    return { x: x / long, y: y / long }
  }

  /** The arrows move it by ten centimetres, by a metre with Shift; [ and ] turn it; + and - fill a tank more or less. */
  key(event: KeyboardEvent): boolean {
    const { holding, sight } = this
    if (event.key === 'Escape') {
      if (!holding && !this.state.circles) return false
      if (this.doing) this.cancel()
      else this.letGo()
      return true
    }
    if (!holding || !sight || (this.doing && this.doing.is !== 'nudge' && !(this.doing.is === 'size' && this.doing.from == null))) return false
    if (event.key === 'Delete' || event.key === 'Backspace') { this.remove(); return true }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') { this.duplicate(); return true }
    if (event.metaKey || event.ctrlKey || event.altKey) return false
    const fill = event.key === '+' || event.key === '=' ? 1 : event.key === '-' ? -1 : 0
    if (fill && holding.litres != null) {
      if (this.doing?.is !== 'size') { this.flush(); this.begin({ is: 'size', from: null, litres: holding.litres }) }
      const { act } = this.holding!
      this.holding!.set({ is: 'sized', litres: steppedLitres(holding.own[0].feature.properties, act.is === 'sized' ? act.litres : holding.litres, fill) })
      this.byKeys()
      return true
    }
    const step = event.shiftKey ? 1 : 0.1
    const right = this.across(sight, holding.pivot)
    const away = { x: right.y, y: -right.x }
    const way = { ArrowRight: [right, 1], ArrowLeft: [right, -1], ArrowUp: [away, 1], ArrowDown: [away, -1] }[event.key] as [Spot, number] | undefined
    const turn = event.key === ']' ? 1 : event.key === '[' ? -1 : 0
    if (!way && !(turn && holding.turns)) return false
    if (this.doing?.is !== 'nudge') { this.flush(); this.begin({ is: 'nudge', pose: STILL }) }
    const nudge = this.doing as Extract<Doing, { is: 'nudge' }>
    const [to, sign] = way ?? [{ x: 0, y: 0 }, 0]
    nudge.pose = { ...nudge.pose, dx: nudge.pose.dx + to.x * step * sign, dy: nudge.pose.dy + to.y * step * sign, turn: nudge.pose.turn + (turn * (event.shiftKey ? 15 : 5)) / DEG }
    holding.set({ is: 'moved', pose: nudge.pose, grab: holding.pivot })
    this.byKeys()
    return true
  }

  /** Set down once the keys are at rest. */
  private byKeys() {
    this.stirred = true
    window.clearTimeout(this.keys)
    this.keys = window.setTimeout(() => this.flush(), KEYS_MS)
  }

  // ---- Circling several ---------------------------------------------------------------------------

  private startCircle(px: Px, { adds, circles }: Pick<Press, 'adds' | 'circles'>) {
    const { sight } = this
    if (!sight) return
    this.adding = this.state.ids.length > 0 && adds
    if (!this.adding) this.letGo()
    // Read once: the view stays still while the Pencil goes round.
    const grid = gridOf(this.land)
    const year = this.land.year()
    const spots = this.features.flatMap((feature) => {
      const { id, layer, status } = feature.properties
      if (status !== 'active' || layer === 'networks' || layer === 'notes' || isBackground(feature)) return []
      const plant = this.land.standing(id)?.plant
      const lines = linesOf(feature.geometry, grid.toGrid)
      if (!lines[0]?.length) return []
      const foot = this.laid(lines[0][0])
      const tall = plant ? standsAt(plant, Math.max(0, year - plant.start))?.height ?? 0 : 0
      const shown = plant ? [sight.at(foot), sight.above(foot, tall / 2), sight.above(foot, tall)] : lines[0].map((p) => sight.at(this.laid(p)))
      const px = shown.filter((p): p is Px => p != null)
      return px.length ? [{ id, px, existing: layer === 'existing' }] : []
    })
    this.doing = { is: 'circle', armed: circles, trail: [px], spots, caught: [], stays: false }
  }

  /** All of a shape inside the loop, or the best part of a tree: what is caught shows at once. */
  private catchUp(doing: Extract<Doing, { is: 'circle' }>) {
    const loop = thinned(doing.trail, 9)
    if (loop.length < 4) return
    const existing = new Set(doing.spots.filter((one) => one.existing).map((one) => one.id))
    const caught = doing.spots.filter(({ px }) => {
      const within = px.filter((p) => inside(p, loop)).length
      return within >= (px.length === 3 ? 2 : Math.max(1, px.length * 0.8))
    }).map(({ id }) => id)
    // What was there before one came stays where it is.
    doing.stays = caught.some((id) => existing.has(id))
    doing.caught = caught.filter((id) => !existing.has(id))
    this.emit({ ...this.state, moving: true, circling: { count: doing.caught.length, stays: doing.stays }, lines: null, warnings: [] })
  }

  // ---- What the land answers -------------------------------------------------------------------------

  /** Fifteen years on, unless one looks further: what a plant is chosen for. */
  private get year(): number { return Math.max(this.land.year(), Math.min(GROWTH_YEARS, this.page().today + 15)) }

  private things(): Thing[] {
    const { features } = this
    const year = this.year
    if (this.around?.features !== features || this.around.year !== year) {
      const { toGrid } = gridOf(this.land)
      this.around = { features, year, things: thingsOf(features, (one) => linesOf(one.geometry, toGrid), this.land.grown(year), this.page().nameOf) }
    }
    // What goes along is no neighbour. Set down, a pond still says which bench it covers, though it would take it along.
    const { own, ids } = this.holding!
    const mine = new Set(own.map((item) => item.id))
    return this.around.things.filter(({ id, sort }) => !ids.has(id) || (!this.doing && sort === 'dry' && !mine.has(id)))
  }

  /** What is in hand, as its neighbours meet it. */
  private moving(): Thing[] {
    const holding = this.holding!
    const { toGrid } = gridOf(this.land)
    const now = holding.own.slice(0, 80).map((item) => ({ ...item.feature, geometry: holding.geometryOf(item) }))
    return thingsOf(now, (one) => linesOf(one.geometry, toGrid), this.crowns ??= this.land.grown(this.year), this.page().nameOf)
  }
  private crowns: ReturnType<StrokeLand['grown']> | null = null

  /** Reads again all that shows: looks, neighbours, figures. Once per image at most. */
  private read() {
    const { holding } = this
    if (!holding) return
    this.looks = new Map(holding.items.flatMap((item) => {
      const look = lookOf(this.land, item.feature, holding.geometryOf(item), holding.turn(item.id), this.sun, item.standing)
      return look ? [[item.id, look] as const] : []
    }))
    const [alone] = holding.own.length === 1 ? holding.own : []
    const measure: Sort[] = alone && this.looks.get(alone.id)?.is === 'water' ? ['tree', 'building'] : []
    this.closes = near(this.moving(), this.things(), { measure }).filter((close) => close.tone !== 'far' || close.metres >= 0.3)
  }

  private fits(items: readonly Item[]): { item: Item; fit: PlantFit }[] {
    const holding = this.holding!
    const suits = this.land.suits(this.year, holding.ids)
    if (!suits) return []
    const plants = items.filter((item) => item.standing)
    const some = plants.length > 12 ? plants.filter((_, i) => i % Math.ceil(plants.length / 12) === 0) : plants
    return some.map((item) => ({ item, fit: suits(holding.place(item.id, item.middle), item.standing!.needs) }))
  }

  /** How another plant would do where what is in hand stands: the worst of its spots. */
  wouldSuit(needs: PlantNeeds): FitLevel {
    const holding = this.holding
    const suits = holding && this.land.suits(this.year, holding.ids)
    if (!holding || !suits) return 'unknown'
    const some = holding.own.filter((_, i) => i % Math.ceil(holding.own.length / 6) === 0)
    return worst(some.map((item) => suits(holding.place(item.id, item.middle), needs))).level
  }

  /** What it says: how far it went, what it becomes there. */
  private tell() {
    const { holding, doing } = this
    if (doing?.is === 'circle') return
    if (!holding) return this.emit({ ...EMPTY, circles: this.state.circles })
    if (!this.told) {
      this.crowns = null
      this.read()
      this.told = true
    }
    const { own } = holding
    const alone = own.length === 1 ? own[0] : null
    const look = alone ? this.looks.get(alone.id) ?? null : null
    const lines: Lines = { title: alone ? this.page().nameOf(alone.feature) : t('relief_repair.held.many', { count: own.length }), more: [] }
    const figures = alone && look ? this.figures(alone, look) : this.together()
    const { act } = holding
    if (doing && act.is === 'moved') {
      if (doing.is === 'carry' || (doing.is === 'nudge' && !act.pose.turn)) Object.assign(lines, movedLines(this.land, alone ? act.grab : holding.pivot, act.pose))
      else if (doing.is === 'spread') lines.title = t('relief_repair.spread.apart', { distance: metres(this.apart()) })
      else lines.title = this.turnedTo(alone, act.pose.turn)
      lines.more.push(...(figures.title ? [figures.title] : []), ...figures.more)
    } else if (doing) {
      lines.title = figures.title || lines.title
      lines.more = [...figures.more]
    } else {
      lines.more = [...(figures.title ? [figures.title] : []), ...figures.more]
    }
    const outline = holding.outline
    const hangs = alone && !doing ? looseOn(alone.feature, this.features) : null
    const other = !doing && this.under.length > 1 && alone ? this.features.find((one) => one.properties.id === this.under[(this.under.indexOf(alone.id) + 1) % this.under.length]) : null
    lines.more.push(...this.closes.filter((close) => close.tone === 'far').map(closeLine))
    this.emit({
      ids: own.map(({ id }) => id), alone: alone?.feature ?? null, moving: doing != null || this.settling, lines,
      warnings: [
        ...this.closes.flatMap((close) => (close.tone === 'far' ? [] : [{ tone: close.tone, text: closeLine(close) }])),
        ...(hangs ? [{ tone: 'warn' as const, text: t(`relief_repair.loose.here_${hangs}`) }] : []),
      ],
      beneath: other ? this.page().nameOf(other) : null, pulls: outline ? (outline.level ? 'ends' : 'line') : holding.litres != null ? 'litres' : null, circling: null, circles: false,
    })
  }

  private figures(item: Item, look: Look): Lines {
    if (look.is === 'plant') {
      const [one] = this.fits([item])
      return one ? fitLines(one.fit) : { title: '', more: [] }
    }
    if (look.is === 'water') return named(waterNote(look.shape, this.catchment(look)))
    if (look.is === 'path') return named(pathNote(look.shape, null))
    if (look.is === 'building') {
      const { sides, shape } = look
      const { title, more } = noteLines(shelterNote({ ...shape, rectangle: { ...(sides ?? { length: 0, width: 0 }) } }), '', 0)
      return { title: sides ? title : '', more }
    }
    if (look.is === 'area') {
      const plants = look.leaf ? this.land.planted(item.id) : null
      return { title: plants ? t('relief_stroke.made.plants', { count: count(plants), area: surface(look.areaM2) }) : surface(look.areaM2), more: [] }
    }
    if (look.is === 'line') return { title: metres(look.lengthM), more: [] }
    const [{ act }, { properties }] = [this.holding!, item.feature]
    const litres = act.is === 'sized' ? act.litres : litresOf(item.feature)
    if (litres != null) return { title: t('relief_repair.size.litres', { litres: count(litres) }), more: [t(properties.tank_type === 'ibc' ? 'relief_repair.size.row' : 'relief_repair.size.round', { across: metres(tankAcross(properties, litres)), depth: metres(tankDepth(properties)) })] }
    return { title: '', more: [] }
  }

  /** A group: how the worst off of its plants does there, by its name. */
  private together(): Lines {
    const fits = this.fits(this.holding!.own)
    const { about } = worst(fits.map(({ fit }) => fit))
    if (!about) return { title: '', more: [] }
    const names = [...new Set(fits.filter(({ fit }) => aboutOf(fit) === about).map(({ item }) => this.page().nameOf(item.feature)))]
    const [why] = fitReasons({ about })
    return { title: '', more: [t(names.length > 1 ? 'relief_repair.held.who_and_others' : 'relief_repair.held.who', { name: names[0], why: why[0].toLowerCase() + why.slice(1) })] }
  }

  private turnedTo(alone: Item | null, turn: number): string {
    if (alone?.feature.geometry.type === 'Point') return t('relief_repair.turn.faces', { where: t(`relief.page.compass.towards.${EIGHTHS[eighthOf((this.heading() + turn) * DEG)]}`) })
    const angle = Math.round(Math.abs(turn) * DEG)
    return t('relief_repair.turn.by', { angle: count(angle) })
  }

  /** How far each plant or object of a group stands from its nearest neighbour, on average (m). */
  private apart(): number {
    const holding = this.holding!
    const at = holding.own.slice(0, 60).map((item) => holding.place(item.id, item.middle))
    const nearest = at.map((p, i) => Math.min(...at.flatMap((q, k) => (k === i ? [] : [Math.hypot(p.x - q.x, p.y - q.y)]))))
    return Math.round((nearest.reduce((sum, d) => sum + d, 0) / nearest.length) * 10) / 10
  }

  /** The land whose water comes to a pond, a swale or a ditch where it lies now. */
  private catchment({ shape }: Extract<Look, { is: 'water' }>): Catchment | null {
    const drain = this.host.drain()
    if (!drain) return null
    const cells = drain.under(shape.points, shape.kind === 'pond', shape.kind === 'pond' ? 0 : WORKS[shape.kind].width_m)
    const key = `${cells.length} ${cells[0]} ${cells[cells.length >> 1]} ${cells[cells.length - 1]}`
    if (this.gathered?.key !== key) this.gathered = { key, catchment: drain.upstream(cells) }
    return this.gathered.catchment
  }

  // ---- Images ---------------------------------------------------------------------------------------

  step(now: number): boolean {
    let more = false
    if (this.wet?.since != null) {
      if (now - this.wet.since > FADE_MS) this.wet = null
      more = true
    }
    if (this.stirred && this.doing && this.doing.is !== 'circle' && this.holding) {
      this.stirred = false
      const shade = now - this.shadeAt > SHADE_MS
      if (shade) this.shadeAt = now
      this.shadeDue = !shade
      this.land.carry(this.holding.place, this.holding.turn, shade)
      this.told = false
    } else if (this.shadeDue && this.doing && this.holding) {
      // The hand rests: its shade joins it.
      if (now - this.shadeAt > SHADE_MS) {
        this.shadeDue = false
        this.shadeAt = now
        this.land.carry(this.holding.place, this.holding.turn, true)
      } else {
        more = true
      }
    }
    if (this.holding && !this.told && !this.settling) this.tell()
    return more
  }

  paint(paper: Paper, drawings: Drawings, sight: Sight, now: number) {
    const { holding, doing, wet } = this
    if (wet) {
      const alpha = wet.since == null ? 1 : Math.max(0, 1 - (now - wet.since) / FADE_MS)
      for (const look of wet.looks) this.lay(paper, drawings, look, alpha)
    }
    if (doing?.is === 'circle') return this.paintCircle(paper, doing)
    if (!holding) return
    if (doing) {
      this.ring = this.ring && { ...this.ring, grips: [] }
      this.paintMoving(paper, drawings, sight, holding, doing)
    } else if (!this.settling) {
      this.paintHeld(paper, drawings, sight, holding)
    }
    paintCloses(paper, sight, this.closes, (p) => this.laid(p), metres)
  }

  /** In full, as it will lie. */
  private lay(paper: Paper, drawings: Drawings, look: Look, alpha = 1, words = false) {
    switch (look.is) {
      case 'water': return drawings.work(paper, look.shape, alpha)
      case 'path': return drawings.path(paper, look.shape, alpha)
      case 'building': return void drawings.shelter(paper, look.shape, words ? this.host.words : null, alpha)
      case 'area': return paper.area([drawings.up(look.ring)], { color: look.leaf ? LEAF_LIGHT : EARTH, alpha: 0.32 * alpha, rim: 10, edge: { color: look.leaf ? LEAF_LIGHT : EARTH, width: 2.4, alpha, edge: 2 }, square: look.ring.length <= 8 })
      case 'line': return paper.line(drawings.up(look.line), { color: look.color, width: 4, metres: look.width, alpha, edge: 2.4 })
      case 'spot': return void (look.ring && drawings.outline(paper, look.ring))
      case 'plant':
    }
  }

  private paintMoving(paper: Paper, drawings: Drawings, sight: Sight, holding: Holding, doing: Doing) {
    const alone = holding.own.length === 1
    const { act } = holding
    if (this.gathered?.catchment && alone) drawings.wash(paper, this.gathered.catchment)
    // Where it was, in dashes.
    if (!holding.still) for (const { lines, standing, own } of holding.items) if (own) for (const line of lines.slice(0, 2)) drawings.trace(paper, standing ? line : line.length > 1 ? line : [line[0]], 0.8)
    for (const item of holding.items) {
      const look = this.looks.get(item.id)
      if (!look) continue
      if (look.is === 'plant') this.halo(paper, drawings, item, look, alone && item.own)
      else this.lay(paper, drawings, look, 1, alone)
      if (look.is === 'spot') this.front(paper, look)
    }
    if (act.is === 'moved' && (doing.is === 'carry' || doing.is === 'nudge')) {
      const from = alone ? act.grab : holding.pivot
      this.tape(paper, drawings, sight, from, { x: from.x + act.pose.dx, y: from.y + act.pose.dy })
    }
    if (doing.is === 'pull' && act.is === 'shaped') {
      const outline = { line: act.line, closed: doing.outline.closed, square: doing.outline.square }
      for (const p of outline.square || outline.line.length <= 14 ? outline.line : []) paper.dot(this.laid(p), 4, PENCIL)
    }
    if (act.is === 'sized') {
      const [{ middle, feature }] = holding.own
      // As wide as it will stand, over the tank that waits as it was.
      paper.ring(drawings.up(ringAround(middle, tankAcross(feature.properties, act.litres) / 2, 40)), { color: WATER, width: 3, edge: 2.6 })
    }
    if (this.ring && (doing.is === 'turn' || doing.is === 'spread' || doing.is === 'size')) {
      const { at, radius } = this.ring
      paper.circle(at, radius, { color: PENCIL, width: 1.8, dash: [3, 6], edge: 2 })
    }
  }

  /** How far it has come, metre by metre as on a tape. */
  private tape(paper: Paper, drawings: Drawings, sight: Sight, from: Spot, to: Spot) {
    const far = Math.hypot(to.x - from.x, to.y - from.y)
    if (far < 0.05) return
    const held = Math.abs(far - Math.round(far * 10) / 10) < 1e-6
    const [a, b] = drawings.up([from, to])
    const steps = Math.max(1, Math.ceil(far / 2))
    const line = drawings.up(Array.from({ length: steps + 1 }, (_, k) => ({ x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps })))
    paper.line(line, { color: PENCIL, width: held ? 2.6 : 1.8, dash: held ? undefined : [2, 6], edge: 2.6 })
    if (sight.metre(b) >= 14 && far <= 60) for (let m = 1; m <= far + 1e-6; m++) paper.dot(this.laid({ x: from.x + ((to.x - from.x) * m) / far, y: from.y + ((to.y - from.y) * m) / far }), 2, PENCIL)
    paper.dot(a, 3.5, PAPER)
    if (held) paper.dot(b, 5, PENCIL)
  }

  private halo(paper: Paper, drawings: Drawings, item: Item, look: Extract<Look, { is: 'plant' }>, whole: boolean) {
    const year = this.year
    if (whole) {
      const [one] = this.fits([item])
      return drawings.halo(paper, look.plant, [look.at], year, { level: () => levelOf(one?.fit ?? null), words: this.host.words })
    }
    const wide = sizeAt(look.plant, Math.max(0, year - look.plant.start))?.spread ?? 1
    paper.ring(drawings.up(ringAround(look.at, Math.max(0.2, wide / 2), 24)), { color: item.own ? LEAF_LIGHT : PAPER, width: 2.4, edge: 2 })
  }

  private front(paper: Paper, { at, front }: Extract<Look, { is: 'spot' }>) {
    if (front) paper.arrow(this.laid(at), this.laid(front), { color: PENCIL, width: 2.4, edge: 2.4 })
  }

  private paintHeld(paper: Paper, drawings: Drawings, sight: Sight, holding: Holding) {
    const alone = holding.own.length === 1
    if (this.gathered?.catchment && alone && this.looks.get(holding.own[0].id)?.is === 'water') drawings.wash(paper, this.gathered.catchment, 0.6)
    for (const item of holding.own) {
      const look = this.looks.get(item.id)
      if (!look) continue
      const pencil = { color: PENCIL, width: 2.2, edge: 2.6 }
      if (look.is === 'plant') this.halo(paper, drawings, item, look, alone)
      else if (look.is === 'path' && alone) drawings.path(paper, look.shape)
      else if (look.is === 'spot') { if (look.ring) paper.line(drawings.up(look.ring), { ...pencil, square: true }, true); else paper.ring(drawings.up(ringAround(look.at, holding.litres == null ? 0.7 : tankAcross(item.feature.properties) / 2 + 0.12, 24)), pencil); this.front(paper, look) }
      else paper.line(drawings.up(pointsOf(look)), { ...pencil, square: look.is === 'building' }, look.is === 'building' || look.is === 'area' || (look.is === 'water' && look.shape.kind === 'pond'))
    }
    const ring = this.ring = this.ringOf(sight, holding)
    if (!ring) return
    paper.circle(ring.at, ring.radius, { color: PENCIL, width: 1.6, dash: [3, 7], edge: 2 })
    for (const { px, grip } of ring.grips) paper.knob(px, grip.is === 'side' ? 5 : 7.5, grip.is === 'side' ? PAPER : WATER, null)
    if (ring.knobs.turn) paper.knob(ring.knobs.turn, KNOB_PX, PAPER, 'turn')
    if (ring.knobs.spread) paper.knob(ring.knobs.spread, KNOB_PX, PAPER, 'spread')
    if (ring.there) paper.knob(ring.at, KNOB_PX + 4, PAPER, 'carry')
  }

  /** The ring goes around what one holds; around the place one touched when it is too large. */
  private ringOf(sight: Sight, holding: Holding): (RingAt & { there: boolean }) | null {
    const points: Px[] = []
    const year = this.land.year()
    for (const item of holding.own) {
      const look = this.looks.get(item.id)
      if (!look) continue
      const foot = this.laid(item.middle)
      const tall = look.is === 'plant' ? standsAt(look.plant, Math.max(0, year - look.plant.start))?.height ?? 0.5 : look.is === 'building' ? look.shape.height : look.is === 'spot' ? 1 : 0
      const above = tall ? sight.above(foot, tall) : null
      if (above) points.push(above)
      for (const p of pointsOf(look)) { const px = sight.at(this.laid(p)); if (px) points.push(px) }
    }
    if (!points.length) return null
    const [x, y] = [points.map((p) => p.x), points.map((p) => p.y)]
    const box = { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }
    let at: Px = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
    let radius = Math.hypot(box.right - box.left, box.bottom - box.top) / 2 + 14
    const there = radius > RING_MAX
    if (there) {
      const touched = this.touch ? sight.at(this.laid(this.touch)) : null
      if (touched && touched.x > 0 && touched.x < sight.width && touched.y > 0 && touched.y < sight.height) at = touched
      radius = RING_THERE
    }
    radius = Math.max(RING_MIN, radius)
    const room = this.host.room()
    // Never out of the picture: the ring of something half hidden comes back to the edge.
    if (at.x < -60 || at.x > sight.width + 60 || at.y < -60 || at.y > sight.height + 60) return null
    // Its knobs under it, off the buttons; above when a panel of the page would be over them.
    const low = at.y + Math.sin(Math.PI / 4) * radius + KNOB_PX + 4
    const side = low > room.bottom || (at.y - radius - AROUND_PX < room.top && at.y + radius + AROUND_PX < room.bottom) ? -1 : 1
    const knob = (angle: number): Px => ({ x: at.x + Math.cos(angle) * (radius + 2), y: at.y + side * Math.sin(angle) * (radius + 2) })
    const outline = holding.outline
    return {
      at, radius, there, grips: outline ? this.gripsOf(outline, sight) : [],
      knobs: { turn: holding.turns ? knob(Math.PI / 4) : null, spread: holding.own.length > 1 || holding.litres != null ? knob((3 * Math.PI) / 4) : null },
    }
  }

  private gripsOf(outline: Outline & { level: boolean }, sight: Sight): RingAt['grips'] {
    const { line } = outline
    const grips = outline.level ? [0, line.length - 1].map((index): Grip => ({ is: 'corner', index, at: line[index] })) : gripsOf(outline)
    const kept: RingAt['grips'] = []
    // Corners before the places between them, and only where there is room for a finger.
    for (const grip of [...grips].sort((a, b) => Number(a.is === 'side') - Number(b.is === 'side'))) {
      const px = sight.at(this.laid(grip.at))
      if (px && (grip.is === 'corner' && line.length <= 6 || kept.every((one) => between(one.px, px) >= GRIPS_PX))) kept.push({ px, grip })
    }
    return kept
  }

  private paintCircle(paper: Paper, { trail, spots, caught }: Extract<Doing, { is: 'circle' }>) {
    paper.fillTrail(trail, LEAF_LIGHT, 0.16)
    paper.trail(trail, { color: PENCIL, width: 2.6, dash: [8, 6], edge: 2.6 })
    const mine = new Set(caught)
    for (const { id, px } of spots) if (mine.has(id)) paper.mark(px[0])
  }

  cursor(px: Px): string {
    const { ring } = this
    if (!ring || !this.holding) return this.state.circles ? 'crosshair' : ''
    const { turn, spread } = ring.knobs
    if ([turn, spread].some((knob) => knob && between(knob, px) <= REACH.mouse + 4) || ring.grips.some((one) => between(one.px, px) <= REACH.mouse)) return 'grab'
    return this.inRing(px) ? 'move' : ''
  }
}

/** « Baissière de 57 m », and its figures. */
const named = (note: Made['note']): Lines => madeLines({ note, ink: { kind: 'water', key: 'water' } })

const EIGHTHS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
const angleOf = (p: Px, centre: Px) => Math.atan2(p.y - centre.y, p.x - centre.x)

/** One element alone, moved as it is: what goes along in a copy. */
class HoldingOf {
  private readonly holding: Holding
  constructor(land: StrokeLand, feature: MapFeature) { this.holding = new Holding(land, [], [feature]) }
  moved(pose: Pose): Geometry {
    this.holding.set({ is: 'moved', pose, grab: this.holding.pivot })
    return this.holding.geometryOf(this.holding.own[0])
  }
}
