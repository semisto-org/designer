import { useEffect, useRef, type RefObject } from 'react'
import { t } from '@/lib/i18n'
import { formatNumber } from '../format.ts'
import type { ReliefController } from '@/relief/controller'
import type { GuestHand } from '@/relief/stroke/StrokeHand'
import type { Shape } from './outline.ts'
import { geometryOf, shapeOf } from './outline.ts'
import type { Spot } from '../stroke/drain.ts'
import type { GroundSpot } from '../stroke/land.ts'
import type { StartKit } from './kit.ts'
import { buildingNear, hedgeState, houseState, treeState, wallsState } from './marks.ts'
import { StartHand, type StartWork } from './StartHand.ts'
import { hedgeHeight, readsTrees, treeAt, type Standing } from './treeAt.ts'
import type { ElementState } from '@/map/editor/steps'
import type { Tool } from './session.ts'

/** Coarser than this, the ground blurs the line it wears (m): the paper draws it. */
const CARRIES_M = 2
/** A finger that means a roof comes down beside it, this far at most (m). */
const BESIDE_M = 4

/** No roof under the finger: there is none, or nobody said yet. */
const HOUSES = { known: 'relief_start.marks.no_house', coming: 'relief_start.marks.houses_coming', late: 'relief_start.marks.houses_failed' } as const

type Props = {
  kit: StartKit
  lent: GuestHand
  controller: RefObject<ReliefController | null>
}

/** The hand of the first hour, lent to the land for as long as its notebook is open: what it means goes to the outline or to the map. */
export default function StartGuest(props: Props) {
  const { kit, lent } = props
  const { hand, keeper, kept, active, said } = lent
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const { meta } = hand.land
    const coarse = meta.cellSizeM > CARRIES_M
    // The same outline gives the same corners: the hand knows them again, and lays them once.
    let known: { boundary: unknown; shape: Shape } | null = null
    const { session, outline } = kit
    const outlined = () => {
      const { boundary } = outline.get().shown
      if (known?.boundary !== boundary) known = { boundary, shape: shapeOf(meta, boundary) }
      return known!.shape
    }
    const put = (state: ElementState, name: string) => { keeper.do(t('undo.labels.create', { name }), [{ is: 'made', id: keeper.fresh(), state }]) }
    const next = (tool: Tool, answer: string | null = null) => { session.take(tool); if (answer) session.set({ answer }) }

    async function parcel(spot: GroundSpot) {
      session.set({ asking: spot, hint: null })
      await outline.touch([spot.lng, spot.lat], ({ label, capakey }, added) => t(`relief_start.outline.steps.${added ? 'parcel' : 'parcel_out'}`, { name: label || capakey }))
      if (session.get().asking === spot) session.set({ asking: null })
    }

    function house(event: PointerEvent, spot: GroundSpot) {
      const view = latest.current.controller.current
      const pick = view?.buildingAt(event)
      const beside = pick ? null : buildingNear(view?.knownBuildings ?? [], meta, spot, BESIDE_M)
      const mine = pick ? pick.featureId ?? pick.drawnId : beside && (beside.drawnId ?? (beside.drawn ? 0 : null))
      if (mine != null) return next('tree', t('relief_start.marks.house_known'))
      const rings = pick?.rings ?? beside?.rings
      if (!rings) return session.set({ answer: t(HOUSES[view?.buildingsAre ?? 'coming']) })
      const model = pick ? pick.source === 'model' : !!beside?.model
      const name = t('relief_start.marks.house_name')
      put(houseState(model ? rings.slice(0, 1) : rings, name), name)
      next('tree')
    }

    function tree(at: Spot, standing: Standing | null) {
      const land = latest.current.controller.current?.standingLand
      put(treeState(meta, at, standing, !land || !readsTrees(land)), t('editor.kinds.existing_tree'))
      next('hedge')
    }

    const work: StartWork = {
      tool: () => session.get().tool,
      outline: () => (session.outlining ? outlined() : null),
      worn: () => (coarse && !session.outlining ? outlined() : null),
      drawn(shape, how) {
        session.set({ hint: null, answer: null })
        // Gone round anew, the land is no longer the parcels it was made of.
        kit.draw(geometryOf(meta, shape), t(`relief_start.outline.steps.${how}`), how === 'around' ? [] : outline.get().shown.parcels)
      },
      pointed(event, spot) {
        session.set({ answer: null, noTree: null })
        const { tool } = session.get()
        if (tool === 'parcels') return void parcel(spot)
        if (tool === 'house') return house(event, spot)
        if (tool !== 'tree') return
        const land = latest.current.controller.current?.standingLand
        if (!land || !readsTrees(land)) return tree(spot, null)
        const standing = treeAt(land, spot)
        if (standing) return tree(spot, standing)
        session.set({ answer: t('relief_start.marks.no_tree'), noTree: { x: spot.x, y: spot.y } })
      },
      walls(corners) {
        const name = t('relief_start.marks.house_name')
        put(wallsState(meta, corners, name), name)
        next('tree')
      },
      hedge(line) {
        const land = latest.current.controller.current?.standingLand
        const top = land && readsTrees(land) ? hedgeHeight(land, line) : null
        put(hedgeState(meta, line, top, !land || !readsTrees(land)), t('editor.kinds.existing_hedge'))
        next(null)
      },
      asking: () => session.get().asking,
      hint: (hint) => session.set({ hint }),
      doing: session.doing,
      circled: () => kit.pinned,
      metres: (m) => `${formatNumber(m)} m`,
    }
    hand.take(null)
    let again = () => {}
    const made = hand.lend((host) => { again = host.ask; return new StartHand(host, work) }) as StartHand
    kit.hand = made
    kit.plant = (at) => tree(at, null)

    // The hand has the outline while it is its turn; the land wears it the rest of the time.
    let tool = session.get().tool
    const shown = () => {
      const state = session.get()
      if (state.tool !== tool) { tool = state.tool; made.forget() }
      latest.current.controller.current?.setBoundary(session.outlining || coarse ? null : outline.get().shown.boundary)
      again()
    }
    shown()
    const quiet = [session.subscribe(shown), outline.subscribe(shown), kit.subscribe(() => again())]
    const view = latest.current.controller.current
    return () => {
      quiet.forEach((stop) => stop())
      hand.lend(null)
      if (kit.hand === made) { kit.hand = null; kit.plant = null }
      session.set({ asking: null })
      if (!view?.disposed) view?.setBoundary(outline.get().shown.boundary)
    }
  }, [hand, keeper, kit])

  // The notebook, which stands outside, knows the hand by this.
  useEffect(() => { kit.lend({ keeper, kept, active, said, onStep: lent.onStep, say: lent.say }) }, [kit, keeper, kept, active, said]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => kit.lend(null), [kit])
  return null
}
