import clsx from 'clsx'
import { Pencil } from 'lucide-react'
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { linesOf } from '@/relief/arrange'
import type { ReliefController } from '@/relief/controller'
import { toGrid } from '@/relief/grid'
import { managedSize, sizeAt } from '@/relief/growth'
import type { Keeper } from '@/relief/keep/keeper'
import type { StrokeHand } from '@/relief/stroke/hand'
import type { Sight, Spot3 } from '@/relief/stroke/sight'
import { flagsInSight, liftsOf, type Flag } from '@/relief/walk/near.ts'
import { Glide } from '@/relief/walk/page/glide.ts'
import type { MapFeature } from '@/types'
import { accepted, circleAt, grownIn, middleOf, nextAfter, refused, treeSketch } from './proposalsModel.ts'
import type { Whose, WhoseAi } from './whose.ts'
import './proposals.css'

export type ProposalsHandle = { decide: (feature: MapFeature, accept: boolean) => void }

type Props = {
  ref?: Ref<ProposalsHandle>
  hand: StrokeHand
  keeper: Keeper
  controller: RefObject<ReliefController | null>
  /** Those of the idea shown. */
  proposals: readonly MapFeature[]
  nameOf: (feature: MapFeature) => string
  whose: WhoseAi
  /** What is in hand: its own ring is around it. */
  held: readonly number[]
  /** Drawing or carrying: the marks step back. */
  quiet: boolean
  /** The top of the land is free for their number. */
  room: boolean
  take: (id: number | null) => void
  say: (text: string) => void
}

/** More than this many and each keeps only its pencil: their names would hide the land. */
const NAMED = 12
/** Fewer points for each when there are many. */
const DRAWN_WELL = 40
/** From this close (zoom) a tree one is about to decide on can be judged. */
const NEAR_ZOOM = 19

/** Seen from so far that a metre takes less than this (px), a tag keeps only its pencil: names would hide the garden. */
const FAR_METRE = 5

/** `grown`: the tree as it will stand, drawn in pencil over the stick that is planted. */
type Mark = { id: number; foot: Spot3; tall: number; line: Spot3[]; grown: { height: number; spread: number; trunk: number } | null }

const called = (whose: Whose) => (whose.is === 'theirs' ? whose.name : '')

/** What the AI proposes, on the land: how wide each will stand, in pencil, and its name on a slip. */
export default function Proposals({ ref, hand, keeper, controller, proposals, nameOf, whose, held, quiet, room, take, say }: Props) {
  const glide = useMemo(() => new Glide(() => controller.current, hand.calm), [controller, hand])
  useEffect(() => {
    const off = (event: Event) => { if (event.target instanceof HTMLCanvasElement) glide.stop() }
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('wheel', off, true)
    return () => { glide.stop(); window.removeEventListener('pointerdown', off, true); window.removeEventListener('wheel', off, true) }
  }, [glide])

  /** It comes into the hand, and into sight when it is not: near enough to judge its place. */
  const look = useCallback((feature: MapFeature) => {
    const id = keeper.idOf(feature.properties.id)
    take(id)
    const c = controller.current
    const from = c?.sharedView()
    const [lng, lat] = middleOf(feature)
    const spot = c?.spotOf([lng, lat])
    const px = spot && c!.nameOnScreen(spot)
    const free = hand.clearRoom()
    const seen = px && px.x > free.left + 80 && px.x < free.right - 80 && px.y > free.top + 90 && px.y < free.bottom - 60
    if (from && !(seen && from.zoom >= NEAR_ZOOM - 0.7)) void glide.to({ ...from, center: [lng, lat], zoom: Math.max(from.zoom, NEAR_ZOOM), pitch: Math.min(60, Math.max(45, from.pitch)) })
  }, [controller, glide, hand, keeper, take])

  useImperativeHandle(ref, () => ({
    decide: (feature, accept) => {
      const name = nameOf(feature)
      const next = nextAfter(proposals, feature)
      const token = keeper.do(t(accept ? 'relief_proposals.steps.accepted' : 'relief_proposals.steps.refused', { name }), [accept ? accepted(feature) : refused(feature)])
      if (token) void keeper.outbox.came(token).then((came) => { if (came === 'done' || came === 'waits') say(t(accept ? 'relief_proposals.said.accepted' : 'relief_proposals.said.refused', { name })) })
      if (next) look(next)
      else take(null)
    },
  }), [proposals, nameOf, keeper, look, take, say])

  // ---- Their marks follow each image of the land; at rest nothing is asked.
  const svg = useRef<SVGSVGElement>(null)
  const tags = useRef(new Map<number, HTMLElement>())
  const marks = useRef<{ year: number; list: Mark[] } | null>(null)
  const read = useCallback((): Mark[] => {
    const c = controller.current
    if (!c) return []
    if (marks.current?.year === c.plantYear) return marks.current.list
    const { meta } = hand.land
    const laid = (p: { x: number; y: number }): Spot3 => { const z = hand.land.altitude(p); return { ...p, z: Number.isFinite(z) ? z : 0 } }
    const list = proposals.map((feature): Mark => {
      const { id } = feature.properties
      const lines = linesOf(feature.geometry, (p) => toGrid(meta, p))
      const plant = lines[0].length === 1 ? c.plantOfFeature(id)?.plant : null
      const foot = laid(toGrid(meta, middleOf(feature) as [number, number]))
      const spot = c.selectedSpot(id)
      const around = plant ? circleAt(plant, Math.max(0.6, managedSize(plant).spread / 2), proposals.length > DRAWN_WELL ? 12 : 26) : lines[0].length === 1 ? circleAt(foot, 1.2, 12) : lines[0]
      const now = plant && sizeAt(plant, Math.max(0, c.plantYear - plant.start))
      const then = plant ? grownIn(plant) : null
      const grown = plant && then && (now?.height ?? 0) < then.height * 0.6 ? { ...then, trunk: plant.form === 'tree' ? 0.3 : 0 } : null
      const tall = Math.max(spot ? Math.max(0, spot.altitude - foot.z) : 0, grown?.height ?? 0)
      return { id, foot, tall, line: around.map(laid), grown }
    })
    marks.current = { year: c.plantYear, list }
    return list
  }, [controller, hand, proposals])

  const shown = useMemo(() => proposals.filter((one) => !held.includes(one.properties.id)), [proposals, held])
  const named = shown.length <= NAMED
  // The ring of something else has its own buttons there.
  const aside = quiet || (held.length > 0 && shown.length === proposals.length)
  const [far, setFar] = useState(false)
  useEffect(() => {
    const node = svg.current
    if (!node) return
    marks.current = null
    const sizes = new Map([...tags.current].map(([id, item]) => { const tag = item.querySelector('button'); return [id, [tag?.offsetWidth ?? 0, tag?.offsetHeight ?? 0]] as const }))
    let stood: Flag[] = []
    // Clear of each other, and of what a client wrote there.
    const lift = () => { for (const [id, up] of liftsOf(stood, 140, flagsInSight.boxes)) tags.current.get(id)?.style.setProperty('--lift', `${Math.round(up)}px`) }
    flagsInSight.moved = lift
    const unpin = hand.pin(node as unknown as HTMLElement, (sight: Sight) => {
      let [d, sketch, close] = ['', '', 0]
      stood = []
      const free = hand.room()
      for (const { id, foot, tall, line, grown } of read()) {
        const metre = sight.metre(foot)
        close = Math.max(close, metre)
        const [under, top] = grown ? [sight.at(foot), sight.above(foot, grown.height)] : [null, null]
        if (under && top && !(quiet && held.includes(id))) sketch += treeSketch(under, top, grown!.spread * metre, grown!.trunk)
        // What is in hand has its ring and its card.
        if (held.includes(id)) continue
        const head = sight.above(foot, tall)
        // Behind the panel or the tools at the side, it waits for the land to turn.
        const px = head && head.x > free.left && head.x < free.right ? head : null
        const item = tags.current.get(id)
        if (item) {
          item.style.visibility = px ? 'visible' : 'hidden'
          if (px) {
            item.style.transform = `translate3d(${Math.round(px.x)}px, ${Math.round(px.y)}px, 0)`
            const [width, height] = sizes.get(id) ?? [0, 0]
            stood.push({ id, x: px.x - width / 2, y: px.y, width, height })
          }
        }
        const points = line.map((p) => sight.at(p))
        if (points.every((p) => p)) d += points.map((p, i) => `${i ? 'L' : 'M'}${p!.x.toFixed(1)} ${p!.y.toFixed(1)}`).join('')
      }
      lift()
      for (const path of node.querySelectorAll<SVGPathElement>('path')) path.setAttribute('d', ('sketch' in path.dataset ? sketch : d) || 'M0 0')
      setFar(close < FAR_METRE)
    })
    return () => { unpin(); if (flagsInSight.moved === lift) flagsInSight.moved = null }
  }, [hand, read, named, far, held, quiet])

  if (!proposals.length) return null
  const all = whose.ofAll(proposals.map((one) => one.properties.id))
  return (
    <>
      <svg ref={svg} className={clsx('stroke-keeps proposal-marks z-[5]', quiet && 'opacity-40')} aria-hidden><path className="proposal-paper" /><path className="proposal-pencil" /><path data-sketch="" className="proposal-paper" /><path data-sketch="" className="proposal-lead" /></svg>
      <div className={clsx('stroke-keeps pointer-events-none absolute inset-0 z-[8] overflow-hidden', aside && 'opacity-0 [&_button]:pointer-events-none!')}>
        {shown.map((feature) => {
          const { id } = feature.properties
          const name = nameOf(feature)
          return (
            <div key={id} ref={(item) => { if (item) tags.current.set(id, item); else tags.current.delete(id) }} style={{ visibility: 'hidden' }} className="absolute left-0 top-0" data-proposal={id}>
              <span className="proposal-string" aria-hidden />
              <Button variant="ghost" onClick={() => look(feature)} aria-label={t(`relief_proposals.open.${whose.of(id).is}`, { name, who: called(whose.of(id)) })} title={named && !far ? undefined : name} className={clsx('proposal-tag pointer-events-auto', (!named || far) && 'proposal-tag-small')}>
                <Pencil className="size-4 shrink-0 text-prune-600" aria-hidden />{named && !far && <span className="truncate">{t('relief_proposals.tag', { name })}</span>}
              </Button>
            </div>
          )
        })}
      </div>
      {room && !quiet && !held.length && (
        <Button variant="ghost" onClick={() => look(proposals[0])} className="stroke-keeps proposal-slip absolute! left-(--slip-left,var(--scene-left)) right-(--slip-right,auto) top-(--slip-top) z-[17]">
          <Pencil className="size-5 shrink-0 text-prune-600" aria-hidden />{t(`relief_proposals.slip.${all.is}`, { count: proposals.length, name: called(all) })}
        </Button>
      )}
    </>
  )
}
