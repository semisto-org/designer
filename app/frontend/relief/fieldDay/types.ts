// What the server says of a Saturday and of a staking (FieldDay::Board,
// Staking, Doubts and Sketch). Types only.

import type { MapFeature } from '@/types'

export type WorkState = 'now' | 'partly' | 'wait' | 'done'
export type FieldWork = {
  key: string
  phaseId?: number
  kind: string
  layer: string
  label: string
  count: number
  done: number
  featureIds: number[]
  todoIds: number[]
  hours?: number
  machine?: boolean
  stakeIds: number[]
  /** A plant's own name, without how many. */
  species?: string
  /** What is still to plant of each, when one line gathers several. */
  each?: Array<{ name: string; count: number }>
  /** Several lines on one line of the list: each is staked on its own. */
  lines?: Array<{ id: number; label: string }>
  state: WorkState
  season?: string
  /** What one digs for it though its kind does not say so: a buried tank, a floor to level (m³). */
  digs?: { how: 'buried' | 'levelled'; m3?: number }
  waits?: { reason: 'season' | 'phase' | 'outside' | 'digging'; season?: string; month?: string; on?: string; work?: string; count?: number }
  nowIds?: number[]
}
export type FieldPhase = { id: number; name: string; startsOn: string | null; endsOn: string | null; done: boolean; count: number; hours: number; works: FieldWork[] }
export type FirstStep = { act: 'stake' | 'dig' | 'plant' | 'build'; key: string; featureIds: number[]; label: string; stakeable: boolean; why: string }
export type FieldTask = {
  id: number
  title: string
  notes: string | null
  key: string | null
  dueOn: string | null
  completedAt: string | null
  completedBy: string | null
  /** Someone of the map, an address still invited, or the team's colleague. */
  assignee: { id?: number; name: string } | null
  /** Empty for a line of one's own, about no element; a page older than its server may not have it (works.ts, `aboutOf`). */
  features?: Array<{ id: number; kind: string; label: string | null }>
}
export type FieldBoard = {
  saturday: string
  season: string
  seasonText: string
  first: FirstStep[]
  phases: FieldPhase[]
  unphased: FieldWork[]
  proposal: boolean
  drawnAsExisting: number
  tasks: FieldTask[]
}

/** « Répartir en étapes » before anything is written (FieldDay::Phasing). `seen`: which plan was read. */
export type Phasing = { seen: string; phases: FieldPhase[]; networks: number; moved: Array<{ id: number; title: string; from: string; to: string }> }
/** What keeping it wrote, to take it back exactly. */
export type Phased = { phases: number[]; taken: Record<string, number[]>; tasks: Array<{ id: number; from: string; to: string }> }

/**
 * A length of tape: `m` held level, `taut` pulled straight down the slope
 * when that reads something else. `from`: it starts at a stake already
 * driven in, by its number, instead of A or B.
 */
export type Tape = { m: number; taut?: number; from?: number; far?: true; hidden?: true }
export type Stake = {
  n: number
  lng: number
  lat: number
  role?: 'start' | 'end' | 'corner' | 'lowest' | 'plant'
  featureId?: number
  label?: string
  altitude?: number
  level?: number
  along: number
  ground: number
  fromPrevious?: number
  fromPreviousTaut?: number
  a?: Tape
  b?: Tape
  /** On a straight stretch: in line with these two stakes, one tape from the second. */
  sight?: [number, number]
  crossing?: { deg: number; weak?: true }
}
/** `radius` (m): of a trunk whose girth is known, already taken off the tapes. */
export type FixedPoint = { key: string; featureId: number; kind: string; label: string; lng: number; lat: number; radius?: number; trunk?: true }
/** By stake number. `levelled`: measured there, then moved to the level of the first. */
export type Seen = { on: string; levels?: Record<string, number>; moved?: number[]; levelled?: number[] }
/** One page of a work with more stakes than a page holds; `whole`: every stake of it. */
export type Part = { n: number; of: number; from: number; to: number; total: number; length: number; ground: number; whole: Array<[number, number]> }
/** Stake numbers: from A and B, from stakes already in, in line with two of them, out of reach; and the order to drive them in. */
export type Reach = { most: number; direct: number[]; relayed: number[]; sighted: number[]; out: number[]; order: number[] }
/** A pipe or a cable in the way, for who may see the networks. `spots`: the stakes it lies between, or the one it is at. */
export type KnownNetwork = { kind: string; label: string; overhead?: true; crosses?: true; spots: number[][]; metres?: number }
export type Staking = {
  features: Array<{ id: number; kind: string; layer: string; planned: boolean; lockVersion: number }>
  label: string
  shape: 'line' | 'corners' | 'outline' | 'points'
  spacing: number
  /** None for corners and plants, whose places are given. */
  spacings?: number[]
  rounded: boolean
  stakes: Stake[]
  part?: Part
  reach?: Reach
  fixed: { a?: FixedPoint; b?: FixedPoint; between?: number; betweenTaut?: number }
  candidates: FixedPoint[]
  length?: number
  ground?: number
  drop?: number
  fall?: number
  levelLine: boolean
  diagonals?: Array<{ from: number; to: number; m: number; taut?: number }>
  tolerance?: { m: number; stated: boolean; source: string | null }
  kept: boolean
  changed: boolean
  takenOn?: string
  seen?: Seen
}
export type Doubt = { key: string; title: string; body: string; moment: string; on?: string; taskId?: number; done?: boolean }
export type SketchThing = { id: number; kind: string; layer: string; name?: string; shape: 'area' | 'line' | 'dot'; points: Array<[number, number]>; radius?: number }
export type SketchData = {
  box: [number, number, number, number]
  line: Array<[number, number]>
  closed: boolean
  stakes: Array<[number, number]>
  a?: [number, number]
  b?: [number, number]
  things: SketchThing[]
  contours: Array<{ z: number; points: Array<[number, number]> }>
  contourStep?: number
  downhill?: { bearing: number; pct: number }
}
export type StakingPage = { staking: Staking; doubts: Doubt[]; sketch: SketchData; day: string; knownNetwork: boolean; networks?: KnownNetwork[] }
export type Taken = StakingPage & { tasks: FieldTask[]; feature: MapFeature | null }
