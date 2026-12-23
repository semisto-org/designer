import type { MultiPolygon, Polygon } from 'geojson'
import type { BBox, RegionLayerData } from '@/types'

/** How much the maquette's relief is stretched, so a Belgian valley can be read at all. */
export const MODEL_EXAGGERATION = 2.5

/**
 * How much its woods, hedges and houses are: less than the relief, which
 * would turn an oak into a tower.
 */
export const VOLUME_EXAGGERATION = 1.6

/** How far around the commune places are named, in shares of its width and height. */
const NEIGHBOURHOOD = 0.22

/** The commune's box and a margin around it: only true neighbours are named on the maquette. */
export function neighbourhood([w, s, e, n]: BBox): Polygon {
  const x = (e - w) * NEIGHBOURHOOD
  const y = (n - s) * NEIGHBOURHOOD
  return { type: 'Polygon', coordinates: [[[w - x, s - y], [e + x, s - y], [e + x, n + y], [w - x, n + y], [w - x, s - y]]] }
}

/**
 * The photo the maquette opens on: the latest one taken in summer that
 * covers the whole region, woods and hedges in leaf. Null when the region
 * has none: the map's usual photo stays.
 */
export function summerPhoto(layers: Pick<RegionLayerData, 'key' | 'options'>[]): string | null {
  const summers = layers.filter(({ options }) => options.season === 'summer' && options.partial !== true && !options.infrared_of)
  summers.sort((a, b) => Number(b.options.year ?? 0) - Number(a.options.year ?? 0))
  return summers[0]?.key ?? null
}

/** Where a place falls in a map tile, in pixels from its top left corner. */
export function tilePixel([lng, lat]: number[], z: number, x: number, y: number, size: number): [number, number] {
  const world = 2 ** z
  const sin = Math.sin((lat * Math.PI) / 180)
  return [((lng + 180) / 360 * world - x) * size, ((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world - y) * size]
}

/**
 * Lights the photo in place (RGBA bytes): the shadows open, and the bluish
 * greens and pink soils of a high flight turn to the colours one sees on the ground. Only
 * the tones change, never what is in the picture; the flat map keeps the
 * photo as it was taken.
 */
export function gradePhoto(data: Uint8ClampedArray) {
  const lift = Uint8ClampedArray.from({ length: 256 }, (_, v) => 255 * (v / 255) ** 0.68)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue
    const [r, g, b] = [lift[data[i]], lift[data[i + 1]], lift[data[i + 2]]]
    // How green this pixel is, from 0 (soil, roofs) to 1 (meadow, wood).
    const green = Math.min(1, Math.max(0, (g - r) / 22))
    const grey = 0.3 * r + 0.59 * g + 0.11 * b
    const vivid = 1.12 + 0.13 * green
    data[i] = grey + (r - grey) * vivid + green * 0.13 * g
    data[i + 1] = grey + (g - grey) * vivid + green * 0.03 * g
    data[i + 2] = grey + (b - grey) * vivid - (0.09 + 0.17 * green) * b
  }
}

/**
 * Rewrites a relief tile in place (terrarium colours, `size` pixels a side):
 * takes the asked corner of it, smoothly enlarged, and stands the trees on
 * it. `canopy` is a picture of the same size with one grey level per metre;
 * MapLibre stretches the whole by MODEL_EXAGGERATION afterwards.
 */
export function raiseGround(relief: Uint8ClampedArray, size: number, corner: { parts: number; column: number; row: number }, canopy: Uint8ClampedArray | null) {
  const bare = new Float32Array(size * size)
  for (let i = 0; i < bare.length; i++) bare[i] = relief[i * 4] * 256 + relief[i * 4 + 1] + relief[i * 4 + 2] / 256
  const last = size - 1
  const place = (pixel: number, part: number) => Math.min(last, Math.max(0, (part * size + pixel + 0.5) / corner.parts - 0.5))
  for (let row = 0; row < size; row++) {
    const fy = place(row, corner.row)
    const y0 = Math.floor(fy)
    const y1 = Math.min(last, y0 + 1)
    for (let column = 0; column < size; column++) {
      const fx = place(column, corner.column)
      const x0 = Math.floor(fx)
      const x1 = Math.min(last, x0 + 1)
      const north = bare[y0 * size + x0] + (bare[y0 * size + x1] - bare[y0 * size + x0]) * (fx - x0)
      const south = bare[y1 * size + x0] + (bare[y1 * size + x1] - bare[y1 * size + x0]) * (fx - x0)
      const i = (row * size + column) * 4
      const height = north + (south - north) * (fy - y0) + ((canopy?.[i] ?? 0) * VOLUME_EXAGGERATION) / MODEL_EXAGGERATION
      relief[i] = Math.floor(height / 256)
      relief[i + 1] = Math.floor(height) % 256
      relief[i + 2] = Math.floor((height % 1) * 256)
      relief[i + 3] = 255
    }
  }
}

const EARTH_CIRCUMFERENCE = 40_075_017
const RAD = Math.PI / 180

export type ModelFrame = { width: number; height: number; top: number; bottom: number; left: number; right: number }

/**
 * The camera that fills the frame with the tilted commune. MapLibre's own
 * cameraForBounds frames the flat box, which leaves a third of a tilted view
 * empty; here the limit itself is projected (a pinhole camera over flat
 * ground) and the zoom and the centre are adjusted until it fits.
 */
export function modelCamera(boundary: MultiPolygon, frame: ModelFrame, pitch: number, bearing: number, fov: number): { center: [number, number]; zoom: number } {
  const points = boundary.coordinates.flatMap((polygon) => polygon[0])
  const lngs = points.map(([lng]) => lng)
  const lats = points.map(([, lat]) => lat)
  const lng0 = (Math.min(...lngs) + Math.max(...lngs)) / 2
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2
  const metresPerLat = EARTH_CIRCUMFERENCE / 360
  const metresPerLng = metresPerLat * Math.cos(lat0 * RAD)
  const [sin, cos] = [Math.sin(bearing * RAD), Math.cos(bearing * RAD)]
  // Ground metres, turned so that y points up the screen.
  const ground = points.map(([lng, lat]) => {
    const [x, y] = [(lng - lng0) * metresPerLng, (lat - lat0) * metresPerLat]
    return [x * cos - y * sin, x * sin + y * cos]
  })
  const distance = frame.height / 2 / Math.tan((fov * RAD) / 2)
  const [tilt, lean] = [Math.cos(pitch * RAD), Math.sin(pitch * RAD)]
  const room = { x: frame.width - frame.left - frame.right, y: frame.height - frame.top - frame.bottom }
  const target = { x: (frame.left - frame.right) / 2, y: (frame.bottom - frame.top) / 2 }
  const span = Math.max(...ground.map(([x]) => x)) - Math.min(...ground.map(([x]) => x))
  let scale = room.x / span // pixels per metre at the centre of the view
  let [cx, cy] = [0, 0]
  for (let i = 0; i < 40; i++) {
    const seen = ground.map(([gx, gy]) => {
      const [x, y] = [(gx - cx) * scale, (gy - cy) * scale]
      // Never behind the camera, even on a poor first guess.
      const depth = Math.max(distance + y * lean, distance * 0.2)
      return [(x * distance) / depth, (y * tilt * distance) / depth]
    })
    const [left, right] = [Math.min(...seen.map(([x]) => x)), Math.max(...seen.map(([x]) => x))]
    const [low, high] = [Math.min(...seen.map(([, y]) => y)), Math.max(...seen.map(([, y]) => y))]
    cx += (((left + right) / 2 - target.x) / scale) * 0.8
    cy += (((low + high) / 2 - target.y) / (scale * tilt)) * 0.8
    scale *= Math.min(room.x / (right - left), room.y / (high - low)) ** 0.7
  }
  const [east, north] = [cx * cos + cy * sin, cy * cos - cx * sin]
  const center: [number, number] = [lng0 + east / metresPerLng, lat0 + north / metresPerLat]
  return { center, zoom: Math.log2((scale * EARTH_CIRCUMFERENCE * Math.cos(center[1] * RAD)) / 512) }
}
