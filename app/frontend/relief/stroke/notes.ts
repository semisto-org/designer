// What a stroke says of itself, in whole figures: the note beside the tip
// while the hand moves, then its tag. Written in words by words.ts. Pure,
// tested in test/frontend/relief.

import type { FitLevel, PlantFit } from '../plantFit.ts'
import { FLAT_PCT, climbOf, type Climb, type PathKind } from './climb.ts'
import type { Catchment } from './drain.ts'
import { roundly } from './figures.ts'
import type { Close } from './near.ts'
import type { PathShape } from './pathStroke.ts'
import type { ShelterShape } from './shelterStroke.ts'
import type { WaterKind, WaterShape } from './waterStroke.ts'

/** How several plants suit their place: as well as the worst off, and why; `partly` when others do better. */
type Suits = { level: FitLevel; about: string | null; partly: boolean }
type Gathers = { gathersM2: number | null; beyond: boolean }

/** What rides beside the tip while the hand moves. */
export type Note =
  | { kind: 'swale'; lengthM: number; holdsM3: number | null; /** On the contour, not under the hand. */ moved: boolean } & Gathers
  | { kind: 'ditch'; lengthM: number; fallM: number } & Gathers
  | { kind: 'pond'; areaM2: number; holdsM3: number | null } & Gathers
  | { kind: 'gathers'; gathersM2: number; beyond: boolean }
  /** `gathersM2`: the land whose water comes across it, once drawn. */
  | { kind: 'path'; way: PathKind; lengthM: number; steepest: { pct: number; overM: number; climb: Climb | 'flat' } | null } & Gathers
  /** Its two sides, what is dug and filled for it to stand level, how far it shades on 21 December at noon. */
  | { kind: 'shelter'; length: number; width: number; cutM3: number | null; fillM3: number | null; shadowM: number }
  /** `shade`: the crown that takes its light, from the year shown (`from` null) or from a later one. */
  | { kind: 'plant'; level: FitLevel; about: string | null; /** The other reasons, when there are several. */ also?: string[]; shade?: { name: string | null; from: number | null } | null }
  | { kind: 'row'; count: number; lengthM: number; full: boolean } & Suits
  | { kind: 'patch'; count: number; areaM2: number } & Suits
  | { kind: 'hint'; hint: Hint }

/** Why nothing came of a stroke. */
export type Hint = 'tap' | 'flat' | 'short' | 'small' | 'large' | 'tap_path' | 'long' | 'loop_shelter' | 'narrow' | 'large_shelter' | 'finger'

export function waterNote(shape: WaterShape, catchment: Catchment | null): Extract<Note, { kind: WaterKind }> {
  const { lengthM, areaM2, holdsM3 } = shape.figures
  const gathers = gathered(catchment)
  const holds = holdsM3 == null ? null : held(holdsM3)
  if (shape.kind === 'ditch') return { kind: 'ditch', lengthM: whole(lengthM ?? 0), fallM: Math.round((shape.fallM ?? 0) * 10) / 10, ...gathers }
  return shape.kind === 'swale'
    ? { kind: 'swale', lengthM: whole(lengthM ?? 0), holdsM3: holds, moved: shape.moved, ...gathers }
    : { kind: 'pond', areaM2: whole(areaM2 ?? 0), holdsM3: holds, ...gathers }
}

export function pathNote({ kind, lengthM, profile: { steepest } }: PathShape, crossing: Catchment | null): Extract<Note, { kind: 'path' }> {
  const pct = steepest && Math.round(steepest.pct)
  return {
    kind: 'path', way: kind, lengthM: whole(lengthM), ...gathered(crossing),
    steepest: steepest && pct != null ? { pct, overM: Math.max(1, Math.round(steepest.lengthM)), climb: pct <= FLAT_PCT ? 'flat' : climbOf(kind, pct) } : null,
  }
}

/** Less earth than this to move (m³), the ground is level enough. */
const LEVEL_M3 = 0.15

export function shelterNote({ rectangle, platform, shadowM }: Pick<ShelterShape, 'platform' | 'shadowM'> & { rectangle: { length: number; width: number } }): Extract<Note, { kind: 'shelter' }> {
  const earth = (m3: number | undefined) => (m3 == null ? null : m3 < LEVEL_M3 ? 0 : roundly(m3))
  return { kind: 'shelter', length: rectangle.length, width: rectangle.width, cutM3: earth(platform?.cutM3), fillM3: earth(platform?.fillM3), shadowM: Math.round(shadowM) }
}

const gathered = (catchment: Catchment | null): Gathers => ({ gathersM2: catchment ? roundly(catchment.areaM2) : null, beyond: catchment?.beyond ?? false })
/** As the sheet writes it: litres under one cubic metre, else a tenth of a cubic metre. */
const held = (m3: number) => (m3 < 1 ? Math.round(m3 * 1000) / 1000 : Math.round(m3 * 10) / 10)
const whole = (value: number) => (value < 10 ? Math.round(value * 10) / 10 : Math.round(value))

const RANK: FitLevel[] = ['good', 'unknown', 'fair', 'poor']
export const levelOf = (fit: PlantFit | null): FitLevel => fit?.level ?? 'unknown'
/** What stands in the way, the worst first; null when nothing does. */
export const aboutOf = (fit: PlantFit | null) => wrongs(fit)[0] ?? null
/** What stands in the way too: a wet soil does not hide the frost that settles on it. */
export const alsoOf = (fit: PlantFit | null) => wrongs(fit).slice(1, 3)
const wrongs = (fit: PlantFit | null): string[] => (['bad', 'warn'] as const).flatMap((tone) => fit?.notes.filter((n) => n.tone === tone).map((n) => n.key) ?? [])

/** A spot is no better than what stands around it: too near a wall, a pond or another trunk, it is not « Bon endroit ». */
export function among<T extends Note>(note: T, closes: readonly Pick<Close, 'tone'>[]): T {
  if (note.kind !== 'plant') return note
  const tone = closes.some((one) => one.tone === 'bad') ? 'poor' : closes.some((one) => one.tone === 'warn') ? 'fair' : null
  return tone && RANK.indexOf(tone) > RANK.indexOf(note.level) ? { ...note, level: tone } : note
}

export function worst(fits: readonly (PlantFit | null)[]): Suits {
  const most = fits.reduce<PlantFit | null>((most, fit) => (RANK.indexOf(levelOf(fit)) > RANK.indexOf(levelOf(most)) ? fit : most), fits[0] ?? null)
  const about = aboutOf(most)
  return { level: levelOf(most), about, partly: about != null && fits.some((fit) => aboutOf(fit) !== about) }
}
