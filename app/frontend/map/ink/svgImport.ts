import type { Position } from 'geojson'
import { BRUSHES, localFrame, simplify, type InkStroke } from './stroke.ts'

/**
 * A drawing exported from Concepts (or any vector app) as SVG, read into
 * strokes. Concepts exports « a single line weight per stroke »: a path
 * with a stroke width becomes a stroke along its centre line; a filled
 * shape (another app's variable-width ink) becomes an outline painted
 * filled. Nothing of the file is shown or run: the browser only measures
 * its geometry, in a detached, hidden copy.
 */
export type ImportedStroke = {
  /** Points in the drawing's own units, y down (as in the file). */
  points: [number, number][]
  /** Line weight in the same units (centre line strokes). */
  width: number
  outline: boolean
  color: string
}

export type ImportedDrawing = { strokes: ImportedStroke[]; total: number; bbox: [number, number, number, number] }

export const MAX_STROKES = 2000
const SHAPES = 'path, line, polyline, polygon, rect, circle, ellipse'

/** Parses and measures the SVG text; null when it is not an SVG. */
export function readSvg(text: string): ImportedDrawing | null {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = parsed.documentElement
  if (!root || root.nodeName.toLowerCase() !== 'svg' || parsed.querySelector('parsererror')) return null
  // Geometry only: no script, no external content, no styles that fetch.
  parsed.querySelectorAll('script, foreignObject, image, use, style, a').forEach((node) => node.remove())
  parsed.querySelectorAll('*').forEach((node) => {
    for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name) || /href$/i.test(attribute.name)) node.removeAttribute(attribute.name)
  })
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;pointer-events:none'
  const svg = document.importNode(root, true) as unknown as SVGSVGElement
  host.appendChild(svg)
  document.body.appendChild(host)
  try {
    const elements = [...svg.querySelectorAll<SVGGeometryElement>(SHAPES)].flatMap(splitSubpaths)
    const total = elements.length
    const strokes: ImportedStroke[] = []
    const rootMatrix = svg.getScreenCTM()?.inverse()
    for (const element of elements) {
      if (strokes.length >= MAX_STROKES) break
      const stroke = measure(element, rootMatrix ?? null)
      if (stroke) strokes.push(stroke)
    }
    if (strokes.length === 0) return { strokes, total, bbox: [0, 0, 0, 0] }
    const xs = strokes.flatMap((s) => s.points.map((p) => p[0]))
    const ys = strokes.flatMap((s) => s.points.map((p) => p[1]))
    return { strokes, total, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  } finally {
    host.remove()
  }
}

/** A filled path made of several closed pieces (letters, rings): one outline each. */
function splitSubpaths(element: SVGGeometryElement): SVGGeometryElement[] {
  if (element.tagName.toLowerCase() !== 'path') return [element]
  const d = element.getAttribute('d') ?? ''
  // Only absolute moves can start a piece on its own.
  if (/m/.test(d.slice(1)) || (d.match(/M/g)?.length ?? 0) < 2) return [element]
  return d.split(/(?=M)/).filter((piece) => piece.trim()).map((piece) => {
    const copy = element.cloneNode() as SVGPathElement
    copy.setAttribute('d', piece)
    element.parentNode?.insertBefore(copy, element)
    return copy
  }).concat(remove(element))
}

const remove = (element: Element): SVGGeometryElement[] => {
  element.remove()
  return []
}

function measure(element: SVGGeometryElement, rootMatrix: DOMMatrix | null): ImportedStroke | null {
  const style = getComputedStyle(element)
  const strokeColor = toHex(style.stroke)
  const fillColor = toHex(style.fill)
  const strokeWidth = parseFloat(style.strokeWidth) || 0
  const outline = !strokeColor || strokeWidth === 0
  if (outline && !fillColor) return null
  let length = 0
  try {
    length = element.getTotalLength()
  } catch {
    return null
  }
  if (!(length > 0)) return null
  // From the element's own units to the drawing's: its transforms and its groups'.
  const ctm = element.getScreenCTM()
  const matrix = ctm && rootMatrix ? rootMatrix.multiply(ctm) : new DOMMatrix()
  const steps = Math.min(1500, Math.max(8, Math.ceil(length / Math.max(strokeWidth * 0.5, length / 600))))
  const raw: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const p = element.getPointAtLength((length * i) / steps)
    const q = new DOMPoint(p.x, p.y).matrixTransform(matrix)
    raw.push([q.x, q.y])
  }
  const scale = Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) || 1
  const points = simplify(raw, Math.max(length / 2000, strokeWidth * scale * 0.05, 1e-6))
  if (points.length < 2) return null
  return { points, width: strokeWidth * scale, outline, color: (outline ? fillColor : strokeColor) as string }
}

/** #rrggbb of a computed colour, null for none or transparent. */
export function toHex(value: string | null | undefined): string | null {
  if (!value || value === 'none') return null
  const rgb = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?/)
  if (rgb) {
    const alpha = rgb[4] == null ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4])
    if (alpha === 0) return null
    return `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`
  }
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!hex) return null
  const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1]
  return `#${h.toLowerCase()}`
}

// --- Placing the drawing on the map.

/**
 * The similarity (scale, turn, shift) that lays two points of the drawing
 * on two places of the map. The drawing's y goes down, the map's north up.
 * Returns how to place any point, and the meters one drawing unit makes.
 */
export function landmarkTransform(drawing: [[number, number], [number, number]], places: [Position, Position]) {
  const frame = localFrame(places[0])
  const target = places.map((p) => frame.toM(p))
  // Drawing points as complex numbers, north up.
  const s = drawing.map(([x, y]) => [x, -y])
  const ds = [s[1][0] - s[0][0], s[1][1] - s[0][1]]
  const dt = [target[1][0] - target[0][0], target[1][1] - target[0][1]]
  const denominator = ds[0] * ds[0] + ds[1] * ds[1]
  if (denominator === 0) return null
  // a = dt / ds
  const a = [(dt[0] * ds[0] + dt[1] * ds[1]) / denominator, (dt[1] * ds[0] - dt[0] * ds[1]) / denominator]
  const metresPerUnit = Math.hypot(a[0], a[1])
  if (!(metresPerUnit > 0)) return null
  const place = ([x, y]: [number, number]): Position => {
    const zx = x - s[0][0]
    const zy = -y - s[0][1]
    return frame.toLngLat([target[0][0] + a[0] * zx - a[1] * zy, target[0][1] + a[1] * zx + a[0] * zy])
  }
  return { place, metresPerUnit }
}

/** The drawing's strokes as sketch strokes on the map, grouped by colour (one sketch per ink). */
export function placeStrokes(drawing: ImportedDrawing, transform: NonNullable<ReturnType<typeof landmarkTransform>>) {
  const byColor = new Map<string, { lines: Position[][]; strokes: InkStroke[] }>()
  for (const stroke of drawing.strokes) {
    const group = byColor.get(stroke.color) ?? { lines: [], strokes: [] }
    byColor.set(stroke.color, group)
    group.lines.push(stroke.points.map(transform.place))
    group.strokes.push(stroke.outline
      ? { b: 'marker', w: 0.01, o: true }
      // The marker paints `scale` times its width: the file's line weight is kept as is.
      : { b: 'marker', w: Math.max(0.005, Math.round((stroke.width * transform.metresPerUnit * 1000) / BRUSHES.marker.scale) / 1000) })
  }
  return [...byColor.entries()].map(([color, group]) => ({ color, ...group }))
}
