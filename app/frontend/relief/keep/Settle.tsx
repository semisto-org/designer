import { usePage } from '@inertiajs/react'
import { Hourglass, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { featureOf } from '@/map/editor/steps'
import { toGrid } from '@/relief/grid'
import { linesOf } from '@/relief/arrange'
import type { Sides, StrokeHand } from '@/relief/stroke/hand'
import { Pinned } from '@/relief/stroke/Pinned'
import type { MapFeature, SharedProps } from '@/types'
import type { Asked, Keeper, KeeperState } from './keeper.ts'
import { copyName } from './names.ts'
import type { Clash, Parcel } from './outbox.ts'
import type { Settled } from './tellSteps.ts'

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
export function Settle({ hand, keeper, state, elements, nameOf, onSettled }: {
  hand: StrokeHand
  keeper: Keeper
  state: KeeperState
  elements: MapFeature[]
  nameOf: (feature: MapFeature | undefined) => string
  onSettled: (settled: Settled) => void
}) {
  const byId = new Map(elements.map((feature) => [feature.properties.id, feature]))
  const signs = state.offline ? [...state.held].flatMap((id) => byId.get(id) ?? []).slice(0, SIGNS) : []

  // One's own version, in pencil, beside theirs which stands there.
  const { asked, refused } = state
  useEffect(() => {
    hand.sketch(asked.flatMap(({ parcel, clash }) => {
      const mine = parcel.whole[clash.id]
      return mine ? linesOf(mine.geometry, (p) => toGrid(hand.land.meta, p)) : []
    }))
    return () => hand.sketch([])
  }, [hand, asked])

  // One question at a time: two cards would lie over one another.
  const [question] = asked
  const [refusal] = question ? [] : refused
  const more = asked.length + refused.length - 1

  return (
    <>
      {signs.map((feature) => <Sign key={feature.properties.id} hand={hand} feature={feature} />)}
      {question && (
        <Question
          key={`${question.parcel.token} ${question.clash.id}`} hand={hand} keeper={keeper} asked={question} there={byId.get(question.clash.id)} more={more} nameOf={nameOf}
          names={() => new Set(elements.flatMap((feature) => feature.properties.name ?? []))} onSettled={onSettled}
        />
      )}
      {refusal && <Refusal key={refusal.token} hand={hand} keeper={keeper} parcel={refusal} there={refusal.changes.flatMap((change) => byId.get(change.id) ?? [])[0]} more={more} />}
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
function aboutOf(keys: string[]): 'place' | 'name' | 'species' | 'plants' | 'sheet' {
  if (keys.includes('geometry')) return 'place'
  if (keys.some((key) => key === 'properties.species_id' || key === 'properties.variety_id')) return 'species'
  if (keys.includes('items')) return 'plants'
  return keys.length === 1 && keys[0] === 'name' ? 'name' : 'sheet'
}

/** Above every other card: it waits for an answer. */
const CARD = 'z-35! w-84 rounded-2xl bg-paper p-3.5 shadow-[0_8px_24px_rgb(26_26_26/0.24)] ring-1'

/** Who did it, and what: said to the person of themselves when it was them, elsewhere. */
function whatHappened({ reason, keys, by, own }: Clash): string {
  const what = reason === 'gone' ? 'gone' : aboutOf(keys)
  return own ? t(`relief_repair.clash.by_you.${what}`) : t(`relief_repair.clash.by.${what}`, { who: by ?? t('relief_repair.clash.someone') })
}

function Question({ hand, keeper, asked: { parcel, clash }, there, more, nameOf, names, onSettled }: {
  hand: StrokeHand; keeper: Keeper; asked: Asked; there: MapFeature | undefined; more: number
  nameOf: (feature: MapFeature | undefined) => string
  /** Those already on the map: a copy takes another. */
  names: () => ReadonlySet<string>
  onSettled: (settled: Settled) => void
}) {
  const { currentUser } = usePage<SharedProps>().props
  const change = parcel.changes.find((one) => one.id === clash.id)
  const mine = parcel.whole[clash.id] ?? (change && change.is !== 'edited' ? change.state : null)
  // Taken away for good, and never seen here: what the gesture says of its place is all there is.
  const place = mine?.geometry ?? (change?.is === 'edited' ? (change.to.geometry?.[0] as MapFeature['geometry'] | undefined) : undefined)
  const where = useWhere(hand, there?.geometry, place)
  if (!change) return null
  const name = there ? nameOf(there) : mine ? nameOf(featureOf(mine, clash.id)) : t('relief_repair.something')
  const undoing = parcel.done === 'undo'
  const gone = clash.reason === 'gone'
  const several = parcel.through?.length
  const choose = (choice: Settled['choice']) => {
    const copy = copyName(name, currentUser?.name.split(' ')[0] ?? null, names())
    keeper.settle(parcel.token, clash.id, choice, {
      except: (label) => t('relief_repair.steps.except', { label, name }),
      ...(choice === 'both' ? { copy: { name: copy, label: t('relief_repair.did.kept_beside', { name: copy }) } } : {}),
    })
    onSettled({ parcel, choice, gone, name, who: clash.own ? null : clash.by ?? '', copy })
  }
  return (
    <Pinned hand={hand} {...where} alert className={`${CARD} ring-humus-500`}>
      <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{t(gone ? 'relief_repair.clash.gone' : 'relief_repair.clash.changed', { name })}</p>
      <p className="mt-1 text-sm leading-snug text-loam-800">
        {whatHappened(clash)}
        {' '}{several ? t(undoing ? 'relief_repair.clash.undoing_many' : 'relief_repair.clash.doing_many', { count: several }) : t(undoing ? 'relief_repair.clash.undoing' : 'relief_repair.clash.doing', { label: parcel.label })}
        {mine && ` ${t(undoing ? 'relief_repair.clash.pencil_before' : 'relief_repair.clash.pencil')}`}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" className="min-h-12" onClick={() => choose('theirs')}>{t(gone ? 'relief_repair.clash.let_go' : clash.own ? 'relief_repair.clash.keep_now' : 'relief_repair.clash.keep_theirs')}</Button>
        {(!gone || mine) && <Button size="sm" variant="secondary" className="min-h-12" onClick={() => choose('mine')}>{t(gone ? 'relief_repair.clash.bring_back' : undoing ? 'relief_repair.clash.undo_anyway' : 'relief_repair.clash.keep_mine')}</Button>}
        {!gone && change.is === 'edited' && mine && (
          <Button size="sm" variant="ghost" className="min-h-12" onClick={() => choose('both')}>{t('relief_repair.clash.keep_both')}</Button>
        )}
      </div>
      <More count={more} />
    </Pinned>
  )
}

function Refusal({ hand, keeper, parcel, there, more }: { hand: StrokeHand; keeper: Keeper; parcel: Parcel; there: MapFeature | undefined; more: number }) {
  const first = parcel.changes[0]
  const where = useWhere(hand, there?.geometry, first && first.is !== 'edited' ? first.state.geometry : undefined)
  return (
    <Pinned hand={hand} {...where} alert className={`${CARD} ring-clay-500`}>
      <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{t('relief_repair.refused.title')}</p>
      <p className="mt-1 text-sm leading-snug text-loam-800">{parcel.message ? t('relief_repair.refused.why', { label: parcel.label, message: parcel.message }) : t('relief_repair.refused.plain', { label: parcel.label })}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button size="sm" className="min-h-12" onClick={() => keeper.outbox.retry(parcel.token)}><RotateCcw className="size-4" aria-hidden />{t('relief_repair.refused.again')}</Button>
        <Button size="sm" variant="ghost" className="min-h-12" onClick={() => keeper.outbox.giveUp(parcel.token)}><Trash2 className="size-4" aria-hidden />{t('relief_repair.refused.drop')}</Button>
      </div>
      <More count={more} />
    </Pinned>
  )
}

function More({ count }: { count: number }) {
  return count > 0 ? <p className="mt-2 text-sm text-loam-700">{t('relief_repair.clash.more', { count })}</p> : null
}

/** Beside the element as it stands, else where the person had it; clear of both. */
function useWhere(hand: StrokeHand, there: MapFeature['geometry'] | undefined, mine: MapFeature['geometry'] | undefined): { at: Sides | null; along: Sides['left'][] } {
  return useMemo(() => {
    const [stands, had] = [there, mine].map((geometry) => (geometry ? spotsOf(hand, { geometry }) : []))
    const spots = stands.length ? stands : had
    return { at: spots.length ? hand.sides(spots) : null, along: [...stands, ...had] }
  }, [hand, there, mine])
}
