import type { MultiPolygon } from 'geojson'
import { tilePixel } from '@/territories/modelView'

/** What the maquette's own tiles (photo, ground) share: fetching a picture and cutting it along the commune's limit. */

export async function fetchImage(url: string, signal: AbortSignal): Promise<ImageBitmap | null> {
  const response = await fetch(url, { signal })
  // The server has nothing there (no woods mapped): not an error.
  if (response.status === 204) return null
  if (!response.ok) throw new Error(`Maquette tile ${response.status}`)
  // The bytes are measures as much as colours: no colour profile, no alpha.
  return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

/** The pixels of a picture drawn at `size`, only inside `limit` when one is given. */
export function drawPixels(image: ImageBitmap, size: number, cut?: { limit: MultiPolygon; z: number; x: number; y: number }): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No 2D canvas')
  if (cut) {
    context.beginPath()
    for (const ring of cut.limit.coordinates.flat()) {
      ring.forEach((point, i) => {
        const [px, py] = tilePixel(point, cut.z, cut.x, cut.y, size)
        if (i === 0) context.moveTo(px, py)
        else context.lineTo(px, py)
      })
      context.closePath()
    }
    context.clip('evenodd')
  }
  context.drawImage(image, 0, 0, size, size)
  image.close()
  return context.getImageData(0, 0, size, size)
}
