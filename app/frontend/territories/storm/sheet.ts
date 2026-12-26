import type { Far } from '@/territories/change/far'
import type { SheetPlace } from '@/types/territories'

/**
 * One hour of a storm's water, as the server packs it
 * (native/flood/sheets.c): for each point of the grid the height of the
 * standing water's surface (16 bits, cm above the sea, 0 = none), then the
 * thin water that runs (8 bits, the square root of its depth). `far`: of the
 * sheet of what the works change only, to be seen from afar.
 */
export type Sheet = { surface: Uint16Array; film: Uint8Array; far?: Far }

/** Points a side of the squares `wetSquares` tells apart, about 100 m. */
export const SQUARE = 8

export function readSheet(bytes: ArrayBuffer, { cols, rows }: Pick<SheetPlace, 'cols' | 'rows'>): Sheet {
  const points = cols * rows
  if (bytes.byteLength !== points * 3) throw new Error(`Storm sheet of ${bytes.byteLength} bytes`)
  return { surface: new Uint16Array(bytes, 0, points), film: new Uint8Array(bytes, points * 2, points) }
}

/** Which squares of the grid hold any water, so that dry land costs nothing to draw. */
export function wetSquares({ surface, film }: Sheet, cols: number, rows: number, thin: number): Uint8Array {
  const across = Math.ceil(cols / SQUARE)
  const wet = new Uint8Array(across * Math.ceil(rows / SQUARE))
  for (let y = 0, i = 0; y < rows; y++) {
    const row = (y >> 3) * across
    for (let x = 0; x < cols; x++, i++) if (surface[i] || film[i] > thin) wet[row + (x >> 3)] = 1
  }
  return wet
}

/** Whether a box of the grid (in points) holds any wet square. */
export function holdsWater(wet: Uint8Array, cols: number, rows: number, [x0, y0, x1, y1]: number[]): boolean {
  const across = Math.ceil(cols / SQUARE)
  const down = Math.ceil(rows / SQUARE)
  for (let y = Math.max(0, Math.floor(y0 / SQUARE)); y <= Math.min(down - 1, Math.floor(y1 / SQUARE)); y++) {
    for (let x = Math.max(0, Math.floor(x0 / SQUARE)); x <= Math.min(across - 1, Math.floor(x1 / SQUARE)); x++) if (wet[y * across + x]) return true
  }
  return false
}

/** The two hours a moment lies between, and how far it is from one to the other. */
export function between(moment: number, hours: number): [number, number, number] {
  const at = Math.min(Math.max(moment, 0), hours - 1)
  const from = Math.min(Math.floor(at), Math.max(hours - 2, 0))
  return [from, Math.min(from + 1, hours - 1), at - from]
}
