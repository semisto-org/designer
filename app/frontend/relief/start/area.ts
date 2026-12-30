// The surface of an outline while it is being drawn, to the square metre the
// map will write down (PostGIS measures it on the WGS84 ellipsoid, and so do
// we): the corners are laid on the plane that touches the globe there, where
// a side between two corners of a land is straight to a millionth.
// Pure, tested in test/frontend/relief against PostGIS.

import type { Geometry, Position } from 'geojson'

const A = 6_378_137
const F = 1 / 298.257223563
const E2 = F * (2 - F)
const RAD = Math.PI / 180

/** Earth-centred metres of a point of the ellipsoid. */
function centred(lng: number, lat: number): [number, number, number] {
  const [sinLat, cosLat] = [Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const n = A / Math.sqrt(1 - E2 * sinLat * sinLat)
  return [n * cosLat * Math.cos(lng * RAD), n * cosLat * Math.sin(lng * RAD), n * (1 - E2) * sinLat]
}

/** Metres east and north of a point, on the plane that touches the globe there. */
export function planeAt([lng0, lat0]: Position): (p: Position) => [east: number, north: number] {
  const [x0, y0, z0] = centred(lng0, lat0)
  const [sinLng, cosLng, sinLat, cosLat] = [Math.sin(lng0 * RAD), Math.cos(lng0 * RAD), Math.sin(lat0 * RAD), Math.cos(lat0 * RAD)]
  return ([lng, lat]) => {
    const [x, y, z] = centred(lng, lat)
    const [dx, dy, dz] = [x - x0, y - y0, z - z0]
    return [-sinLng * dx + cosLng * dy, -sinLat * cosLng * dx - sinLat * sinLng * dy + cosLat * dz]
  }
}

function ringArea(ring: readonly Position[]): number {
  if (ring.length < 3) return 0
  const plane = planeAt(ring[0])
  const flat = ring.map(plane)
  let twice = 0
  for (let i = 0, j = flat.length - 1; i < flat.length; j = i++) twice += flat[j][0] * flat[i][1] - flat[i][0] * flat[j][1]
  return Math.abs(twice) / 2
}

/** Square metres of a (multi)polygon in longitudes and latitudes, its holes taken off. */
export function areaOnGlobe(geometry: Geometry | null | undefined): number {
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
  return polygons.reduce((sum, [outer, ...holes]) => sum + ringArea(outer ?? []) - holes.reduce((gone, hole) => gone + ringArea(hole), 0), 0)
}
