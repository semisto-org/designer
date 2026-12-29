import clsx from 'clsx'
import { ArrowLeft, Backpack, Check, ChevronLeft, ChevronRight, Footprints, Loader2, Ruler } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { Skeleton } from '@/components/ui/Skeleton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { displayGeometry } from '@/map/zones/zones'
import type { StudioHandle } from '@/relief/elements/ElementStudio'
import type { MapFeature } from '@/types'
import { BackForm } from './BackForm.tsx'
import { distance, type LngLat } from './geodesy.ts'
import { fallAt, levelAt } from './ground.ts'
import { drawArc, drawLine, drawMove, drawTape } from './ink.ts'
import { LandPin, PinButton, type Land } from './land.tsx'
import { LevelStrip } from './LevelStrip.tsx'
import { changeOf, NOTHING, type SeenThere } from './seen.ts'
import { STAKE_TOP_M } from './stakes3d.ts'
import { TakeAway } from './TakeAway.tsx'
import type { Doubt, FixedPoint, Stake, StakingPage as Data, Tape } from './types.ts'
import { countText, dayText, levelText, metres } from './words.ts'

type Asked = { a?: string; b?: string; spacing?: number }

/** The line an element draws, with its first point again when closed; null for what has no single one. */
export function pathOf(feature: MapFeature | undefined): LngLat[] | null {
  const drawn = feature && displayGeometry(feature)
  const line = drawn?.type === 'LineString' ? drawn.coordinates : drawn?.type === 'Polygon' ? drawn.coordinates[0] : null
  return line ? line.map((p): LngLat => [p[0], p[1]]) : null
}

/** A work set out on the land: its stakes, two tapes, one level, and what the map does not know. */
export function StakesPage({ map, ids, elements, land, studio, touch, canEdit, onLeave, onFeatures, onTasks }: {
  map: { id: number; name: string }
  ids: number[]
  elements: MapFeature[]
  land: Land
  studio: RefObject<StudioHandle | null>
  touch: boolean
  canEdit: boolean
  onLeave: () => void
  onFeatures: (features: MapFeature[]) => void
  /** Tasks were written: « Ce samedi » reads them again. */
  onTasks: () => void
}) {
  const [page, setPage] = useState<Data | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [asked, setAsked] = useState<Asked>({})
  const [chosen, setChosen] = useState(0)
  const [choosing, setChoosing] = useState<'a' | 'b' | null>(null)
  const [mode, setMode] = useState<'plan' | 'take' | 'back'>('plan')
  const [seen, setSeen] = useState<SeenThere>(NOTHING)
  const [again, setAgain] = useState(0)

  const features = useMemo(() => ids.map((id) => elements.find((f) => f.properties.id === id)).filter((f): f is MapFeature => !!f), [ids, elements])
  // Drawn differently since, here or by a teammate: the stakes are counted again.
  const versions = features.map((f) => `${f.properties.id}:${f.properties.lockVersion}`).join()
  useEffect(() => {
    const stop = new AbortController()
    const query = new URLSearchParams({ features: ids.join(','), ...(asked.a && asked.b ? { a: asked.a, b: asked.b } : {}), ...(asked.spacing ? { spacing: String(asked.spacing) } : {}) })
    api<Data>(`/maps/${map.id}/staking?${query}`, { signal: stop.signal })
      .then((data) => { setPage(data); setRefused(null) })
      .catch((error) => { if (!stop.signal.aborted) setRefused(error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('field_day.book.lost')) })
    return () => stop.abort()
  }, [map.id, ids, asked, versions, again])

  const staking = page?.staking ?? null
  const count = staking?.stakes.length ?? 0
  const at = Math.min(chosen, Math.max(0, count - 1))
  const relief = land.sheet.land
  const path = useMemo(() => pathOf(features[0]), [features])
  const change = useMemo(() => (staking && mode === 'back' ? changeOf(staking, path ?? [], path || staking.shape === 'points' ? seen : { ...seen, moved: {}, follow: false }, (p) => fallAt(relief, p), (p) => levelAt(relief, p)) : null), [staking, mode, path, seen, relief])

  useStakesOnLand({ land, page, at, change, path, mode, seen })

  // Where one looks: the stakes and their two points; the nearest that could serve while choosing another; the stakes alone, from near, to move one.
  const placed = staking && `${staking.features.map((f) => f.id).join()}|${staking.fixed.a?.key}|${staking.fixed.b?.key}`
  useEffect(() => {
    if (!staking || mode === 'take') return
    const line = staking.stakes.map((s) => land.at([s.lng, s.lat]))
    const points = (list: Array<FixedPoint | undefined>) => list.flatMap((p) => (p ? [land.at([p.lng, p.lat])] : []))
    const along = staking.shape === 'line' || staking.shape === 'points' ? line : undefined
    if (choosing) land.look([...points(staking.candidates.slice(0, 12)), ...line], { pitch: 56 })
    else if (mode === 'back') land.look(line, { line: along, pitch: 50 })
    else land.look([...line, ...points([staking.fixed.a, staking.fixed.b])], { line: along, pitch: 48 })
    // Once each time: the person turns the view as they like afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [land, placed, choosing, mode])

  if (refused) {
    return (
      <>
        <Back onLeave={onLeave} />
        <p className="mt-4 text-loam-800" role="alert">{refused}</p>
      </>
    )
  }
  if (!page || !staking) return <><Back onLeave={onLeave} /><div className="mt-3 space-y-3"><Skeleton className="h-9 w-64" /><Skeleton className="h-32 w-full" /><Skeleton className="h-24 w-full" /></div></>

  const { a, b } = staking.fixed
  const stake = staking.stakes[at]
  const step = (by: number) => setChosen((at + by + count) % count)
  const pickFixed = (point: FixedPoint) => {
    const [one, two] = choosing === 'a' ? [point.key, b?.key] : [a?.key, point.key]
    setChoosing(null)
    if (one && two && one !== two) setAsked({ ...asked, a: one, b: two })
  }
  const taken = !!staking.takenOn && staking.kept

  return (
    <>
      <Back onLeave={mode === 'plan' ? onLeave : () => { setMode('plan'); setSeen(NOTHING) }} label={mode === 'plan' ? undefined : t('field_day.stakes.to_stakes')} />
      <h2 className="mt-1 font-serif text-[1.75rem] font-semibold leading-tight text-loam-900">{staking.label}</h2>
      <p className="font-hand text-xl font-semibold leading-snug text-loam-700">{countText(staking)}</p>
      {staking.changed && <p className="mt-2 border-l-2 border-humus-400 pl-2 text-sm leading-snug text-humus-800">{t('field_day.stakes.changed', { day: staking.takenOn ? dayText(staking.takenOn, { weekday: false }) : '' })}</p>}
      {taken && mode === 'plan' && <p className="mt-2 flex items-center gap-1.5 text-sm text-leaf-800"><Check className="size-4 shrink-0" aria-hidden />{t(staking.seen ? 'field_day.stakes.seen_on' : 'field_day.stakes.taken', { day: dayText(staking.seen?.on ?? staking.takenOn!, { weekday: false }) })}</p>}

      {mode === 'take' ? (
        <TakeAway map={map} page={page} canEdit={canEdit} touch={touch} onTaken={(next) => { setPage({ staking: next.staking, doubts: next.doubts, sketch: next.sketch, day: next.day }); if (next.feature) onFeatures([next.feature]); onTasks() }} onClose={() => setMode('plan')} />
      ) : (
        <>
          <StakeCard stake={stake} at={at} count={count} staking={staking} seen={mode === 'back' ? seen : null} to={change?.to[at] ?? null} level={change?.levelled.some(({ n }) => n === stake.n) ? 0 : undefined} onStep={step} />
          {mode === 'back' && change ? (
            <BackForm
              key={staking.features[0].id} mapId={map.id} staking={staking} doubts={page.doubts} at={at} seen={seen} setSeen={setSeen} change={change} feature={features[0]} features={features} studio={studio} touch={touch} movable={!!path || staking.shape === 'points'}
              onDone={(changed) => { setSeen(NOTHING); setMode('plan'); setAgain((n) => n + 1); onTasks(); toast(t(changed ? 'field_day.back.done' : 'field_day.back.noted'), { tone: 'success', action: { label: t('field_day.back.take_back'), run: () => void studio.current?.step('undo').then(() => setAgain((n) => n + 1)) } }) }}
              onTasks={() => { setAgain((n) => n + 1); onTasks() }}
            />
          ) : (
            <>
              <LevelStrip staking={staking} chosen={at} measured={fromNumbers(staking.seen?.levels)} />

              <section className="mt-5">
                <h3 className="font-serif text-lg font-semibold text-loam-900">{t('field_day.stakes.fixed')}</h3>
                {a && b ? (
                  <>
                    <p className="text-sm leading-snug text-loam-700">{t('field_day.stakes.fixed_why')}</p>
                    <ul className="mt-1.5 space-y-1">
                      <FixedLine mark="a" point={a} choosing={choosing === 'a'} many={staking.candidates.length > 2} onChoose={() => setChoosing(choosing === 'a' ? null : 'a')} />
                      <FixedLine mark="b" point={b} choosing={choosing === 'b'} many={staking.candidates.length > 2} onChoose={() => setChoosing(choosing === 'b' ? null : 'b')} />
                    </ul>
                    {choosing ? <HandNote tone="prune" arrow="right" className="mt-1">{t('field_day.stakes.choose', { mark: choosing.toUpperCase() })}</HandNote>
                      : <p className="mt-1 text-sm text-loam-800">{t('field_day.stakes.between', { metres: metres(staking.fixed.between ?? 0) })}</p>}
                  </>
                ) : <NoFixed one={a ?? b} />}
              </section>

              {staking.shape !== 'points' && staking.shape !== 'corners' && (
                <section className="mt-5">
                  <h3 className="font-serif text-lg font-semibold text-loam-900">{t('field_day.stakes.spacing')}</h3>
                  <Segmented
                    className="mt-1.5 w-full [&>button]:min-h-11" label={t('field_day.stakes.spacing')} value={String(staking.spacing)}
                    options={staking.spacings.map((m) => ({ value: String(m), label: `${m} m` }))} onChange={(m) => { setChosen(0); setAsked({ ...asked, spacing: Number(m) }) }}
                  />
                </section>
              )}
              {staking.diagonals && <p className="mt-4 flex items-start gap-2 text-sm leading-snug text-loam-800"><Ruler className="mt-0.5 size-4 shrink-0" aria-hidden />{t('field_day.stakes.diagonals', { a: metres(staking.diagonals[0].m), b: metres(staking.diagonals[1].m) })}</p>}

              <Doubts mapId={map.id} ids={ids} doubts={page.doubts} canEdit={canEdit} onAsked={() => { setAgain((n) => n + 1); onTasks() }} />
            </>
          )}
        </>
      )}

      {mode === 'plan' && (
        <div className="field-foot sticky -bottom-5 -mx-5 mt-6 flex gap-2 border-t border-loam-200 bg-paper px-5 py-3">
          <Button size="lg" variant={taken ? 'secondary' : 'primary'} className="flex-1 whitespace-nowrap px-4!" onClick={() => { setChoosing(null); setMode('take') }}><Backpack className="size-5" aria-hidden />{t('field_day.stakes.take')}</Button>
          {canEdit && <Button size="lg" variant={taken ? 'primary' : 'ghost'} className="flex-1 whitespace-nowrap px-4!" onClick={() => { setChoosing(null); setMode('back') }}><Footprints className="size-5" aria-hidden />{t('field_day.stakes.back')}</Button>}
        </div>
      )}

      <Pins
        land={land} page={page} at={at} choosing={choosing} change={change} seen={mode === 'back' ? seen : null} movable={mode === 'back' && (!!path || staking.shape === 'points')}
        onStake={setChosen} onFixed={pickFixed} onMove={(i, spot) => setSeen((now) => ({ ...now, moved: spot ? { ...now.moved, [i]: spot } : Object.fromEntries(Object.entries(now.moved).filter(([k]) => Number(k) !== i)) }))}
      />
    </>
  )
}

const fromNumbers = (levels: Record<string, number> | undefined) => (levels ? Object.fromEntries(Object.entries(levels).map(([n, m]) => [Number(n) - 1, m])) : undefined)

function Back({ onLeave, label }: { onLeave: () => void; label?: string }) {
  return <Button variant="ghost" size="sm" className="-ml-3 min-h-11" onClick={onLeave}><ArrowLeft className="size-4" aria-hidden />{label ?? t('field_day.stakes.to_board')}</Button>
}

/** One stake and its figures, as one holds them outside: two tapes, one level, and the next one. */
function StakeCard({ stake, at, count, staking, seen, to: spot, level, onStep }: {
  stake: Stake; at: number; count: number; staking: Data['staking']; seen: SeenThere | null
  /** Where it goes with what was seen, and the level it then stands at. */
  to: LngLat | null; level?: number
  onStep: (by: number) => void
}) {
  const { a, b } = staking.fixed
  const live = (point: FixedPoint | undefined, tape: Tape | undefined): Tape | undefined => (spot && point ? { ...tape, taut: undefined, m: distance(spot, [point.lng, point.lat]) } : tape)
  const [toA, toB] = [live(a, stake.a), live(b, stake.b)]
  // What was read outside weighs more than the relief.
  const read = level == null ? seen?.levels[at] ?? staking.seen?.levels?.[stake.n] : null
  const role = stake.label ?? (stake.role ? t(`field_day.stakes.role.${stake.role}`) : null)
  return (
    <section className="mt-3 rounded-2xl bg-white/85 p-3 shadow-sm ring-1 ring-loam-200" aria-live="polite">
      <div className="flex items-center gap-1">
        <IconButton label={t('field_day.stakes.previous')} onClick={() => onStep(-1)} className="size-11!"><ChevronLeft /></IconButton>
        <p className="min-w-0 flex-1 text-center">
          <span className="font-hand text-[2.1rem] font-bold leading-none text-loam-950">{t('field_day.stakes.stake', { n: stake.n })}</span>
          <span className="block truncate text-sm text-loam-600">{role ?? t('field_day.stakes.of', { count })}</span>
        </p>
        <IconButton label={t('field_day.stakes.next')} onClick={() => onStep(1)} className="size-11!"><ChevronRight /></IconButton>
      </div>
      <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
        {toA && a && <Figure mark="a" label={t('field_day.stakes.from', { mark: 'A' })} value={metres(toA.m)} />}
        {toB && b && <Figure mark="b" label={t('field_day.stakes.from', { mark: 'B' })} value={metres(toB.m)} />}
        {stake.level != null && <Figure label={t(!at ? 'field_day.stakes.level_first' : read != null ? 'field_day.stakes.level_measured' : 'field_day.stakes.level')} value={at ? levelText(level ?? read ?? stake.level) : '0 cm'} />}
      </dl>
      <ul className="mt-2 space-y-1 text-sm leading-snug text-loam-700 empty:hidden">
        {!!at && stake.fromPrevious != null && !spot && <li>{t('field_day.stakes.from_previous', { metres: metres(stake.fromPrevious), n: at })}</li>}
        {(toA?.taut || toB?.taut) && <li>{t('field_day.stakes.taut', { a: toA?.taut ? metres(toA.taut) : metres(toA?.m ?? 0), b: toB?.taut ? metres(toB.taut) : metres(toB?.m ?? 0) })}</li>}
        {(toA?.hidden || toB?.hidden) && <Warn>{t('field_day.stakes.hidden', { mark: toA?.hidden ? 'A' : 'B' })}</Warn>}
        {(toA?.far || toB?.far) && <Warn>{t('field_day.stakes.far')}</Warn>}
        {stake.crossing?.weak && <Warn>{t('field_day.stakes.weak')}</Warn>}
      </ul>
    </section>
  )
}

const Warn = ({ children }: { children: ReactNode }) => <li className="border-l-2 border-humus-400 pl-2 text-humus-800">{children}</li>

function Figure({ mark, label, value }: { mark?: 'a' | 'b'; label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center justify-center gap-1 text-sm text-loam-600">{mark && <span className={clsx('size-2.5 rounded-xs', mark === 'a' ? 'bg-prune-800' : 'bg-humus-700')} aria-hidden />}{label}</dt>
      <dd className="whitespace-nowrap font-hand text-[1.75rem] font-bold leading-tight text-loam-950">{value}</dd>
    </div>
  )
}

function FixedLine({ mark, point, choosing, many, onChoose }: { mark: 'a' | 'b'; point: FixedPoint; choosing: boolean; many: boolean; onChoose: () => void }) {
  return (
    <li className="flex min-h-11 items-center gap-2.5">
      <span className={clsx('grid size-7 shrink-0 place-items-center rounded-md text-base font-bold text-white', mark === 'a' ? 'bg-prune-800' : 'bg-humus-700')}>{mark.toUpperCase()}</span>
      <span className="min-w-0 flex-1 text-base leading-tight text-loam-900">{point.label}</span>
      {many && <Button size="sm" variant={choosing ? 'secondary' : 'ghost'} className="min-h-11" aria-pressed={choosing} onClick={onChoose}>{t(choosing ? 'field_day.stakes.keep' : 'field_day.stakes.change')}</Button>}
    </li>
  )
}

/** Fewer than two things to measure from: say so, and what to do about it. */
function NoFixed({ one }: { one?: FixedPoint }) {
  return (
    <div className="mt-1 rounded-2xl bg-white/80 p-3 ring-1 ring-loam-200">
      <p className="text-sm leading-snug text-loam-800">{one ? t('field_day.stakes.only_one', { name: one.label }) : t('field_day.stakes.none')}</p>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm leading-snug text-loam-800">
        <li>{t('field_day.stakes.none_draw')}</li>
        <li>{t('field_day.stakes.none_drive')}</li>
      </ol>
    </div>
  )
}

/** What the model is unsure of, each with what to go and look at, and when. */
function Doubts({ mapId, ids, doubts, canEdit, onAsked }: { mapId: number; ids: number[]; doubts: Doubt[]; canEdit: boolean; onAsked: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  if (!doubts.length) return null
  const ask = async (key: string) => {
    setBusy(key)
    try {
      await api(`/maps/${mapId}/field_day`, { method: 'POST', body: { task: { doubt: key, feature_ids: ids } } })
      onAsked()
    } catch (error) {
      toast(error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('field_day.book.lost'), { tone: 'error' })
    } finally { setBusy(null) }
  }
  return (
    <section className="mt-6">
      <h3 className="font-serif text-xl font-semibold text-loam-900"><span className="field-underline">{t('field_day.stakes.doubts')}</span></h3>
      <ul className="mt-2 space-y-4">
        {doubts.map((doubt) => (
          <li key={doubt.key}>
            <p className="font-semibold leading-snug text-loam-900">{doubt.title}</p>
            <p className="mt-0.5 text-sm leading-snug text-loam-800">{doubt.body}</p>
            <div className="mt-0.5 flex items-center gap-2">
              <p className="min-w-0 flex-1 font-hand text-xl font-semibold leading-tight text-leaf-800">{doubt.moment}</p>
              {doubt.done ? <span className="flex min-h-11 shrink-0 items-center gap-1 px-2 text-sm text-leaf-800"><Check className="size-4" aria-hidden />{t('field_day.stakes.seen')}</span>
                : doubt.taskId ? <span className="flex min-h-11 shrink-0 items-center gap-1 px-2 text-sm text-loam-700"><Check className="size-4" aria-hidden />{t('field_day.stakes.in_tasks')}</span>
                  : canEdit && <Button size="sm" variant="secondary" className="min-h-11 shrink-0" disabled={busy != null} onClick={() => void ask(doubt.key)}>{busy === doubt.key && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('field_day.stakes.i_will_look')}</Button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The line, its stakes and the two tapes of the chosen one, on the land. */
function useStakesOnLand({ land, page, at, change, path, mode, seen }: {
  land: Land
  page: Data | null
  at: number
  change: ReturnType<typeof changeOf> | null
  path: LngLat[] | null
  mode: 'plan' | 'take' | 'back'
  seen: SeenThere
}) {
  const staking = page?.staking
  // Driven in when they first show, or are counted again; not when one is only chosen or moved.
  const stood = useRef('')
  useEffect(() => {
    if (!staking) return
    const key = `${staking.features.map((f) => f.id)}|${staking.stakes.length}|${staking.spacing}`
    const spots = staking.stakes.map((s, i) => land.at(change?.to[i] ?? [s.lng, s.lat]))
    land.stake(spots, at, stood.current !== key)
    stood.current = key
  }, [land, staking, at, change])
  useEffect(() => () => land.stake(null), [land])

  useEffect(() => {
    if (!staking) return
    const { a, b } = staking.fixed
    const layer = staking.features[0].layer
    const closed = staking.shape === 'outline' || staking.shape === 'corners'
    const square = staking.shape === 'corners'
    const grid = (line: readonly LngLat[]) => (closed ? line.slice(0, -1) : line).map((p) => land.at(p))
    const own = path ? grid(path) : staking.shape === 'points' ? [] : staking.stakes.map((s) => land.at([s.lng, s.lat]))
    const next = change?.line ? grid(change.line) : null
    const stake = staking.stakes[at]
    const from = land.at([stake.lng, stake.lat])
    const here = change?.to[at] ? land.at(change.to[at]!) : from
    const moves = (change?.to ?? []).flatMap((to, i) => (to ? [[land.at([staking.stakes[i].lng, staking.stakes[i].lat]), land.at(to)] as const] : []))
    const spot = change?.to[at] ?? ([stake.lng, stake.lat] as LngLat)
    land.sheet.show((paper, sight) => {
      const on = (p: { x: number; y: number }) => land.sheet.spot(p)
      if (own.length) drawLine(paper, own.map(on), closed, next ? 'was' : 'ink', layer, square)
      if (next) drawLine(paper, next.map(on), closed, 'new', layer, square)
      for (const [was, is] of moves) drawMove(paper, sight, on(was), on(is))
      if (!a || !b) return
      const [pa, pb] = [on(land.at([a.lng, a.lat])), on(land.at([b.lng, b.lat]))]
      const to = on(here)
      drawArc(paper, pa, to, 'a')
      drawArc(paper, pb, to, 'b')
      drawTape(paper, sight, pa, to, distance(spot, [a.lng, a.lat]), metres(distance(spot, [a.lng, a.lat])), 'a', land.left())
      drawTape(paper, sight, pb, to, distance(spot, [b.lng, b.lat]), metres(distance(spot, [b.lng, b.lat])), 'b', land.left())
    })
    return () => land.sheet.show(null)
  }, [land, staking, at, change, path, mode, seen])
}

function Pins({ land, page: { staking }, at, choosing, change, seen, movable, onStake, onFixed, onMove }: {
  land: Land
  page: Data
  at: number
  choosing: 'a' | 'b' | null
  change: ReturnType<typeof changeOf> | null
  seen: SeenThere | null
  movable: boolean
  onStake: (i: number) => void
  onFixed: (point: FixedPoint) => void
  onMove: (i: number, spot: LngLat | null) => void
}) {
  const { a, b } = staking.fixed
  /** A stake is taken by its number and set down where its foot goes. */
  const drag = (i: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
    const node = event.currentTarget
    const foot = land.sheet.screen(land.at(change?.to[i] ?? [staking.stakes[i].lng, staking.stakes[i].lat]))
    if (!foot) return
    const start = { x: event.clientX, y: event.clientY }
    const by = { x: foot.x - event.clientX, y: foot.y - event.clientY }
    let going = false
    let frame = 0
    node.setPointerCapture(event.pointerId)
    onStake(i)
    const move = (now: PointerEvent) => {
      if (!going && Math.hypot(now.clientX - start.x, now.clientY - start.y) < 6) return
      going = true
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const spot = land.sheet.land.groundPoint({ clientX: now.clientX + by.x, clientY: now.clientY + by.y })
        if (spot) onMove(i, [spot.lng, spot.lat])
      })
    }
    const end = () => {
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerup', end)
      node.removeEventListener('pointercancel', end)
    }
    node.addEventListener('pointermove', move)
    node.addEventListener('pointerup', end)
    node.addEventListener('pointercancel', end)
  }
  return (
    <>
      {!choosing && staking.stakes.map((stake, i) => {
        const spot = change?.to[i] ?? ([stake.lng, stake.lat] as LngLat)
        const noted = seen && (seen.levels[i] != null || seen.remarks[i] || seen.moved[i])
        return (
          <LandPin key={stake.n} land={land} at={land.at(spot)} up={STAKE_TOP_M + 0.1} className="-translate-x-1/2 -translate-y-[calc(100%-6px)]">
            <PinButton label={t('field_day.stakes.stake', { n: stake.n })} tone={i === at ? 'chosen' : noted ? 'leaf' : 'paper'} pressed={i === at} onPress={() => onStake(i)} onPointerDown={movable ? drag(i) : undefined} className={movable ? 'cursor-grab active:cursor-grabbing' : undefined}>{stake.n}</PinButton>
          </LandPin>
        )
      })}
      {choosing && staking.candidates.filter((c) => c.key !== (choosing === 'a' ? b?.key : a?.key)).map((point) => (
        <LandPin key={point.key} land={land} at={land.at([point.lng, point.lat])} up={0.3} className="-translate-x-1/2 -translate-y-1/2">
          <PinButton label={point.label} tone="choice" onPress={() => onFixed(point)}>{choosing.toUpperCase()}</PinButton>
          {/* A corner shows whose it is; a tree has its name. */}
          {!point.key.includes(':') && <span className="absolute left-1/2 top-9 w-max max-w-40 -translate-x-1/2 text-balance rounded-lg bg-paper/90 px-1.5 text-center font-hand text-base font-semibold leading-tight text-loam-900">{point.label.split(', ')[0]}</span>}
        </LandPin>
      ))}
      {([['a', a], ['b', b]] as const).map(([mark, point]) => point && !(choosing === mark) && (
        <LandPin key={mark} land={land} at={land.at([point.lng, point.lat])} up={0.3} className="flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
          <span className={clsx('field-pop grid size-8 place-items-center rounded-md text-base font-bold text-white shadow-md ring-2 ring-paper', mark === 'a' ? 'bg-prune-800' : 'bg-humus-700')}>{mark.toUpperCase()}</span>
          <span className="mt-0.5 w-max max-w-44 text-balance rounded-lg bg-paper/90 px-2 py-0.5 text-center font-hand text-lg font-semibold leading-tight text-loam-900">{point.label}</span>
        </LandPin>
      ))}
    </>
  )
}

