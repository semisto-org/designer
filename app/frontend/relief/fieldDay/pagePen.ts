// Draws the notebook page (page.ts) on a canvas: the same picture on the
// screen, on the printer and in the PDF. The fonts are the page's own.

import type { Font, Ink, Measure, Op } from './page.ts'
import { SHEET } from './page.ts'
import { EARTH, LEAF, PAPER, PENCIL, SHADE, WATER } from '../stroke/colours.ts'

const FAMILY: Record<Font, string> = {
  serif: '"EB Garamond Variable", Garamond, Georgia, serif', hand: '"Caveat Variable", "Bradley Hand", cursive', sans: '"Inter Variable", system-ui, sans-serif',
}
const INKS: Record<Ink, string> = {
  ink: '#1a1a1a', soft: '#57534e', faint: '#8a837a', rule: '#cfc7ba', ground: EARTH, water: WATER, leaf: LEAF, roof: SHADE, path: '#8b5e3c',
  stake: '#b93a0a', a: PENCIL, b: '#8a5a00', paper: '#ffffff', wash: PAPER,
}
/** 220 dots per inch: small figures stay sharp on paper, the file stays light. */
const DOTS_PER_MM = 220 / 25.4

const face = (font: Font, size: number, bold: boolean) => `${bold ? 650 : 450} ${size}px ${FAMILY[font]}`

/** The notebook's three hands, fetched before the first word. One that cannot come (no connection) leaves its place to the tablet's own. */
export async function readyFonts(): Promise<void> {
  await Promise.allSettled((Object.keys(FAMILY) as Font[]).flatMap((font) => [true, false].map((bold) => document.fonts.load(face(font, 20, bold), 'Aé1'))))
}

let ruler: CanvasRenderingContext2D | null = null
/** How wide words are, in millimetres when their size is. */
export const measureText: Measure = (text, font, size, bold) => {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = face(font, 100, bold)
  return (ruler.measureText(text).width * size) / 100
}

export function drawPage(ops: readonly Op[], dots = DOTS_PER_MM): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(SHEET.width * dots)
  canvas.height = Math.round(SHEET.height * dots)
  const g = canvas.getContext('2d')!
  g.fillStyle = INKS.paper
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.scale(dots, dots)
  g.lineCap = g.lineJoin = 'round'
  for (const op of ops) {
    g.save()
    if (op.op === 'text') {
      g.font = face(op.font, op.size, !!op.bold)
      g.textAlign = op.align ?? 'left'
      g.translate(op.x, op.y)
      if (op.turn) g.rotate(op.turn)
      if (op.halo) {
        g.strokeStyle = INKS.paper
        g.lineWidth = op.size * 0.24
        g.strokeText(op.text, 0, 0)
      }
      g.fillStyle = INKS[op.ink]
      g.fillText(op.text, 0, 0)
    } else {
      g.beginPath()
      if (op.op === 'disc') g.arc(op.x, op.y, op.r, 0, 2 * Math.PI)
      else trace(g, op.points, !!op.soft, !!op.closed)
      if (op.fill) {
        g.globalAlpha = op.alpha ?? 1
        g.fillStyle = INKS[op.fill]
        g.fill()
      }
      if (op.width && op.ink) {
        g.globalAlpha = op.fill ? 1 : op.op === 'line' ? op.alpha ?? 1 : 1
        g.strokeStyle = INKS[op.ink]
        g.lineWidth = op.width
        if (op.op === 'line' && op.dash) g.setLineDash(op.dash)
        g.stroke()
      }
    }
    g.restore()
  }
  return canvas
}

function trace(g: CanvasRenderingContext2D, points: ReadonlyArray<[number, number]>, soft: boolean, closed: boolean) {
  points.forEach(([x, y], i) => {
    if (!i) return g.moveTo(x, y)
    const next = points[i + 1]
    if (soft && next) g.quadraticCurveTo(x, y, (x + next[0]) / 2, (y + next[1]) / 2)
    else g.lineTo(x, y)
  })
  if (closed) g.closePath()
}
