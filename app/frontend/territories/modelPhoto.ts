import * as maplibregl from 'maplibre-gl'
import type { Map as MapLibreMap, RasterSourceSpecification } from 'maplibre-gl'
import type { MultiPolygon } from 'geojson'
import { MODEL_BASE_LAYERS } from '@/territories/model'
import { gradePhoto, tilePixel } from '@/territories/modelView'
import type { BBox } from '@/types'

/**
 * The maquette's own copy of the aerial photo: one level finer than the flat
 * map's, cut along the commune's limit and lit like a summer afternoon.
 *
 * Finer, because on a dense screen the flat map's tiles are stretched to
 * twice their size and the relief stretches them again: hedges and houses
 * melt. Cut, so that the paper around can carry woods, roads and contour
 * lines that never run over the photo. Lit, because MapLibre's own raster
 * settings cannot lift the shadows without greying them.
 */
export const MODEL_PHOTO = 'model-photo'
const PROTOCOL = 'commune-photo'

let limit: MultiPolygon | null = null
let registered = false

function register() {
  if (registered) return
  registered = true
  maplibregl.addProtocol(PROTOCOL, async ({ url }, abort) => {
    const [, z, x, y, address] = url.match(/^commune-photo:\/\/(\d+)\/(\d+)\/(\d+)\/(.+)$/) ?? []
    const response = await fetch(address, { signal: abort.signal })
    if (!response.ok) throw new Error(`Photo tile ${response.status}`)
    const image = await createImageBitmap(await response.blob())
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context || !limit) return { data: image }
    context.beginPath()
    for (const ring of limit.coordinates.flat()) {
      ring.forEach((point, i) => {
        const [px, py] = tilePixel(point, Number(z), Number(x), Number(y), image.width)
        if (i === 0) context.moveTo(px, py)
        else context.lineTo(px, py)
      })
      context.closePath()
    }
    context.clip('evenodd')
    context.drawImage(image, 0, 0)
    image.close()
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    gradePhoto(pixels.data)
    context.putImageData(pixels, 0, 0)
    return { data: await createImageBitmap(canvas) }
  })
}

/** Lays the fine photo of the base layer `layerId` over the commune, under the shading. */
export function layModelPhoto(map: MapLibreMap, layerId: string, boundary: MultiPolygon, bbox: BBox) {
  liftModelPhoto(map)
  if (map.getLayer(layerId)?.type !== 'raster') return
  const photo = map.getSource(layerId)?.serialize() as RasterSourceSpecification | undefined
  if (!photo?.tiles) return
  register()
  limit = boundary
  map.addSource(MODEL_PHOTO, {
    ...photo, tiles: photo.tiles.map((url) => `${PROTOCOL}://{z}/{x}/{y}/${url}`), tileSize: (photo.tileSize ?? 512) / 2, bounds: bbox,
  })
  map.addLayer({ id: MODEL_PHOTO, type: 'raster', source: MODEL_PHOTO }, map.getLayer('model-shade') ? 'model-shade' : undefined)
  // The whole maquette sits right on the base photo: runoff, soils or any
  // other layer chosen in « Couches » stay readable above it.
  const mine = new Set<string>([...MODEL_BASE_LAYERS, MODEL_PHOTO])
  const order = map.getLayersOrder()
  const above = order.slice(order.indexOf(layerId) + 1).find((id) => !mine.has(id))
  for (const id of order.filter((id) => mine.has(id))) map.moveLayer(id, above)
}

export function liftModelPhoto(map: MapLibreMap) {
  if (map.getLayer(MODEL_PHOTO)) map.removeLayer(MODEL_PHOTO)
  if (map.getSource(MODEL_PHOTO)) map.removeSource(MODEL_PHOTO)
}
