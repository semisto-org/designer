import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import clsx from 'clsx'
import type { Geometry } from 'geojson'
import { Circle, Hand, LandPlot, Lasso, Minus, MousePointer2, PenLine, Pencil, Plus, Ruler, Shapes, Spline, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { formatArea, formatLength, t, translations } from '@/lib/i18n'
import type { PointTool } from '@/map/editor/draw'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { isTextTarget } from '@/map/editor/history'
import { measure, measureProperties } from '@/map/editor/measure'
import { useStudioLevel } from '@/map/studio/store'
import { drawShapeFor, elementFor, storedProperties } from '@/map/drawing/catalog'
import { contourLineProperty, reliefReady, traceContour, type ContourLineProperty } from '@/map/drawing/contour'
import { ElementPicker } from '@/map/drawing/ElementPicker'
import { rememberRecent } from '@/map/drawing/recent'
import { MeasureTool } from '@/map/drawing/MeasureTool'
import { deleteTargets, isDeleteShortcut } from '@/map/drawing/deleteShortcut'
import { isMoveShortcut, moveTarget } from '@/map/drawing/moveShortcut'
import { saveFeature } from '@/map/drawing/save'
import { SketchTool } from '@/map/drawing/SketchTool'
import { StepBackButton } from '@/map/drawing/StepBackButton'
import { drawingStore, revealForDrawing, startShapeEdit, useDrawingState, type DrawingTool } from '@/map/drawing/store'
import { plantPeek } from '@/map/plants/peek'
import { selectionMove } from '@/map/selection/move'
import { LassoTool } from '@/map/selection/LassoTool'
import { ZoneTool } from '@/map/zones/ZoneTool'
import { BubbleTool } from '@/map/tracing/BubbleTool'
import { useSheet } from '@/map/tracing/store'
import type { ElementForm, ElementSpec } from '@/types/drawing'
import { localeTag } from '@/lib/locale'

function ToolButton({ icon: Icon, label, hint, active, onClick }: { icon: LucideIcon; label: string; hint: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={hint}
      className={clsx(
        'flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
        active ? 'bg-prune-600 text-white' : 'text-loam-800 hover:bg-[#f4f1ea]',
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}

/** « 42 m² » or « 12 m », nothing while there is no shape yet. */
function sizeOf(geometry: Geometry | null): string | null {
  if (!geometry) return null
  const { area, length } = measure(geometry)
  return area ? formatArea(area) : length ? formatLength(length) : null
}

function HintBar({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="editor-hint pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-loam-900/90 px-3 py-2 text-sm text-white shadow-lg" role="status">
      <span className="min-w-[14rem] flex-1">{text}</span>
      {/* Its own line when the text leaves no room, and wrapping on a phone. */}
      <div className="flex max-w-full flex-wrap gap-2">{children}</div>
    </div>
  )
}

const POINT_TOOLS: { tool: PointTool; icon: LucideIcon }[] = [
  { tool: 'move', icon: MousePointer2 },
  { tool: 'add', icon: Plus },
  { tool: 'remove', icon: Minus },
  { tool: 'extend', icon: PenLine },
]

/** Move, add or remove points, and on a line draw on from an end, with their Illustrator keys in the tooltips. */
function PointTools({ tool, line, onPick }: { tool: PointTool; line: boolean; onPick: (tool: PointTool) => void }) {
  return (
    <div role="group" aria-label={t('drawing.edit.points.label')} className="flex rounded-full bg-white/10 p-0.5">
      {POINT_TOOLS.filter(({ tool: value }) => line || value !== 'extend').map(({ tool: value, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => onPick(value)}
          aria-pressed={tool === value}
          aria-label={t(`drawing.edit.points.${value}`)}
          title={t(`drawing.edit.points.${value}_title`)}
          className={clsx(
            'flex h-8 w-9 items-center justify-center rounded-full transition-colors',
            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white',
            tool === value ? 'bg-white text-loam-900' : 'text-white hover:bg-white/15',
          )}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </button>
      ))}
    </div>
  )
}

/** The shapes of an element that has several, chosen before or while drawing it. */
function FormChoice({ kind, forms, chosen, onPick }: { kind: string; forms: ElementForm[]; chosen?: string; onPick: (form: ElementForm) => void }) {
  return (
    <div role="group" aria-label={t('drawing.forms.label')} className="flex flex-wrap rounded-2xl bg-white/10 p-0.5">
      {forms.map((form) => (
        <Button key={form.key} size="sm" variant={form.key === chosen ? 'secondary' : 'ghost'} aria-pressed={form.key === chosen}
          className={form.key === chosen ? undefined : 'text-white hover:bg-white/15'} onClick={() => onPick(form)}>
          {t(`drawing.forms.${kind}.${form.key}`)}
        </Button>
      ))}
    </div>
  )
}

const sameGeometry = (a: Geometry, b: Geometry) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Drawing tools over the map: the element library (choose a layer, then an
 * element, then draw it), named coloured zones, live measures and freehand sketches, plus the bar
 * of a shape being edited from the inspector. Viewers only get measures.
 */
export default function DrawingToolbar() {
  const editor = useEditor()
  const latest = useRef<Editor>(editor)
  latest.current = editor
  const tool = useDrawingState((s) => s.tool)
  const sheet = useSheet()
  const shapeEditId = useDrawingState((s) => s.shapeEditId)
  const request = useDrawingState((s) => s.request)
  const studio = useStudioLevel()
  const [drawingSpec, setDrawingSpec] = useState<ElementSpec | null>(null)
  // Chosen in the picker: the element is drawn « En projet » (`planned: true`).
  // How large the shape is so far (the simple studio says it).
  const [drawnSize, setDrawnSize] = useState<string | null>(null)
  const [drawingPlanned, setDrawingPlanned] = useState(false)
  // « Suivre la courbe »: the line follows the contour through a clicked point.
  const [contourAvailable, setContourAvailable] = useState(false)
  const [contourMode, setContourMode] = useState(false)
  // The shape chosen in the bar, for an element with several (a pontoon: walkway, platform, deck).
  const [form, setForm] = useState<ElementForm | null>(null)
  // The name of a plain marker being set down, for what the library does not have.
  const [freeName, setFreeName] = useState<string | null>(null)
  const chosenForm = useRef<ElementForm | null>(null)
  const formChanged = useRef(false)
  const [tracing, setTracing] = useState(false)
  const switchTo = useRef<boolean | null>(null)
  const [shapeMeasure, setShapeMeasure] = useState<string | null>(null)
  const [pointTool, setPointTool] = useState<PointTool>('move')

  const setTool = useCallback((next: DrawingTool) => {
    // Switching tools abandons whatever was being drawn.
    if (drawingStore.get().tool !== next) latest.current.cancelDraw()
    drawingStore.set({ tool: next })
  }, [])
  const close = useCallback(() => setTool(null), [setTool])

  const reopen = useRef(false)
  const fromLibrary = useRef(true)

  async function drawElement(spec: ElementSpec, planned: boolean) {
    const editor = latest.current
    revealForDrawing(spec.layer, spec.kind)
    rememberRecent(spec.kind)
    setDrawingSpec(spec)
    setDrawingPlanned(planned)
    chooseForm(spec.forms?.[0] ?? null)
    formChanged.current = false
    // A swale or a keyline belongs on the contour: it starts there whenever the relief allows it.
    const available = !!spec.contour && (await reliefReady(editor.map.id))
    setContourAvailable(available)
    let follow = available && (spec.kind === 'swale' || spec.kind === 'keyline')
    let geometry: Geometry | null = null
    let created: string | null = null
    let contourLine: ContourLineProperty | undefined
    for (;;) {
      setContourMode(follow)
      const drawn = await latest.current.draw(follow ? 'point' : drawShapeFor(chosenForm.current?.geometry ?? spec.geometries[0]), { onChange: (g) => setDrawnSize(sizeOf(g)) })
      setDrawnSize(null)
      // Another shape was chosen, drawn another way: start again with it.
      const restart = formChanged.current
      formChanged.current = false
      if (!drawn && restart) continue
      const next = switchTo.current
      switchTo.current = null
      if (!drawn && next !== null) {
        follow = next
        continue
      }
      if (!drawn || !follow || drawn.type !== 'Point') {
        geometry = drawn
        break
      }
      setTracing(true)
      try {
        const contour = await traceContour(latest.current.map.id, drawn.coordinates)
        geometry = contour.geometry
        contourLine = contourLineProperty(contour)
        created = t('relief.contour.created', {
          kind: t(`editor.kinds.${spec.kind}`),
          elevation: contour.elevationM.toLocaleString(localeTag(), { maximumFractionDigits: 1 }),
          length: formatLength(measure(contour.geometry).length),
        })
        break
      } catch (error) {
        // The point is off the terrain or on flat ground: say why and let the person try another one.
        latest.current.notify((error as Error).message, 'error')
      } finally {
        setTracing(false)
      }
    }
    setDrawingSpec(null)
    setContourMode(false)
    endDrawing()
    if (!geometry) return
    try {
      const properties = { ...spec.defaults, ...chosenForm.current?.properties, ...(planned ? { planned: true } : {}), ...(contourLine ? { contour_line: contourLine } : {}) }
      const feature = await latest.current.createFeature({ layer: spec.layer, kind: spec.kind, geometry, properties })
      latest.current.select(feature.properties.id)
      // A line finished too early (a double click, Enter) goes on from where it stopped.
      const extend = geometry.type === 'LineString' && !created
        ? { label: t('drawing.edit.extend'), run: () => startShapeEdit(feature.properties.id, 'inspector', 'extend') }
        : undefined
      latest.current.notify(created ?? t(planned ? 'scenario.picker.created' : 'drawing.toolbar.created', { kind: t(`editor.kinds.${spec.kind}`) }), 'info', extend)
    } catch (error) {
      latest.current.notify((error as Error).message, 'error')
    }
  }

  // The studio's crate hands over one element to draw (map/studio): no library in between.
  useEffect(() => {
    if (!request) return
    drawingStore.set({ request: null })
    const spec = elementFor(request.kind)
    if (!spec || !latest.current.canEdit) return
    latest.current.cancelDraw()
    fromLibrary.current = false
    drawingStore.set({ tool: 'draw' })
    // The drawing given up just above settles first.
    window.setTimeout(() => void drawElement(spec, request.planned), 0)
  }, [request]) // eslint-disable-line react-hooks/exhaustive-deps

  /** « Annuler » while an element is being set down: back to the library, on the family one chose from. */
  function backToLibrary() {
    reopen.current = fromLibrary.current
    latest.current.cancelDraw()
  }

  /** Once an element is drawn or given up: the tool closes, or the library opens again. */
  function endDrawing() {
    if (drawingStore.get().tool === 'draw' && !reopen.current) drawingStore.set({ tool: null })
    reopen.current = false
    fromLibrary.current = true
  }

  /** What the library does not have: a plain marker with the name typed, on the land or in the project. */
  async function drawFree(name: string, planned: boolean) {
    setFreeName(name)
    const geometry = await latest.current.draw('point')
    setFreeName(null)
    endDrawing()
    if (!geometry) return
    const layer = planned ? 'structures' : 'existing'
    revealForDrawing(layer)
    try {
      const feature = await latest.current.createFeature({ layer, kind: 'point', geometry, name: name.slice(0, 120), properties: planned ? { planned: true } : {} })
      latest.current.select(feature.properties.id)
      latest.current.notify(t(planned ? 'scenario.picker.created' : 'drawing.toolbar.created', { kind: name }))
    } catch (error) {
      latest.current.notify((error as Error).message, 'error')
    }
  }

  function chooseForm(next: ElementForm | null) {
    chosenForm.current = next
    setForm(next)
  }

  function switchForm(next: ElementForm) {
    const redraw = chosenForm.current?.geometry !== next.geometry
    chooseForm(next)
    if (!redraw) return
    formChanged.current = true
    latest.current.cancelDraw()
  }

  function toggleContour() {
    switchTo.current = !contourMode
    latest.current.cancelDraw()
  }

  // M moves the element whose card or inspector is open (Enter saves, Escape gives up).
  useEffect(() => {
    if (!editor.canEdit) return
    const onKey = (event: KeyboardEvent) => {
      const editor = latest.current
      if (!isMoveShortcut(event) || event.defaultPrevented || event.repeat || isTextTarget(event.target)) return
      if (editor.drawing || drawingStore.get().tool) return
      // A dialog over the map (photo viewer, settings…) keeps the keys.
      if (document.querySelector('[aria-modal="true"]')) return
      const target = moveTarget({ peekedId: plantPeek.current(), selectedId: editor.selectedId, selection: editor.selection })
      const feature = target && editor.features.find((f) => f.properties.id === target.id)
      if (!target || !feature || !['Point', 'LineString', 'Polygon'].includes(feature.geometry.type)) return
      event.preventDefault()
      plantPeek.close()
      startShapeEdit(target.id, target.from)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor.canEdit])

  // Backspace (or Delete) offers to delete the selected plants and elements
  // still planned; what is on the ground leaves through its card. One ⌘Z puts them all back.
  useEffect(() => {
    if (!editor.canEdit) return
    const onKey = (event: KeyboardEvent) => {
      const editor = latest.current
      if (!isDeleteShortcut(event) || event.defaultPrevented || event.repeat || isTextTarget(event.target)) return
      // While a shape is reshaped, Delete removes its point (editor/draw.ts).
      if (editor.drawing || drawingStore.get().tool || selectionMove.active) return
      if (document.querySelector('[aria-modal="true"]')) return
      const state = { peekedId: plantPeek.current(), selectedId: editor.selectedId, selection: editor.selection }
      const targets = deleteTargets(state, editor.features)
      if (!targets) return
      event.preventDefault()
      const { planned, kept } = targets
      const words = `selection.delete_planned.${targets.plantsOnly ? 'plants' : 'elements'}`
      if (!planned.length) return editor.notify(t(`${words}.only_kept`, { count: kept }))
      const question = [
        t(`${words}.confirm`, { count: planned.length }),
        kept ? t(`${words}.keeps`, { count: kept }) : null,
        t('selection.delete_planned.undo_hint'),
      ].filter(Boolean).join('\n\n')
      if (!window.confirm(question)) return
      plantPeek.close()
      void deletePlanned(planned, words)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor.canEdit])

  async function deletePlanned(ids: number[], words: string) {
    const editor = latest.current
    // One plant: deleteFeature says which one and offers « Annuler » itself.
    if (ids.length === 1) return editor.deleteFeature(ids[0]).catch((e: Error) => editor.notify(e.message, 'error'))
    // One after the other: each deletion touches the map, whose version two at once would fight over.
    const count = await editor.undoGroup(t('undo.labels.delete_all', { count: ids.length }), async () => {
      let deleted = 0
      for (const id of ids) {
        try {
          await latest.current.deleteFeature(id)
          deleted += 1
        } catch (e) {
          latest.current.notify((e as Error).message, 'error')
        }
      }
      return deleted
    })
    if (count) latest.current.notify(t(`${words}.done`, { count }), 'info', { label: t('undo.action'), run: () => latest.current.undo() })
  }

  // Shape editing, asked by the inspector (ElementSection) or by M.
  useEffect(() => {
    if (shapeEditId == null) return
    const editor = latest.current
    const { shapeEditFrom, shapeEditTool } = drawingStore.get()
    const fromPeek = shapeEditFrom === 'peek'
    // Back where the move started: the plant's card, or its inspector.
    const reopen = () => (fromPeek ? plantPeek.open(shapeEditId) : latest.current.select(shapeEditId))
    const feature = editor.features.find((f) => f.properties.id === shapeEditId)
    if (!feature) return void drawingStore.set({ shapeEditId: null, tool: null })
    let active = true
    const describe = (g: Geometry | null) => {
      if (!g) return setShapeMeasure(null)
      const m = measure(g)
      setShapeMeasure(m.area != null ? formatArea(m.area) : m.length != null ? formatLength(m.length) : null)
    }
    describe(feature.geometry)
    editor.select(null)
    setPointTool('move')
    void editor.editGeometry(feature.geometry, {
      onChange: (g) => active && describe(g),
      onPointTool: (tool) => active && setPointTool(tool),
      onTooFewPoints: () => latest.current.notify(t(feature.geometry.type === 'Polygon' ? 'drawing.edit.points.polygon_minimum' : 'drawing.edit.points.line_minimum'), 'error'),
      pointTool: shapeEditTool,
    }).then(async (geometry) => {
      if (!active) return
      active = false
      drawingStore.set({ shapeEditId: null, tool: null })
      setShapeMeasure(null)
      setPointTool('move')
      const editor = latest.current
      if (!geometry) return reopen()
      const point = geometry.type === 'Point'
      if (sameGeometry(geometry, feature.geometry)) {
        editor.notify(t(point ? 'drawing.edit.unmoved' : 'drawing.edit.unchanged'))
      } else if (await saveFeature(editor, shapeEditId, {
        geometry,
        // A saved measure keeps its values in step with its shape.
        ...(feature.properties.kind === 'measure' ? { properties: { ...storedProperties(feature), ...measureProperties(geometry) } } : {}),
      })) {
        editor.notify(t(point ? 'drawing.edit.moved' : 'drawing.edit.saved'))
      }
      reopen()
    })
    const onKey = (e: KeyboardEvent) => e.key === 'Enter' && latest.current.finishDraw()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (active) latest.current.cancelDraw()
      active = false
    }
  }, [shapeEditId])

  const shapeType = shapeEditId != null ? editor.features.find((f) => f.properties.id === shapeEditId)?.geometry.type : null
  const movingPoint = shapeType === 'Point'
  const kindLabel = drawingSpec ? t(`editor.kinds.${drawingSpec.kind}`) : ''
  const geometry = form?.geometry ?? drawingSpec?.geometries[0]

  return (
    <>
      {!studio && <ZoneCard id="drawing-toolbar" zone="toolbar" passThrough>
        <div role="toolbar" aria-label={t('drawing.toolbar.label')} className="pointer-events-auto flex items-center gap-0.5 rounded-xl bg-white p-1 shadow-[0_6px_16px_rgb(26_26_26/0.14)]">
          {editor.canEdit && (
            <ToolButton icon={Shapes} label={t('drawing.toolbar.draw')} hint={t('drawing.toolbar.draw_hint')} active={tool === 'draw'} onClick={() => setTool(tool === 'draw' ? null : 'draw')} />
          )}
          {editor.canEdit && sheet === 'bubbles' && editor.mode === 'project' && (
            <ToolButton icon={Circle} label={t('tracing.bubble.tool')} hint={t('tracing.bubble.tool_hint')} active={tool === 'bubble'} onClick={() => setTool(tool === 'bubble' ? null : 'bubble')} />
          )}
          {editor.canEdit && (
            <ToolButton icon={LandPlot} label={t('zones.tool')} hint={t('zones.tool_hint')} active={tool === 'zone'} onClick={() => setTool(tool === 'zone' ? null : 'zone')} />
          )}
          <ToolButton icon={Ruler} label={t('drawing.toolbar.measure')} hint={t('drawing.toolbar.measure_hint')} active={tool === 'measure'} onClick={() => setTool(tool === 'measure' ? null : 'measure')} />
          {editor.canEdit && (
            <ToolButton icon={Lasso} label={t('selection.lasso.tool')} hint={t('selection.lasso.tool_hint')} active={tool === 'lasso'} onClick={() => setTool(tool === 'lasso' ? null : 'lasso')} />
          )}
          {editor.canEdit && (
            <ToolButton icon={Pencil} label={t('drawing.toolbar.sketch')} hint={t('drawing.toolbar.sketch_hint')} active={tool === 'sketch'} onClick={() => setTool(tool === 'sketch' ? null : 'sketch')} />
          )}
        </div>
      </ZoneCard>}

      {/* A shape started from a panel (outline, patch, zone…): the same way to finish it. */}
      {!tool && (editor.drawingShape === 'polygon' || editor.drawingShape === 'linestring') && (
        <ZoneCard id="drawing-hint" zone="top" priority={PRIORITY.activeTool} passThrough className="w-full md:w-[30rem]">
          <HintBar text={t(editor.drawingShape === 'polygon' ? 'drawing.toolbar.hint_outline' : 'drawing.toolbar.hint_path')}>
            <StepBackButton editor={editor} />
            <Button size="sm" variant="secondary" onClick={() => editor.finishDraw()}>{t('drawing.toolbar.finish')}</Button>
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => editor.cancelDraw()}>{t('drawing.toolbar.cancel')}</Button>
          </HintBar>
        </ZoneCard>
      )}

      {tool && (
        // The picker keeps its width even when the side cards leave a narrow middle: it opens over them, on demand.
        <ZoneCard id="drawing-tool" zone="top" priority={PRIORITY.activeTool} passThrough className={clsx('w-full md:max-w-none', tool === 'draw' && !drawingSpec && freeName == null ? 'md:w-[46rem]' : 'md:w-[30rem]')}>
          {tool === 'draw' && !drawingSpec && freeName == null && fromLibrary.current && (
            <ElementPicker onPick={(spec, planned) => void drawElement(spec, planned)} onPickFree={(name, planned) => void drawFree(name, planned)} onClose={close} />
          )}
          {tool === 'draw' && freeName != null && (
            <HintBar text={t('drawing.toolbar.hint_point', { kind: freeName })}>
              <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={backToLibrary}>{t('drawing.toolbar.cancel')}</Button>
            </HintBar>
          )}
          {tool === 'draw' && drawingSpec && (
            <HintBar
              text={
                tracing ? t('relief.contour.tracing')
                : contourMode ? t('relief.contour.hint', { kind: kindLabel })
                : studio === 'simple' && !form ? [t(geometry === 'Point' ? 'studio.draw.point' : geometry === 'Polygon' ? 'studio.draw.polygon' : 'studio.draw.line'), drawnSize].filter(Boolean).join(' ')
                : [drawingPlanned ? t('scenario.picker.drawing') : null, t(geometry === 'Point' ? 'drawing.toolbar.hint_point' : geometry === 'Polygon' ? 'drawing.toolbar.hint_polygon' : 'drawing.toolbar.hint_line', { kind: kindLabel }), form ? t(`drawing.forms.${drawingSpec.kind}.${form.key}_hint`) : translations('drawing.toolbar.kind_hints')[drawingSpec.kind]].filter(Boolean).join(' ')
              }
            >
              {drawingSpec.forms && <FormChoice kind={drawingSpec.kind} forms={drawingSpec.forms} chosen={form?.key} onPick={switchForm} />}
              {contourAvailable && (
                <Button size="sm" variant="secondary" onClick={toggleContour} disabled={tracing} title={contourMode ? undefined : t('relief.contour.follow_hint')}>
                  {contourMode ? <Hand className="h-4 w-4" aria-hidden /> : <Spline className="h-4 w-4" aria-hidden />}
                  {t(contourMode ? 'relief.contour.freehand' : 'relief.contour.follow')}
                </Button>
              )}
              {geometry !== 'Point' && !contourMode && <StepBackButton editor={editor} />}
              {geometry !== 'Point' && !contourMode && (
                <Button size="sm" variant="secondary" onClick={() => editor.finishDraw()}>{t('drawing.toolbar.finish')}</Button>
              )}
              <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={backToLibrary}>{t('drawing.toolbar.cancel')}</Button>
            </HintBar>
          )}
          {tool === 'zone' && editor.canEdit && <ZoneTool onClose={close} />}
          {tool === 'bubble' && editor.canEdit && <BubbleTool onClose={close} />}
          {tool === 'measure' && <MeasureTool onClose={close} />}
          {tool === 'sketch' && editor.canEdit && <SketchTool onClose={close} />}
          {tool === 'lasso' && editor.canEdit && <LassoTool onClose={close} />}
          {tool === 'shape' && (
            <HintBar text={movingPoint ? t('drawing.edit.move_hint') : [t(`drawing.edit.points.${pointTool}_hint`), shapeMeasure].filter(Boolean).join(' · ')}>
              <StepBackButton editor={editor} />
              {!movingPoint && <PointTools tool={pointTool} line={shapeType === 'LineString'} onPick={(next) => editor.setPointTool(next)} />}
              <Button size="sm" variant="secondary" onClick={() => editor.finishDraw()}>{t(movingPoint ? 'drawing.edit.save_position' : 'drawing.edit.save')}</Button>
              <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => editor.cancelDraw()}>{t('drawing.edit.cancel')}</Button>
            </HintBar>
          )}
        </ZoneCard>
      )}
    </>
  )
}
