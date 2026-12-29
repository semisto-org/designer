// Designing in the 3D view: any element of the library is picked, drawn on
// the terrain, set on its full sheet, moved, reshaped or deleted without
// leaving the relief. One plan, one set of elements: everything goes through
// the same Editor actions as on the map (map/editor/EditorContext.tsx), so
// the inspector and its sections work here as they are, and the 3D redraws
// at each change. Loaded the first time it is needed (reliefs/show.tsx);
// the page hands it the pointer while something is being drawn.

import { router } from '@inertiajs/react'
import clsx from 'clsx'
import type { Geometry } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { lazy, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { drawShapeFor, elementFor, featureColor, layerColor } from '@/map/drawing/catalog'
import { deleteTargets, isDeleteShortcut } from '@/map/drawing/deleteShortcut'
import { headingOf } from '@/map/drawing/footprint'
import { rememberRecent } from '@/map/drawing/recent'
import { saveFeature } from '@/map/drawing/save'
import { featureName } from '@/map/earthworks/model'
import { EditorContext, type Editor, type FeaturePatch, type NewFeature, type NotifyAction, type SavedFeature } from '@/map/editor/EditorContext'
import { featureHistory, UndoRefused } from '@/map/editor/featureHistory'
import { historyShortcut, isTextTarget, UndoHistory } from '@/map/editor/history'
import { measureProperties } from '@/map/editor/measure'
import { rebasePatch } from '@/map/editor/rebasePatch'
import { canBePlanned } from '@/map/scenario'
import { farEnough } from '@/map/selection/lasso'
import { toggled } from '@/map/selection/move'
import type { DesignMode } from '@/map/time/mode'
import { shownVariantId } from '@/map/variants/store'
import { timeline as timelineOf } from '@/map/time/moment'
import type { ReliefController, ShapeState } from '@/relief/controller'
import type { EntitlementsData, MapData, MapFeature } from '@/types'
import type { ElementForm, ElementSpec } from '@/types/drawing'
import type { PaletteItem } from '@/types/plants'
import { MEASURE_COLOR, isLoop } from '../arrange.ts'
import type { FigureKind } from '../figures.ts'
import type { GrowingPlantsData } from '../growth.ts'
import { AddSheet, type AddPage } from '../panel/AddSheet.tsx'
import { SideSheet } from '../panel/SideSheet.tsx'
import type { WaterToolKind } from '../waterTool.ts'
import { ElementSheet } from './ElementSheet'
import { GroupCard } from './GroupCard'
import { MeasureCard, type MeasureMode } from './MeasureCard'
import { PlantingWatch } from './PlantingWatch'
import { TraceCard, type Trace } from './TraceCard'
import CompareLayer from './CompareLayer'

// The map's own « Variantes » panel.
const VariantsPanel = lazy(() => import('@/map/variants/VariantsPanel'))

/**
 * What the page asks for: « Ajouter » (`page`: straight to the plants, the
 * water or the silhouettes), several elements to arrange together (`lasso`:
 * dragging draws a loop), a measure, the project's variants, or an element's sheet. `now`: the
 * size of the plant clicked, at the year shown. `ground`: a surface was
 * clicked, and the page also knows what the ground is like there.
 */
export type StudioRequest = { step: 'choose'; page?: AddPage } | { step: 'group'; ids: number[]; lasso: boolean } | { step: 'measure' } | { step: 'variants' } | { step: 'sheet'; id: number; now?: string; ground?: boolean } | null

type Pointer = { clientX: number; clientY: number; pointerType: string; isPrimary?: boolean }

/** The page's pointer, while something is drawn or reshaped; each says whether it took the event. */
export type StudioHandle = {
  drawing: () => boolean
  /** A shape or a group is in hand or being saved: what teammates change waits. */
  holding: () => boolean
  click: (event: Pointer) => void
  move: (event: Pointer) => void
  /** True when a point of the shape was taken: the pointer drags it. */
  down: (event: Pointer) => boolean
  up: () => void
  /** Saved by the page's own tools (planting, water): « Annuler » takes them back like the rest. */
  create: (input: NewFeature) => Promise<MapFeature>
  update: (id: number, patch: FeaturePatch) => Promise<MapFeature>
  created: (feature: MapFeature) => void
  removed: (feature: MapFeature) => void
  /** Plants saved in one request (relief/stroke): on the map, and one step of « Annuler ». */
  row: (plants: MapFeature[], label: string) => void
  /** « Modifier la forme ». */
  reshape: (id: number) => Promise<void>
  /** « Annuler » and « Rétablir » on the page (relief/stroke), and what they would find. */
  step: (direction: 'undo' | 'redo') => Promise<void>
  steps: () => { undo: boolean; redo: boolean }
  /** Several changes that « Annuler » takes back as one. */
  together: <T>(label: string, run: () => Promise<T>) => Promise<T>
}

type Props = {
  ref: Ref<StudioHandle>
  controller: RefObject<ReliefController | null>
  map: MapData
  entitlements: EntitlementsData
  canEdit: boolean
  touch: boolean
  features: MapFeature[]
  upsert: (features: MapFeature[]) => void
  remove: (ids: number[]) => void
  replace: (features: MapFeature[]) => void
  mode: DesignMode
  setMode: (mode: DesignMode) => void
  request: StudioRequest
  /** The page's own history, when it keeps one for all that is done in 3D (relief/keep), and what takes its steps. */
  history?: UndoHistory
  onStep?: (direction: 'undo' | 'redo') => void
  onRequest: (request: StudioRequest) => void
  /** Something starts to be drawn: the other tools of the view are put down. */
  onDrawing: () => void
  /** Whether the pointer is held by a drawing: the page keeps its other buttons away. */
  onBusy: (busy: boolean) => void
  /** Several changes in a row begin (true) or are over: no need to redraw the 3D at each. */
  onSeveral: (on: boolean) => void
  /** The element of the map under the pointer, or null. */
  pick: (event: Pointer) => number | null
  /** Carry a plant with the planting tool (its ghost, the places that suit it); false when it cannot. */
  onMovePlant: (id: number) => boolean
  /** The card of the ground under the surface clicked. */
  onGround: () => void
  /** A plant chosen: it has its own tool here (its ghost, the places that suit it). */
  onPlant: (item: PaletteItem) => void
  /** The composition of a patch or the palette changed: what grows in 3D with it. */
  onPlantingChanged: () => void
  onWater: (kind: WaterToolKind) => void
  /** The silhouette clicks set down; null while none is. */
  figure: FigureKind | null
  onFigure: (kind: FigureKind) => void
  /** What grows on the map, every variant's. */
  growing: GrowingPlantsData
  /** « Voir à 15 ans ». */
  onFifteenYears: () => void
  /** The land today and the project are chosen elsewhere on the page. */
  modeChosen: boolean
}

/** `heading`: the side a point element was turned to while it was carried. */
type Drawn = { geometry: Geometry; level: number | null; heading?: number | null }

export default function ElementStudio(props: Props) {
  const { ref, controller, map, entitlements, canEdit, touch, features, mode, request, onRequest } = props
  const base = `/maps/${map.id}/features`
  const latest = useRef(props)
  latest.current = props
  const [trace, setTrace] = useState<Trace | null>(null)
  const traceRef = useRef(trace)
  traceRef.current = trace
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(saving)
  savingRef.current = saving
  // Several elements picked together, and the loop being drawn around more of them (px on the page).
  const group = request?.step === 'group' ? request : null
  const groupRef = useRef(group)
  groupRef.current = group
  const [moving, setMoving] = useState(false)
  const movingRef = useRef(moving)
  movingRef.current = moving
  const [loop, setLoop] = useState<Array<{ x: number; y: number }>>([])
  const loopRef = useRef<Array<{ x: number; y: number }> | null>(null)
  /** The element in hand, whose model follows the shape; `turn` faces it elsewhere. */
  const held = useRef<{ kind: string; properties: Record<string, unknown> } | null>(null)
  const settle = useRef<((drawn: Drawn | null) => void) | null>(null)
  // Another shape or « Suivre la courbe » chosen while drawing: start again with it.
  const again = useRef<{ form: ElementForm | null; follow: boolean | null } | null>(null)

  const notify = (message: string, tone: 'info' | 'error' = 'info', action?: NotifyAction) => toast(message, { tone, ...(action ? { action } : {}) })

  // ---- Drawing on the terrain -------------------------------------------------

  /** Take the pointer until a shape is drawn (or changed); null when the person gives up. */
  function onTerrain(start: (c: ReliefController) => ShapeState | null, info: Omit<Trace, 'state' | 'contour'>): Promise<Drawn | null> {
    const c = controller.current
    if (!c) return Promise.resolve(null)
    end(null)
    latest.current.onDrawing()
    return new Promise((resolve) => {
      settle.current = resolve
      if (info.follow) {
        c.setWaterTool('swale')
        setTrace({ ...info, state: null, contour: null })
      } else {
        const state = start(c)
        if (!state) return end(null)
        setTrace({ ...info, state, contour: null })
      }
    })
  }

  function end(drawn: Drawn | null) {
    const resolve = settle.current
    settle.current = null
    if (!resolve) return
    controller.current?.stopShaping()
    controller.current?.setWaterTool(null)
    controller.current?.setGhostElement(null)
    held.current = null
    setTrace(null)
    resolve(drawn)
  }

  function finish() {
    const measuring = traceRef.current?.measure
    // A measure drawn stays there, its points still to be dragged: « Enregistrer » ends it.
    if (measuring && traceRef.current?.state?.mode === 'draw') {
      const drawn = controller.current?.shapeGeometry()
      const state = drawn && controller.current?.startReshaping(drawn, MEASURE_COLOR)
      return update(state)
    }
    if (measuring && !latest.current.canEdit) return end(null)
    const geometry = controller.current?.shapeGeometry()
    if (geometry) end({ geometry, level: null, heading: traceRef.current?.heading })
  }

  const update = (state: ShapeState | null | undefined) => { if (state) setTrace((current) => (current ? { ...current, state } : current)) }

  function stepBack() {
    const c = controller.current
    if (!traceRef.current?.follow) return update(c?.shapeBack())
    c?.resetWaterTool()
    setTrace((current) => (current ? { ...current, contour: null } : current))
  }

  function hold(kind: string, properties: Record<string, unknown>) {
    held.current = { kind, properties }
    controller.current?.setGhostElement(held.current)
  }

  /** One eighth of a turn, clockwise. */
  function turn() {
    const inHand = held.current
    if (!inHand || traceRef.current?.heading == null) return
    const heading = (headingOf(inHand.properties) + 45) % 360
    hold(inHand.kind, { ...inHand.properties, rotation_deg: heading })
    setTrace((current) => (current ? { ...current, heading } : current))
  }

  useImperativeHandle(ref, () => {
    let frame = 0
    return {
      drawing: () => settle.current != null || groupRef.current != null,
      holding: () => settle.current != null || movingRef.current || savingRef.current,
      click(event) {
        const c = controller.current
        if (groupRef.current) return groupClick(event)
        if (!c || !settle.current) return
        if (traceRef.current?.follow) {
          const answer = c.waterClick(event)
          if (answer?.work) end({ geometry: answer.work.geometry, level: answer.work.level })
          else if (answer) setTrace((current) => (current ? { ...current, contour: { ...answer.sketch } } : current))
          return
        }
        const answer = c.shapeClick(event)
        if (answer?.done) finish()
        else update(answer?.state)
      },
      move(event) {
        if (groupRef.current) return groupDrag(event)
        const at = { clientX: event.clientX, clientY: event.clientY, pointerType: event.pointerType }
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          const c = controller.current
          if (!c || !settle.current) return
          if (traceRef.current?.follow) {
            const sketch = c.waterHover(at)
            setTrace((current) => (current && sketch ? { ...current, contour: { ...sketch } } : current))
          } else {
            update(c.shapeMove(at))
          }
        })
      },
      down: (event) => (groupRef.current ? groupDown(event) : controller.current?.shapeDown(event) ?? false),
      up() {
        if (groupRef.current) return groupUp()
        cancelAnimationFrame(frame)
        update(controller.current?.shapeUp())
      },
      create: (input) => editorRef.current.createFeature(input),
      update: (id, patch) => editorRef.current.updateFeature(id, patch),
      created: (feature) => trackedRef.current.create(feature),
      removed: (feature) => trackedRef.current.remove(feature),
      row(plants, label) {
        latest.current.upsert(plants)
        if (plants.length === 1) trackedRef.current.create(plants[0])
        else trackedRef.current.row(plants, label)
      },
      reshape: (id) => reshape(id, false),
      step: (direction) => stepRef.current(direction),
      steps: () => ({ undo: history.canUndo, redo: history.canRedo }),
      together,
    }
    // The handle reads everything through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** What the library does not have: a plain marker with the name typed. */
  async function drawFree(name: string, planned: boolean) {
    onRequest(null)
    const waiting = onTerrain((c) => c.startDrawing('point', layerColor(planned ? 'structures' : 'existing')), { spec: null, name, planned, form: null, follow: null, heading: null })
    hold('point', {})
    const drawn = await waiting
    if (!drawn) return onRequest({ step: 'choose' })
    try {
      const feature = await editorRef.current.createFeature({
        layer: planned ? 'structures' : 'existing', kind: 'point', geometry: drawn.geometry, name: name.slice(0, 120), properties: { traced_in: '3d', ...(planned ? { planned: true } : {}) },
      })
      onRequest({ step: 'sheet', id: feature.properties.id })
      notify(t(planned ? 'relief.elements.created_planned' : 'relief.elements.created', { name }))
    } catch (error) {
      notify((error as Error).message, 'error')
      onRequest({ step: 'choose' })
    }
  }

  async function drawElement(spec: ElementSpec, planned: boolean) {
    rememberRecent(spec.kind)
    onRequest(null)
    let form = spec.forms?.[0] ?? null
    // A swale or a keyline belongs on the contour, as on the map.
    let follow: boolean | null = spec.contour ? spec.kind === 'swale' || spec.kind === 'keyline' : null
    let drawn: Drawn | null
    const turns = spec.fields.some((field) => field.key === 'rotation_deg')
    for (;;) {
      again.current = null
      const properties: Record<string, unknown> = { ...spec.defaults, ...form?.properties }
      const shape = drawShapeFor(form?.geometry ?? spec.geometries[0])
      const waiting = onTerrain((c) => c.startDrawing(shape === 'point' ? 'point' : shape === 'polygon' ? 'polygon' : 'linestring', spec.color), {
        spec, name: t(`editor.kinds.${spec.kind}`), planned, form, follow, heading: turns && shape === 'point' ? headingOf(properties) : null,
      })
      if (!follow) hold(spec.kind, properties)
      drawn = await waiting
      const next = again.current as { form: ElementForm | null; follow: boolean | null } | null
      if (!next) break
      form = next.form
      follow = next.follow
    }
    if (!drawn) return onRequest({ step: 'choose' })
    try {
      const feature = await editorRef.current.createFeature({
        layer: spec.layer, kind: spec.kind, geometry: drawn.geometry,
        properties: {
          ...spec.defaults, ...form?.properties, ...(planned ? { planned: true } : {}), traced_in: '3d',
          ...(drawn.heading != null ? { rotation_deg: drawn.heading } : {}),
          ...(drawn.level != null ? { contour_level_m: Math.round(drawn.level * 100) / 100 } : {}),
        },
      })
      onRequest({ step: 'sheet', id: feature.properties.id })
      notify(t(planned ? 'relief.elements.created_planned' : 'relief.elements.created', { name: t(`editor.kinds.${spec.kind}`) }))
    } catch (error) {
      notify((error as Error).message, 'error')
      onRequest({ step: 'choose' })
    }
  }

  function restart(form: ElementForm | null, follow: boolean | null) {
    again.current = { form, follow }
    end(null)
  }

  /** « Déplacer » (the whole) or « Modifier la forme » (its points), then its sheet again. */
  async function reshape(id: number, whole: boolean) {
    const feature = latest.current.features.find((f) => f.properties.id === id)
    if (!feature) return
    const spec = elementFor(feature.properties.kind)
    const waiting = onTerrain((c) => c.startReshaping(feature.geometry, featureColor(feature), whole), {
      spec, name: featureName(feature), planned: false, form: null, follow: null, heading: null,
    })
    hold(feature.properties.kind, { ...feature.properties })
    const drawn = await waiting
    if (drawn && JSON.stringify(drawn.geometry) !== JSON.stringify(feature.geometry)) {
      setSaving(true)
      if (await saveFeature(editorRef.current, id, { geometry: drawn.geometry })) notify(t(whole ? 'relief.elements.moved' : 'relief.elements.reshaped', { name: featureName(feature) }))
      setSaving(false)
    }
    latest.current.onRequest({ step: 'sheet', id })
  }

  // ---- Several elements arranged together --------------------------------------

  // The handle below keeps the first render's functions: these read refs only.
  const lastPointer = useRef<Pointer | null>(null)

  function groupDown(event: Pointer): boolean {
    lastPointer.current = event
    if (movingRef.current) {
      const over = latest.current.pick(event)
      return controller.current?.groupDown(event, over != null && !!groupRef.current?.ids.includes(over)) ?? false
    }
    // A second finger: the person zooms, the loop lets go.
    if (!groupRef.current?.lasso || event.isPrimary === false) {
      loopRef.current = null
      setLoop([])
      return false
    }
    loopRef.current = [{ x: event.clientX, y: event.clientY }]
    return true
  }

  function groupDrag(event: Pointer) {
    if (movingRef.current) return controller.current?.groupMove(event)
    const points = loopRef.current
    const next = { x: event.clientX, y: event.clientY }
    if (!points || event.isPrimary === false || !farEnough(points, next)) return
    loopRef.current = [...points, next]
    setLoop(loopRef.current)
  }

  function groupUp() {
    if (movingRef.current) return controller.current?.groupUp()
    const points = loopRef.current
    const group = groupRef.current
    loopRef.current = null
    setLoop([])
    if (!points || !group) return
    if (points.length < 3 && lastPointer.current) return groupClick(lastPointer.current)
    if (!isLoop(points)) return
    const ids = controller.current?.enclosedBy(points) ?? []
    if (!ids.length) return notify(t('selection.lasso.none'))
    latest.current.onRequest({ ...group, ids: [...new Set([...group.ids, ...ids])] })
  }

  function groupClick(event: Pointer) {
    const group = groupRef.current
    if (!group || event.isPrimary === false) return
    if (movingRef.current) return controller.current?.groupPut(event)
    const id = latest.current.pick(event)
    if (id != null) latest.current.onRequest({ ...group, ids: toggled(group.ids, id, null) })
  }

  /** One entry of the history, and the 3D drawn again once. */
  async function together<T>(label: string, run: () => Promise<T>): Promise<T> {
    latest.current.onSeveral(true)
    try {
      return await history.group(label, run)
    } finally {
      latest.current.onSeveral(false)
    }
  }

  async function saveGroup() {
    const c = controller.current
    const ids = groupRef.current?.ids ?? []
    if (!c || saving) return
    const moves = latest.current.features.filter((f) => ids.includes(f.properties.id))
      .map((f) => ({ id: f.properties.id, before: f.geometry, geometry: c.groupGeometry(f.geometry) }))
      .filter((move) => move.geometry !== move.before)
    if (!moves.length) {
      setMoving(false)
      return notify(t('selection.unmoved'))
    }
    setSaving(true)
    // One after the other: each save touches the map, whose version two at once would fight over. One ⌘Z puts them all back.
    const count = await together(t('undo.labels.move_all', { count: moves.length }), async () => {
      let saved = 0
      for (const { id, geometry } of moves) if (await saveFeature(editorRef.current, id, { geometry })) saved += 1
      return saved
    })
    setSaving(false)
    setMoving(false)
    if (count) notify(t('relief.group.moved', { count }), 'info', { label: t('undo.action'), run: () => void step('undo') })
  }

  /** As ⌫ on the map: only what is still a project; what is on the ground leaves through its own sheet. */
  async function deleteGroup() {
    const ids = groupRef.current?.ids ?? []
    const targets = deleteTargets({ peekedId: null, selectedId: ids[0] ?? null, selection: ids }, latest.current.features)
    if (!targets || saving) return
    const { planned, kept } = targets
    const words = `selection.delete_planned.${targets.plantsOnly ? 'plants' : 'elements'}`
    if (!planned.length) return notify(t(`${words}.only_kept`, { count: kept }))
    const sure = await confirmAction({
      title: t(`${words}.confirm`, { count: planned.length }), body: kept ? t(`${words}.keeps`, { count: kept }) : undefined,
      note: t('selection.delete_planned.undo_hint'), confirmLabel: t('relief.group.delete'), tone: 'danger',
    })
    if (!sure) return
    setSaving(true)
    const count = await together(t('undo.labels.delete_all', { count: planned.length }), async () => {
      let deleted = 0
      for (const id of planned) {
        const feature = latest.current.features.find((f) => f.properties.id === id)
        try {
          await api(`${base}/${id}`, { method: 'DELETE' })
          latest.current.remove([id])
          if (feature) trackedRef.current.remove(feature)
          deleted += 1
        } catch (error) {
          notify((error as Error).message, 'error')
        }
      }
      return deleted
    })
    setSaving(false)
    if (count) notify(t(`${words}.done`, { count }), 'info', { label: t('undo.action'), run: () => void step('undo') })
  }

  // ---- « Mesurer » ---------------------------------------------------------------

  async function startMeasure(first: MeasureMode) {
    let mode = first
    for (;;) {
      nextMeasure.current = null
      const drawn = await onTerrain((c) => c.startDrawing(mode === 'area' ? 'polygon' : 'linestring', MEASURE_COLOR), {
        spec: null, name: '', planned: false, form: null, follow: null, heading: null, measure: mode,
      })
      const next = nextMeasure.current as MeasureMode | null
      if (next) {
        mode = next
        continue
      }
      if (!drawn) return
      try {
        const feature = await editorRef.current.createFeature({ layer: 'notes', kind: 'measure', geometry: drawn.geometry, properties: measureProperties(drawn.geometry) })
        notify(t('drawing.measure.saved'))
        onRequest({ step: 'sheet', id: feature.properties.id })
      } catch (error) {
        notify((error as Error).message, 'error')
      }
      return
    }
  }
  const nextMeasure = useRef<MeasureMode | null>(null)

  function measureAgain(mode: MeasureMode) {
    nextMeasure.current = mode
    end(null)
  }

  // ---- « Annuler » / « Rétablir », one history per open view ------------------

  const [history] = useState(() => props.history ?? new UndoHistory())
  const tracked = useMemo(() => featureHistory({
    base, history,
    current: (id) => latest.current.features.find((f) => f.properties.id === id),
    upsert: (incoming) => latest.current.upsert(incoming),
    remove: (ids) => latest.current.remove(ids),
  }), [base, history])
  const trackedRef = useRef(tracked)
  trackedRef.current = tracked

  async function step(direction: 'undo' | 'redo') {
    if (props.onStep) return props.onStep(direction)
    if (history.running) return
    if (!(direction === 'undo' ? history.canUndo : history.canRedo)) return notify(t(`undo.nothing_to_${direction}`))
    latest.current.onSeveral(true)
    try {
      const entry = await history[direction]()
      if (entry) notify(t(direction === 'undo' ? 'undo.undone' : 'undo.redone', { label: entry.label }))
    } catch (error) {
      notify(error instanceof UndoRefused ? error.message : t('undo.failed', { message: (error as Error).message }), 'error')
    } finally {
      latest.current.onSeveral(false)
    }
  }

  const stepRef = useRef(step)
  stepRef.current = step

  // ---- The editor's actions, without the 2D map ---------------------------------

  const [today] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const openId = request?.step === 'sheet' ? request.id : null
  const open = features.find((f) => f.properties.id === openId) ?? null

  const editor: Editor = {
    map, setMap: () => {},
    // No 2D map here: the sections that draw on it check, and stay out.
    instance: null as unknown as MapLibreMap,
    regionLayers: [], entitlements, canEdit, isOwner: map.role === 'owner',
    features, selectedId: openId, selected: open,
    select: (id) => onRequest(id == null ? null : { step: 'sheet', id }),
    selection: [], setSelection: () => {}, multiSelect: false, setMultiSelect: () => {},
    async createFeature(input: NewFeature) {
      // Drawn in « Le projet » while variants exist: it belongs to the one shown, as on the map.
      const variant = latest.current.mode === 'project' && input.variant_id === undefined ? shownVariantId() : null
      const created = await api<MapFeature>(base, { method: 'POST', body: { feature: variant != null ? { ...input, variant_id: variant } : input } })
      const { rainCheck: _task, ...feature } = created as MapFeature & { rainCheck?: unknown }
      props.upsert([feature])
      tracked.create(feature)
      return feature
    },
    async updateFeature(id: number, patch: FeaturePatch) {
      const current = latest.current.features.find((f) => f.properties.id === id)
      const send = (body: FeaturePatch, lockVersion: number | undefined) =>
        api<SavedFeature>(`${base}/${id}`, { method: 'PATCH', body: { feature: { ...body, lock_version: lockVersion } } })
      let saved: SavedFeature
      let before = current
      let sent = patch
      try {
        saved = await send(patch, current?.properties.lockVersion)
      } catch (error) {
        // Someone changed this element meanwhile: keep both changes and save again once.
        const conflict = error instanceof ApiError && error.status === 409 ? error.data : null
        const theirs = conflict?.feature as MapFeature | undefined
        if (!current || !theirs) throw error
        props.upsert([theirs])
        const rebased = rebasePatch(current, patch, theirs)
        saved = await send(rebased.patch, theirs.properties.lockVersion)
        before = theirs
        sent = rebased.patch
      }
      const { swapped, ...own } = saved
      latest.current.upsert(swapped ? [own, swapped] : [own])
      if (before) tracked.update(before, sent, own)
      return saved
    },
    async deleteFeature(id: number) {
      const current = latest.current.features.find((f) => f.properties.id === id)
      await api(`${base}/${id}`, { method: 'DELETE' })
      latest.current.remove([id])
      onRequest(null)
      if (!current) return
      tracked.remove(current)
      notify(t('undo.deleted', { name: featureName(current) }), 'info', { label: t('undo.action'), run: () => void step('undo') })
    },
    recordDraftReview: tracked.reviewed,
    recordRemoval: tracked.remove,
    undoGroup: (label, run) => history.group(label, run),
    undo: () => void step('undo'),
    upsertFeatures: (incoming) => latest.current.upsert(incoming),
    removeFeatures: (ids) => latest.current.remove(ids),
    async reloadFeatures() {
      latest.current.replace((await api<{ features: MapFeature[] }>(base)).features)
    },
    async draw(shape) {
      const kind = shape === 'polygon' ? 'polygon' : shape === 'point' ? 'point' : 'linestring'
      // Asked from the palette rather than from a sheet: the outline of a patch.
      const patch = !open && request?.step === 'choose' && request.page === 'plants'
      const drawn = await onTerrain((c) => c.startDrawing(kind, open ? featureColor(open) : layerColor(patch ? 'plants' : 'drawings')), {
        spec: null, name: open ? featureName(open) : patch ? t('editor.kinds.patch') : '', planned: false, form: null, follow: null, heading: null,
      })
      return drawn?.geometry ?? null
    },
    async editGeometry(geometry) {
      const drawn = await onTerrain((c) => c.startReshaping(geometry, open ? featureColor(open) : layerColor('drawings')), {
        spec: null, name: open ? featureName(open) : '', planned: false, form: null, follow: null, heading: null,
      })
      return drawn?.geometry ?? null
    },
    setPointTool: () => {}, finishDraw: finish, undoDrawStep: stepBack, cancelDraw: () => end(null),
    drawing: trace != null, drawingShape: null,
    activePanel: null,
    // The panels are the map's: « Palette » is a page of « Ajouter » here, « Variantes » a sheet, the others open there.
    openPanel(id) {
      if (id === 'palette') onRequest({ step: 'choose', page: 'plants' })
      else if (id === 'variants') onRequest({ step: 'variants' })
      else if (id) router.visit(`/maps/${map.id}?panel=${id}`)
      else if (latest.current.request?.step === 'variants') onRequest(null)
    },
    focusStage: map.stage, focusStep: () => {},
    notify,
    highlight: (geometry) => controller.current?.setHighlight(geometry),
    moment: 'today',
    timeline: timelineOf(features.map((f) => f.properties), today, map.createdAt ?? today),
    setMoment: (moment) => { if (moment === 'year15') props.onFifteenYears() },
    mode, setMode: props.setMode,
    shade: null, setShade: () => {},
  }
  const editorRef = useRef(editor)
  editorRef.current = editor

  // ---- Keys: ⌘Z and Entrée as on the map, M moves, Suppr takes a point away, Échap goes one step back.
  const keys = useRef<(event: KeyboardEvent) => void>(() => {})
  keys.current = (event) => {
    if (event.defaultPrevented || isTextTarget(event.target) || document.querySelector('[aria-modal="true"], dialog[open]')) return
    const direction = historyShortcut(event)
    if (direction && canEdit) {
      event.preventDefault()
      if (settle.current) { if (direction === 'undo') stepBack() } else void step(direction)
    } else if (event.key === 'Escape') {
      if (settle.current) end(null)
      else if (moving) setMoving(false)
      else if (request) onRequest(null)
    } else if (settle.current && event.key.toLowerCase() === 'r' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      turn()
    } else if (settle.current && event.key === 'Enter') {
      event.preventDefault()
      finish()
    } else if (settle.current && (event.key === 'Backspace' || event.key === 'Delete')) {
      event.preventDefault()
      if (trace?.state?.mode === 'edit') update(controller.current?.shapeRemovePoint())
      else stepBack()
    } else if (group && moving && event.key === 'Enter') {
      event.preventDefault()
      void saveGroup()
    } else if (group?.ids.length && !moving && isDeleteShortcut(event)) {
      event.preventDefault()
      void deleteGroup()
    } else if (group?.ids.length && !moving && event.key.toLowerCase() === 'm' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      setMoving(true)
    } else if (canEdit && open && !settle.current && event.key.toLowerCase() === 'm' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      void reshape(open.properties.id, true)
    }
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The element open is ringed on the terrain, so one sees which one the sheet speaks of.
  useEffect(() => {
    controller.current?.setMarked(trace ? null : openId)
  }, [controller, openId, trace, features])

  // Several elements: ringed in orange, back where they stand each time the move starts, ends or is given up.
  const picked = group ? group.ids.filter((id) => features.some((f) => f.properties.id === id)) : null
  const pickedKey = picked?.join()
  useEffect(() => {
    if (saving) return
    controller.current?.setGroup(pickedKey ? pickedKey.split(',').map(Number) : null)
  }, [controller, pickedKey, moving, features, saving])
  const lasso = !!group?.lasso && !moving
  useEffect(() => {
    if (!lasso) return
    const c = controller.current
    c?.setLasso(true)
    return () => c?.setLasso(false)
  }, [controller, lasso])
  useEffect(() => { if (!pickedKey) setMoving(false) }, [pickedKey])

  // « Mesurer » asked by the page.
  const measureAsked = request?.step === 'measure'
  useEffect(() => {
    if (!measureAsked) return
    latest.current.onRequest(null)
    void startMeasure('distance')
    // Asked once; it reads the rest through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureAsked])

  const { onBusy } = props
  const busy = trace != null || group != null
  useEffect(() => onBusy(busy), [onBusy, busy])

  // The element of the sheet is gone (« Annuler », a teammate): so is its sheet.
  const missing = openId != null && !open && !busy
  useEffect(() => { if (missing) latest.current.onRequest(null) }, [missing])

  // On a phone the tap that opened the sheet ends in a click, right where its buttons just came up.
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    setArmed(false)
    if (openId == null) return
    if (window.matchMedia('(max-width: 639px)').matches) latest.current.controller.current?.bringAbove(openId)
    const timer = setTimeout(() => setArmed(true), 350)
    return () => clearTimeout(timer)
  }, [openId])

  const another = open && elementFor(open.properties.kind)

  return (
    <EditorContext.Provider value={editor}>
      {trace?.measure && (
        <MeasureCard
          mode={trace.measure}
          state={trace.state}
          onMode={measureAgain}
          onAgain={() => measureAgain(trace.measure ?? 'distance')}
          onBack={stepBack}
          onFinish={finish}
          onSave={canEdit ? finish : null}
          onClose={() => end(null)}
        />
      )}
      {group && canEdit && (
        <GroupCard
          count={picked?.length ?? 0}
          lasso={group.lasso}
          moving={moving}
          saving={saving}
          touch={touch}
          onLasso={() => onRequest({ ...group, lasso: !group.lasso })}
          onMove={() => setMoving(true)}
          onDelete={() => void deleteGroup()}
          onSave={() => void saveGroup()}
          onCancel={() => setMoving(false)}
          onClose={() => onRequest(null)}
        />
      )}
      {loop.length > 1 && (
        <svg className="pointer-events-none fixed inset-0 z-10 h-full w-full" aria-hidden>
          <polygon points={loop.map((p) => `${p.x},${p.y}`).join(' ')} className="fill-humus-500/15 stroke-humus-600" strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />
        </svg>
      )}
      {trace && !trace.measure && (
        <TraceCard
          trace={trace}
          touch={touch}
          saving={saving}
          onForm={(form) => restart(form, trace.follow)}
          onFollow={(follow) => restart(trace.form, follow)}
          onTurn={turn}
          onBack={stepBack}
          onRemovePoint={() => update(controller.current?.shapeRemovePoint())}
          onFinish={finish}
          onCancel={() => end(null)}
        />
      )}
      {!trace && request?.step === 'choose' && (
        <AddSheet
          page={request.page ?? 'root'}
          onPage={(page) => onRequest({ step: 'choose', page })}
          onPick={(spec, planned) => void drawElement(spec, planned)}
          onPickFree={(name, planned) => void drawFree(name, planned)}
          onClose={() => onRequest(null)}
          onPlant={props.onPlant}
          onWater={props.onWater}
          figure={props.figure}
          onFigure={props.onFigure}
          modeChosen={props.modeChosen}
        />
      )}
      {!trace && request?.step === 'variants' && (
        <SideSheet title={t('variants.panel_title')} onClose={() => onRequest(null)} bodyClass="overflow-y-auto">
          <Suspense fallback={<p className="text-sm text-loam-600">{t('common.loading')}</p>}><VariantsPanel /></Suspense>
        </SideSheet>
      )}
      <CompareLayer controller={controller} growing={props.growing} />
      {((request?.step === 'choose' && request.page === 'plants') || open?.properties.kind === 'patch') && <PlantingWatch mapId={map.id} onChange={props.onPlantingChanged} />}
      {/* Kept while one draws: a section that asked for a shape waits for it. */}
      {open && (
        <div
          hidden={trace != null}
          className={trace ? undefined : clsx(!armed && 'pointer-events-none', 'absolute inset-x-0 bottom-0 z-30 flex h-[62dvh] flex-col overflow-hidden rounded-t-2xl border-t border-loam-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:h-auto sm:w-[23rem] sm:rounded-2xl sm:border')}
        >
          <ElementSheet
            key={open.properties.id}
            feature={open}
            now={request?.step === 'sheet' ? request.now : undefined}
            building={controller.current?.drawnBuilding(open.properties.id) ?? null}
            onGround={request?.step === 'sheet' && request.ground ? props.onGround : null}
            onMove={() => { if (!props.onMovePlant(open.properties.id)) void reshape(open.properties.id, true) }}
            onReshape={() => void reshape(open.properties.id, false)}
            onAnother={another ? () => void drawElement(another, mode === 'project' && canBePlanned(another.layer, another.kind)) : null}
          />
        </div>
      )}
    </EditorContext.Provider>
  )
}
