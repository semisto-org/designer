// The hand of the first hour on a land: it touches a parcel, goes round the
// land, pulls a corner, points at the house, at the walnut, follows the hedge.
// An empty hand like the one that repairs (relief/repair), lent to StrokeHand
// for as long as the notebook of the start is open. It says what was meant;
// StartGuest does it.

import type { FreeHand, FreeHost } from '../stroke/free.ts'
import { LEAF, LEAF_LIGHT, PAPER, PENCIL } from '../stroke/colours.ts'
import type { Spot } from '../stroke/drain.ts'
import type { Drawings } from '../stroke/drawings.ts'
import type { Role } from '../stroke/handRules.ts'
import type { GroundSpot } from '../stroke/land.ts'
import type { Paper } from '../stroke/paper.ts'
import { between, closeWithin, Stroke, tapWithin, travelOf, type PointerKind, type Px } from '../stroke/recognise.ts'
import type { Sight, Spot3 } from '../stroke/sight.ts'
import { cornersOf, crossesAt, crossesItself, draped, flatArea, gripAt, pulled, redrawn, thinned, without, type Corner, type Grip, type Place, type Shape } from './outline.ts'
import type { Tool } from './session.ts'

/** A corner is caught from this far (px): a finger hides what it touches. */
const CORNER_PX = { mouse: 16, pen: 20, touch: 26 } as const
const SIDE_PX = { mouse: 10, pen: 12, touch: 16 } as const
/** Nearer than this, corners share one handle: closer in, each has its own (px). */
const KNOBS_APART = 26
/** The line lies on the ground with a point every so often (m). */
const DRAPE_M = 4
/** How much a hand trembles (px): what it draws is that much simpler. */
const TREMOR_PX = 5
/** A long stroke that stops this near its start has come round (px). */
const SHORT_OF_IT_PX = 48
/** The walls of a shed (m²). */
const LEAST_WALLS_M2 = 6

/**
 * `edge`: there is no relief there; `cut`: the outline went past it and stops at its edge.
 * `eight`: the way round goes over itself, drawn at once; `knot`: in several goes, the last one can be taken back.
 */
export type Hint = 'crossed' | 'edge' | 'cut' | 'small' | 'eight' | 'knot' | 'from_outline' | 'three_left'
/** What the hand is in the middle of: said beside the outline, at each image. */
export type Doing = { shape: Shape | null; open: number; corner: Place | null }

/** What the page answers to it, and does with what it meant. */
export type StartWork = {
  tool: () => Tool
  /** The outline as it stands; null when it is not the outline's turn. */
  outline: () => Shape | null
  /** The outline the land wears when it is not to be drawn, where the ground itself is too coarse to carry a line. */
  worn: () => Shape | null
  drawn: (shape: Shape, how: 'around' | 'corner' | 'side' | 'added' | 'taken') => void
  /** A parcel, a roof, a tree pointed at. */
  pointed: (event: PointerEvent, spot: GroundSpot) => void
  walls: (corners: Corner[]) => void
  hedge: (line: Spot[]) => void
  /** Waiting for an answer about this spot. */
  asking: () => Spot | null
  hint: (hint: Hint | null) => void
  doing: (doing: Doing) => void
  /** What the notebook speaks of, circled on the land. */
  circled: () => { at: Spot; metres: number; words: string } | null
  /** A length, as the page writes it. */
  metres: (m: number) => string
}

type Pull = { grip: Grip; from: Shape; now: Shape; off: Px; start: Px; pointer: PointerKind; moved: boolean }
/** `past`: some of it was drawn past the edge of the relief, where no point can be kept. */
type Drawing = { stroke: Stroke; line: Spot[]; past: boolean }

export class StartHand implements FreeHand {
  private readonly host: FreeHost
  private readonly work: StartWork
  private pull: Pull | null = null
  private drawing: Drawing | null = null
  private tap: { start: Px; pointer: PointerKind; gone: boolean } | null = null
  /** The way round, stroke by stroke, as long as it is open. */
  private way: Spot[][] = []
  /** Some of the way went past the relief. */
  private past = false
  private corner: Place | null = null
  private laid = new WeakMap<Corner[], Spot3[]>()

  constructor(host: FreeHost, work: StartWork) {
    this.host = host
    this.work = work
  }

  get busy(): boolean { return this.pull != null || this.drawing != null || this.way.length > 0 }
  get showing(): boolean { return this.shape != null || this.work.worn() != null || this.busy || this.work.asking() != null || this.work.circled() != null }

  private get shape(): Shape | null { return this.pull?.now ?? this.work.outline() }

  // ---- The pointers ----------------------------------------------------------------------

  down(event: PointerEvent, role: Role, px: Px) {
    const tool = this.work.tool()
    const pointer = kindOf(event)
    const shape = this.work.outline()
    this.tap = { start: px, pointer, gone: false }
    if (shape?.length && !this.way.length) {
      const grip = this.gripUnder(px, pointer, shape)
      if (grip) {
        const at = this.pxOf(grip.at) ?? px
        this.pull = { grip, from: shape, now: shape, off: { x: at.x - px.x, y: at.y - px.y }, start: px, pointer, moved: false }
        if (grip.is === 'corner') this.choose(grip.place)
        return 'hold' as const
      }
    }
    if (tool === 'around' || tool === 'walls' || tool === 'hedge' || (tool === 'parcels' && role === 'point')) {
      const at = this.host.land.groundPoint(event)
      this.drawing = { stroke: new Stroke(pointer, px, event.timeStamp), line: at ? [spotOf(at)] : [], past: false }
      this.work.hint(null)
      return 'hold' as const
    }
    return tool ? 'watch' as const : 'leave' as const
  }

  move(event: PointerEvent, px: Px) {
    if (this.tap && between(this.tap.start, px) > tapWithin(this.tap.pointer)) this.tap.gone = true
    if (this.pull) return this.pullTo(event, px, this.pull)
    const { drawing } = this
    if (!drawing) return
    for (const one of event.getCoalescedEvents?.() ?? [event]) this.draw(drawing, one)
    this.draw(drawing, event)
    this.tell()
  }

  private draw(drawing: Drawing, event: PointerEvent) {
    const { stroke, line } = drawing
    // Coalesced points are given on the page; the stroke is read where the sheet is.
    const box = this.host.surface.getBoundingClientRect()
    if (!stroke.add({ x: event.clientX - box.left, y: event.clientY - box.top }, event.timeStamp)) return
    const at = this.host.land.groundPoint(event)
    if (at) return void line.push(spotOf(at))
    if (!drawing.past) this.work.hint('edge')
    drawing.past = true
  }

  private pullTo(event: PointerEvent, px: Px, pull: Pull) {
    if (!pull.moved && between(pull.start, px) < tapWithin(pull.pointer)) return
    pull.moved = true
    const to = this.host.land.groundPoint({ clientX: event.clientX + pull.off.x, clientY: event.clientY + pull.off.y })
    if (!to) return this.work.hint('edge')
    pull.now = pulled(pull.from, pull.grip, to)
    const index = pull.grip.is === 'corner' ? pull.grip.place.index : pull.grip.place.index + 1
    this.corner = { ...pull.grip.place, index }
    this.work.hint(crossesAt(pull.now, this.corner) ? 'crossed' : null)
    this.tell()
  }

  up(event: PointerEvent, px: Px) {
    const { pull, drawing, tap } = this
    this.pull = this.drawing = this.tap = null
    if (pull) return this.setDown(pull)
    if (drawing) return this.lift(event, px, drawing)
    if (tap && !tap.gone) this.point(event)
    this.tell()
  }

  private setDown({ grip, now, moved, from }: Pull) {
    if (!moved) {
      // A side touched is a corner more, with the parcels in hand too: which of the two beside it was meant, nobody can say.
      if (grip.is === 'side') {
        this.corner = { ...grip.place, index: grip.place.index + 1 }
        this.work.drawn(pulled(from, grip, grip.at), 'added')
      }
      return this.tell()
    }
    const crossed = this.corner && crossesAt(now, this.corner)
    if (crossed) {
      if (grip.is === 'side') this.corner = null
      this.work.hint('crossed')
    } else {
      this.work.hint(null)
      this.work.drawn(now, grip.is === 'corner' ? 'corner' : 'side')
    }
    this.tell()
  }

  /** A tap that is not the outline's: what stands there is meant. */
  private point(event: PointerEvent) {
    this.choose(null)
    const spot = this.host.land.groundPoint(event)
    if (spot) this.work.pointed(event, spot)
    else this.work.hint('edge')
  }

  private lift(event: PointerEvent, px: Px, { stroke, line, past }: Drawing) {
    const tool = this.work.tool()
    const { reading, points, pointer } = stroke
    const metre = this.metresOfPx(line[line.length - 1])
    const tremor = Math.max(0.3, TREMOR_PX * metre)
    if (tool === 'hedge') {
      if (reading === 'tap' || line.length < 2) this.way.push(line.slice(-1))
      const all = [...this.way.flat(), ...(reading === 'tap' ? [] : thinned(line, tremor))]
      if (all.length > 1) { this.way = []; this.work.hedge(all) }
      return this.tell()
    }
    if (reading === 'tap') {
      if (tool === 'parcels') return this.point(event)
      return this.addCorner(px, line, pointer)
    }
    // Drawn past the relief from end to end: said already, nothing to keep.
    if (!line.length) return this.tell()
    const walls = tool === 'walls'
    const shape = walls ? null : this.work.outline()
    if (shape?.length && !this.way.length && reading !== 'loop') {
      const again = redrawn(shape, line, closeWithin(pointer) * metre, tremor)
      this.choose(null)
      if (again) this.work.drawn(again, 'side')
      if (past) this.work.hint(again ? 'cut' : 'edge')
      else if (!again) this.work.hint('from_outline')
      return this.tell()
    }
    this.way.push(line)
    this.past ||= past
    if (reading === 'loop' && this.way.length === 1 || this.closes(points[points.length - 1], pointer, true)) this.close(tremor)
    this.tell()
  }

  /** Corner by corner, or on from where the last stroke stopped. */
  private addCorner(px: Px, line: Spot[], pointer: PointerKind) {
    if (this.work.tool() === 'around' && this.work.outline()?.length && !this.way.length) { this.choose(null); return this.tell() }
    if (!line.length) return this.work.hint('edge')
    if (this.closes(px, pointer)) this.close(0)
    else this.way.push(line.slice(0, 1))
    this.tell()
  }

  /** Back where the way began; a long stroke may stop a little short of it, as on paper. */
  private closes(px: Px, pointer: PointerKind, drawn = false): boolean {
    const way = this.way.flat()
    const start = way[0] && this.pxOf(way[0])
    if (!start || way.length < 3) return false
    const travel = travelOf(way.flatMap((p) => this.pxOf(p) ?? []))
    const within = Math.max(closeWithin(pointer), drawn ? Math.min(SHORT_OF_IT_PX, travel * 0.06) : 0)
    return travel > 60 && between(start, px) <= within
  }

  /** The way round, closed; `tremor` 0 keeps every corner that was tapped. */
  close(tremor = Math.max(0.3, TREMOR_PX * this.metresOfPx(this.way[0]?.[0]))) {
    const walls = this.work.tool() === 'walls'
    const taps = this.way.every((stroke) => stroke.length === 1)
    const way = this.way.flat()
    const corners = cornersOf(way, taps ? 0.05 : tremor || Math.max(0.3, TREMOR_PX * this.metresOfPx(this.way[0]?.[0])), walls ? LEAST_WALLS_M2 : undefined)
    const [crossed, several, past] = [crossesItself(way), this.way.length > 1, this.past]
    // Drawn in several goes, only the last one is to be taken back.
    if (!crossed || !several) { this.way = []; this.past = false }
    this.choose(null)
    if (crossed) this.work.hint(several ? 'knot' : 'eight')
    else if (!corners) this.work.hint('small')
    else if (walls) this.work.walls(corners)
    else this.work.drawn([[corners]], 'around')
    if (past && corners && !crossed && !walls) this.work.hint('cut')
    this.tell()
  }

  cancel() {
    this.pull = this.drawing = this.tap = null
    this.tell()
  }

  /** The way round goes back stroke by stroke. */
  takeBack(): boolean {
    if (!this.way.length) return false
    this.way.pop()
    if (!this.way.length) this.past = false
    this.work.hint(null)
    this.tell()
    return true
  }

  /** Another tool, another page: what was begun is left. */
  forget() {
    this.way = []
    this.past = false
    this.pull = this.drawing = null
    this.choose(null)
    this.tell()
    this.host.ask()
  }

  // ---- The corner chosen -------------------------------------------------------------------

  private choose(corner: Place | null) {
    this.corner = corner
    this.work.hint(null)
    this.tell()
  }

  takeCorner() {
    const shape = this.work.outline()
    if (!shape || !this.corner) return
    const less = without(shape, this.corner)
    this.choose(null)
    if (less) this.work.drawn(less, 'taken')
    else this.work.hint('three_left')
    this.host.ask()
  }

  get chosen(): Corner | null { return this.corner && !this.pull ? this.work.outline()?.[this.corner.polygon]?.[this.corner.ring]?.[this.corner.index] ?? null : null }

  key(event: KeyboardEvent): boolean {
    if (event.key === 'Escape' && (this.way.length || this.corner)) {
      if (this.way.length) this.forget()
      else this.choose(null)
      return true
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.corner) { this.takeCorner(); return true }
    if (event.key === 'Enter' && this.way.flat().length > 2) { this.close(); return true }
    return false
  }

  cursor(px: Px): string {
    const shape = this.work.outline()
    if (shape?.length && !this.way.length && this.gripUnder(px, 'mouse', shape)) return 'grab'
    const tool = this.work.tool()
    return tool === 'around' || tool === 'walls' || tool === 'hedge' ? 'crosshair' : tool ? 'pointer' : ''
  }

  handles(): Px[] {
    const at = this.chosen
    const px = at && this.pxOf(at)
    return px ? [px] : []
  }

  landed() { this.laid = new WeakMap() }
  /** Rings that wait for an answer breathe. */
  step(): boolean { return this.work.asking() != null && !this.host.calm }

  /** What is under way, for the notebook. */
  private tell() {
    const line = this.drawing?.line ?? []
    const way = [...this.way.flat(), ...line]
    const round = way.length > 2 && this.work.tool() !== 'hedge' ? [[way]] : null
    this.work.doing({ shape: this.pull?.moved ? this.pull.now : round && flatArea(way) > 1 ? round : null, open: this.way.flat().length, corner: this.corner })
  }

  // ---- From the ground to the screen ---------------------------------------------------------

  private pxOf(at: Spot): Px | null { return this.host.sight()?.at(this.raised(at)) ?? null }
  private raised(at: Spot): Spot3 { return { x: at.x, y: at.y, z: this.host.land.altitude(at) } }
  private metresOfPx(at: Spot | undefined): number {
    const metre = at && this.host.sight()?.metre(this.raised(at))
    return metre ? 1 / metre : 0.5
  }

  /** What is nearest under the hand, measured on the screen: far away, corners are closer to one another. */
  private gripUnder(px: Px, pointer: PointerKind, shape: Shape): Grip | null {
    const sight = this.host.sight()
    if (!sight) return null
    let near: { place: Place; at: Spot; away: number } | null = null
    shape.forEach((rings, polygon) => rings.forEach((ring, r) => ring.forEach((at, index) => {
      const p = sight.at(this.raised(at))
      const away = p ? between(p, px) : Infinity
      if (away <= CORNER_PX[pointer] && away < (near?.away ?? Infinity)) near = { place: { polygon, ring: r, index }, at, away }
    })))
    if (near) return { is: 'corner', metres: 0, ...(near as { place: Place; at: Spot }) }
    const box = this.host.surface.getBoundingClientRect()
    const ground = this.host.land.groundPoint({ clientX: px.x + box.left, clientY: px.y + box.top })
    const side = ground && gripAt(shape, ground, 60 * this.metresOfPx(ground))
    const on = side && sight.at(this.raised(side.at))
    return side?.is === 'side' && on && between(on, px) <= SIDE_PX[pointer] ? side : null
  }

  // ---- On the paper ----------------------------------------------------------------------------

  private on(ring: Corner[], drawings: Drawings): Spot3[] {
    let laid = this.laid.get(ring)
    if (!laid) this.laid.set(ring, (laid = drawings.up(draped(ring, DRAPE_M))))
    return laid
  }

  paint(paper: Paper, drawings: Drawings, sight: Sight, now: number) {
    const { shape, pull } = this
    for (const ring of shape?.length ? [] : this.work.worn()?.flat() ?? []) paper.line(this.on(ring, drawings), { color: LEAF, width: 2.6, edge: 3, square: true }, true)
    if (shape?.length) {
      for (const rings of shape) {
        const laid = rings.map((ring) => this.on(ring, drawings))
        paper.area(laid, { color: LEAF_LIGHT, alpha: pull ? 0.1 : 0.16, square: true }, true)
        laid.forEach((ring) => paper.line(ring, { color: pull?.moved ? PENCIL : LEAF, width: 2.6, edge: 3, square: true, alpha: pull?.moved ? 0.7 : 1 }, true))
      }
      if (pull?.moved && this.corner) this.paintPulled(paper, drawings, shape, this.corner)
      this.paintKnobs(paper, sight, shape)
    }
    this.paintWay(paper, drawings, sight)
    const asking = this.work.asking()
    if (asking) {
      const px = sight.at(this.raised(asking))
      const beat = this.host.calm ? 0.5 : (now % 1100) / 1100
      if (px) {
        paper.circle(px, 9, { color: LEAF, width: 2.4, edge: 2 })
        paper.circle(px, 10 + beat * 20, { color: LEAF, width: 2, alpha: 1 - beat })
      }
    }
    const circled = this.work.circled()
    if (circled) {
      const ring = drawings.up(Array.from({ length: 33 }, (_, i) => {
        // A pencil's circle goes a little past its start and never quite meets it.
        const angle = (i / 32) * 2 * Math.PI * 1.06 - 2.2
        const r = circled.metres * (1 + 0.035 * Math.sin(angle * 2.3) + i * 0.0018)
        return { x: circled.at.x + Math.cos(angle) * r, y: circled.at.y + Math.sin(angle) * r }
      }))
      paper.line(ring, { color: PENCIL, width: 3, edge: 3 })
      paper.beside(circled.words, ring[6], drawings.up([circled.at])[0], PENCIL)
    }
  }

  /** The two sides that follow the hand, in pencil, with what they measure. */
  private paintPulled(paper: Paper, drawings: Drawings, shape: Shape, { polygon, ring, index }: Place) {
    const corners = shape[polygon][ring]
    const [before, at, after] = [corners[(index - 1 + corners.length) % corners.length], corners[index], corners[(index + 1) % corners.length]]
    for (const end of [before, after]) {
      paper.line(drawings.up(draped([at, end], DRAPE_M, false)), { color: PENCIL, width: 3, edge: 3, dash: [9, 6], square: true })
      const [middle, next] = drawings.up([{ x: (at.x + end.x) / 2, y: (at.y + end.y) / 2 }, end])
      paper.aside(this.work.metres(Math.hypot(at.x - end.x, at.y - end.y)), middle, next, PENCIL)
    }
  }

  private paintKnobs(paper: Paper, sight: Sight, shape: Shape) {
    const shown: Px[] = []
    const { corner } = this
    const held = corner && shape[corner.polygon]?.[corner.ring]?.[corner.index]
    const hand = held && sight.at(this.raised(held))
    if (hand) shown.push(hand)
    for (const at of shape.flat(2)) {
      const px = at === held ? null : sight.at(this.raised(at))
      if (!px || px.x < 0 || px.y < 0 || px.x > sight.width || px.y > sight.height || shown.some((other) => between(other, px) < KNOBS_APART)) continue
      shown.push(px)
      paper.knob(px, 6.5, PAPER, null)
    }
    if (hand) paper.knob(hand, 11, this.pull ? LEAF : PAPER, this.pull ? null : 'carry')
  }

  private paintWay(paper: Paper, drawings: Drawings, sight: Sight) {
    const line = [...this.way.flat(), ...(this.drawing?.line ?? [])]
    if (!line.length) return
    const laid = drawings.up(draped(line, DRAPE_M, false))
    if (laid.length > 1) paper.line(laid, { color: PENCIL, width: 3.2, edge: 3, square: true })
    const [start, tip] = [sight.at(laid[0]), sight.at(laid[laid.length - 1])]
    if (!start || !tip) return
    for (const stroke of this.way) if (stroke.length === 1) { const px = sight.at(this.raised(stroke[0])); if (px) paper.knob(px, 6, PAPER, null) }
    if (this.work.tool() === 'hedge' || line.length < 3) return
    const near = between(start, tip) <= closeWithin(this.drawing?.stroke.pointer ?? 'touch') && travelOf(laid.flatMap((p) => sight.at(p) ?? [])) > 60
    paper.line([laid[laid.length - 1], laid[0]], { color: PENCIL, width: 1.6, dash: [3, 7], alpha: 0.75 })
    paper.circle(start, near ? 15 : 11, { color: near ? LEAF : PENCIL, width: near ? 4 : 2, edge: 2 })
  }
}

const kindOf = (event: PointerEvent): PointerKind => (event.pointerType === 'pen' ? 'pen' : event.pointerType === 'touch' ? 'touch' : 'mouse')
const spotOf = ({ x, y }: GroundSpot): Spot => ({ x, y })
