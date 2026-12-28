// A car now and then on the roads of the 3D view. Nothing here is measured:
// it is a simulation that gives the place its life and its scale. A journey
// goes from one edge of the terrain to another, through the streets, on the
// right-hand side, at the road's speed and slower in the bends. It is worked
// out whole when the car sets off, so two journeys that would meet in the
// same spot are never driven together. No import of three.js.

import { headings, lengths, pointAt, resample, smooth, type Road, type XY } from './roads.ts'

export type CarModel = 'hatch' | 'estate' | 'van'

export type Journey = {
  points: XY[]
  along: number[]
  /** Speed at each point (m/s) and the second it is reached. */
  speeds: number[]
  times: number[]
  duration: number
}

export type CarPose = XY & {
  /** Direction of travel (unit vector of the grid). */
  heading: XY
  /** Metres driven since the start (the wheels turn with it). */
  travelled: number
  speed: number
  braking: boolean
}

const STEP_M = 2
/** Comfortable sideways and lengthways accelerations (m/s²). */
const CORNERING = 2.2
const PULLING = 1.4
const BRAKING = 2
const MIN_SPEED = 3
/** Two cars never come closer than this, but for passing each other in their lanes. */
const APART_M = 9
/** Seconds between two cars, at random. */
export const PAUSE_S: [number, number] = [20, 75]
const FIRST_PAUSE_S: [number, number] = [2, 7]
export const MAX_CARS = 2

type Link = { road: Road; at: number }

/** The road kept to: on the right, unless it is too narrow for two or runs one way. */
export function laneOffset(half: number, oneway: boolean): number {
  if (oneway) return 0
  return Math.max(0, Math.min(half / 2, half - 1.15))
}

export class Traffic {
  private roads: Road[]
  private links = new Map<number, Link[]>()
  private entries: Array<{ road: Road; at: 'start' | 'end'; weight: number }> = []
  private random: () => number
  private nextAt: number
  cars: Array<{ id: number; journey: Journey; from: number; model: CarModel; color: number }> = []
  private count = 0

  constructor(roads: readonly Road[], { random = Math.random, now = 0 }: { random?: () => number; now?: number } = {}) {
    this.random = random
    this.roads = roads.filter((road) => road.spec.speed > 0 && road.surface !== 'ruts')
    for (const road of this.roads) {
      for (const { id, at } of road.nodes) this.links.set(id, [...(this.links.get(id) ?? []), { road, at }])
      const weight = road.spec.rank ** 2
      if (road.start === -1 && road.oneway >= 0) this.entries.push({ road, at: 'start', weight })
      if (road.end === -1 && road.oneway <= 0) this.entries.push({ road, at: 'end', weight })
    }
    this.nextAt = now + this.between(FIRST_PAUSE_S)
  }

  /** Whether any road crosses the terrain at all. */
  get possible(): boolean {
    return this.entries.length > 0 && this.roads.some((road) => road.start === -1 || road.end === -1)
  }

  /** Seconds until the next car sets off. */
  wait(now: number): number {
    return Math.max(0, this.nextAt - now)
  }

  /** The cars arrived leave, and one sets off when its time has come. */
  update(now: number) {
    this.cars = this.cars.filter((car) => now - car.from < car.journey.duration)
    if (now < this.nextAt) return
    this.nextAt = now + this.between(PAUSE_S)
    if (this.cars.length >= MAX_CARS) return
    const journey = this.journey()
    if (!journey || this.cars.some((car) => meets(journey, now, car.journey, car.from))) return
    const draw = this.random()
    this.cars.push({
      id: ++this.count, journey, from: now,
      model: draw < 0.55 ? 'hatch' : draw < 0.85 ? 'estate' : 'van',
      color: Math.floor(this.random() * 1000),
    })
  }

  /** A way across the terrain, or null when this draw led nowhere. */
  journey(): Journey | null {
    for (let attempt = 0; attempt < 12; attempt++) {
      const entry = this.pick(this.entries)
      const path = entry && this.wander(entry)
      if (path) return path
    }
    return null
  }

  private wander(entry: { road: Road; at: 'start' | 'end' }): Journey | null {
    const line: XY[] = []
    const limits: number[] = []
    const used = new Set<string>()
    let road = entry.road
    let at = entry.at === 'start' ? 0 : road.along[road.along.length - 1]
    let forward = entry.at === 'start'
    for (let hop = 0; hop < 60; hop++) {
      const length = road.along[road.along.length - 1]
      const ahead = road.nodes.filter((node) => (forward ? node.at > at + 0.5 : node.at < at - 0.5))
        .sort((a, b) => (forward ? a.at - b.at : b.at - a.at))
      const crossing = ahead.find((node) => (this.links.get(node.id)?.length ?? 0) > 1)
      const target = crossing ? crossing.at : forward ? length : 0
      this.drive(road, at, target, line, limits)
      if (!crossing) {
        const cut = (forward ? road.end : road.start) === -1
        // A dead end inside the terrain: this car would have to turn round.
        if (!cut || line.length <= 8) return null
        const journey = plan(line, limits)
        return drivable(journey) ? journey : null
      }
      const key = `${road.id}:${crossing.id}:${forward}`
      if (used.has(key)) return null
      used.add(key)
      const heading = this.headingAt(road, target, forward)
      const ways = (this.links.get(crossing.id) ?? []).flatMap((link) => [true, false].flatMap((onward) => {
        const end = link.road.along[link.road.along.length - 1]
        if (onward ? link.at > end - 1 : link.at < 1) return []
        if (link.road.oneway && (link.road.oneway > 0) !== onward) return []
        if (link.road === road && onward !== forward) return []
        const next = this.headingAt(link.road, link.at, onward)
        const straight = heading.x * next.x + heading.y * next.y
        // No hairpin into a side street.
        if (straight < -0.6) return []
        return [{ road: link.road, at: link.at, forward: onward, weight: link.road.spec.rank ** 2 * (straight + 1.1) ** 2 }]
      }))
      const next = this.pick(ways)
      if (!next) return null
      ;({ road, at, forward } = next)
    }
    return null
  }

  private headingAt(road: Road, at: number, forward: boolean): XY {
    const a = pointAt(road, at)
    const b = pointAt(road, at + (forward ? 6 : -6))
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
  }

  /** The points of a stretch of road, in the lane of the direction driven. */
  private drive(road: Road, from: number, to: number, line: XY[], limits: number[]) {
    const length = Math.abs(to - from)
    const steps = Math.max(1, Math.round(length / STEP_M))
    const direction = to > from ? 1 : -1
    const speed = (road.maxspeed ? Math.min(road.maxspeed, road.spec.speed * 1.3) : road.spec.speed) / 3.6
    const total = road.along[road.along.length - 1] || 1
    for (let i = 0; i <= steps; i++) {
      const at = from + ((to - from) * i) / steps
      const p = pointAt(road, at)
      const a = pointAt(road, at - 1)
      const b = pointAt(road, at + 1)
      const span = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const offset = direction * laneOffset(road.half[Math.round((at / total) * (road.half.length - 1))], road.oneway !== 0)
      // The right-hand side: x east, y south, so (−y, x) of the heading.
      line.push({ x: p.x - ((b.y - a.y) / span) * offset, y: p.y + ((b.x - a.x) / span) * offset })
      limits.push(speed)
    }
  }

  private pick<T extends { weight: number }>(list: T[]): T | null {
    let draw = this.random() * list.reduce((sum, item) => sum + item.weight, 0)
    for (const item of list) if ((draw -= item.weight) <= 0) return item
    return list[list.length - 1] ?? null
  }

  private between([low, high]: [number, number]): number {
    return low + (high - low) * this.random()
  }
}

/** A path turned into a journey: corners rounded, speeds held to the bends, pulling away and braking gently. */
export function plan(line: XY[], limits: number[]): Journey {
  const source = lengths(line)
  const points = smooth(resample(line, STEP_M), 6)
  const along = lengths(points)
  const total = source[source.length - 1]
  const directions = headings(points)
  let k = 0
  const speeds = points.map((_, i) => {
    const at = (total * i) / (points.length - 1)
    while (k < source.length - 1 && source[k] < at) k++
    const a = directions[Math.max(0, i - 1)]
    const b = directions[Math.min(points.length - 1, i + 1)]
    const turn = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y))
    const radius = turn > 1e-4 ? (2 * STEP_M) / turn : Infinity
    return Math.max(MIN_SPEED, Math.min(limits[k], Math.sqrt(CORNERING * radius)))
  })
  for (let i = 1; i < speeds.length; i++) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i - 1] ** 2 + 2 * PULLING * (along[i] - along[i - 1])))
  for (let i = speeds.length - 2; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * BRAKING * (along[i + 1] - along[i])))
  const times = [0]
  for (let i = 1; i < speeds.length; i++) times.push(times[i - 1] + (2 * (along[i] - along[i - 1])) / (speeds[i - 1] + speeds[i]))
  return { points, along, speeds, times, duration: times[times.length - 1] }
}

/** Whether a car can follow it: a road point missing its place (NaN) leaves a journey with no points at all. */
export function drivable(journey: Journey): boolean {
  return journey.points.length > 1 && Number.isFinite(journey.duration)
}

/** Where a car is, `seconds` after setting off. */
export function poseAt(journey: Journey, seconds: number): CarPose {
  const { points, times, along, speeds } = journey
  let low = 0
  let high = times.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (times[mid] <= seconds) low = mid
    else high = mid
  }
  const t = Math.min(1, Math.max(0, (seconds - times[low]) / (times[high] - times[low] || 1)))
  const travelled = along[low] + (along[high] - along[low]) * t
  // The nose and the tail follow the path: the car turns as it does.
  const nose = pointAt(journey, travelled + 1.3)
  const tail = pointAt(journey, travelled - 1.3)
  const length = Math.hypot(nose.x - tail.x, nose.y - tail.y) || 1
  return {
    x: points[low].x + (points[high].x - points[low].x) * t,
    y: points[low].y + (points[high].y - points[low].y) * t,
    heading: { x: (nose.x - tail.x) / length, y: (nose.y - tail.y) / length },
    travelled, speed: speeds[low] + (speeds[high] - speeds[low]) * t,
    braking: speeds[high] < speeds[low] - 0.05,
  }
}

/** Whether two journeys would bring their cars into the same spot (passing each other in their lanes is fine). */
export function meets(a: Journey, aFrom: number, b: Journey, bFrom: number): boolean {
  for (let now = Math.max(aFrom, bFrom); now < Math.min(aFrom + a.duration, bFrom + b.duration); now += 0.4) {
    const p = poseAt(a, now - aFrom)
    const q = poseAt(b, now - bFrom)
    if (Math.hypot(p.x - q.x, p.y - q.y) > APART_M) continue
    const facing = p.heading.x * q.heading.x + p.heading.y * q.heading.y
    const beside = Math.abs((q.x - p.x) * -p.heading.y + (q.y - p.y) * p.heading.x)
    if (facing > -0.8 || beside < 2) return true
  }
  return false
}
