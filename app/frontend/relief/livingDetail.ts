// Which plants of the 3D view are drawn branch by branch, and as what: the
// model a plant asks for (livingModels.ts), the level of detail its size on
// the screen deserves, within what this machine can draw. Pure functions, no
// three.js: tested in test/frontend/relief.

import { foliageOf, graftTrunk, plantShape, trunkRadius, type ScenePlant } from './growth.ts'
import { flowerKindOf, fruitKindOf, leafKindOf } from './leafKinds.ts'
import type { Builder, ModelSpec } from './livingModels.ts'

/**
 * Levels of detail, nearest first: from how many pixels across a plant takes
 * it (CSS pixels), the share of its sprays drawn, and a usual count of
 * triangles, read before its model exists. Under the last one, the plant
 * keeps its simple shape.
 */
export const LEVELS = [
  { pixels: 230, detail: 1, triangles: 4000 },
  { pixels: 90, detail: 0.4, triangles: 900 },
  { pixels: 26, detail: 0.15, triangles: 400 },
] as const
export type Level = 0 | 1 | 2

/** The model a plant asks for: those of the same `family` can stand in for one another, stretched. */
export type ModelRequest = { key: string; family: string; spec: ModelSpec }

/** `value` rounded to a step of a scale where each step is `ratio` times the last. */
const step = (value: number, ratio: number) => Math.round(Math.log(value) / Math.log(ratio))

/** Plants of one kind share this many different skeletons. */
const VARIANTS = 3

/**
 * The model of `plant` at `size` (m), `age` years after its planting. Close
 * sizes and proportions share a model (the scene stretches it to the exact
 * ones), so that an orchard costs a few models, not one per tree.
 */
export function modelRequest(plant: ScenePlant, size: { height: number; spread: number }, age: number, level: Level): ModelRequest {
  const shape = plantShape(plant.form, plant.strata, size.height, size.spread, plant.training, graftTrunk(plant), plant.crownForm ?? null, plant.climbsOnM ?? null)
  const leaf = leafKindOf(plant)
  let builder: Builder
  let trunk = 0
  if (shape.kind === 'column') builder = 'climber'
  else if (shape.kind === 'dome') {
    builder = plant.form === 'mat' ? 'carpet' : leaf === 'big' ? 'rosette' : leaf === 'blade' ? 'tuft' : 'stems'
  } else {
    trunk = shape.trunk
    builder = plant.training === 'pollard' ? 'pollard'
      : shape.look === 'cone' ? 'tiers'
      : shape.look === 'weep' ? 'weep'
      : trunk > 0 ? 'crown' : 'rods'
  }
  const height = shape.kind === 'crown' ? shape.centre + shape.half : shape.height
  const look = plant.look?.crownDensity
  const density = look === 'light' ? 0.72 : look === 'dense' ? 1.25 : 1
  const flower = plant.flowering?.length ? flowerKindOf(plant) : null
  const fruit = plant.fruiting?.length && shape.kind !== 'column' ? fruitKindOf(plant) : null
  const evergreen = foliageOf(plant) === 'evergreen'
  const spreading = shape.kind === 'crown' && shape.look === 'lobed'
  const variant = Math.abs(plant.seed) % VARIANTS
  const woody = trunk > 0
  const family = [builder, leaf, flower, fruit, +evergreen, +spreading, density, variant, level].join(' ')
  const h = step(Math.max(0.02, height), 1.35)
  const a = step(Math.max(0.05, shape.radius / height), 1.22)
  const t = woody ? Math.round((trunk / height) * 12) : 0
  const f = woody ? step(Math.max(0.002, trunkRadius(plant, size, age) / height), 1.35) : 0
  const tall = 1.35 ** h
  return {
    key: `${family} ${h} ${a} ${t} ${f}`,
    family,
    spec: {
      builder, leaf, flower, fruit, evergreen, spreading, density,
      height: tall, radius: tall * 1.22 ** a, trunk: woody ? Math.max(0.02, t / 12) * tall : 0, foot: tall * (woody ? 1.35 ** f : 0.01),
      seed: variant + 1, detail: LEVELS[level].detail,
    },
  }
}

/** The height and crown radius (m) a plant is drawn with at `size`; `depth`: half its thickness across its wires, for an espalier. */
export function drawnSize(plant: ScenePlant, size: { height: number; spread: number }): { height: number; radius: number; depth: number } {
  const shape = plantShape(plant.form, plant.strata, size.height, size.spread, plant.training, graftTrunk(plant), plant.crownForm ?? null, plant.climbsOnM ?? null)
  return { height: shape.kind === 'crown' ? shape.centre + shape.half : shape.height, radius: shape.radius, depth: shape.kind === 'crown' ? shape.depth ?? shape.radius : shape.radius }
}

/** A plant keeps its level until it is this much too small for it: no flicker at the edge. */
const HOLD = 0.88

/** The level a plant `pixels` across deserves, or null for its simple shape; `before`: the one it had. */
export function levelFor(pixels: number, before: Level | null = null): Level | null {
  for (let level = 0; level < LEVELS.length; level++) {
    if (pixels >= LEVELS[level].pixels * (before != null && before <= level ? HOLD : 1)) return level as Level
  }
  return null
}

/**
 * Each plant's level within `budget` triangles: the largest on the screen
 * are served first, the next ones take a lighter level, the last ones keep
 * their simple shape. `pixels` is 0 for a plant out of sight.
 */
export function shareDetail(pixels: ArrayLike<number>, before: ArrayLike<number>, budget: number): Int8Array {
  const levels = new Int8Array(pixels.length).fill(-1)
  if (budget <= 0) return levels
  const order: number[] = []
  for (let i = 0; i < pixels.length; i++) if (pixels[i] >= LEVELS[LEVELS.length - 1].pixels * HOLD) order.push(i)
  order.sort((a, b) => pixels[b] - pixels[a])
  let left = budget
  for (const i of order) {
    const wanted = levelFor(pixels[i], before[i] >= 0 ? (before[i] as Level) : null)
    if (wanted == null) continue
    for (let level = wanted as number; level < LEVELS.length; level++) {
      if (LEVELS[level].triangles > left) continue
      levels[i] = level
      left -= LEVELS[level].triangles
      break
    }
  }
  return levels
}

/** A metre of a plant counts for this many pixels in the eye of the sun: a tree of three metres takes the second level. */
const SUN_PIXELS = 30
/** Part of the triangles of the living plants that goes to their shadows. */
const SUN_SHARE = 0.3

/**
 * Each plant's level as the sun sees it, from its size alone (`sizes` in
 * metres, 0: not there): the same wherever the eye is, and never the finest,
 * whose leaves are smaller than what a shadow map keeps.
 */
export function sunDetail(sizes: ArrayLike<number>, before: ArrayLike<number>, budget: number): Int8Array {
  return shareDetail(Float32Array.from(sizes, (size) => Math.min(size * SUN_PIXELS, LEVELS[0].pixels * HOLD - 1)), before, budget * SUN_SHARE)
}

/** Triangles this machine may spend on living plants, from the most to none. */
export const BUDGETS = [900_000, 400_000, 160_000, 0] as const
/** A view that moves slower than this (ms per image) asks too much of the machine. */
const SLOW_MS = 48
/** Images measured before judging. */
const SAMPLE = 14
/** Past this, the pause was not the drawing's (a hidden tab, a heavy task). */
const PAUSE_MS = 700

/**
 * Lowers the budget when the view stutters while it moves, and never raises
 * it again by itself: a machine that struggled once keeps its lighter
 * garden, instead of swinging between the two.
 */
export class DetailGovernor {
  private step: number
  private first: number
  private samples: number[] = []

  /** `modest`: a phone or an old computer starts lower. */
  constructor(modest = false) {
    this.first = modest ? 1 : 0
    this.step = this.first
  }

  get budget(): number { return BUDGETS[this.step] }

  /** The time between two images of a moving view. True when the budget was just lowered. */
  frame(ms: number): boolean {
    if (ms > PAUSE_MS || this.budget === 0) return false
    this.samples.push(ms)
    if (this.samples.length < SAMPLE) return false
    const middle = this.samples.sort((a, b) => a - b)[SAMPLE >> 1]
    this.samples = []
    if (middle <= SLOW_MS) return false
    // Far too slow: straight to a much lighter garden.
    this.step = Math.min(BUDGETS.length - 1, this.step + (middle > SLOW_MS * 3 ? 2 : 1))
    return true
  }

  /** The person asks for the detailed plants again. */
  reset() {
    this.step = this.first
    this.samples = []
  }
}

/** So many models that left the picture stay on the GPU: enough for the eye that comes back the way it went. */
export const KEPT_IDLE = 24

/**
 * The models to take off the GPU: all but those of the present choice
 * (`turn`) and the last `kept` drawn before it. Going round the garden, or
 * opening the notebook ten times, holds no more than the first time.
 */
export function outworn<K>(drawn: ReadonlyMap<K, { used: number }>, turn: number, kept = KEPT_IDLE): K[] {
  const idle = [...drawn].filter(([, one]) => one.used !== turn)
  return idle.length <= kept ? [] : idle.sort(([, a], [, b]) => b.used - a.used).slice(kept).map(([key]) => key)
}
