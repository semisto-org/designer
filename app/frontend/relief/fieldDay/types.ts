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
  state: WorkState
  season?: string
  waits?: { reason: 'season' | 'phase' | 'digging'; season?: string; month?: string; on?: string; work?: string; count?: number }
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
  assignee: { id: number; name: string } | null
  features: Array<{ id: number; name: string }>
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

export type Tape = { m: number; taut?: number; far?: true; hidden?: true }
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
  a?: Tape
  b?: Tape
  crossing?: { deg: number; weak?: true }
}
export type FixedPoint = { key: string; featureId: number; kind: string; label: string; lng: number; lat: number }
export type Seen = { on: string; levels?: Record<string, number>; moved?: number[] }
export type Staking = {
  features: Array<{ id: number; kind: string; layer: string; planned: boolean; lockVersion: number }>
  label: string
  shape: 'line' | 'corners' | 'outline' | 'points'
  spacing: number
  spacings: number[]
  rounded: boolean
  stakes: Stake[]
  fixed: { a?: FixedPoint; b?: FixedPoint; between?: number; betweenTaut?: number }
  candidates: FixedPoint[]
  length?: number
  ground?: number
  drop?: number
  fall?: number
  levelLine: boolean
  diagonals?: Array<{ from: number; to: number; m: number }>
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
export type StakingPage = { staking: Staking; doubts: Doubt[]; sketch: SketchData; day: string }
export type Taken = StakingPage & { tasks: FieldTask[]; feature: MapFeature | null }
