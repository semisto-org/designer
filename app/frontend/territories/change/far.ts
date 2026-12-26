import type { SheetPlace } from '@/types/territories'

/**
 * What the works change, seen from afar: a valley is then two points wide on
 * the screen, and its colour lost in the photograph. The sheet of
 * native/flood/change.c is gathered in squares of about 50 m, and the shader
 * (storm/waterShaders.ts) draws them as ribbons wide enough to be seen.
 */
export type Far = { cols: number; rows: number; squares: Uint8Array }
/** Points a side of a square. */
export const GATHERED = 4
/** Less water than this is no flood (metres), a smaller change none (cm): the same as in the figures. */
const FLOODED = 0.1
const TOLD = 3
const WELCOME = 128

/**
 * Two planes, one after the other, of four numbers a square: how much of it
 * is freed of water, has it lower, lets it in on purpose, has it higher;
 * then has it as before, was under water, the part of that water that fell
 * where the works may go, and is under water with them.
 */
export function gather(bytes: ArrayBuffer, { cols, rows }: Pick<SheetPlace, 'cols' | 'rows'>): Far {
  const points = cols * rows
  const [change, before, share] = [0, 1, 2].map((plane) => new Uint8Array(bytes, plane * points, points))
  const [wide, high] = [Math.ceil(cols / GATHERED), Math.ceil(rows / GATHERED)]
  const sums = new Float32Array(wide * high * 8)
  const second = wide * high * 4
  for (let y = 0, i = 0; y < rows; y++) {
    const row = Math.floor(y / GATHERED) * wide
    for (let x = 0; x < cols; x++, i++) {
      if (!change[i]) continue
      const was = before[i] * 0.02
      const cm = change[i] - 128
      const is = was + cm / 100
      if (Math.max(was, is) < FLOODED) continue
      const at = (row + Math.floor(x / GATHERED)) * 4
      const plane = cm <= -TOLD ? (is < FLOODED ? 0 : 1) : cm >= TOLD ? (share[i] >= WELCOME ? 2 : 3) : 4
      sums[plane < 4 ? at + plane : second + at] += 1
      if (is >= FLOODED) sums[second + at + 3] += 1
      if (was < FLOODED) continue
      sums[second + at + 1] += 1
      sums[second + at + 2] += Math.min((share[i] % WELCOME) / 100, 1)
    }
  }
  const whole = GATHERED * GATHERED
  return { cols: wide, rows: high, squares: Uint8Array.from(sums, (sum) => Math.round((sum / whole) * 255)) }
}
