import clsx from 'clsx'
import type { LineString, MultiLineString, Position } from 'geojson'
import { Check, Droplet, Eraser, Eye, EyeOff, FileUp, Highlighter, Pencil, PencilLine, Plus, Trash2 } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { confirmAction } from '@/components/ui/confirm'
import { IconButton } from '@/components/ui/IconButton'
import { Input } from '@/components/ui/Field'
import { t } from '@/lib/i18n'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { saveFeature } from '@/map/drawing/save'
import { InkCanvas, pixelsPerMeter, type ErasableSketch } from '@/map/ink/InkCanvas'
import { convertStroke, CONVERSIONS, type Conversion } from '@/map/ink/convert'
import { sketchLayers, sketchLayersState, useSketchLayers, type SketchLayer } from '@/map/ink/sketchLayers'
import { BRUSH_KEYS, INKS, linesOf, strokesOf, withoutStroke, withStroke, type Brush, type InkStroke } from '@/map/ink/stroke'
import { ownProperties } from '@/map/plants/properties'
import { useSheet } from '@/map/tracing/store'

const ImportDialog = lazy(() => import('@/map/ink/ImportDialog'))

export { INKS }

const BRUSH_ICONS: Record<Brush, typeof Pencil> = { pencil: Pencil, marker: Highlighter, wash: Droplet }

/**
 * « Main levée »: the pen engine (map/ink). The pencil draws with its
 * pressure on a named sheet (« Calques »), fingers move the map. The
 * strokes of one ink on one sheet form one sketch, saved in the notes
 * layer: its geometry is the strokes' centre lines, its `strokes` how they
 * were drawn. The last stroke can become a hedge, a path, a zone or a pond.
 * In « Projet », a sketch is design work: it goes on the tracing sheet on
 * the table and into the variant shown, and a phase put away keeps it.
 */
export function SketchTool({ onClose }: { onClose: () => void }) {
  const editor = useEditor()
  const latest = useRef<Editor>(editor)
  latest.current = editor
  const sheet = useSheet()
  const onSheet = editor.mode === 'project' ? sheet : null
  const mapId = editor.map.id
  const pen = useSketchLayers((s) => s.pen)
  const fingerDraws = useSketchLayers((s) => s.fingerDraws)
  const layers = useSketchLayers((s) => s.layers)
  const loaded = useSketchLayers((s) => s.loaded)
  const activeId = useSketchLayers((s) => s.activeId)
  const hidden = useSketchLayers((s) => s.hidden)
  const [erasing, setErasing] = useState(false)
  const [last, setLast] = useState<{ id: number; index: number } | null>(null)
  const [importing, setImporting] = useState(false)
  // Per sheet and ink, the sketch the next stroke joins.
  const sessions = useRef(new Map<string, number>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const coarse = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches, [])

  useEffect(() => {
    void sketchLayers.load(mapId)
  }, [mapId])
  useEffect(() => () => latest.current.cancelDraw(), [])

  async function ensureLayer(): Promise<SketchLayer | null> {
    const state = sketchLayersState()
    const active = state.layers.find((l) => l.id === state.activeId)
    if (active) return active
    try {
      return await sketchLayers.create(t('ink.layers.default_name', { number: state.layers.length + 1 }))
    } catch {
      latest.current.notify(t('ink.layers.error'), 'error')
      return null
    }
  }

  function onStroke(line: Position[], stroke: InkStroke, ink: string) {
    const next = queue.current.then(() => addStroke(line, stroke, ink))
    queue.current = next.catch(() => undefined)
    return next
  }

  async function addStroke(line: Position[], stroke: InkStroke, ink: string) {
    const editor = latest.current
    const layer = await ensureLayer()
    const key = `${layer?.id ?? 'none'}:${ink}:${onSheet ?? ''}`
    const existingId = sessions.current.get(key)
    const existing = existingId != null ? editor.features.find((f) => f.properties.id === existingId) : null
    try {
      if (!existing) {
        const properties: Record<string, unknown> = { strokes: [stroke], ...(layer ? { sketch_layer_id: layer.id } : {}), ...(onSheet ? { tracing: onSheet } : {}) }
        const feature = await editor.createFeature({ layer: 'notes', kind: 'sketch', geometry: { type: 'LineString', coordinates: line }, style: { color: ink }, properties })
        sessions.current.set(key, feature.properties.id)
        setLast({ id: feature.properties.id, index: 0 })
        if (layer) editor.notify(t('ink.saved', { layer: layer.name }))
        return
      }
      const geometry = existing.geometry as LineString | MultiLineString
      const lines = linesOf(geometry)
      const next = withStroke(geometry, strokesOf(existing.properties, lines.length), line, stroke)
      const saved = await saveFeature(editor, existing.properties.id, { geometry: next.geometry, properties: { ...ownProperties(existing), strokes: next.strokes } })
      if (saved) setLast({ id: existing.properties.id, index: lines.length })
    } catch (error) {
      editor.notify((error as Error).message || t('ink.save_error'), 'error')
    }
  }

  function onErase(id: number, line: Position[]) {
    queue.current = queue.current.then(() => eraseStroke(id, line)).catch(() => undefined)
  }

  // Several strokes of one sketch erased in one pass: each is found again by its points in the sketch as it is now.
  async function eraseStroke(id: number, line: Position[]) {
    const editor = latest.current
    const feature = editor.features.find((f) => f.properties.id === id)
    if (!feature) return
    const geometry = feature.geometry as LineString | MultiLineString
    const lines = linesOf(geometry)
    const wanted = JSON.stringify(line)
    const at = lines.findIndex((l) => JSON.stringify(l) === wanted)
    if (at < 0) return
    const rest = withoutStroke(geometry, strokesOf(feature.properties, lines.length), at)
    if (!rest) await editor.deleteFeature(id)
    else await saveFeature(editor, id, { geometry: rest.geometry, properties: { ...ownProperties(feature), ...(rest.strokes ? { strokes: rest.strokes } : {}) } })
    if (last?.id === id) setLast(null)
  }

  function erasable(): ErasableSketch[] {
    const editor = latest.current
    const zoom = editor.instance.getZoom()
    const off = new Set(hidden)
    return editor.features
      .filter((f) => f.properties.kind === 'sketch' && !off.has(Number(f.properties.sketch_layer_id)))
      .map((f) => {
        const lines = linesOf(f.geometry as LineString | MultiLineString)
        const strokes = strokesOf(f.properties, lines.length)
        const latitude = lines[0]?.[0]?.[1] ?? 50
        return { id: f.properties.id, geometry: f.geometry, widthsPx: strokes?.map((s) => s.w * pixelsPerMeter(zoom, latitude)) }
      })
  }

  async function convert(conversion: Conversion) {
    if (!last) return
    const editor = latest.current
    const feature = editor.features.find((f) => f.properties.id === last.id)
    if (!feature) return setLast(null)
    try {
      await editor.undoGroup(t(`ink.convert.${conversion}`), () => convertStroke(editor, feature, last.index, conversion))
      setLast(null)
    } catch (error) {
      editor.notify((error as Error).message, 'error')
    }
  }

  const lastFeature = last ? editor.features.find((f) => f.properties.id === last.id) : null
  const lastLine = lastFeature ? linesOf(lastFeature.geometry as LineString | MultiLineString)[last!.index] : null

  return (
    <>
      {editor.canEdit && !importing && (
        <InkCanvas
          map={editor.instance}
          settings={{ ...pen, erasing, fingerDraws }}
          onStroke={onStroke}
          onErase={onErase}
          onShape={(shape) => editor.notify(t(`ink.shapes.${shape}`))}
          erasable={erasable}
        />
      )}
      <div className="pointer-events-auto max-h-[70vh] w-[22rem] max-w-full overflow-y-auto rounded-xl bg-white p-3 shadow-xl ring-1 ring-loam-200" role="region" aria-label={t('ink.title')}>
        <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={t('ink.brushes.label')}>
          {BRUSH_KEYS.map((brush) => {
            const Icon = BRUSH_ICONS[brush]
            return (
              <IconButton key={brush} role="radio" aria-checked={!erasing && pen.brush === brush} pressed={!erasing && pen.brush === brush} label={t(`ink.brushes.${brush}`)} onClick={() => { setErasing(false); sketchLayers.setPen({ brush }) }}>
                <Icon />
              </IconButton>
            )
          })}
          <IconButton role="radio" aria-checked={erasing} pressed={erasing} label={t('ink.brushes.eraser')} onClick={() => setErasing(true)}>
            <Eraser />
          </IconButton>
          <label className="ml-auto flex items-center gap-2 text-sm text-loam-600">
            <span className="sr-only sm:not-sr-only">{t('ink.size')}</span>
            <input
              type="range" min={1} max={14} step={1} value={pen.size}
              onChange={(event) => sketchLayers.setPen({ size: Number(event.target.value) })}
              className="w-24 accent-prune-600" aria-label={t('ink.size')}
            />
          </label>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('ink.ink')}>
          {INKS.map((color, i) => (
            <IconButton
              key={color} size="sm" role="radio" aria-checked={pen.ink === color}
              label={t('ink.ink_color', { number: i + 1 })}
              onClick={() => { setErasing(false); sketchLayers.setPen({ ink: color }) }}
              className={clsx('ring-1 ring-loam-300', pen.ink === color && 'ring-2 ring-prune-600 ring-offset-1')}
              style={{ background: color }}
            >
              {pen.ink === color ? <Check className={clsx(i === 1 || i === 7 ? 'text-loam-900' : 'text-white')} /> : <span />}
            </IconButton>
          ))}
        </div>

        <p className="mt-2 text-sm text-loam-600">{t(erasing ? 'ink.hint_eraser' : coarse ? 'ink.hint_pen' : 'ink.hint_mouse')}</p>
        <label className="mt-1 flex items-center gap-2 text-sm text-loam-600">
          <input type="checkbox" checked={fingerDraws} onChange={(event) => sketchLayers.setFingerDraws(event.target.checked)} className="accent-prune-600" />
          {t('ink.finger_draws')}
        </label>

        {lastLine && lastLine.length > 1 && (
          <div className="mt-3 border-t border-loam-100 pt-2">
            <p className="text-sm font-medium text-loam-700">{t('ink.convert.title')}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CONVERSIONS.map((conversion) => (
                <ChipButton key={conversion} onClick={() => void convert(conversion)}>{t(`ink.convert.${conversion}`)}</ChipButton>
              ))}
            </div>
          </div>
        )}

        <LayersList layers={layers} loaded={loaded} activeId={activeId} hidden={hidden} canEdit={editor.canEdit} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-loam-100 pt-3">
          {editor.canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setImporting(true)}><FileUp className="h-4 w-4" />{t('ink.import.button')}</Button>
          )}
          <Button size="sm" onClick={onClose}>{t('drawing.toolbar.finish')}</Button>
        </div>
      </div>
      {importing && (
        // The toolbar's zone lets clicks through to the map: the dialog takes them back.
        <div className="pointer-events-auto">
          <Suspense fallback={null}>
            <ImportDialog onClose={() => setImporting(false)} />
          </Suspense>
        </div>
      )}
    </>
  )
}

function LayersList({ layers, loaded, activeId, hidden, canEdit }: { layers: SketchLayer[]; loaded: boolean; activeId: number | null; hidden: number[]; canEdit: boolean }) {
  const [renaming, setRenaming] = useState<number | null>(null)
  const [name, setName] = useState('')
  const editor = useEditor()
  // Counted from the map as it is now, so a stroke just drawn shows at once.
  const counts = useMemo(() => {
    const byLayer = new Map<number, number>()
    for (const feature of editor.features) {
      if (feature.properties.kind !== 'sketch') continue
      const id = Number(feature.properties.sketch_layer_id)
      if (id) byLayer.set(id, (byLayer.get(id) ?? 0) + 1)
    }
    return byLayer
  }, [editor.features])
  const sketchesOf = (layer: SketchLayer) => counts.get(layer.id) ?? 0

  async function rename(layer: SketchLayer) {
    const value = name.trim()
    setRenaming(null)
    if (!value || value === layer.name) return
    try {
      await sketchLayers.update(layer.id, { name: value })
    } catch (error) {
      editor.notify((error as Error).message || t('ink.layers.error'), 'error')
    }
  }

  async function remove(layer: SketchLayer) {
    const ok = await confirmAction({
      title: t('ink.layers.delete_title', { name: layer.name }),
      body: t('ink.layers.delete_body', { count: sketchesOf(layer) }),
      confirmLabel: t('ink.layers.delete_confirm'),
      tone: 'danger',
    })
    if (!ok) return
    try {
      await sketchLayers.remove(layer.id)
      await editor.reloadFeatures()
    } catch (error) {
      editor.notify((error as Error).message || t('ink.layers.error'), 'error')
    }
  }

  async function add() {
    try {
      const layer = await sketchLayers.create(t('ink.layers.default_name', { number: layers.length + 1 }))
      if (layer) {
        setRenaming(layer.id)
        setName(layer.name)
      }
    } catch (error) {
      editor.notify((error as Error).message || t('ink.layers.error'), 'error')
    }
  }

  return (
    <div className="mt-3 border-t border-loam-100 pt-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-loam-700">{t('ink.layers.title')}</p>
        {canEdit && <Button size="sm" variant="ghost" onClick={() => void add()}><Plus className="h-4 w-4" />{t('ink.layers.new')}</Button>}
      </div>
      {loaded && layers.length === 0 && <p className="mt-1 text-sm text-loam-500">{t('ink.layers.none')}</p>}
      <ul className="mt-1 space-y-0.5">
        {[...layers].reverse().map((layer) => {
          const active = layer.id === activeId
          const off = hidden.includes(layer.id)
          return (
            <li key={layer.id} className={clsx('rounded-lg px-1 py-0.5', active && 'bg-prune-50')}>
              <div className="flex items-center gap-1">
                <IconButton size="sm" label={t(off ? 'ink.layers.show' : 'ink.layers.hide', { name: layer.name })} onClick={() => sketchLayers.toggleHidden(layer.id)}>
                  {off ? <EyeOff /> : <Eye />}
                </IconButton>
                {renaming === layer.id ? (
                  <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={(event) => { event.preventDefault(); void rename(layer) }}>
                    <Input autoFocus value={name} maxLength={60} aria-label={t('ink.layers.name')} onChange={(event) => setName(event.target.value)} onBlur={() => void rename(layer)} onKeyDown={(event) => { if (event.key === 'Escape') setRenaming(null) }} />
                  </form>
                ) : (
                  <ChipButton
                    tone={active ? 'prune' : 'neutral'}
                    pressed={false}
                    className="min-w-0 flex-1 justify-between !rounded-lg !bg-transparent text-left"
                    onClick={() => sketchLayers.setActive(layer.id)}
                    onDoubleClick={() => { if (canEdit) { setRenaming(layer.id); setName(layer.name) } }}
                    aria-current={active || undefined}
                  >
                    <span className={clsx('truncate', off && 'text-loam-400', active && 'font-medium')}>{layer.name}</span>
                    <span className="shrink-0 text-sm text-loam-500">{t('ink.layers.count', { count: sketchesOf(layer) })}</span>
                  </ChipButton>
                )}
                {canEdit && active && renaming !== layer.id && (
                  <IconButton size="sm" label={t('ink.layers.rename', { name: layer.name })} onClick={() => { setRenaming(layer.id); setName(layer.name) }}>
                    <PencilLine />
                  </IconButton>
                )}
                {canEdit && (
                  <IconButton size="sm" tone="danger" label={t('ink.layers.delete', { name: layer.name })} onClick={() => void remove(layer)}>
                    <Trash2 />
                  </IconButton>
                )}
              </div>
              {active && canEdit && (
                <label className="ml-9 mr-2 flex items-center gap-2 pb-1 text-sm text-loam-500">
                  <span className="sr-only">{t('ink.layers.opacity', { name: layer.name })}</span>
                  <input
                    type="range" min={10} max={100} step={5} defaultValue={Math.round(layer.opacity * 100)}
                    key={`${layer.id}:${layer.opacity}`}
                    onPointerUp={(event) => void sketchLayers.update(layer.id, { opacity: Number((event.target as HTMLInputElement).value) / 100 })}
                    onKeyUp={(event) => void sketchLayers.update(layer.id, { opacity: Number((event.target as HTMLInputElement).value) / 100 })}
                    className="w-full accent-prune-600"
                    aria-label={t('ink.layers.opacity', { name: layer.name })}
                  />
                </label>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

