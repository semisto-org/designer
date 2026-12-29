// Metres on the ground between two WGS84 positions a tape can join, as
// PostGIS measures them with ::geography: on the ellipsoid. Twin of
// app/services/field_day/geodesy.rb; both are tested on the same distances
// (test/fixtures/files/field_day_distances.json). No import.

export type LngLat = [number, number]

const A = 6_378_137
const E2 = 0.00669437999014
const RAD = Math.PI / 180

/** Metres per radian of latitude and of longitude at a latitude (degrees). */
function radii(lat: number): [number, number] {
  const sin = Math.sin(lat * RAD)
  const w = 1 - E2 * sin * sin
  return [(A * (1 - E2)) / (w * Math.sqrt(w)), (A / Math.sqrt(w)) * Math.cos(lat * RAD)]
}

/** [metres east, metres north] from a to b. */
export function offset(a: LngLat, b: LngLat): [number, number] {
  const [north, east] = radii((a[1] + b[1]) / 2)
  return [(b[0] - a[0]) * RAD * east, (b[1] - a[1]) * RAD * north]
}

export function distance(a: LngLat, b: LngLat): number {
  return Math.hypot(...offset(a, b))
}

/** The position reached from `from`, so many metres east and north. */
export function travel(from: LngLat, dx: number, dy: number): LngLat {
  const lat = from[1] + dy / radii(from[1])[0] / RAD
  // The radii hold at the middle of the way, not at its start.
  const [north, east] = radii((from[1] + lat) / 2)
  return [from[0] + dx / east / RAD, from[1] + dy / north / RAD]
}
