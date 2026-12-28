import type { MultiPolygon } from 'geojson'
import type { SheetPlace } from '@/types/territories'

/**
 * What the works change to the highest water, read from the server's sheet
 * (native/flood/change.c), to answer « and here? »: under a click, and for all
 * that one sees.
 */
export type ChangeSheet = { place: SheetPlace; change: Uint8Array; before: Uint8Array; share: Uint8Array }
/** Metres of water without and with the works; the share of it that fell where they may go; whether it is let in on purpose. */
export type HereWater = { before: number; after: number; share: number; welcome: boolean }
/**
 * Hectares under water without the works; of them, those freed of it, those
 * where it stands lower (by `cm` on average); those where more is let in on
 * purpose, those where it stands higher without; and the share of the water
 * that fell where works may go.
 */
export type SeenWater = { wet: number; freed: number; lower: number; cm: number; welcome: number; higher: number; share: number }

/** Around the Earth at the equator (metres), the unit of a sheet's place. */
const AROUND = 40_075_016.686
/** Less water than this is no flood, a smaller change none (metres). */
const FLOODED = 0.1
const TOLD = 0.03
const WELCOME = 128

type Point = [lng: number, lat: number]
const mercator = ([lng, lat]: Point): Point => {
  const sin = Math.sin((lat * Math.PI) / 180)
  return [(lng + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)]
}

export function readChange(bytes: ArrayBuffer, place: SheetPlace): ChangeSheet {
  const size = place.cols * place.rows
  if (bytes.byteLength !== size * 3) throw new Error('Change sheet: not the size of its grid')
  const [change, before, share] = [0, 1, 2].map((plane) => new Uint8Array(bytes, plane * size, size))
  return { place, change, before, share }
}

function pixel({ change, before, share }: ChangeSheet, at: number): HereWater | null {
  if (!change[at]) return null
  const was = before[at] * 0.02
  return { before: was, after: Math.max(was + (change[at] - 128) / 100, 0), share: Math.min((share[at] % WELCOME) / 100, 1), welcome: share[at] >= WELCOME }
}

export function changeAt(sheet: ChangeSheet, at: Point): HereWater | null {
  const { x, y, width, height, cols, rows } = sheet.place
  const [u, v] = mercator(at)
  const [column, row] = [Math.floor(((u - x) / width) * cols), Math.floor(((v - y) / height) * rows)]
  return column >= 0 && row >= 0 && column < cols && row < rows ? pixel(sheet, row * cols + column) : null
}

/** Goes through the squares of a sheet inside some rings, a hole being a ring inside another: the row, the first column, the one after the last. */
function sweep({ x, y, width, height, cols, rows }: SheetPlace, rings: Point[][], run: (row: number, from: number, to: number) => void) {
  const crossings = Array.from({ length: rows }, (): number[] => [])
  for (const ring of rings) {
    const corners = ring.map(mercator).map(([u, v]): Point => [((u - x) / width) * cols, ((v - y) / height) * rows])
    corners.forEach(([u, v], k) => {
      const [s, t] = corners[(k + 1) % corners.length]
      for (let row = Math.max(Math.ceil(Math.min(v, t) - 0.5), 0); row < Math.min(Math.ceil(Math.max(v, t) - 0.5), rows); row++) crossings[row].push(u + ((row + 0.5 - v) / (t - v)) * (s - u))
    })
  }
  crossings.forEach((across, row) => {
    across.sort((a, b) => a - b)
    for (let k = 0; k + 1 < across.length; k += 2) run(row, Math.max(Math.ceil(across[k] - 0.5), 0), Math.min(Math.ceil(across[k + 1] - 0.5), cols))
  })
}

/** 1 in the squares of a sheet that lie in the commune. */
export function communeOf(place: SheetPlace, boundary: MultiPolygon): Uint8Array {
  const commune = new Uint8Array(place.cols * place.rows)
  sweep(place, boundary.coordinates.flat() as Point[][], (row, from, to) => commune.fill(1, row * place.cols + from, row * place.cols + to))
  return commune
}

/** The water inside an outline (what the map shows of the land), and in the commune if one is given. */
export function changeIn(sheet: ChangeSheet, outline: Point[], commune?: Uint8Array): SeenWater {
  const { y, width, height, cols, rows } = sheet.place
  const seen: SeenWater = { wet: 0, freed: 0, lower: 0, cm: 0, welcome: 0, higher: 0, share: 0 }
  const metres = (AROUND * width) / cols
  sweep(sheet.place, [outline], (row, from, to) => {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + ((row + 0.5) / rows) * height))))
    const hectare = (metres * Math.cos(lat)) ** 2 / 10_000
    for (let at = row * cols + from; at < row * cols + to; at++) {
      const here = commune && !commune[at] ? null : pixel(sheet, at)
      if (!here) continue
      const more = here.after - here.before
      if (here.before >= FLOODED) {
        seen.wet += hectare
        seen.share += here.share * hectare
        if (more <= -TOLD) {
          seen.cm -= more * 100 * hectare
          if (here.after < FLOODED) seen.freed += hectare
          else seen.lower += hectare
        }
      }
      if (more >= TOLD && here.after >= FLOODED) seen[here.welcome ? 'welcome' : 'higher'] += hectare
    }
  })
  if (seen.wet) seen.share /= seen.wet
  if (seen.freed + seen.lower) seen.cm /= seen.freed + seen.lower
  return seen
}

const read = new Map<string, Promise<ChangeSheet>>()

/** The sheet at an address, read once. */
export function fetchChange(address: string, place: SheetPlace): Promise<ChangeSheet> {
  const known = read.get(address)
  if (known) return known
  const asked = fetch(address).then(async (response) => {
    if (!response.ok || response.status === 204) throw new Error(`Change ${response.status}`)
    return readChange(await response.arrayBuffer(), place)
  })
  read.set(address, asked)
  asked.catch(() => read.delete(address))
  return asked
}
