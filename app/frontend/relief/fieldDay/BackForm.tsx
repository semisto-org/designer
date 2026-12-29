import clsx from 'clsx'
import type { Geometry } from 'geojson'
import { ArrowRight, Check, Loader2, RotateCcw } from 'lucide-react'
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { Switch } from '@/components/ui/Switch'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { ownProperties } from '@/map/plants/properties'
import type { StudioHandle } from '@/relief/elements/ElementStudio'
import type { MapFeature } from '@/types'
import { MarkBadge, type Mark } from './FixedPoints.tsx'
import { distance, type LngLat } from './geodesy.ts'
import { Return, type Tick } from './returns.ts'
import { LEVEL_ENOUGH_M, movedBy, remembered, type Change, type SeenThere } from './seen.ts'
import { hooksOf, readSight, readTapes, tapeTo, type Height } from './setOut.ts'
import { Warn } from './StakeCard.tsx'
import type { Doubt, Staking } from './types.ts'
import { levelText, metres, numbersText } from './words.ts'

/** How one held the tape: pulled tight down the slope, or level. */
type How = 'taut' | 'flat'

/** « 12,5 » as people write it; null for what is not a number. */
function figure(text: string): number | null {
  const value = Number(text.trim().replace(/\s/g, '').replace('−', '-').replace(',', '.'))
  return text.trim() && Number.isFinite(value) ? value : null
}
const written = (value: number, digits: number) => new Intl.NumberFormat(localeTag(), { maximumFractionDigits: digits, useGrouping: false }).format(value)
const without = <T,>(all: Record<number, T>, i: number): Record<number, T> => Object.fromEntries(Object.entries(all).filter(([k]) => Number(k) !== i)) as Record<number, T>

/**
 * « J'en reviens »: for each stake, where it really stands, the level read
 * with the hose, what one saw. The land shows what the plan becomes; nothing
 * changes before the person says so, and « Annuler » takes it all back.
 */
export function BackForm({ mapId, staking, doubts, at, seen, setSeen, change, height, feature, features, studio, touch, movable, onDone }: {
  mapId: number
  staking: Staking
  doubts: Doubt[]
  at: number
  seen: SeenThere
  setSeen: Dispatch<SetStateAction<SeenThere>>
  change: Change
  height: Height
  feature: MapFeature | undefined
  features: MapFeature[]
  studio: RefObject<StudioHandle | null>
  touch: boolean
  movable: boolean
  /** `moved`: the plan itself changed, not only what is noted with it. */
  onDone: (made: Return, moved: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  // Most people pull the tape tight; asked only where that changes the figure.
  const slopes = staking.stakes.some((s) => s.a?.taut != null || s.b?.taut != null)
  const [how, setHow] = useState<How>('taut')
  const [ticked, setTicked] = useState<Record<number, boolean>>({})
  const ticks = doubts.flatMap((doubt): Tick[] => (doubt.taskId && (ticked[doubt.taskId] ?? !!doubt.done) !== !!doubt.done ? [{ taskId: doubt.taskId, done: !doubt.done }] : []))
  const stake = staking.stakes[at]
  const levels = Object.values(seen.levels)
  const remarks = Object.entries(seen.remarks).filter(([, text]) => text.trim())
  const moves = change.to.flatMap((to, i) => (to && movedBy(staking, i, to) > 0.01 ? [{ i, to }] : []))
  const nothing = !moves.length && !levels.length && !remarks.length && !ticks.length
  const uneven = staking.levelLine && levels.some((m) => Math.abs(m) >= LEVEL_ENOUGH_M)

  const tick = ({ taskId, done }: Tick) => api(`/maps/${mapId}/tasks/${taskId}`, { method: 'PATCH', body: { task: { completed: done } } })

  async function apply() {
    const editor = studio.current
    if (!editor || !feature) return
    setBusy(true)
    const today = new Date().toLocaleDateString('sv')
    const changed: Array<[MapFeature, MapFeature]> = []
    const notes: MapFeature[] = []
    try {
      if (moves.length || levels.length || remarks.length) {
        await editor.together(t('field_day.back.undo', { work: staking.label }), async () => {
          if (staking.shape === 'points') {
            for (const { i, to } of moves) {
              const plant = features.find((f) => f.properties.id === staking.stakes[i].featureId)
              if (plant) changed.push([plant, await editor.update(plant.properties.id, { geometry: { type: 'Point', coordinates: to.map((v) => Number(v.toFixed(8))) } })])
            }
          } else {
            const geometry: Geometry | null = !change.line ? null
              : feature.geometry.type === 'Polygon' ? { type: 'Polygon', coordinates: [change.line, ...feature.geometry.coordinates.slice(1)] } : { type: 'LineString', coordinates: change.line }
            if (geometry || levels.length) {
              changed.push([feature, await editor.update(feature.properties.id, {
                ...(geometry ? { geometry } : {}),
                // The line now goes where the stakes stand: it is no longer a few points with softened corners.
                properties: { ...ownProperties(feature), ...(geometry && staking.rounded ? { rounded: false } : {}), staking: remembered(staking, seen, change, today, feature.properties.staking) },
              })])
            }
          }
          for (const [i, text] of remarks) {
            const one = staking.stakes[Number(i)]
            notes.push(await editor.create({
              layer: 'notes', kind: 'note_point', name: t('field_day.back.note_name', { n: one.n, work: staking.label }), notes: text.trim(), properties: {},
              geometry: { type: 'Point', coordinates: change.to[Number(i)] ?? [one.lng, one.lat] },
            }))
          }
        })
      }
    } catch (error) {
      toast(error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('field_day.back.lost'), { tone: 'error' })
      return setBusy(false)
    }
    // The plan is changed: a tick that did not go through is said, and stays to be made on the list.
    const told = await Promise.allSettled(ticks.map(tick))
    if (told.some(({ status }) => status === 'rejected')) toast(t('field_day.back.ticks_lost'), { tone: 'error' })
    const kept = ticks.filter((_, i) => told[i].status === 'fulfilled')
    if (!changed.length && !notes.length && !kept.length) return setBusy(false)
    onDone(new Return({ changed, notes, ticks: kept }, tick), moves.length > 0)
  }

  return (
    <div className="mt-4">
      <p className="text-sm leading-snug text-loam-800">{t(movable ? (touch ? 'field_day.back.why_touch' : 'field_day.back.why_mouse') : 'field_day.back.why_fixed')}</p>
      {movable && stake.a && (stake.b || stake.sight) && <Tapes key={`tapes-${at}`} staking={staking} at={at} seen={seen} setSeen={setSeen} to={change.to} height={height} how={slopes ? how : 'flat'} onHow={slopes ? setHow : undefined} />}
      {at > 0 && staking.shape !== 'points' && staking.stakes[0].level != null && <LevelField key={`level-${at}`} modelled={change.relief[at]} moved={!!change.to[at] || !!change.to[0]} value={seen.levels[at]} n={stake.n} first={staking.stakes[0].n} onChange={(m) => setSeen((now) => ({ ...now, levels: m == null ? without(now.levels, at) : { ...now.levels, [at]: m } }))} />}
      <Field label={<span className="text-loam-900">{t('field_day.back.remark')}</span>} className="mt-3">
        <Textarea rows={2} maxLength={2000} value={seen.remarks[at] ?? ''} placeholder={t('field_day.back.remark_placeholder')} onChange={(event) => setSeen((now) => ({ ...now, remarks: { ...now.remarks, [at]: event.target.value } }))} className="text-base!" />
      </Field>

      <section className={clsx('mt-5 rounded-2xl p-3.5 ring-1', nothing ? 'ring-loam-200' : 'bg-white/85 shadow-sm ring-loam-300')} aria-live="polite">
        <h3 className="font-serif text-lg font-semibold text-loam-900">{t('field_day.back.what_changes')}</h3>
        {nothing ? <p className="mt-0.5 text-sm leading-snug text-loam-700">{t('field_day.back.nothing')}</p> : (
          <>
            {uneven && (
              <div className="mt-1 text-base">
                <Switch checked={seen.follow} onChange={(follow) => setSeen((now) => ({ ...now, follow }))} label={t('field_day.back.follow')} hint={t('field_day.back.follow_why')} />
              </div>
            )}
            <ul className="mt-1 space-y-1 text-sm leading-snug text-loam-800">
              {moves.filter(({ i }) => !change.levelled.some(({ n }) => n === staking.stakes[i].n)).map(({ i, to }) => {
                const { n } = staking.stakes[i]
                return (
                  <li key={i} className="flex min-h-[44px] items-center gap-1">
                    <span className="min-w-0 flex-1">{t('field_day.back.moved', { n, metres: metres(movedBy(staking, i, to)) })}</span>
                    <IconButton label={t('field_day.back.put_back', { n })} size="sm" className="size-[44px]!" onClick={() => setSeen((now) => ({ ...now, moved: without(now.moved, i) }))}><RotateCcw /></IconButton>
                  </li>
                )
              })}
              {change.levelled.map(({ n, metres: way, down }) => <li key={`l${n}`}>{t(down ? 'field_day.back.goes_down' : 'field_day.back.goes_up', { n, metres: metres(way) })}</li>)}
              {change.stubborn.length > 0 && <Warn>{t('field_day.back.stubborn', { list: change.stubborn.join(', ') })}</Warn>}
              {levels.length > 0 && <li>{t('field_day.back.levels', { count: levels.length })}</li>}
              {remarks.length > 0 && <li>{t('field_day.back.remarks', { count: remarks.length })}</li>}
              {ticks.length > 0 && <li>{t('field_day.back.ticks', { count: ticks.length })}</li>}
            </ul>
            {(change.length || (change.drop && levels.length > 0)) && (
              <dl className="mt-2 space-y-0.5 border-t border-loam-200 pt-2 text-sm">
                {change.length && <BeforeAfter label={t('field_day.back.length')} before={metres(change.length.before)} after={metres(change.length.after)} />}
                {change.drop && <BeforeAfter label={t('field_day.back.drop')} before={levelText(change.drop.before).replace('+', '')} after={levelText(change.drop.after).replace('+', '')} />}
              </dl>
            )}
          </>
        )}
      </section>
      <Ticks doubts={doubts} ticked={ticked} busy={busy} onTick={(id, done) => setTicked((now) => ({ ...now, [id]: done }))} />

      <div className="field-foot sticky -bottom-5 -mx-5 mt-4 border-t border-loam-200 bg-paper px-5 py-3">
        {!nothing && <p className="mb-2 text-sm leading-snug text-loam-900">{brief(staking, moves, levels.length, remarks.length, ticks.length)}</p>}
        {change.offLevel && <Warn as="p" className="mb-2 text-sm leading-snug">{t('field_day.back.off_level', { drop: levelText(change.offLevel.m).replace('+', ''), n: change.offLevel.low })}</Warn>}
        <Button size="lg" className="w-full" disabled={busy || nothing} onClick={() => void apply()}>
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Check className="size-5" aria-hidden />}{t(moves.length ? 'field_day.back.apply' : 'field_day.back.note')}
        </Button>
        {!nothing && <p className="mt-1.5 text-center text-sm text-loam-600">{t('field_day.back.undoable')}</p>}
      </div>
    </div>
  )
}

/** What the button is about to do, in a breath: the details stand just above, perhaps out of sight. */
function brief(staking: Staking, moves: ReadonlyArray<{ i: number; to: LngLat }>, levels: number, remarks: number, ticks: number): string {
  return [
    moves.length === 1 ? t('field_day.back.moved', { n: staking.stakes[moves[0].i].n, metres: metres(movedBy(staking, moves[0].i, moves[0].to)) }) : moves.length ? t('field_day.back.moved_many', { list: numbersText(moves.map(({ i }) => staking.stakes[i].n)) }) : '',
    levels ? t('field_day.back.levels', { count: levels }) : '',
    remarks ? t('field_day.back.remarks', { count: remarks }) : '',
    ticks ? t('field_day.back.ticks', { count: ticks }) : '',
  ].filter(Boolean).join(' ')
}

function BeforeAfter({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="min-w-0 flex-1 text-loam-700">{label}</dt>
      <dd className="flex items-center gap-1.5 whitespace-nowrap font-hand text-xl font-semibold text-loam-900"><span className="text-loam-500">{before}</span><ArrowRight className="size-3.5 text-loam-500" aria-hidden />{after}</dd>
    </div>
  )
}

/** The tapes as read outside: the stake goes where they meet, or straight on from the stakes one sighted along. */
function Tapes({ staking, at, seen, setSeen, to, height, how, onHow }: { staking: Staking; at: number; seen: SeenThere; setSeen: Dispatch<SetStateAction<SeenThere>>; to: Change['to']; height: Height; how: How; onHow?: (how: How) => void }) {
  const stake = staking.stakes[at]
  const hooks = hooksOf(staking, at, to)
  const marks = (['a', 'b'] as const).filter((mark) => stake[mark] && hooks[mark])
  const meant: LngLat = [stake.lng, stake.lat]
  const here = seen.moved[at]
  const [typed, setTyped] = useState<Record<Mark, string> | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  // Moved by hand on the land: the two tapes say where it is now.
  const hand = here ? here.join() : ''
  const [mine, setMine] = useState('')
  useEffect(() => { if (hand !== mine) { setTyped(null); setTrouble(null) } }, [hand, mine])
  const reads = (mark: Mark, spot: LngLat, held: How) => { const tape = tapeTo(hooks[mark]!, spot, height); return held === 'taut' ? tape.taut : tape.m }

  function measure(next: Record<Mark, string>, held: How) {
    setTyped(next)
    if (marks.every((mark) => !next[mark].trim())) { setTrouble(null); setMine(''); return setSeen((now) => ({ ...now, moved: without(now.moved, at) })) }
    const read = (mark: Mark) => figure(next[mark]) ?? reads(mark, here ?? meant, held)
    const taut = held === 'taut'
    const [far, near] = (stake.sight ?? []).map((n) => { const k = staking.stakes.findIndex((s) => s.n === n); return to[k] ?? ([staking.stakes[k].lng, staking.stakes[k].lat] as LngLat) })
    const found = far && near ? { at: readSight(far, near, read('a'), { taut, height }) } : readTapes(hooks.a!, hooks.b!, read('a'), read('b'), meant, { taut, height })
    if (!('at' in found)) return setTrouble('short' in found ? t('field_day.back.short', { metres: metres(found.short) }) : t('field_day.back.over', { metres: metres(found.over) }))
    // Ten metres off is more often a figure misread than a stake that walked.
    setTrouble(distance(found.at, meant) > 10 ? t('field_day.back.far_off', { metres: metres(distance(found.at, meant)) }) : null)
    setMine(found.at.join())
    setSeen((now) => ({ ...now, moved: { ...now.moved, [at]: found.at } }))
  }
  const shown = (mark: Mark) => typed?.[mark] ?? (here && hooks[mark] ? written(reads(mark, here, how), 2) : '')
  const now = { a: shown('a'), b: shown('b') }
  return (
    <div className="mt-3">
      {onHow && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm leading-snug text-loam-900" aria-hidden>{t('field_day.back.how')}</span>
          <Segmented
            className="shrink-0 [&>button]:min-h-[44px]" label={t('field_day.back.how')} value={how}
            options={[{ value: 'taut', label: t('field_day.back.taut') }, { value: 'flat', label: t('field_day.back.flat') }]}
            onChange={(next) => { onHow(next); if (typed) measure(typed, next) }}
          />
        </div>
      )}
      {stake.sight && <p className="mb-2 text-sm leading-snug text-loam-800">{t('field_day.stakes.sight', { a: stake.sight[0], b: stake.sight[1] })}</p>}
      <div className={clsx('grid gap-3', marks.length > 1 && 'grid-cols-2')}>
        {marks.map((mark) => {
          const from = stake[mark]!.from
          return (
            <Field key={mark} label={<span className="flex items-center gap-1.5 text-loam-900">{from == null && <MarkBadge mark={mark} className="size-5 text-sm" />}{from == null ? t('field_day.back.tape') : t('field_day.stakes.from_stake', { n: from })}</span>}>
              <span className="relative block">
                <Input inputMode="decimal" value={now[mark]} placeholder={written(reads(mark, meant, how), 2)} onChange={(event) => measure({ ...now, [mark]: event.target.value }, how)} className="min-h-[44px] pr-8! text-base! tabular-nums" />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-loam-500">m</span>
              </span>
            </Field>
          )
        })}
      </div>
      {trouble && <p className="mt-1.5 text-sm leading-snug text-clay-700" role="alert">{trouble}</p>}
    </div>
  )
}

function LevelField({ n, first, modelled, moved, value, onChange }: { n: number; first: number; /** What the relief says where the stake stands. */ modelled: number | null; moved: boolean; value: number | undefined; onChange: (m: number | null) => void }) {
  const [text, setText] = useState(value == null ? '' : written(value * 100, 1))
  return (
    <Field label={<span className="text-loam-900">{t('field_day.back.level', { n, first })}</span>} hint={modelled != null ? t(moved ? 'field_day.back.level_here' : 'field_day.back.level_model', { level: levelText(modelled) }) : undefined} className="mt-3">
      <span className="relative block">
        <Input
          inputMode="text" value={text} placeholder={modelled != null ? written(modelled * 100, 0) : '0'} className="min-h-[44px] pr-10! text-base! tabular-nums"
          onChange={(event) => { setText(event.target.value); const cm = figure(event.target.value); onChange(cm == null ? null : cm / 100) }}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-loam-500">cm</span>
      </span>
    </Field>
  )
}

/** What one had said one would go and look at: ticked here, on the way in, and written with the rest. */
function Ticks({ doubts, ticked, busy, onTick }: { doubts: Doubt[]; ticked: Record<number, boolean>; busy: boolean; onTick: (taskId: number, done: boolean) => void }) {
  const asked = doubts.filter((doubt) => doubt.taskId)
  if (!asked.length) return null
  return (
    <fieldset className="mt-4">
      <legend className="font-serif text-lg font-semibold text-loam-900">{t('field_day.back.looked')}</legend>
      {asked.map(({ key, taskId, title, done }) => (
        <label key={key} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-loam-900">
          <input type="checkbox" className="size-6 shrink-0 rounded border-loam-300 text-leaf-600 focus:ring-prune-600" checked={ticked[taskId!] ?? !!done} disabled={busy} onChange={(event) => onTick(taskId!, event.target.checked)} />
          <span>{title}</span>
        </label>
      ))}
    </fieldset>
  )
}
