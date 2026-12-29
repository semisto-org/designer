import { ArrowLeft, Backpack, Check, ChevronLeft, ChevronRight, Footprints, Loader2, Ruler } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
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
import { FixedPoints, type Mark } from './FixedPoints.tsx'
import type { LngLat } from './geodesy.ts'
import { fallAt, levelAt } from './ground.ts'
import { drawArc, drawLine, drawMove, drawTape } from './ink.ts'
import type { Land } from './land.tsx'
import { LevelStrip } from './LevelStrip.tsx'
import { NetworkAlert } from './Networks.tsx'
import type { Return } from './returns.ts'
import { changeOf, knownLevels, NOTHING, type Change, type SeenThere } from './seen.ts'
import { hooksOf, tapeTo } from './setOut.ts'
import { StakeCard } from './StakeCard.tsx'
import { StakePins } from './StakePins.tsx'
import { TakeAway } from './TakeAway.tsx'
import type { Doubt, FixedPoint, Part, Staking, StakingPage as Data } from './types.ts'
import { bothText, countText, dayText, metres, orText, partText } from './words.ts'

type Asked = { a?: string; b?: string; spacing?: number; part?: number }

/** What a line can be staked every (FieldDay::Staking::SPACINGS). */
const SPACINGS = [2, 3, 5, 10]

/** The line an element draws, with its first point again when closed; null for what has no single one. */
export function pathOf(feature: MapFeature | undefined): LngLat[] | null {
  const drawn = feature && displayGeometry(feature)
  const line = drawn?.type === 'LineString' ? drawn.coordinates : drawn?.type === 'Polygon' ? drawn.coordinates[0] : null
  return line ? line.map((p): LngLat => [p[0], p[1]]) : null
}

/** A work set out on the land: its stakes, two tapes, one level, and what the map does not know. */
export function StakesPage({ map, ids, part, elements, land, studio, touch, canEdit, again, onLeave, onFeatures, onTasks, onReturn, onStep }: {
  map: { id: number; name: string }
  ids: number[]
  /** The page of a long line it opens on. */
  part: number | null
  elements: MapFeature[]
  land: Land
  studio: RefObject<StudioHandle | null>
  touch: boolean
  canEdit: boolean
  /** Goes up when the tasks changed elsewhere: the page is read again. */
  again: number
  onLeave: () => void
  onFeatures: (features: MapFeature[]) => void
  /** Tasks were written: « Ce samedi » reads them again. */
  onTasks: () => void
  /** One is back and the plan follows: what « Annuler » will have to take back too. */
  onReturn: (made: Return) => void
  onStep: (direction: 'undo' | 'redo') => Promise<void>
}) {
  const [page, setPage] = useState<Data | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const shown = useRef(false)
  const [asked, setAsked] = useState<Asked>(part ? { part } : {})
  const [chosen, setChosen] = useState<number | null>(null)
  const [choosing, setChoosing] = useState<Mark | null>(null)
  const [mode, setMode] = useState<'plan' | 'take' | 'back'>('plan')
  const [seen, setSeen] = useState<SeenThere>(NOTHING)

  const features = useMemo(() => ids.map((id) => elements.find((f) => f.properties.id === id)).filter((f): f is MapFeature => !!f), [ids, elements])
  // Drawn differently since, here or by a teammate: the stakes are counted again.
  const versions = features.map((f) => `${f.properties.id}:${f.properties.lockVersion}`).join()
  useEffect(() => {
    const stop = new AbortController()
    const query = new URLSearchParams({ features: ids.join(','), ...(asked.a && asked.b ? { a: asked.a, b: asked.b } : {}), ...(asked.spacing ? { spacing: String(asked.spacing) } : {}), ...(asked.part ? { part: String(asked.part) } : {}) })
    api<Data>(`/maps/${map.id}/staking?${query}`, { signal: stop.signal })
      .then((data) => { shown.current = true; setPage(data); setRefused(null) })
      .catch((error) => {
        if (stop.signal.aborted) return
        const said = error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : null
        // No answer: what is on the page is still good to read, and to take outside.
        if (said || !shown.current) setRefused(said ?? t('field_day.book.lost'))
        else toast(t('field_day.book.lost'), { tone: 'error' })
      })
    return () => stop.abort()
  }, [map.id, ids, asked, versions, again])

  const staking = page?.staking ?? null
  const count = staking?.stakes.length ?? 0
  // It opens on the stake one drives in first.
  const at = Math.min(chosen ?? Math.max(0, staking?.stakes.findIndex(({ n }) => n === staking.reach?.order[0]) ?? 0), Math.max(0, count - 1))
  const relief = land.sheet.land
  const path = useMemo(() => pathOf(features[0]), [features])
  const height = useMemo(() => (p: LngLat) => levelAt(relief, p), [relief])
  const change = useMemo(() => (staking && mode === 'back' ? changeOf(staking, path ?? [], path || staking.shape === 'points' ? seen : { ...seen, moved: {}, follow: false }, (p) => fallAt(relief, p), height) : null), [staking, mode, path, seen, relief, height])

  useStakesOnLand({ land, staking, at, change, path, height })

  // Where one looks: the stakes and their two points; the nearest that could serve while choosing another; the stakes alone, from near, to move one.
  const placed = staking && `${staking.features.map((f) => f.id).join()}|${staking.part?.n}|${staking.fixed.a?.key}|${staking.fixed.b?.key}`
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
  const step = (by: number) => setChosen((at + by + count) % count)
  const pickFixed = (point: FixedPoint) => {
    const [one, two] = choosing === 'a' ? [point.key, b?.key] : [a?.key, point.key]
    setChoosing(null)
    if (one && two && one !== two) setAsked({ ...asked, a: one, b: two })
  }
  // Each page of a long line has its own two fixed points.
  const goTo = (n: number) => { setChosen(null); setChoosing(null); setMode('plan'); setAsked({ spacing: asked.spacing, part: n }) }
  const taken = !!staking.takenOn && staking.kept
  const movable = !!path || staking.shape === 'points'
  const earlier = knownLevels(staking)
  const stands = change ? change.stands[at] : earlier[at] ?? (staking.stakes[at].level == null ? null : { m: staking.stakes[at].level!, how: 'relief' as const })

  return (
    <>
      <Back onLeave={mode === 'plan' ? onLeave : () => { setMode('plan'); setSeen(NOTHING) }} label={mode === 'plan' ? undefined : t('field_day.stakes.to_stakes')} />
      <h2 className="mt-1 font-serif text-[1.75rem] font-semibold leading-tight text-loam-900">{staking.label}</h2>
      <p className="font-hand text-xl font-semibold leading-snug text-loam-700">{countText(staking)}</p>
      {staking.changed && <p className="mt-2 border-l-2 border-humus-400 pl-2 text-sm leading-snug text-humus-800">{t('field_day.stakes.changed', { day: staking.takenOn ? dayText(staking.takenOn, { weekday: false }) : '' })}</p>}
      {taken && mode === 'plan' && <p className="mt-2 flex items-center gap-1.5 text-sm text-leaf-800"><Check className="size-4 shrink-0" aria-hidden />{t(staking.seen ? 'field_day.stakes.seen_on' : 'field_day.stakes.taken', { day: dayText(staking.seen?.on ?? staking.takenOn!, { weekday: false }) })}</p>}
      <NetworkAlert page={page} />
      {staking.part && <PageOf part={staking.part} plants={staking.shape === 'points'} still={mode !== 'plan'} onGo={goTo} />}

      {mode === 'take' ? (
        <TakeAway key={staking.part?.n} map={map} page={page} canEdit={canEdit} touch={touch} onTaken={(next) => { setPage(next); if (next.feature) onFeatures([next.feature]); onTasks() }} onNext={staking.part && staking.part.n < staking.part.of ? () => goTo(staking.part!.n + 1) : undefined} onClose={() => setMode('plan')} />
      ) : (
        <>
          <StakeCard staking={staking} at={at} to={change?.to ?? []} stands={stands} height={height} onStep={step} />
          {mode === 'back' && change ? (
            <BackForm
              key={staking.features[0].id} mapId={map.id} staking={staking} doubts={page.doubts} at={at} seen={seen} setSeen={setSeen} change={change} height={height} feature={features[0]} features={features} studio={studio} touch={touch} movable={movable}
              onDone={(made, moved) => {
                setSeen(NOTHING)
                setMode('plan')
                onReturn(made)
                toast(t(moved ? 'field_day.back.done' : 'field_day.back.noted'), { tone: 'success', action: { label: t('field_day.back.take_back'), roomy: true, run: () => void (made.steps ? onStep('undo') : made.takeBack().then(onTasks)) } })
              }}
            />
          ) : (
            <>
              <LevelStrip staking={staking} chosen={at} measured={earlier} />
              {staking.stakes.every((stake) => stake.level == null) && <p className="mt-2 text-sm leading-snug text-loam-700">{t('field_day.stakes.no_level')}</p>}

              <section className="mt-5">
                <h3 className="font-serif text-lg font-semibold text-loam-900">{t('field_day.stakes.fixed')}</h3>
                <FixedPoints staking={staking} choosing={choosing} onChoose={setChoosing} onPick={pickFixed} />
              </section>

              {staking.spacings && <Spacing staking={staking} onChange={(spacing) => { setChosen(null); setAsked({ spacing }) }} />}
              {staking.diagonals && <p className="mt-4 flex items-start gap-2 text-sm leading-snug text-loam-800"><Ruler className="mt-0.5 size-4 shrink-0" aria-hidden />{t('field_day.stakes.diagonals', { a: bothText(staking.diagonals[0].m, staking.diagonals[0].taut), b: bothText(staking.diagonals[1].m, staking.diagonals[1].taut) })}</p>}

              <Doubts mapId={map.id} ids={ids} doubts={page.doubts} canEdit={canEdit} onAsked={onTasks} />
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

      <StakePins
        land={land} staking={staking} at={at} choosing={choosing} change={change} seen={mode === 'back' ? seen : null} movable={mode === 'back' && movable}
        onStake={setChosen} onFixed={pickFixed} onMove={(i, spot) => setSeen((now) => ({ ...now, moved: spot ? { ...now.moved, [i]: spot } : Object.fromEntries(Object.entries(now.moved).filter(([k]) => Number(k) !== i)) }))}
      />
    </>
  )
}

/** A line or a row longer than one page: which stakes these are, and the ones before and after. */
function PageOf({ part, plants, still, onGo }: { part: Part; plants: boolean; still: boolean; onGo: (n: number) => void }) {
  return (
    <nav className="mt-3 rounded-2xl bg-white/80 p-1.5 ring-1 ring-loam-200" aria-label={partText(part)}>
      <div className="flex items-center gap-1">
        {!still && <IconButton label={t('field_day.stakes.previous_page')} disabled={part.n === 1} onClick={() => onGo(part.n - 1)} className="size-[44px]!"><ChevronLeft /></IconButton>}
        <p className="min-w-0 flex-1 text-center">
          <span className="block text-base font-semibold leading-tight text-loam-900">{partText(part)}</span>
          <span className="block text-sm text-loam-700">{t('field_day.reach.page', { n: part.n, of: part.of })}</span>
        </p>
        {!still && <IconButton label={t('field_day.stakes.next_page')} disabled={part.n === part.of} onClick={() => onGo(part.n + 1)} className="size-[44px]!"><ChevronRight /></IconButton>}
      </div>
      {!still && <p className="px-2 pb-1 text-center text-sm leading-snug text-loam-700">{t(plants ? 'field_day.stakes.part_plants' : 'field_day.stakes.part_why')}</p>}
    </nav>
  )
}

/** One stake every so many metres: only what the server would really set out, and why the others are missing. */
function Spacing({ staking, onChange }: { staking: Staking; onChange: (metres: number) => void }) {
  const spacings = staking.spacings!
  const missing = SPACINGS.filter((m) => !spacings.includes(m))
  return (
    <section className="mt-5">
      <h3 className="font-serif text-lg font-semibold text-loam-900">{t('field_day.stakes.spacing')}</h3>
      <Segmented
        className="mt-1.5 w-full [&>button]:min-h-[44px]" label={t('field_day.stakes.spacing')} value={String(staking.spacing)}
        options={spacings.map((m) => ({ value: String(m), label: `${m} m` }))} onChange={(m) => onChange(Number(m))}
      />
      {missing.length > 0 && <p className="mt-1 text-sm leading-snug text-loam-700">{t('field_day.stakes.spacing_why', { list: orText(missing.map(String)) })}</p>}
    </section>
  )
}

function Back({ onLeave, label }: { onLeave: () => void; label?: string }) {
  return <Button variant="ghost" size="sm" className="-ml-3 min-h-[44px]" onClick={onLeave}><ArrowLeft className="size-4" aria-hidden />{label ?? t('field_day.stakes.to_board')}</Button>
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
              {doubt.done ? <span className="flex min-h-[44px] shrink-0 items-center gap-1 px-2 text-sm text-leaf-800"><Check className="size-4" aria-hidden />{t('field_day.stakes.seen')}</span>
                : doubt.taskId ? <span className="flex min-h-[44px] shrink-0 items-center gap-1 px-2 text-sm text-loam-700"><Check className="size-4" aria-hidden />{t('field_day.stakes.in_tasks')}</span>
                  : canEdit && <Button size="sm" variant="secondary" className="min-h-[44px] shrink-0" disabled={busy != null} onClick={() => void ask(doubt.key)}>{busy === doubt.key && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('field_day.stakes.i_will_look')}</Button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The line, its stakes and the two tapes of the chosen one, on the land. */
function useStakesOnLand({ land, staking, at, change, path, height }: { land: Land; staking: Staking | null; at: number; change: Change | null; path: LngLat[] | null; height: (at: LngLat) => number | null }) {
  // Driven in when they first show, or are counted again; not when one is only chosen or moved.
  const stood = useRef('')
  useEffect(() => {
    if (!staking) return
    const key = `${staking.features.map((f) => f.id)}|${staking.part?.n}|${staking.stakes.length}|${staking.spacing}`
    const spots = staking.stakes.map((s, i) => land.at(change?.to[i] ?? [s.lng, s.lat]))
    land.stake(spots, at, stood.current !== key)
    stood.current = key
  }, [land, staking, at, change])
  useEffect(() => () => land.stake(null), [land])

  useEffect(() => {
    if (!staking) return
    const layer = staking.features[0].layer
    const closed = staking.shape === 'outline' || staking.shape === 'corners'
    const square = staking.shape === 'corners'
    const grid = (line: readonly LngLat[]) => (closed ? line.slice(0, -1) : line).map((p) => land.at(p))
    const own = path ? grid(path) : staking.shape === 'points' ? [] : staking.stakes.map((s) => land.at([s.lng, s.lat]))
    const next = change?.line ? grid(change.line) : null
    const stake = staking.stakes[at]
    const moves = (change?.to ?? []).flatMap((to, i) => (to ? [[land.at([staking.stakes[i].lng, staking.stakes[i].lat]), land.at(to)] as const] : []))
    const spot = change?.to[at] ?? ([stake.lng, stake.lat] as LngLat)
    const here = land.at(spot)
    const hooks = hooksOf(staking, at, change?.to)
    const tapes = (['a', 'b'] as const).flatMap((mark) => { const hook = hooks[mark]; return hook ? [{ mark, from: land.at(hook.at), m: tapeTo(hook, spot, height).m }] : [] })
    land.sheet.show((paper, sight) => {
      const on = (p: { x: number; y: number }) => land.sheet.spot(p)
      if (own.length) drawLine(paper, own.map(on), closed, next ? 'was' : 'ink', layer, square)
      if (next) drawLine(paper, next.map(on), closed, 'new', layer, square)
      for (const [was, is] of moves) drawMove(paper, sight, on(was), on(is))
      const to = on(here)
      if (tapes.length > 1) for (const { mark, from } of tapes) drawArc(paper, on(from), to, mark)
      for (const { mark, from, m } of tapes) drawTape(paper, sight, on(from), to, m, metres(m), mark, land.left())
    })
    return () => land.sheet.show(null)
  }, [land, staking, at, change, path, height])
}
