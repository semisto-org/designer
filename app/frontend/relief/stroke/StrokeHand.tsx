import clsx from 'clsx'
import { router } from '@inertiajs/react'
import { FileText, Loader2, RotateCcw, Spline, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { IconButton } from '@/components/ui/IconButton'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { listenFingerTaps } from '@/map/editor/fingerTaps'
import { setPlanting, usePlanting } from '@/map/plants/store'
import { canBePlanned } from '@/map/scenario'
import { shownVariantId } from '@/map/variants/store'
import type { ReliefController } from '@/relief/controller'
import { GROWTH_YEARS, scatter, type GrowingPlantsData } from '@/relief/growth'
import { toGrid } from '@/relief/grid'
import { paletteNeeds, palettePlant } from '@/relief/paletteItem'
import type { StudioHandle } from '@/relief/elements/ElementStudio'
import type { PaletteItem, PlantingState } from '@/types/plants'
import type { MapFeature } from '@/types'
import { Bud } from './Bud.tsx'
import { elementOf } from './element.ts'
import { Godet, GODET_ID } from './Godet.tsx'
import { StrokeHand, type Focus, type HandState, type Ink, type Made, type Work } from './hand.ts'
import { PATH_INK, type PathInk } from './pathStroke.ts'
import type { PlantInk } from './plantStroke.ts'
import { densityAt, PATCH_SHOWN, spacingOf } from './planting.ts'
import { lengthOf } from './room.ts'
import type { Send } from './saves.ts'
import { joined, madeLines, noteLines, type Lines } from './words.ts'
import './stroke.css'

export type StrokeHandHandle = {
  /** A plant chosen in « Ajouter » becomes the ink. */
  take: (item: PaletteItem) => void
  /** Drawing or saving: what others change can wait a moment. */
  holding: () => boolean
}

type Growth = { target: number; set: (year: number) => void }

type Props = {
  ref?: Ref<StrokeHandHandle>
  mapId: number
  controller: RefObject<ReliefController | null>
  /** The element that holds the 3D picture. */
  surface: RefObject<HTMLDivElement | null>
  studio: RefObject<StudioHandle | null>
  touch: boolean
  /** Whether the hand can draw now: no other tool of the page holds the pointer. */
  active: boolean
  /** Drawn in « Le projet », as the page's other tools do. */
  project: boolean
  elements: MapFeature[]
  growing: GrowingPlantsData
  growth: Growth
  /** The year of the plan one is in. */
  today: number
  /** The element whose sheet is open. */
  selectedId: number | null
  /** An ink is taken: the page closes what is open, and shows the project to plant in. */
  onTake: (ink: Ink) => void
  onMore: (page: 'root' | 'plants') => void
  onSheet: (id: number) => void
  /** The composition of a patch is saved: what grows in 3D with it. */
  onPlanted: () => void
}

const SWATCHES = 6
/** The tag of what was just drawn stays this long (ms), as « Annuler » does. */
const TAG_MS = 7000

/** Lessons are given once. */
function learnt(key: string): boolean {
  try { return window.localStorage.getItem(`relief.hand.${key}`) === 'yes' } catch { return false }
}
function learn(key: string) {
  try { window.localStorage.setItem(`relief.hand.${key}`, 'yes') } catch { /* private mode: told again next time */ }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The new hand of the 3D view: an ink, the land that answers, the plants and works it makes. */
export default function StrokeHandLayer(props: Props) {
  const { ref, mapId, controller, surface, touch, active, elements, growing, growth, today, selectedId } = props
  const latest = useRef(props)
  latest.current = props
  const paper = useRef<HTMLCanvasElement>(null)
  const [hand, setHand] = useState<StrokeHand | null>(null)

  useEffect(() => {
    const land = controller.current?.strokeLand
    if (!land || !surface.current || !paper.current) return
    const made: StrokeHand = new StrokeHand({
      land, surface: surface.current, paper: paper.current, calm: reducedMotion(),
      words: { december: t('relief_stroke.halo.december'), june: t('relief_stroke.halo.june'), noon: t('relief_stroke.halo.noon') },
      send: (work, saved) => sending(work, saved, latest, (id, spots, seeds) => made.layPatch(id, spots, seeds)),
      failure: (error) => (error instanceof ApiError && error.status < 500 && error.status !== 401
        ? { refused: true, message: typeof error.data.message === 'string' ? error.data.message : '' } : { refused: false, message: '' }),
    })
    if (import.meta.env.MODE === 'development') Object.assign(window, { __hand: made })
    setHand(made)
    return () => {
      made.dispose()
      setHand(null)
    }
  }, [controller, surface])

  const root = surface.current?.parentElement ?? null
  useEffect(() => {
    if (!root) return
    root.dataset.strokeHand = ''
    return () => { delete root.dataset.strokeHand }
  }, [root])

  return (
    <>
      <canvas ref={paper} width={1} height={1} className="stroke-keeps pointer-events-none absolute inset-0 size-full" aria-hidden />
      {hand && <HandParts key={mapId} {...props} ref={ref} hand={hand} root={root} touch={touch} active={active} elements={elements} growing={growing} growth={growth} today={today} selectedId={selectedId} />}
    </>
  )
}

function HandParts({ ref, hand, root, mapId, controller, surface, studio, touch, active, elements, growing, growth, today, selectedId, onTake, onMore, onSheet }: Props & { hand: StrokeHand; root: HTMLElement | null }) {
  const state = useSyncExternalStore(hand.subscribe, hand.get)
  const { ink, drawing, note, made, failed, budding } = state
  const { data } = usePlanting(mapId)
  const [recent, setRecent] = useState<string[]>([])
  // On foot or for a car: the path keeps the last one chosen.
  const [pathInk, setPathInk] = useState<PathInk>(PATH_INK)
  const [, refresh] = useState(0)
  const growthRef = useRef(growth)
  growthRef.current = growth

  const inks = useMemo(() => {
    const all = (data?.palette ?? []).map((item) => inkOf(mapId, item, today))
    const rank = (one: PlantInk) => { const i = recent.indexOf(one.key); return i < 0 ? recent.length : i }
    return all.map((one, i) => ({ one, i })).sort((a, b) => rank(a.one) - rank(b.one) || a.i - b.i).slice(0, SWATCHES).map(({ one }) => one)
    // `data` brings the growth of each species with the palette.
  }, [data, recent, mapId, today])

  // A plant in hand is shown grown, fifteen years on, unless another year is chosen; put down, the year comes back.
  const lent = useRef<{ from: number; to: number } | null>(null)
  function lend(on: boolean) {
    const { target, set } = growthRef.current
    if (on) {
      if (lent.current || Math.round(target) !== today) return
      lent.current = { from: target, to: Math.min(GROWTH_YEARS, today + 15) }
      set(lent.current.to)
    } else if (lent.current) {
      const { from, to } = lent.current
      lent.current = null
      if (target === to) set(from)
    }
  }

  function take(next: Ink | null) {
    if (next) onTake(next)
    if (next?.kind === 'path') setPathInk(next)
    if (next?.kind === 'plant') setRecent((list) => [next.key, ...list.filter((key) => key !== next.key)].slice(0, SWATCHES))
    hand.take(next)
  }
  // Put down with Escape, or by another tool: the year comes back all the same.
  const planting = ink?.kind === 'plant'
  useEffect(() => { lend(planting) }, [planting]) // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({
    take: (item) => take(inkOf(mapId, item, today)),
    holding: () => hand.busy,
  }))

  useEffect(() => { hand.setActive(active) }, [hand, active])
  useEffect(() => { if (!active) hand.take(null) }, [hand, active])

  // ---- What grows on the map takes the place of what was drawn see-through.
  const standing = useMemo(() => new Set([...growing.plants.map((p) => p.id), ...growing.patches.filter((p) => p.lines.length > 0).map((p) => p.id)]), [growing])
  useEffect(() => { hand.grown((id) => standing.has(id)) }, [hand, standing, made?.ids, state.unsaved])

  // ---- The plant whose sheet is open has its halo and its bud.
  const chosen = useRef(false)
  useEffect(() => {
    const c = controller.current
    const found = selectedId != null ? c?.plantOfFeature(selectedId) : null
    if (!found) {
      if (chosen.current) hand.show(null)
      chosen.current = false
      return
    }
    chosen.current = true
    const { plant, needs } = found
    const focus: Focus = { plant, spot: { x: plant.x, y: plant.y }, level: 'unknown' }
    hand.show(focus)
    const land = c?.strokeLand
    void land?.read().then(() => {
      if (chosen.current && hand.get().budding === focus) hand.show({ ...focus, level: land.fit(focus.spot, needs)?.level ?? 'unknown' })
    })
  }, [hand, controller, selectedId, growing])
  const buddingName = budding && (selectedId != null ? growing.plants.find((p) => p.id === selectedId)?.name : made?.ink.kind === 'plant' ? made.ink.name : ink?.kind === 'plant' ? ink.name : null)

  // ---- « Annuler » and « Rétablir » : the buttons, two and three fingers, ⌘Z.
  const step = useRef<(direction: 'undo' | 'redo') => void>(() => {})
  step.current = (direction) => {
    if (direction === 'undo' && hand.takeBack()) return
    hand.letGo()
    hand.show(null)
    // What is on its way first reaches the map: then it can be taken back.
    void hand.settled().then(() => studio.current?.step(direction)).then(() => refresh((n) => n + 1))
  }
  useEffect(() => {
    if (!root || !surface.current) return
    return listenFingerTaps(root, surface.current, (direction) => step.current(direction))
  }, [root, surface])
  useEffect(() => {
    // The studio's own ⌘Z knows nothing of a stroke in hand, on its way, or refused.
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z' || (!hand.busy && !hand.unsaved)) return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      step.current(event.shiftKey ? 'redo' : 'undo')
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [hand])
  // The history is written once the elements are there: read it again just after.
  useEffect(() => {
    const timer = window.setTimeout(() => refresh((n) => n + 1), 30)
    return () => window.clearTimeout(timer)
  }, [elements, state.unsaved])

  // ---- Its tag goes after a moment, or with what it speaks of.
  const there = made?.ids?.some((id) => standing.has(id) || elements.some((f) => f.properties.id === id)) ?? false
  const appeared = useRef<number | null>(null)
  if (made && there) appeared.current = made.id
  const gone = made != null && !there && appeared.current === made.id
  const [resting, setResting] = useState(false)
  useEffect(() => {
    if (!made) return
    if (gone) { hand.letGo(); hand.show(null); return }
    if (resting || !made.ids) return
    const timer = window.setTimeout(() => hand.letGo(), TAG_MS)
    return () => window.clearTimeout(timer)
  }, [hand, made, gone, resting])

  // ---- Leaving with a stroke that is not on the map yet.
  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => { if (hand.unsaved) event.preventDefault() }
    window.addEventListener('beforeunload', onUnload)
    let sure = false
    const stop = router.on('before', (event) => {
      const { visit } = event.detail
      if (sure || !hand.unsaved || visit.only.length || visit.method !== 'get') return
      event.preventDefault()
      void confirmAction({
        title: t('relief_stroke.leaving.title'), body: t('relief_stroke.leaving.body'), tone: 'danger',
        confirmLabel: t('relief_stroke.leaving.confirm'), cancelLabel: t('relief_stroke.leaving.stay'),
      }).then((yes) => {
        if (!yes) return
        sure = true
        router.visit(visit.url)
      })
    })
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      stop()
    }
  }, [hand])

  useEffect(() => {
    if (!root) return
    if (drawing) root.dataset.strokeDrawing = ''
    else delete root.dataset.strokeDrawing
    return () => { delete root.dataset.strokeDrawing }
  }, [root, drawing])

  // ---- What each ink can do, said until it was used once.
  const [known, setKnown] = useState(() => ({ water: learnt('water'), path: learnt('path'), shelter: learnt('shelter'), plant: learnt('plant'), walk: learnt('walk'), corners: learnt('corners'), bud: learnt('bud'), level: learnt('level'), stake: learnt('stake') }))
  const teach = (key: keyof typeof known) => {
    learn(key)
    setKnown((current) => (current[key] ? current : { ...current, [key]: true }))
  }
  useEffect(() => { if (made && !known[made.ink.kind]) teach(made.ink.kind) }, [made]) // eslint-disable-line react-hooks/exhaustive-deps
  const lesson = ink && !known[ink.kind] ? `${joined(t(`relief_stroke.lesson.${ink.kind}`))} ${t(touch ? 'relief_stroke.lesson.turn_touch' : 'relief_stroke.lesson.turn_mouse')}` : null
  // One piece of advice for the land itself, once each, on the tag of the first swale, path, shelter and the first tree pulled.
  const [advised, setAdvised] = useState<number | null>(null)
  const advice = made && ADVICE[made.note.kind]
  useEffect(() => {
    if (!made?.ids || !advice || known[advice]) return
    setAdvised(made.id)
    learn(advice)
  }, [made, advice, known])
  const [pulledOnce, setPulledOnce] = useState(false)

  const shown = active || failed.length > 0
  return (
    <>
      {note && (
        <TipNote hand={hand} hint={note.kind === 'hint'}>
          <NoteLines lines={noteLines(note, ink?.kind === 'plant' ? ink.name : '', ink?.kind === 'plant' ? ink.spacing : 0)} />
        </TipNote>
      )}
      {budding && buddingName && !drawing && (
        <Bud
          key={`${budding.spot.x} ${budding.spot.y}`} hand={hand} focus={budding} name={buddingName} growth={{ ...growth, set: (year) => { if (!pulledOnce) setPulledOnce(true); teach('bud'); growth.set(year) } }}
          today={today} touch={touch} hint={!known.bud}
        />
      )}
      {made && !drawing && (
        <MadeTag
          hand={hand} made={made} left={budding != null}
          advice={warningOf(made) ?? (advised === made.id && advice ? t(`relief_stroke.advice.${advice}`) : null) ?? (pulledOnce && !known.stake && made.note.kind === 'plant' ? t('relief_stroke.advice.stake') : null)}
          onRest={setResting} onClose={() => { if (pulledOnce) teach('stake'); hand.letGo() }}
          onSheet={made.ids ? () => { const id = made.ids![0]; take(null); onSheet(id) } : undefined}
          onAdjust={made.ids && RESHAPED.has(made.note.kind) ? () => { const id = made.ids![0]; take(null); void studio.current?.reshape(id) } : undefined}
          onUndo={() => step.current('undo')}
        />
      )}
      {failed.map((one) => (
        <Pinned key={one.id} hand={hand} at={one.at} className="w-80 rounded-2xl bg-paper p-3.5 shadow-[0_8px_24px_rgb(26_26_26/0.24)] ring-1 ring-humus-500" alert>
          <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{t('relief_stroke.failed.title')}</p>
          <p className="mt-0.5 text-sm text-loam-800">{!one.failure.refused ? t('relief_stroke.failed.lost') : one.failure.message ? t('relief_stroke.failed.refused', { message: one.failure.message }) : t('relief_stroke.failed.refused_plain')}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" className="min-h-11" onClick={() => hand.again()}><RotateCcw className="size-4" aria-hidden />{t('relief_stroke.failed.again')}</Button>
            <Button size="sm" variant="ghost" className="min-h-11" onClick={() => hand.drop(one.id)}><Trash2 className="size-4" aria-hidden />{t('relief_stroke.failed.drop')}</Button>
          </div>
        </Pinned>
      ))}
      {shown && (
        <Godet
          ink={ink} inks={inks} pathInk={pathInk} onTake={take} onMore={(page) => { hand.letGo(); onMore(page) }} touch={touch} quiet={drawing}
          steps={{ undo: !!studio.current?.steps().undo || state.unsaved > 0, redo: !!studio.current?.steps().redo && !state.unsaved }}
          onStep={(direction) => step.current(direction)} lesson={lesson}
        />
      )}
    </>
  )
}

/** What to go and see on the land, said once with the first of each. */
const ADVICE: Partial<Record<Made['note']['kind'], 'level' | 'walk' | 'corners'>> = { swale: 'level', path: 'walk', shelter: 'corners' }
/** Drawn with few points: « Ajuster » takes them one by one. */
const RESHAPED: ReadonlySet<Made['note']['kind']> = new Set(['path', 'ditch', 'shelter'] as const)

/** What to change in what was just drawn, each time it asks for it. */
function warningOf({ note }: Made): string | null {
  if (note.kind === 'ditch') return t('relief_stroke.advice.ditch')
  if (note.kind === 'path' && note.steepest?.climb === 'steep') return t(note.way === 'path' ? 'relief_stroke.advice.steep_path' : 'relief_stroke.advice.steep_track')
  return null
}

/** The ink of a plant of the palette. */
function inkOf(mapId: number, item: PaletteItem, today: number): PlantInk {
  const plant = palettePlant(mapId, item, today)
  return {
    kind: 'plant', key: `${item.speciesId}:${item.varietyId ?? ''}`, speciesId: item.speciesId, varietyId: item.varietyId,
    name: item.name, plant, needs: paletteNeeds(item), spacing: spacingOf(plant.spreadM, plant.strata),
  }
}

/** The studio saves it, so that « Annuler » takes it back; a retry goes on from what is already on the map. */
function sending(
  work: Work, saved: (ids: number[]) => void, latest: RefObject<Props>,
  lay: (id: number, spots: Array<{ x: number; y: number }>, seeds: number[]) => void,
): Send {
  if (work.kind === 'plants') {
    const { ink, positions } = work
    // The stroke's own: sent twice, the row is planted once.
    const token = crypto.randomUUID()
    return async () => {
      const editor = await ready(latest)
      const { mapId, project } = latest.current
      const variant = project ? shownVariantId() : null
      const { features } = await api<{ features: MapFeature[] }>(`/maps/${mapId}/plant_row`, {
        method: 'POST',
        body: { row: { token, positions, properties: { species_id: ink.speciesId, ...(ink.varietyId ? { variety_id: ink.varietyId } : {}) }, ...(variant != null ? { variant_id: variant } : {}) } },
      })
      editor.row(features, t('relief_stroke.undo.row', { name: ink.name }))
      saved(features.map((plant) => plant.properties.id))
    }
  }
  const ids: number[] = []
  if (work.kind === 'patch') {
    const { ink, geometry } = work
    return async () => {
      const { mapId, controller, project } = latest.current
      const editor = await ready(latest)
      if (!ids.length) {
        const planned = project && canBePlanned('plants', 'patch')
        ids.push((await editor.create({ layer: 'plants', kind: 'patch', geometry, properties: planned ? { planned: true } : {} })).properties.id)
      }
      const { planting } = await api<{ planting: PlantingState }>(`/maps/${mapId}/features/${ids[0]}/patch_items`, {
        method: 'POST', body: { patch_item: { species_id: ink.speciesId, variety_id: ink.varietyId, density: densityAt(ink.spacing) } },
      })
      setPlanting(mapId, planting)
      const land = controller.current?.strokeLand
      const outline = geometry.type === 'Polygon' ? geometry.coordinates[0] : null
      if (land && outline) {
        const ring = outline.map((p) => toGrid(land.meta, p as [number, number]))
        const count = planting.patches[ids[0]]?.items[0]?.quantity ?? 0
        // As scenePlants will stand them: the very places, before the page brings them.
        const spots = count ? scatter(ring, Math.min(count, PATCH_SHOWN), ids[0] * 131) : []
        if (spots.length) lay(ids[0], spots, spots.map((p) => Math.round(p.x * 1000 + p.y * 7)))
      }
      saved([...ids])
      latest.current.onPlanted()
    }
  }
  const element = elementOf(work)
  return async () => {
    const { project } = latest.current
    const editor = await ready(latest)
    const planned = project && canBePlanned(element.layer, element.kind)
    const feature = await editor.create({ ...element, properties: { ...element.properties, ...(planned ? { planned: true } : {}) } })
    saved([feature.properties.id])
  }
}

/** The studio is fetched with the first ink: the very first stroke may wait for it a moment. */
async function ready(latest: RefObject<Props>): Promise<StudioHandle> {
  for (let tries = 0; tries < 200; tries++) {
    const editor = latest.current.studio.current
    if (editor) return editor
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('The studio is not loaded yet')
}

function NoteLines({ lines: { title, more } }: { lines: Lines }) {
  return (
    <>
      {title && <span className="block text-[1.75rem] font-bold leading-7">{title}</span>}
      {more.map((line) => <span key={line} className="block text-[1.375rem] font-semibold leading-[1.45rem]">{line}</span>)}
    </>
  )
}

/** What the land answers, in handwriting beside the tip. */
function TipNote({ hand, hint, children }: { hand: StrokeHand; hint: boolean; children: ReactNode }) {
  return (
    <p
      ref={hand.tipRef} role={hint ? 'status' : undefined} aria-hidden={hint ? undefined : true}
      className="stroke-keeps pointer-events-none absolute left-0 top-0 z-20 max-w-80 text-balance rounded-2xl bg-paper/90 px-3.5 py-2 font-hand text-loam-900 shadow-[0_3px_12px_rgb(26_26_26/0.18)]"
    >
      {children}
    </p>
  )
}

/** Something of the page that hangs from a spot of the land, on the side with room. */
function Pinned({ hand, at, gap = 22, className, alert, onRest, children }: {
  hand: StrokeHand
  at: Made['at']
  /** How far it hangs from the spot (px). */
  gap?: number
  className?: string
  alert?: boolean
  onRest?: (on: boolean) => void
  children: ReactNode
}) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = el.current
    if (!node) return
    let side: 'left' | 'right' | null = null
    return hand.pin(node, (sight) => {
      const { offsetWidth: w, offsetHeight: h } = node
      const styles = getComputedStyle(node)
      const left = lengthOf(styles.getPropertyValue('--scene-left'))
      const right = sight.width - lengthOf(styles.getPropertyValue('--scene-right'))
      // Chosen once: a tag that changes side while the view turns would jump.
      side ??= (sight.at(at.right)?.x ?? 0) + gap + w > right && (sight.at(at.left)?.x ?? 0) - gap - w > left ? 'left' : 'right'
      const px = sight.at(at[side])
      node.style.visibility = px ? 'visible' : 'hidden'
      if (!px) return
      const x = Math.min(right - w, Math.max(left, side === 'right' ? px.x + gap : px.x - gap - w))
      // Above the years, and above the godet where the two would meet (an upright tablet).
      const godet = document.getElementById(GODET_ID)
      const wells = godet?.offsetParent as HTMLElement | null
      const under = godet && wells && x < wells.offsetLeft + godet.offsetWidth ? sight.height - wells.offsetTop - godet.offsetTop + 44 : 0
      const y = Math.max(12, Math.min(sight.height - h - Math.max(150, under), px.y + 14))
      node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
    })
  }, [hand, at, gap])
  return (
    <div
      ref={el} role={alert ? 'alert' : undefined} className={clsx('stroke-keeps absolute left-0 top-0 z-20', className)}
      onPointerEnter={() => onRest?.(true)} onPointerLeave={() => onRest?.(false)} onFocus={() => onRest?.(true)} onBlur={() => onRest?.(false)}
    >
      {children}
    </div>
  )
}

/** What was just drawn, with its exact figures, for a moment. */
function MadeTag({ hand, made, left, advice, onRest, onClose, onSheet, onAdjust, onUndo }: {
  hand: StrokeHand
  made: Made
  /** The bud of the plant stands there: the tag keeps clear of it. */
  left: boolean
  advice: string | null
  onRest: (on: boolean) => void
  onClose: () => void
  onSheet?: () => void
  /** Its points to drag, one by one. */
  onAdjust?: () => void
  onUndo: () => void
}) {
  const { title, more } = madeLines(made)
  return (
    <Pinned hand={hand} at={made.at} gap={left ? 46 : 22} onRest={onRest} className={clsx('pointer-events-none [&_button]:pointer-events-auto rounded-2xl bg-paper p-3.5 pb-2 shadow-[0_8px_24px_rgb(26_26_26/0.22)] ring-1 ring-loam-200', onAdjust ? 'w-76' : 'w-64')}>
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 font-serif text-xl font-semibold leading-tight text-loam-900">{title}</p>
        <IconButton label={t('relief_stroke.made.close')} onClick={onClose} className="-mr-2 -mt-2 size-11!"><X /></IconButton>
      </div>
      {more.map((line) => <p key={line} className="text-sm leading-snug text-loam-800">{line}</p>)}
      {advice && <p className="mt-2 border-l-2 border-leaf-500 pl-2 text-sm leading-snug text-leaf-800">{advice}</p>}
      <div className="-mx-2 mt-1 flex flex-wrap items-center">
        {onSheet ? (
          <Button size="sm" variant="ghost" className="min-h-11" onClick={onSheet}><FileText className="size-4" aria-hidden />{t('relief_stroke.made.sheet')}</Button>
        ) : (
          <span className="flex min-h-11 items-center gap-1.5 px-3 text-sm text-loam-600"><Loader2 className="size-4 animate-spin" aria-hidden />{t('relief_stroke.made.saving')}</span>
        )}
        {onAdjust && <Button size="sm" variant="ghost" className="min-h-11" onClick={onAdjust}><Spline className="size-4" aria-hidden />{t('relief_stroke.made.adjust')}</Button>}
        <Button size="sm" variant="ghost" className="min-h-11" onClick={onUndo}><Undo2 className="size-4" aria-hidden />{t('relief_stroke.made.undo')}</Button>
      </div>
    </Pinned>
  )
}

export type { HandState }
