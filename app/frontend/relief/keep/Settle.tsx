import { Hourglass, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { toGrid } from '@/relief/grid'
import { linesOf } from '@/relief/arrange'
import type { Sides, StrokeHand } from '@/relief/stroke/hand'
import { Pinned } from '@/relief/stroke/Pinned'
import type { MapFeature } from '@/types'
import type { Asked, Keeper, KeeperState } from './keeper.ts'
import type { Parcel } from './outbox.ts'

/** At most so many small signs on the land: past that, the count beside « Annuler » says it. */
const SIGNS = 24

/** The spots of an element on the ground, its middle first. */
export function spotsOf(hand: StrokeHand, feature: Pick<MapFeature, 'geometry'>) {
  const { meta } = hand.land
  return linesOf(feature.geometry, (p) => toGrid(meta, p)).flat().map((p) => ({ ...p, z: hand.altitude(p) }))
}

function middleOf(hand: StrokeHand, feature: MapFeature) {
  const spots = spotsOf(hand, feature)
  if (!spots.length) return null
  const mean = (key: 'x' | 'y') => spots.reduce((sum, p) => sum + p[key], 0) / spots.length
  const at = { x: mean('x'), y: mean('y') }
  return { ...at, z: hand.altitude(at) }
}

/** What was done without network, marked where it lies; what someone else changed meanwhile, settled there. */
export function Settle({ hand, keeper, state, elements, nameOf }: {
  hand: StrokeHand
  keeper: Keeper
  state: KeeperState
  elements: MapFeature[]
  nameOf: (feature: MapFeature | undefined) => string
}) {
  const byId = new Map(elements.map((feature) => [feature.properties.id, feature]))
  const signs = state.offline ? [...state.held].flatMap((id) => byId.get(id) ?? []).slice(0, SIGNS) : []

  // One's own version, in pencil, beside theirs which stands there.
  const { asked } = state
  useEffect(() => {
    hand.sketch(asked.flatMap(({ parcel, clash }) => {
      const mine = parcel.whole[clash.id]
      return mine ? linesOf(mine.geometry, (p) => toGrid(hand.land.meta, p)) : []
    }))
    return () => hand.sketch([])
  }, [hand, asked])

  return (
    <>
      {signs.map((feature) => <Sign key={feature.properties.id} hand={hand} feature={feature} />)}
      {asked.map((one) => <Question key={`${one.parcel.token} ${one.clash.id}`} hand={hand} keeper={keeper} asked={one} there={byId.get(one.clash.id)} nameOf={nameOf} />)}
      {state.refused.map((parcel) => <Refusal key={parcel.token} hand={hand} keeper={keeper} parcel={parcel} there={parcel.changes.flatMap((change) => byId.get(change.id) ?? [])[0]} />)}
    </>
  )
}

function Sign({ hand, feature }: { hand: StrokeHand; feature: MapFeature }) {
  const el = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = el.current
    const at = middleOf(hand, feature)
    if (!node || !at) return
    return hand.pin(node, (sight) => {
      const px = sight.at(at)
      node.style.visibility = px ? 'visible' : 'hidden'
      if (px) node.style.transform = `translate3d(${Math.round(px.x)}px, ${Math.round(px.y)}px, 0) translate(-50%, -130%)`
    })
  }, [hand, feature])
  return (
    <span ref={el} role="img" aria-label={t('relief_repair.waiting.mark')} className="stroke-keeps pointer-events-none absolute left-0 top-0 z-10 flex size-7 items-center justify-center rounded-full bg-paper text-humus-700 shadow-[0_2px_6px_rgb(26_26_26/0.3)] ring-1 ring-humus-500">
      <Hourglass className="size-4" aria-hidden />
    </span>
  )
}

/** « geometry », « name », « properties.depth_m »: what both changed, in words. */
function aboutOf(keys: string[]): 'place' | 'name' | 'species' | 'sheet' {
  if (keys.includes('geometry')) return 'place'
  if (keys.some((key) => key === 'properties.species_id' || key === 'properties.variety_id')) return 'species'
  return keys.length === 1 && keys[0] === 'name' ? 'name' : 'sheet'
}

const CARD = 'w-84 rounded-2xl bg-paper p-3.5 shadow-[0_8px_24px_rgb(26_26_26/0.24)] ring-1'

function Question({ hand, keeper, asked: { parcel, clash }, there, nameOf }: {
  hand: StrokeHand; keeper: Keeper; asked: Asked; there: MapFeature | undefined; nameOf: (feature: MapFeature | undefined) => string
}) {
  const change = parcel.changes.find((one) => one.id === clash.id)
  const mine = parcel.whole[clash.id] ?? (change && change.is !== 'edited' ? change.state : null)
  const at = sidesOf(hand, there ?? (mine ? { geometry: mine.geometry } : null))
  if (!at || !change) return null
  const name = there ? nameOf(there) : mine?.name || t(`editor.kinds.${mine?.kind}`)
  const who = clash.own ? t('relief_repair.clash.you') : clash.by ?? t('relief_repair.clash.someone')
  const undoing = parcel.done === 'undo'
  const gone = clash.reason === 'gone'
  return (
    <Pinned hand={hand} at={at} alert className={`${CARD} ring-humus-500`}>
      <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{t(gone ? 'relief_repair.clash.gone' : 'relief_repair.clash.changed', { name })}</p>
      <p className="mt-1 text-sm leading-snug text-loam-800">
        {gone ? t('relief_repair.clash.gone_by', { who }) : t(`relief_repair.clash.about.${aboutOf(clash.keys)}`, { who })}
        {' '}{t(undoing ? 'relief_repair.clash.undoing' : 'relief_repair.clash.doing', { label: parcel.label })}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" className="min-h-12" onClick={() => keeper.settle(parcel.token, clash.id, 'theirs')}>{t(gone ? 'relief_repair.clash.let_go' : clash.own ? 'relief_repair.clash.keep_now' : 'relief_repair.clash.keep_theirs')}</Button>
        <Button size="sm" variant="secondary" className="min-h-12" onClick={() => keeper.settle(parcel.token, clash.id, 'mine')}>{t(gone ? 'relief_repair.clash.bring_back' : undoing ? 'relief_repair.clash.undo_anyway' : 'relief_repair.clash.keep_mine')}</Button>
        {!gone && change.is === 'edited' && mine && (
          <Button size="sm" variant="ghost" className="min-h-12" onClick={() => keeper.settle(parcel.token, clash.id, 'both')}>{t('relief_repair.clash.keep_both')}</Button>
        )}
      </div>
    </Pinned>
  )
}

function Refusal({ hand, keeper, parcel, there }: { hand: StrokeHand; keeper: Keeper; parcel: Parcel; there: MapFeature | undefined }) {
  const first = parcel.changes[0]
  const at = sidesOf(hand, there ?? (first && first.is !== 'edited' ? { geometry: first.state.geometry } : null))
  if (!at) return null
  return (
    <Pinned hand={hand} at={at} alert className={`${CARD} ring-clay-500`}>
      <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{t('relief_repair.refused.title')}</p>
      <p className="mt-1 text-sm leading-snug text-loam-800">{parcel.message ? t('relief_repair.refused.why', { label: parcel.label, message: parcel.message }) : t('relief_repair.refused.plain', { label: parcel.label })}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" className="min-h-12" onClick={() => keeper.outbox.retry(parcel.token)}><RotateCcw className="size-4" aria-hidden />{t('relief_repair.refused.again')}</Button>
        <Button size="sm" variant="ghost" className="min-h-12" onClick={() => keeper.outbox.giveUp(parcel.token)}><Trash2 className="size-4" aria-hidden />{t('relief_repair.refused.drop')}</Button>
      </div>
    </Pinned>
  )
}

function sidesOf(hand: StrokeHand, feature: Pick<MapFeature, 'geometry'> | null): Sides | null {
  const spots = feature ? spotsOf(hand, feature) : []
  return spots.length ? hand.sides(spots) : null
}
