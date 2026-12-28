import clsx from 'clsx'
import type { Geometry, Position } from 'geojson'
import { RotateCcw, Save, X } from 'lucide-react'
import { LngLatBounds } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { formatArea, formatLength, t } from '@/lib/i18n'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { measure } from '@/map/editor/measure'
import { showMeasure } from '@/map/drawing/style'
import { deferred } from '@/map/panels/deferred'

const MeasureProfile = deferred(() => import('./MeasureProfile'), 'none')

type Mode = 'distance' | 'area'

const round1 = (n: number) => Math.round(n * 10) / 10

/** Stored values of a saved measure (shown on the map by its label layer). */
export function measureProperties(geometry: Geometry): Record<string, number> {
  const m = measure(geometry)
  return m.area != null ? { area_m2: round1(m.area), length_m: round1(m.length ?? 0) } : { length_m: round1(m.length ?? 0) }
}

function label(geometry: Geometry): string {
  const m = measure(geometry)
  return m.area != null ? formatArea(m.area) : formatLength(m.length)
}

/**
 * Live distance and area measures, a distance with its elevation profile. Nothing is saved unless the user asks
 * ("Enregistrer la mesure" keeps it as a note on the map).
 */
export function MeasureTool({ onClose }: { onClose: () => void }) {
  const editor = useEditor()
  const latest = useRef<Editor>(editor)
  latest.current = editor
  const map = editor.instance
  const [mode, setMode] = useState<Mode>('distance')
  const [live, setLive] = useState<Geometry | null>(null)
  const [result, setResult] = useState<Geometry | null>(null)
  const [saving, setSaving] = useState(false)
  const run = useRef(0)
  const pending = useRef(false)
  const card = useRef<HTMLDivElement>(null)

  async function start(next: Mode) {
    const id = ++run.current
    setMode(next)
    setResult(null)
    setLive(null)
    showMeasure(map, null)
    pending.current = true
    const geometry = await latest.current.draw(next === 'area' ? 'polygon' : 'linestring', {
      onChange: (g) => run.current === id && setLive(g),
    })
    if (run.current !== id) return
    pending.current = false
    setLive(null)
    if (geometry) {
      setResult(geometry)
      showMeasure(map, geometry, label(geometry))
    }
  }

  useEffect(() => {
    void start('distance')
    return () => {
      run.current++
      if (pending.current) latest.current.cancelDraw()
      pending.current = false
      showMeasure(map, null)
    }
    // Starts once; `start` only reads refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map])

  async function save() {
    if (!result) return
    setSaving(true)
    try {
      const feature = await editor.createFeature({
        layer: 'notes',
        kind: 'measure',
        geometry: result,
        properties: measureProperties(result),
      })
      editor.notify(t('drawing.measure.saved'))
      onClose()
      editor.select(feature.properties.id)
    } catch (error) {
      editor.notify((error as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const shown = live ?? result
  const m = shown ? measure(shown) : null
  const line = shown?.type === 'LineString' && shown.coordinates.length >= 2 ? shown.coordinates : null
  // Finished, on a phone: the length moves up beside the tabs and the words shorten, to leave the map in sight.
  const profiled = line != null && result != null
  const drawingNow = live != null || (!result && editor.drawing)

  // The finished profile makes the card taller: a line it now covers is brought back below it, so that the spot read on the profile shows on the map.
  function clearOfCard(points: Position[]) {
    const under = card.current?.getBoundingClientRect()
    if (!under) return
    const view = map.getContainer().getBoundingClientRect()
    const covered = points.some((p) => {
      const at = map.project([p[0], p[1]])
      return at.y + view.top < under.bottom && at.x + view.left > under.left && at.x + view.left < under.right
    })
    const top = under.bottom - view.top + (window.innerWidth < 768 ? 16 : 24)
    const bottom = window.innerWidth < 768 ? 104 : 48
    if (!covered || view.height - top - bottom < 24) return
    const bounds = points.reduce((box, p) => box.extend([p[0], p[1]]), new LngLatBounds([points[0][0], points[0][1]], [points[0][0], points[0][1]]))
    map.fitBounds(bounds, { padding: { top, bottom, left: 60, right: 60 }, maxZoom: map.getZoom(), bearing: map.getBearing() })
  }

  return (
    <div ref={card} className="pointer-events-auto rounded-xl bg-white p-3 shadow-xl ring-1 ring-loam-200" role="region" aria-label={t('drawing.toolbar.measure')}>
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg bg-loam-100 p-0.5" role="radiogroup">
          {(['distance', 'area'] as Mode[]).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => void start(value)}
              className={clsx('rounded-md px-3 py-1 text-sm', mode === value ? 'bg-white font-medium text-loam-900 shadow-sm' : 'text-loam-600')}
            >
              {t(`drawing.measure.${value}`)}
            </button>
          ))}
        </div>
        {profiled && <p className="px-1 text-lg font-semibold tabular-nums text-loam-900 md:hidden">{formatLength(m?.length)}</p>}
        <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-loam-400 hover:bg-loam-100" aria-label={t('drawing.measure.close')}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* While drawing, the profile sits beside the length, so that the card hides no more of the map; on a phone it waits for the end. */}
      <div className={clsx('mt-3 grid gap-x-3 gap-y-2', line && !result && 'md:grid-cols-[6rem_minmax(0,1fr)]')}>
        <div className={clsx(profiled && 'hidden md:block')}>
          <dl className={clsx('grid gap-2', mode === 'area' && 'grid-cols-2')} aria-live="polite">
            {mode === 'area' && (
              <div>
                <dt className="text-xs text-loam-500">{t('drawing.measure.surface')}</dt>
                <dd className="text-lg font-semibold tabular-nums text-loam-900">{m?.area != null ? formatArea(m.area) : '—'}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-loam-500">{t(mode === 'area' ? 'drawing.measure.perimeter' : 'drawing.measure.length')}</dt>
              <dd className="text-lg font-semibold tabular-nums text-loam-900">{m?.length != null ? formatLength(m.length) : '—'}</dd>
            </div>
          </dl>
        </div>
        {line && (
          <div className={clsx('min-w-0', !result && 'hidden md:block')}>
            <MeasureProfile line={line} done={result != null} onDrawn={() => clearOfCard(line)} />
          </div>
        )}
      </div>
      <p className={clsx('mt-1 text-xs text-loam-500', profiled && 'hidden md:block')}>
        {result ? t('drawing.measure.not_saved') : shown ? t(`drawing.measure.hint_${mode}`) : t('drawing.measure.start')}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {drawingNow && (
          <Button size="sm" variant="secondary" onClick={() => editor.finishDraw()}>{t('drawing.toolbar.finish')}</Button>
        )}
        {result && (
          <>
            <Button size="sm" variant="secondary" onClick={() => void start(mode)}>
              <RotateCcw className="h-4 w-4" />
              <Wording long={t('drawing.measure.again')} short={profiled ? t('drawing.measure.again_short') : null} />
            </Button>
            {editor.canEdit && (
              <Button size="sm" onClick={save} disabled={saving}>
                <Save className="h-4 w-4" />
                <Wording long={t('drawing.measure.save')} short={profiled ? t('drawing.measure.save_short') : null} />
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** A button's words, shortened on a phone when a short form is given. */
function Wording({ long, short }: { long: string; short: string | null }) {
  if (!short) return <>{long}</>
  return (
    <>
      <span className="md:hidden">{short}</span>
      <span className="hidden md:inline">{long}</span>
    </>
  )
}
