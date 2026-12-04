import type { Position } from 'geojson'
import { FileUp, MapPin, Maximize } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useEditor } from '@/map/editor/EditorContext'
import { sketchLayers } from './sketchLayers.ts'
import { landmarkTransform, MAX_STROKES, placeStrokes, readSvg, type ImportedDrawing } from './svgImport.ts'

type Step = 'choose' | 'how' | 'drawing' | 'map' | 'importing'

/**
 * « Importer un dessin »: a drawing exported from Concepts as SVG, laid on
 * the map in a new sheet of ink (named after the file), either in the
 * middle of the screen or on two landmarks (two points of the drawing, then
 * the same two places on the map: scale, turn and place follow). Its
 * strokes become sketches like any other: erased, hidden, converted.
 */
export default function ImportDialog({ onClose }: { onClose: () => void }) {
  const editor = useEditor()
  const map = editor.instance
  const [step, setStep] = useState<Step>('choose')
  const [name, setName] = useState('')
  const [drawing, setDrawing] = useState<ImportedDrawing | null>(null)
  const [marks, setMarks] = useState<[number, number][]>([])
  const [places, setPlaces] = useState<Position[]>([])
  const input = useRef<HTMLInputElement>(null)

  async function choose(file: File) {
    const base = file.name.replace(/\.svg$/i, '')
    if (!/\.svg$/i.test(file.name) && file.type !== 'image/svg+xml') return editor.notify(t('ink.import.not_svg', { name: file.name }), 'error')
    try {
      const parsed = readSvg(await file.text())
      if (!parsed) return editor.notify(t('ink.import.not_svg', { name: file.name }), 'error')
      if (parsed.strokes.length === 0) return editor.notify(t('ink.import.empty', { name: file.name }), 'error')
      if (parsed.total > MAX_STROKES) editor.notify(t('ink.import.too_many', { name: file.name, count: parsed.total, max: MAX_STROKES }))
      setName(base)
      setDrawing(parsed)
      setMarks([])
      setPlaces([])
      setStep('how')
    } catch {
      editor.notify(t('ink.import.unreadable', { name: file.name }), 'error')
    }
  }

  // The same two places on the map, one tap each.
  useEffect(() => {
    if (step !== 'map') return
    const onClick = (event: { lngLat: { lng: number; lat: number } }) => {
      setPlaces((current) => [...current, [event.lngLat.lng, event.lngLat.lat]])
    }
    map.on('click', onClick)
    const cursor = map.getCanvas().style.cursor
    map.getCanvas().style.cursor = 'crosshair'
    return () => {
      map.off('click', onClick)
      map.getCanvas().style.cursor = cursor
    }
  }, [map, step])

  useEffect(() => {
    if (step === 'map' && places.length === 2 && drawing && marks.length === 2) void place([marks[0], marks[1]], [places[0], places[1]])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, step])

  /** In the middle of the screen, two thirds of its width, north up. */
  function center() {
    if (!drawing) return
    const [x0, y0, x1, y1] = drawing.bbox
    const middle = (y0 + y1) / 2
    const { clientWidth, clientHeight } = map.getContainer()
    const half = (clientWidth * 2) / 3 / 2
    const height = ((y1 - y0) / Math.max(x1 - x0, 1e-9)) * half * 2
    // A tall drawing: the height rules.
    const shrink = height > clientHeight * 0.8 ? (clientHeight * 0.8) / height : 1
    const left = map.unproject([clientWidth / 2 - half * shrink, clientHeight / 2])
    const right = map.unproject([clientWidth / 2 + half * shrink, clientHeight / 2])
    void place([[x0, middle], [x1, middle]], [[left.lng, left.lat], [right.lng, right.lat]])
  }

  async function place(points: [[number, number], [number, number]], targets: [Position, Position]) {
    if (!drawing) return
    const transform = landmarkTransform(points, targets)
    if (!transform) {
      setPlaces([])
      setMarks([])
      return setStep('drawing')
    }
    setStep('importing')
    try {
      const layer = await sketchLayers.create(name.slice(0, 60) || t('ink.layers.default_name', { number: 1 }))
      let count = 0
      for (const group of placeStrokes(drawing, transform)) {
        await editor.createFeature({
          layer: 'notes', kind: 'sketch',
          geometry: group.lines.length === 1 ? { type: 'LineString', coordinates: group.lines[0] } : { type: 'MultiLineString', coordinates: group.lines },
          style: { color: group.color },
          properties: { strokes: group.strokes, ...(layer ? { sketch_layer_id: layer.id } : {}) },
        })
        count += group.lines.length
      }
      editor.notify(t('ink.import.done', { name, count }))
      onClose()
    } catch (error) {
      editor.notify((error as Error).message || t('ink.import.unreadable', { name }), 'error')
      setStep('how')
    }
  }

  function markOnDrawing(event: React.PointerEvent<SVGSVGElement>) {
    const svg = event.currentTarget
    const matrix = svg.getScreenCTM()?.inverse()
    if (!matrix) return
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix)
    const next = [...marks, [p.x, p.y] as [number, number]].slice(-2)
    setMarks(next)
    if (next.length === 2) {
      setPlaces([])
      setStep('map')
    }
  }

  if (step === 'map') {
    return (
      <div className="pointer-events-auto fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-xl bg-loam-900/90 px-4 py-3 text-sm text-white shadow-lg" role="status">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{t('ink.import.pick_map', { number: places.length + 1 })}</span>
        <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => { setMarks([]); setPlaces([]); setStep('drawing') }}>{t('ink.import.restart')}</Button>
        <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={onClose}>{t('ink.import.cancel')}</Button>
      </div>
    )
  }

  const padding = drawing ? Math.max(drawing.bbox[2] - drawing.bbox[0], drawing.bbox[3] - drawing.bbox[1]) * 0.04 : 0
  const viewBox = drawing ? [drawing.bbox[0] - padding, drawing.bbox[1] - padding, drawing.bbox[2] - drawing.bbox[0] + 2 * padding, drawing.bbox[3] - drawing.bbox[1] + 2 * padding].join(' ') : '0 0 1 1'
  const unit = drawing ? Math.max(drawing.bbox[2] - drawing.bbox[0], drawing.bbox[3] - drawing.bbox[1]) / 300 : 1

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ink.import.title')}
      footer={<Button variant="ghost" onClick={onClose}>{t('ink.import.cancel')}</Button>}
    >
      {step === 'choose' && (
        <div className="space-y-3">
          <p className="text-sm text-loam-700">{t('ink.import.intro')}</p>
          <input ref={input} type="file" accept=".svg,image/svg+xml" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void choose(file); event.target.value = '' }} />
          <Button onClick={() => input.current?.click()}><FileUp className="h-4 w-4" />{t('ink.import.choose')}</Button>
        </div>
      )}
      {drawing && step !== 'choose' && (
        <div className="space-y-3">
          <p className="text-sm text-loam-700">{t('ink.import.found', { name, count: drawing.strokes.length.toLocaleString(localeTag()) })}</p>
          <svg
            viewBox={viewBox}
            className="h-64 w-full touch-none rounded-lg bg-loam-50 ring-1 ring-loam-200"
            style={{ cursor: step === 'drawing' ? 'crosshair' : 'default' }}
            onPointerUp={step === 'drawing' ? markOnDrawing : undefined}
            role="img"
            aria-label={name}
          >
            {drawing.strokes.map((stroke, i) => (
              <polyline
                key={i}
                points={stroke.points.map((p) => p.join(',')).join(' ')}
                fill={stroke.outline ? stroke.color : 'none'}
                stroke={stroke.outline ? 'none' : stroke.color}
                strokeWidth={Math.max(stroke.width, unit * 0.6)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {marks.map(([x, y], i) => (
              <g key={i} className="text-prune-600">
                <circle cx={x} cy={y} r={unit * 5} fill="currentColor" fillOpacity={0.25} stroke="currentColor" strokeWidth={unit * 1.2} />
                <text x={x + unit * 7} y={y - unit * 7} fontSize={unit * 14} fill="currentColor">{i + 1}</text>
              </g>
            ))}
          </svg>
          {step === 'how' && (
            <div>
              <p className="text-sm font-medium text-loam-800">{t('ink.import.how')}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Button variant="secondary" className="!h-auto !justify-start !whitespace-normal !rounded-2xl text-left" onClick={center}>
                  <Maximize className="h-4 w-4 shrink-0" />
                  <span><span className="block font-medium">{t('ink.import.center')}</span><span className="block text-sm opacity-80">{t('ink.import.center_hint')}</span></span>
                </Button>
                <Button variant="secondary" className="!h-auto !justify-start !whitespace-normal !rounded-2xl text-left" onClick={() => { setMarks([]); setStep('drawing') }}>
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span><span className="block font-medium">{t('ink.import.landmarks')}</span><span className="block text-sm opacity-80">{t('ink.import.landmarks_hint')}</span></span>
                </Button>
              </div>
            </div>
          )}
          {step === 'drawing' && <p className="text-sm text-prune-800">{t('ink.import.pick_drawing', { number: marks.length + 1 })}</p>}
          {step === 'importing' && <p className="text-sm text-loam-600" role="status">{t('ink.import.importing')}</p>}
        </div>
      )}
    </Dialog>
  )
}
