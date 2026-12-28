import { PMTiles } from 'pmtiles'
import { toMercator } from '../relief/grid.ts'
import type { AerialView } from '../types/drone.ts'
import type { Area } from './patch.ts'

// The tiles of a drone view as pictures, for what is not a MapLibre map (the
// 3D relief). Same addresses and rights as the plan's: an imported view's
// archive is read by byte ranges, a view set up by its address tile by tile.

export type TileReader = {
  minZoom: number
  maxZoom: number
  /** What the view covers, when it says so (Web Mercator metres). */
  bounds: Area | null
  /** A tile, or null where the view has none; rejects when it cannot be read. */
  tile: (z: number, x: number, y: number) => Promise<ImageBitmap | null>
}

/** Finest zoom asked of a view that does not say its own (about 7 cm a pixel here). */
const UNKNOWN_MAX_ZOOM = 20
/** Pictures kept: some 60 MB, enough to turn around a spot without reading it again. */
const KEPT = 240

export async function openTiles(view: AerialView): Promise<TileReader> {
  const read = view.kind === 'pmtiles' ? await archive(view) : template(view)
  const kept = new Map<string, Promise<ImageBitmap | null>>()
  return {
    ...read,
    tile(z, x, y) {
      const key = `${z}/${x}/${y}`
      let found = kept.get(key)
      if (!found) {
        found = read.tile(z, x, y)
        kept.set(key, found)
        // A failed read is tried again next time.
        found.catch(() => kept.delete(key))
        if (kept.size > KEPT) kept.delete(kept.keys().next().value as string)
      }
      return found
    },
  }
}

async function archive(view: AerialView): Promise<TileReader> {
  const file = new PMTiles(new URL(view.url, window.location.href).href)
  const header = await file.getHeader()
  const [west, south] = toMercator(header.minLon, header.minLat)
  const [east, north] = toMercator(header.maxLon, header.maxLat)
  return {
    minZoom: view.minZoom ?? header.minZoom,
    maxZoom: view.maxZoom ?? header.maxZoom,
    bounds: east > west && north > south ? { west, south, east, north } : null,
    tile: async (z, x, y) => {
      const tile = await file.getZxy(z, x, y)
      return tile?.data ? createImageBitmap(new Blob([tile.data])) : null
    },
  }
}

function template(view: AerialView): TileReader {
  return {
    minZoom: view.minZoom ?? 0,
    maxZoom: view.maxZoom ?? UNKNOWN_MAX_ZOOM,
    bounds: null,
    tile: async (z, x, y) => {
      const response = await fetch(view.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)))
      // Beside the flight, a host answers « nothing here » in its own way.
      if (response.status === 404 || response.status === 403 || response.status === 204) return null
      if (!response.ok) throw new Error(`tile ${response.status}`)
      return createImageBitmap(await response.blob())
    },
  }
}
