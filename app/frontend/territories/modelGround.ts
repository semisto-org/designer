import * as maplibregl from 'maplibre-gl'
import type { MultiPolygon } from 'geojson'
import { drawPixels, fetchImage } from '@/territories/modelTiles'
import { layFineGround, raiseGround } from '@/territories/modelView'
import type { ModelTerrain } from '@/types/territories'

/**
 * The maquette's ground: the coarse relief, with the commune's own at 1 m
 * laid over it where its detailed model is built, and the woods, hedges and
 * rows of trees standing on it at their measured height (canopy height map,
 * relayed by our server). MapLibre reads it as one relief, so the photo
 * drapes over the woods and the light catches their edges.
 *
 * With the detailed model, trees stand one by one near the camera
 * (maquette/detailLayer.ts): the relief then only raises the far woods.
 *
 * The neighbours keep the bare coarse relief: they are the paper map around
 * the model. What cannot be read (none there, service down) is left out.
 */
const PROTOCOL = 'commune-ground'
const COARSE = 256
/** The last zoom at which the relief carries the woods when trees are drawn one by one. */
const FAR_WOODS = 13
const FINE_ZOOMS = [10, 15]

/** The commune's own relief tiles, from its detailed model, and its middle height. */
type Fine = { tiles: string; level: number }
type Ground = { terrain: ModelTerrain; fine: Fine | null; limit: MultiPolygon; size: number }
let ground: Ground | null = null
let registered = false

export function groundTiles(terrain: ModelTerrain, fine: Fine | null, limit: MultiPolygon): { tiles: string[]; maxzoom: number } {
  if (!terrain.canopy && !fine) return { tiles: [terrain.tiles], maxzoom: terrain.maxZoom }
  ground = { terrain, fine, limit, size: fine ? 512 : COARSE }
  if (!registered) {
    registered = true
    maplibregl.addProtocol(PROTOCOL, async ({ url }, abort) => {
      const [z, x, y] = url.slice(`${PROTOCOL}://`.length).split('?')[0].split('/').map(Number)
      return { data: await groundTile(z, x, y, abort.signal) }
    })
  }
  return { tiles: [`${PROTOCOL}://{z}/{x}/{y}${fine ? '?fine' : ''}`], maxzoom: Math.max(terrain.maxZoom, terrain.canopy?.maxZoom ?? 0, fine ? FINE_ZOOMS[1] : 0) }
}

const at = (url: string, z: number, x: number, y: number) => url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))

async function groundTile(z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap> {
  if (!ground) throw new Error('No ground')
  const { terrain, fine, limit, size } = ground
  // Closer than the relief goes, a tile is a corner of its ancestor.
  const deeper = Math.max(0, z - terrain.maxZoom)
  // Better the relief without its woods than a hole in the land.
  const maybe = (url: string) => fetchImage(url, signal).catch((error: unknown) => {
    if (signal.aborted) throw error
    return null
  })
  const { canopy } = terrain
  const [coarse, own, trees] = await Promise.all([
    fetchImage(at(terrain.tiles, z - deeper, x >> deeper, y >> deeper), signal),
    fine && z >= FINE_ZOOMS[0] && z <= FINE_ZOOMS[1] ? maybe(at(fine.tiles, z, x, y)) : null,
    canopy && z >= canopy.minZoom && z <= Math.min(canopy.maxZoom, fine ? FAR_WOODS : Infinity) ? maybe(at(canopy.tiles, z, x, y)) : null,
  ])
  if (!coarse) throw new Error('No relief')
  const woods = trees ? drawPixels(trees, size, { limit, z, x, y }).data : null
  const parts = 2 ** deeper
  const relief = raiseGround(drawPixels(coarse, COARSE).data, COARSE, size, { parts, column: x % parts, row: y % parts }, woods, fine?.level)
  if (own) layFineGround(relief, drawPixels(own, size).data, woods, fine?.level)
  return createImageBitmap(new ImageData(relief, size, size), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}
