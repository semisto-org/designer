import type { Position } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { getStroke } from 'perfect-freehand'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { BRUSHES, INK_HALO, WHITE_INK, linesOf, perfectShape, segmentDistance, streamline, type Brush, type InkStroke } from './stroke.ts'

/**
 * The drawing surface of the pen engine, laid over the map while « Main
 * levée » is open (Concepts' manners):
 * - the pencil draws, with its pressure, every sample the screen gives
 *   (coalesced events), its tremor smoothed;
 * - fingers move and zoom the map (one finger drags, two pinch), unless
 *   « Le doigt dessine aussi »; a palm resting while the pencil draws is
 *   ignored;
 * - a mouse draws with its button; Space, Shift, the middle or right
 *   button drag the map; the wheel zooms;
 * - the pencil held still at the end of a stroke makes it a straight line
 *   or a clean closed shape (`perfectShape`).
 * The stroke being drawn lives on this canvas; once lifted it is handed to
 * `onStroke` in [lng, lat] with its pressure, and stays painted here until
 * the map draws it.
 */
export type PenSettings = { brush: Brush; ink: string; size: number; erasing: boolean; fingerDraws: boolean }

type Sample = [number, number, number] // x, y on screen, pressure 0..1
type Pending = { id: number; line: Position[]; pressures: number[]; widthPx: number; brush: Brush; ink: string; zoom: number }

export type ErasableSketch = { id: number; geometry: unknown; widthsPx?: number[] }

const HOLD_MS = 450
const ERASER_PX = 12

/** Pixels per meter on the ground (512 px tiles). */
export function pixelsPerMeter(zoom: number, latitude: number) {
  return (512 * 2 ** zoom) / (40075016.686 * Math.cos((latitude * Math.PI) / 180))
}

export function InkCanvas({ map, settings, onStroke, onErase, onShape, erasable }: {
  map: MapLibreMap
  settings: PenSettings
  onStroke: (line: Position[], stroke: InkStroke, ink: string) => Promise<unknown>
  onErase: (sketchId: number, line: Position[]) => void
  /** Said when a held pencil made a shape (« Ligne droite »…). */
  onShape: (shape: 'line' | 'closed' | 'open') => void
  /** The sketches the eraser may touch (on sheets shown). */
  erasable: () => ErasableSketch[]
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const latest = useRef({ settings, onStroke, onErase, onShape, erasable })
  latest.current = { settings, onStroke, onErase, onShape, erasable }

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const context = element.getContext('2d')
    if (!context) return
    let live: { pointer: number; samples: Sample[]; shaped: boolean; brush: Brush; ink: string; size: number } | null = null
    let erasing: number | null = null
    const erased = new Set<string>()
    const pending: Pending[] = []
    let nextPending = 1
    const touches = new Map<number, [number, number]>()
    let pinch: { distance: number; center: [number, number] } | null = null
    let penDown = false
    let space = false
    let holdTimer = 0
    let frame = 0

    const resize = () => {
      const ratio = window.devicePixelRatio || 1
      const { clientWidth, clientHeight } = map.getContainer()
      element.width = Math.round(clientWidth * ratio)
      element.height = Math.round(clientHeight * ratio)
      schedule()
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint)
    }

    function outline(samples: Sample[], widthPx: number, brush: Brush, last: boolean) {
      return getStroke(samples, { size: widthPx * BRUSHES[brush].scale, thinning: BRUSHES[brush].thinning, smoothing: 0.5, streamline: 0, simulatePressure: false, last })
    }

    function fill(points: number[][], ink: string, brush: Brush) {
      if (!context || points.length < 3) return
      context.beginPath()
      context.moveTo(points[0][0], points[0][1])
      for (let i = 1; i < points.length; i++) context.lineTo(points[i][0], points[i][1])
      context.closePath()
      context.globalAlpha = BRUSHES[brush].opacity
      context.fillStyle = ink
      context.fill()
      if (ink.toLowerCase() === WHITE_INK) {
        context.globalAlpha = 0.55 * BRUSHES[brush].opacity
        context.strokeStyle = INK_HALO
        context.lineWidth = 1
        context.stroke()
      }
      context.globalAlpha = 1
    }

    function paint() {
      frame = 0
      if (!context || !element) return
      const ratio = window.devicePixelRatio || 1
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, element.width, element.height)
      // Strokes on their way to the server follow the map as it moves.
      for (const stroke of pending) {
        const scale = 2 ** (map.getZoom() - stroke.zoom)
        const samples = stroke.line.map((position, i) => {
          const point = map.project(position as [number, number])
          return [point.x, point.y, stroke.pressures[i]] as Sample
        })
        fill(outline(samples, stroke.widthPx * scale, stroke.brush, true), stroke.ink, stroke.brush)
      }
      if (live && live.samples.length) fill(outline(live.samples, live.size, live.brush, false), live.ink, live.brush)
    }

    const point = (event: { clientX: number; clientY: number }): [number, number] => {
      const rect = element.getBoundingClientRect()
      return [event.clientX - rect.left, event.clientY - rect.top]
    }
    const pressure = (event: PointerEvent) => (event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : 0.5)

    // Fingers are decided in onDown: a palm on the glass while the pencil draws is ignored.
    function drawsWith(event: PointerEvent): boolean {
      if (event.pointerType === 'pen') return true
      return event.button === 0 && !event.shiftKey && !space
    }

    function armHold() {
      window.clearTimeout(holdTimer)
      holdTimer = window.setTimeout(() => {
        if (!live || live.shaped) return
        const shaped = perfectShape(live.samples)
        if (!shaped) return
        live.samples = shaped.points
        live.shaped = true
        latest.current.onShape(shaped.shape)
        schedule()
      }, HOLD_MS)
    }

    function erase(x: number, y: number) {
      for (const sketch of latest.current.erasable()) {
        const lines = linesOf(sketch.geometry as never)
        lines.forEach((line, index) => {
          const key = `${sketch.id}:${index}`
          if (erased.has(key)) return
          const reach = ERASER_PX + (sketch.widthsPx?.[index] ?? 2) / 2
          const screen = line.map((p) => {
            const q = map.project(p as [number, number])
            return [q.x, q.y]
          })
          const hit = screen.length === 1
            ? Math.hypot(screen[0][0] - x, screen[0][1] - y) < reach
            : screen.some((q, i) => i > 0 && segmentDistance([x, y], screen[i - 1], q) < reach)
          if (!hit) return
          erased.add(key)
          latest.current.onErase(sketch.id, line)
        })
      }
    }

    // --- Moving the map with fingers, the mouse and the wheel.

    function startPinch() {
      const [a, b] = [...touches.values()]
      pinch = { distance: Math.hypot(a[0] - b[0], a[1] - b[1]), center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
    }

    function movePinch() {
      if (!pinch) return
      const [a, b] = [...touches.values()]
      const distance = Math.hypot(a[0] - b[0], a[1] - b[1])
      const center: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      map.panBy([pinch.center[0] - center[0], pinch.center[1] - center[1]], { animate: false })
      if (distance > 0 && pinch.distance > 0) {
        const around = map.unproject(center)
        map.easeTo({ zoom: map.getZoom() + Math.log2(distance / pinch.distance), around, duration: 0 })
      }
      pinch = { distance, center }
    }

    let dragFrom: [number, number] | null = null

    const onDown = (event: PointerEvent) => {
      const at = point(event)
      let draws = false
      if (event.pointerType === 'touch') {
        if (penDown) return
        draws = latest.current.settings.fingerDraws && touches.size === 0
        touches.set(event.pointerId, at)
        if (touches.size >= 2) {
          // A second finger: the stroke a finger began was a pinch.
          live = null
          dragFrom = null
          startPinch()
          schedule()
          event.preventDefault()
          return
        }
      }
      // A pointer the browser already let go of (rare, after a system gesture) cannot be captured.
      try {
        element.setPointerCapture(event.pointerId)
      } catch {
        /* the stroke still follows the moves over the canvas */
      }
      event.preventDefault()
      if (event.pointerType !== 'touch') draws = drawsWith(event)
      if (!draws) {
        dragFrom = at
        return
      }
      if (event.pointerType === 'pen') penDown = true
      const { settings } = latest.current
      if (settings.erasing) {
        erasing = event.pointerId
        erased.clear()
        erase(at[0], at[1])
        return
      }
      live = { pointer: event.pointerId, samples: [[at[0], at[1], pressure(event)]], shaped: false, brush: settings.brush, ink: settings.ink, size: settings.size }
      armHold()
      schedule()
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' && touches.has(event.pointerId)) {
        touches.set(event.pointerId, point(event))
        if (pinch) return movePinch()
      }
      if (erasing === event.pointerId) {
        const at = point(event)
        erase(at[0], at[1])
        return
      }
      if (live && live.pointer === event.pointerId && !live.shaped) {
        const events = event.getCoalescedEvents?.() ?? []
        for (const sample of events.length ? events : [event]) {
          const at = point(sample)
          const last = live.samples[live.samples.length - 1]
          if (Math.hypot(at[0] - last[0], at[1] - last[1]) < 1) continue
          live.samples.push(streamline(last, [at[0], at[1], pressure(sample)], 0.35) as Sample)
          armHold()
        }
        schedule()
        return
      }
      if (dragFrom && (event.buttons || event.pointerType === 'touch')) {
        const at = point(event)
        map.panBy([dragFrom[0] - at[0], dragFrom[1] - at[1]], { animate: false })
        dragFrom = at
      }
    }

    const onUp = (event: PointerEvent) => {
      if (event.pointerType === 'pen') penDown = false
      touches.delete(event.pointerId)
      if (touches.size < 2) pinch = null
      if (touches.size === 1 && event.pointerType === 'touch') dragFrom = [...touches.values()][0]
      else if (touches.size === 0) dragFrom = null
      if (erasing === event.pointerId) {
        erasing = null
        return
      }
      if (!live || live.pointer !== event.pointerId) return
      window.clearTimeout(holdTimer)
      const stroke = live
      live = null
      if (event.type === 'pointercancel' && stroke.samples.length < 3) return schedule()
      if (!stroke.shaped) {
        const at = point(event)
        const last = stroke.samples[stroke.samples.length - 1]
        if (Math.hypot(at[0] - last[0], at[1] - last[1]) >= 1) stroke.samples.push([at[0], at[1], last[2]])
      }
      commit(stroke)
    }

    function commit(stroke: { samples: Sample[]; brush: Brush; ink: string; size: number }) {
      const zoom = map.getZoom()
      const line = stroke.samples.map(([x, y]) => {
        const lngLat = map.unproject([x, y])
        return [round7(lngLat.lng), round7(lngLat.lat)]
      })
      // A tap draws a dot: a line needs two points.
      if (line.length === 1) line.push([line[0][0] + 1e-7, line[0][1]])
      const pressures = stroke.samples.map((s) => s[2])
      if (pressures.length < line.length) pressures.push(pressures[0])
      const latitude = line[0][1]
      const widthM = Math.round((stroke.size / pixelsPerMeter(zoom, latitude)) * 1000) / 1000
      const ink: InkStroke = { b: stroke.brush, w: widthM, p: pressures.map((p) => Math.round(p * 100)) }
      const entry: Pending = { id: nextPending++, line, pressures, widthPx: stroke.size, brush: stroke.brush, ink: stroke.ink, zoom }
      pending.push(entry)
      schedule()
      void latest.current.onStroke(line, ink, stroke.ink).finally(() => {
        // The map draws it now: a frame later, so nothing blinks.
        window.setTimeout(() => {
          const index = pending.indexOf(entry)
          if (index >= 0) pending.splice(index, 1)
          schedule()
        }, 120)
      })
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const around = map.unproject(point(event))
      map.easeTo({ zoom: map.getZoom() - event.deltaY * (event.ctrlKey ? 0.01 : 0.002), around, duration: 0 })
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === ' ' && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
        space = event.type === 'keydown'
        element.style.cursor = space ? 'grab' : ''
        if (event.type === 'keydown') event.preventDefault()
      }
    }
    // iOS: no callout, no magnifier, no text selection under the pencil.
    const stop = (event: Event) => event.preventDefault()

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(map.getContainer())
    element.addEventListener('pointerdown', onDown)
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerup', onUp)
    element.addEventListener('pointercancel', onUp)
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('touchstart', stop, { passive: false })
    element.addEventListener('touchmove', stop, { passive: false })
    element.addEventListener('contextmenu', stop)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    map.on('move', schedule)
    return () => {
      observer.disconnect()
      window.clearTimeout(holdTimer)
      if (frame) cancelAnimationFrame(frame)
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerup', onUp)
      element.removeEventListener('pointercancel', onUp)
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('touchstart', stop)
      element.removeEventListener('touchmove', stop)
      element.removeEventListener('contextmenu', stop)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      map.off('move', schedule)
    }
  }, [map])

  return createPortal(
    <canvas
      ref={canvas}
      data-ink-canvas
      className="absolute inset-0 z-[1] h-full w-full touch-none select-none"
      style={{ cursor: settings.erasing ? 'cell' : 'crosshair', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as React.CSSProperties}
    />,
    map.getContainer(),
  )
}

const round7 = (value: number) => Math.round(value * 1e7) / 1e7
