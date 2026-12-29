// The water that the rain simulation cannot see run on the relief: what the
// roofs, terraces and paths collect, the tanks and pits it fills, the
// overflow of a full tank or pond through its pipe (MapFeature::WaterLinks)
// to the next work, and the soakaways that hand it to the soil.
//
// The relief (relief/hydro.ts) carries the water on the ground; this network
// carries it through the links, and pours it back onto the relief where a
// link ends on a pond, a swale or bare ground, or where a full tank with no
// pipe spills over.
import type { Geometry, Position } from 'geojson'
import { SOAKAWAY_VOID } from '../map/water/capacity.ts'
import { collectors, downspoutZones, TANK_KINDS, tankCapacity, tankPosition, type Collector, type WaterFeature } from '../map/water/collection.ts'

type Id = number | string

export type NetworkLink = { id: Id; from: Id | null; to: Id | null; start: Position; end: Position }

export type NetworkStore = {
  id: Id
  kind: string
  /** m³ */
  capacity: number
  /** m³ held now. */
  volume: number
  position: Position
  /** Wetted area (m²) through which a soakaway hands water to the soil; 0 for a tank. */
  drainArea: number
}

/** What the network asks of the relief it runs beside. */
export type NetworkIO = {
  /** Pour `volume` m³ onto the relief at a point, or into the dug work `to` the link leads to. */
  inject(position: Position, volume: number, to?: Id | null): void
  /** A dug work's water (m³), its capacity, and a way to take water out of it; null when not dug. */
  dug(id: Id): { water: number; capacity: number; take(volume: number): void } | null
  /** How fast the soil drinks (m/s), for the soakaways. */
  infiltration: number
}

const MAX_HOPS = 24

const props = (feature: WaterFeature) => (feature.properties ?? {}) as Record<string, unknown>
const isActive = (feature: WaterFeature) => !props(feature).status || props(feature).status === 'active'

function positive(value: unknown, fallback: number): number {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : fallback
}

export class WaterNetwork {
  stores = new Map<Id, NetworkStore>()
  collectors: Map<Id, Collector>
  links: NetworkLink[] = []
  private outgoing = new Map<Id, NetworkLink[]>()
  private positions = new Map<Id, Position>()
  /** Where each collector's rain falls (its part of the roof, for a downspout). */
  private surfaces = new Map<Id, Geometry>()
  /** m³ of rain that went into the gutters. */
  collected = 0
  /** m³ that left the network into the soil (soakaways). */
  soaked = 0

  constructor(features: readonly WaterFeature[]) {
    for (const feature of features) {
      if (!isActive(feature)) continue
      const p = props(feature)
      const id = p.id as Id | undefined
      if (id == null) continue
      const kind = String(p.kind ?? '')
      const geometry = feature.geometry
      if (geometry?.type === 'Point') this.positions.set(id, geometry.coordinates)
      const tankAt = TANK_KINDS.has(kind) ? tankPosition(feature) : null
      if (tankAt) {
        this.positions.set(id, tankAt)
        this.stores.set(id, { id, kind, capacity: tankCapacity(feature), volume: 0, position: tankAt, drainArea: 0 })
      } else if (geometry?.type === 'Point' && kind === 'soakaway') {
        const diameter = positive(p.diameter_m, 1)
        const depth = positive(p.depth_m, 1.5)
        const bottom = Math.PI * (diameter / 2) ** 2
        this.stores.set(id, {
          id, kind, capacity: bottom * depth * SOAKAWAY_VOID, volume: 0, position: geometry.coordinates,
          drainArea: bottom + Math.PI * diameter * depth,
        })
      }
      if (geometry?.type === 'LineString' && geometry.coordinates.length >= 2 && (p.from_id != null || p.to_id != null)) {
        const link: NetworkLink = {
          id, from: (p.from_id as Id | undefined) ?? null, to: (p.to_id as Id | undefined) ?? null,
          start: geometry.coordinates[0], end: geometry.coordinates[geometry.coordinates.length - 1],
        }
        this.links.push(link)
        if (link.from != null) this.outgoing.set(link.from, [...(this.outgoing.get(link.from) ?? []), link])
      }
    }
    const zones = downspoutZones(features)
    this.collectors = collectors(features, zones)
    for (const feature of features) {
      const id = props(feature).id as Id | undefined
      if (id != null && feature.geometry && this.collectors.has(id)) this.surfaces.set(id, zones.get(id)?.zone ?? feature.geometry)
    }
  }

  /** True when the network has anything to carry. */
  get active(): boolean {
    return this.stores.size > 0 || this.collectors.size > 0 || this.links.length > 0
  }

  reset() {
    for (const store of this.stores.values()) store.volume = 0
    this.collected = 0
    this.soaked = 0
  }

  /** m³ the tanks, pits and soakaways hold. */
  get held(): number {
    let sum = 0
    for (const store of this.stores.values()) sum += store.volume
    return sum
  }

  /** True when a pipe leaves from this element. */
  drains(id: Id): boolean {
    return (this.outgoing.get(id)?.length ?? 0) > 0
  }

  /** True when what this collector gathers goes anywhere (a link, or the foot of a downspout). */
  private gathers(collector: Collector): boolean {
    return this.drains(collector.id) || collector.kind === 'downspout'
  }

  /**
   * The share of the rain that reaches the ground of each of the relief's
   * `n` cells: what a gutter takes never falls on the grid, or the same
   * rain would count twice. Null when nothing collects.
   */
  rainShares(n: number, cellArea: number, cellsOf: (surface: Geometry, id: Id) => readonly number[]): Float32Array | null {
    let shares: Float32Array | null = null
    for (const collector of this.collectors.values()) {
      const surface = this.surfaces.get(collector.id)
      const cells = surface && this.gathers(collector) ? cellsOf(surface, collector.id) : []
      if (!cells.length) continue
      shares ??= new Float32Array(n).fill(1)
      const taken = (collector.area * collector.share) / (cells.length * cellArea)
      for (const i of cells) shares[i] = Math.max(0, shares[i] - taken)
    }
    return shares
  }

  /** The surface (m²) of the collectors whose links end at this element. */
  feedingArea(id: Id): number {
    let area = 0
    for (const collector of this.collectors.values()) {
      if ((this.outgoing.get(collector.id) ?? []).some((link) => link.to === id)) area += collector.area
    }
    return area
  }

  /**
   * `rain` metres of rain fell during `dt` seconds: the collectors send
   * theirs through their links, full works pass their overflow on, the
   * soakaways drain.
   */
  step(rain: number, dt: number, io: NetworkIO) {
    if (rain > 0) {
      for (const collector of this.collectors.values()) {
        const volume = rain * collector.share * collector.area
        if (volume <= 0 || !this.gathers(collector)) continue
        this.collected += volume
        // A downspout with no pipe pours at its foot.
        if (!this.route(collector.id, volume, io, 0) && collector.kind === 'downspout') this.pourAt(collector.id, volume, io)
      }
    }
    // A full pond or swale with a pipe leaving it: what rises above its spillway goes down the pipe.
    for (const [id, links] of this.outgoing) {
      if (this.stores.has(id) || this.collectors.has(id) || !links.length) continue
      const work = io.dug(id)
      if (!work || work.capacity <= 0) continue
      const extra = work.water - work.capacity
      if (extra <= 1e-4) continue
      work.take(extra)
      this.route(id, extra, io, 0)
    }
    for (const store of this.stores.values()) {
      if (!store.drainArea || store.volume <= 0) continue
      const drained = Math.min(store.volume, io.infiltration * store.drainArea * dt)
      store.volume -= drained
      this.soaked += drained
    }
  }

  /** Sends `volume` down the links leaving `id`, shared equally; false when none leaves it. */
  private route(id: Id, volume: number, io: NetworkIO, hops: number): boolean {
    const links = this.outgoing.get(id)
    if (!links?.length) return false
    const share = volume / links.length
    for (const link of links) this.deliver(link, share, io, hops + 1)
    return true
  }

  private deliver(link: NetworkLink, volume: number, io: NetworkIO, hops: number) {
    const to = link.to
    if (to != null && hops < MAX_HOPS) {
      const store = this.stores.get(to)
      if (store) {
        store.volume += volume
        if (store.volume > store.capacity) {
          const extra = store.volume - store.capacity
          store.volume = store.capacity
          // Full: over the next pipe, or over the brim onto the ground.
          if (!this.route(to, extra, io, hops)) io.inject(store.position, extra)
        }
        return
      }
      // A gutter into a downspout, a downspout into a pipe: pass it on.
      if (this.collectors.has(to) && this.route(to, volume, io, hops)) return
    }
    // A pond, a swale, a bed or nothing: the water reaches the relief where the line ends.
    io.inject(link.end, volume, to)
  }

  private pourAt(id: Id, volume: number, io: NetworkIO) {
    const position = this.positions.get(id)
    if (position) io.inject(position, volume)
  }
}
