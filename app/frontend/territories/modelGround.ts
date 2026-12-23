import * as maplibregl from 'maplibre-gl'
import type { MultiPolygon } from 'geojson'
import { drawPixels, fetchImage } from '@/territories/modelTiles'
import { raiseGround } from '@/territories/modelView'
import type { ModelTerrain } from '@/types/territories'

/**
 * The maquette's ground: the coarse relief, with the woods, hedges and rows
 * of trees of the commune standing on it at their measured height (canopy
 * height map, relayed by our server). MapLibre reads it as one relief, so
 * the photo drapes over the woods and the light catches their edges.
 *
 * The neighbours keep the bare relief: they are the paper map around the
 * model. Without the heights of the trees (none there, service down), the
 * commune keeps it too.
 */
const PROTOCOL = 'commune-ground'
const SIZE = 256

let ground: { terrain: ModelTerrain; limit: MultiPolygon } | null = null
let registered = false

export function groundTiles(terrain: ModelTerrain, limit: MultiPolygon): { tiles: string[]; maxzoom: number } {
  if (!terrain.canopy) return { tiles: [terrain.tiles], maxzoom: terrain.maxZoom }
  ground = { terrain, limit }
  if (!registered) {
    registered = true
    maplibregl.addProtocol(PROTOCOL, async ({ url }, abort) => {
      const [z, x, y] = url.slice(`${PROTOCOL}://`.length).split('/').map(Number)
      return { data: await groundTile(z, x, y, abort.signal) }
    })
  }
  return { tiles: [`${PROTOCOL}://{z}/{x}/{y}`], maxzoom: Math.max(terrain.maxZoom, terrain.canopy.maxZoom) }
}

const at = (url: string, z: number, x: number, y: number) => url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))

async function groundTile(z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap> {
  if (!ground) throw new Error('No ground')
  const { terrain, limit } = ground
  // Closer than the relief goes, a tile is a corner of its ancestor.
  const deeper = Math.max(0, z - terrain.maxZoom)
  const [bare, trees] = await Promise.all([
    fetchImage(at(terrain.tiles, z - deeper, x >> deeper, y >> deeper), signal),
    terrain.canopy && z >= terrain.canopy.minZoom && z <= terrain.canopy.maxZoom
      ? fetchImage(at(terrain.canopy.tiles, z, x, y), signal).catch((error: unknown) => {
        if (signal.aborted) throw error
        return null
      })
      : null,
  ])
  if (!bare) throw new Error('No relief')
  const relief = drawPixels(bare, SIZE)
  const canopy = trees ? drawPixels(trees, SIZE, { limit, z, x, y }) : null
  const parts = 2 ** deeper
  raiseGround(relief.data, SIZE, { parts, column: x % parts, row: y % parts }, canopy?.data ?? null)
  return createImageBitmap(relief, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}
