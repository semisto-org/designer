import clsx from 'clsx'
import type { Geometry } from 'geojson'
import { ArrowRight, Check, Loader2, RotateCcw } from 'lucide-react'
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { Switch } from '@/components/ui/Switch'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { ownProperties } from '@/map/plants/properties'
import type { StudioHandle } from '@/relief/elements/ElementStudio'
import type { MapFeature } from '@/types'
import { distance, type LngLat } from './geodesy.ts'
import { LEVEL_ENOUGH_M, movedBy, remembered, type Change, type SeenThere } from './seen.ts'
import { setOut } from './setOut.ts'
import type { Doubt, Staking } from './types.ts'
import { levelText, metres } from './words.ts'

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
export function BackForm({ mapId, staking, doubts, at, seen, setSeen, change, feature, features, studio, touch, movable, onDone, onTasks }: {
  mapId: number
  staking: Staking
  doubts: Doubt[]
  at: number
  seen: SeenThere
  setSeen: Dispatch<SetStateAction<SeenThere>>
  change: Change
  feature: MapFeature | undefined
  features: MapFeature[]
  studio: RefObject<StudioHandle | null>
  touch: boolean
  movable: boolean
  onDone: (changed: boolean) => void
  onTasks: () => void
}) {
  const [busy, setBusy] = useState(false)
  const stake = staking.stakes[at]
  const levels = Object.values(seen.levels)
  const remarks = Object.entries(seen.remarks).filter(([, text]) => text.trim())
  const moves = change.to.flatMap((to, i) => (to && movedBy(staking, i, to) > 0.01 ? [{ i, to }] : []))
  const nothing = !moves.length && !levels.length && !remarks.length
  const uneven = staking.levelLine && levels.some((m) => Math.abs(m) >= LEVEL_ENOUGH_M)

  async function apply() {
    const editor = studio.current
    if (!editor || !feature) return
    setBusy(true)
    const today = new Date().toLocaleDateString('sv')
    try {
      await editor.together(t('field_day.back.undo', { work: staking.label }), async () => {
        if (staking.shape === 'points') {
          for (const { i, to } of moves) {
            const plant = features.find((f) => f.properties.id === staking.stakes[i].featureId)
            if (plant) await editor.update(plant.properties.id, { geometry: { type: 'Point', coordinates: to.map((v) => Number(v.toFixed(8))) } })
          }
        } else {
          const geometry: Geometry | null = !change.line ? null
            : feature.geometry.type === 'Polygon' ? { type: 'Polygon', coordinates: [change.line, ...feature.geometry.coordinates.slice(1)] } : { type: 'LineString', coordinates: change.line }
          if (geometry || levels.length) {
            await editor.update(feature.properties.id, {
              ...(geometry ? { geometry } : {}),
              // The line now goes where the stakes stand: it is no longer a few points with softened corners.
              properties: { ...ownProperties(feature), ...(geometry && staking.rounded ? { rounded: false } : {}), staking: remembered(staking, seen, change, today) },
            })
          }
        }
        for (const [i, text] of remarks) {
          const one = staking.stakes[Number(i)]
          await editor.create({
            layer: 'notes', kind: 'note_point', name: t('field_day.back.note_name', { n: one.n, work: staking.label }), notes: text.trim(), properties: {},
            geometry: { type: 'Point', coordinates: change.to[Number(i)] ?? [one.lng, one.lat] },
          })
        }
      })
      onDone(moves.length > 0)
    } catch (error) {
      toast(error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('field_day.back.lost'), { tone: 'error' })
      setBusy(false)
    }
  }

  return (
    <div className="mt-4">
      <p className="text-sm leading-snug text-loam-800">{t(movable ? (touch ? 'field_day.back.why_touch' : 'field_day.back.why_mouse') : 'field_day.back.why_fixed')}</p>
      {movable && staking.fixed.a && staking.fixed.b && <Tapes key={`tapes-${at}`} staking={staking} at={at} seen={seen} setSeen={setSeen} />}
      {at > 0 && staking.stakes[0].level != null && <LevelField key={`level-${at}`} modelled={stake.level ?? null} value={seen.levels[at]} n={stake.n} onChange={(m) => setSeen((now) => ({ ...now, levels: m == null ? without(now.levels, at) : { ...now.levels, [at]: m } }))} />}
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
              {moves.filter(({ i }) => !change.levelled.some(({ n }) => n === i + 1)).map(({ i, to }) => (
                <li key={i} className="flex min-h-8 items-center gap-1">
                  <span className="min-w-0 flex-1">{t('field_day.back.moved', { n: i + 1, metres: metres(movedBy(staking, i, to)) })}</span>
                  <IconButton label={t('field_day.back.put_back', { n: i + 1 })} size="sm" className="size-11! -my-1.5" onClick={() => setSeen((now) => ({ ...now, moved: without(now.moved, i) }))}><RotateCcw /></IconButton>
                </li>
              ))}
              {change.levelled.map(({ n, metres: way, down }) => <li key={`l${n}`}>{t(down ? 'field_day.back.goes_down' : 'field_day.back.goes_up', { n, metres: metres(way) })}</li>)}
              {change.stubborn.length > 0 && <li className="border-l-2 border-humus-400 pl-2 text-humus-800">{t('field_day.back.stubborn', { list: change.stubborn.join(', ') })}</li>}
              {!!levels.length && !change.levelled.length && <li>{t('field_day.back.levels', { count: levels.length })}</li>}
              {remarks.length > 0 && <li>{t('field_day.back.remarks', { count: remarks.length })}</li>}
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
      <Ticks mapId={mapId} doubts={doubts} onTasks={onTasks} />

      <div className="field-foot sticky -bottom-5 -mx-5 mt-4 border-t border-loam-200 bg-paper px-5 py-3">
        {!nothing && <p className="mb-2 text-sm leading-snug text-loam-900">{brief(staking, moves, change.levelled.length ? 0 : levels.length, remarks.length)}</p>}
        <Button size="lg" className="w-full" disabled={busy || nothing} onClick={() => void apply()}>
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Check className="size-5" aria-hidden />}{t(moves.length ? 'field_day.back.apply' : 'field_day.back.note')}
        </Button>
        {!nothing && <p className="mt-1.5 text-center text-sm text-loam-600">{t('field_day.back.undoable')}</p>}
      </div>
    </div>
  )
}

/** What the button is about to do, in a breath: the details stand just above, perhaps out of sight. */
function brief(staking: Staking, moves: ReadonlyArray<{ i: number; to: LngLat }>, levels: number, remarks: number): string {
  return [
    moves.length === 1 ? t('field_day.back.moved', { n: moves[0].i + 1, metres: metres(movedBy(staking, moves[0].i, moves[0].to)) }) : moves.length ? t('field_day.back.moved_many', { list: moves.map(({ i }) => i + 1).join(', ') }) : '',
    levels ? t('field_day.back.levels', { count: levels }) : '',
    remarks ? t('field_day.back.remarks', { count: remarks }) : '',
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

/** The two tapes as read outside: the stake goes where they meet. */
function Tapes({ staking, at, seen, setSeen }: { staking: Staking; at: number; seen: SeenThere; setSeen: Dispatch<SetStateAction<SeenThere>> }) {
  const stake = staking.stakes[at]
  const a: LngLat = [staking.fixed.a!.lng, staking.fixed.a!.lat]
  const b: LngLat = [staking.fixed.b!.lng, staking.fixed.b!.lat]
  const meant: LngLat = [stake.lng, stake.lat]
  const here = seen.moved[at]
  const [typed, setTyped] = useState<{ a: string; b: string } | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  // Moved by hand on the land: the two tapes say where it is now.
  const hand = here ? here.join() : ''
  const [mine, setMine] = useState('')
  useEffect(() => { if (hand !== mine) { setTyped(null); setTrouble(null) } }, [hand, mine])

  function measure(next: { a: string; b: string }) {
    setTyped(next)
    const [fromA, fromB] = [figure(next.a) ?? distance(a, here ?? meant), figure(next.b) ?? distance(b, here ?? meant)]
    if (!next.a.trim() && !next.b.trim()) { setTrouble(null); setMine(''); return setSeen((now) => ({ ...now, moved: without(now.moved, at) })) }
    const found = setOut(a, b, fromA, fromB, meant)
    if (!('at' in found)) return setTrouble('short' in found ? t('field_day.back.short', { metres: metres(found.short) }) : t('field_day.back.over', { metres: metres(found.over) }))
    // Ten metres off is more often a figure misread than a stake that walked.
    setTrouble(distance(found.at, meant) > 10 ? t('field_day.back.far_off', { metres: metres(distance(found.at, meant)) }) : null)
    setMine(found.at.join())
    setSeen((now) => ({ ...now, moved: { ...now.moved, [at]: found.at } }))
  }
  const shown = { a: typed?.a ?? (here ? written(distance(a, here), 2) : ''), b: typed?.b ?? (here ? written(distance(b, here), 2) : '') }
  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-3">
        {(['a', 'b'] as const).map((mark) => (
          <Field key={mark} label={<span className="flex items-center gap-1.5 text-loam-900"><span className={clsx('grid size-5 place-items-center rounded text-sm font-bold text-white', mark === 'a' ? 'bg-prune-800' : 'bg-humus-700')}>{mark.toUpperCase()}</span>{t('field_day.back.tape')}</span>}>
            <span className="relative block">
              <Input inputMode="decimal" value={shown[mark]} placeholder={written(stake[mark]?.m ?? 0, 2)} onChange={(event) => measure({ ...shown, [mark]: event.target.value })} className="min-h-11 pr-8! text-base! tabular-nums" />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-loam-500">m</span>
            </span>
          </Field>
        ))}
      </div>
      {trouble && <p className="mt-1.5 text-sm leading-snug text-clay-700" role="alert">{trouble}</p>}
    </div>
  )
}

function LevelField({ n, modelled, value, onChange }: { n: number; modelled: number | null; value: number | undefined; onChange: (m: number | null) => void }) {
  const [text, setText] = useState(value == null ? '' : written(value * 100, 1))
  return (
    <Field label={<span className="text-loam-900">{t('field_day.back.level', { n })}</span>} hint={modelled != null ? t('field_day.back.level_model', { level: levelText(modelled) }) : undefined} className="mt-3">
      <span className="relative block">
        <Input
          inputMode="text" value={text} placeholder={modelled != null ? written(modelled * 100, 0) : '0'} className="min-h-11 pr-10! text-base! tabular-nums"
          onChange={(event) => { setText(event.target.value); const cm = figure(event.target.value); onChange(cm == null ? null : cm / 100) }}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-loam-500">cm</span>
      </span>
    </Field>
  )
}

/** What one had said one would go and look at: ticked here, on the way in. */
function Ticks({ mapId, doubts, onTasks }: { mapId: number; doubts: Doubt[]; onTasks: () => void }) {
  const [busy, setBusy] = useState<number | null>(null)
  const asked = doubts.filter((doubt) => doubt.taskId)
  if (!asked.length) return null
  const tick = async (doubt: Doubt) => {
    setBusy(doubt.taskId!)
    try {
      await api(`/maps/${mapId}/tasks/${doubt.taskId}`, { method: 'PATCH', body: { task: { completed: !doubt.done } } })
      onTasks()
    } catch { toast(t('field_day.book.lost'), { tone: 'error' }) } finally { setBusy(null) }
  }
  return (
    <fieldset className="mt-4">
      <legend className="font-serif text-lg font-semibold text-loam-900">{t('field_day.back.looked')}</legend>
      {asked.map((doubt) => (
        <label key={doubt.key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-loam-900">
          <input type="checkbox" className="size-5 shrink-0 rounded border-loam-300 text-leaf-600 focus:ring-prune-600" checked={!!doubt.done} disabled={busy != null} onChange={() => void tick(doubt)} />
          <span>{doubt.title}</span>
        </label>
      ))}
    </fieldset>
  )
}
