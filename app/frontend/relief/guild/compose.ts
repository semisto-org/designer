// What grows together in a patch, changed on the land: a species comes, goes or
// takes the place of another, and the others make room, so that the soil keeps
// as many plants as its layers can feed. Whole compositions, before and after:
// « Annuler » gives back the very one before. Pure, tested in test/frontend/relief.

import type { PatchPlant } from '@/map/editor/steps'
import type { PlantStrata } from '../growth.ts'
import { DENSITY } from '../stroke/planting.ts'

export type Plants = readonly PatchPlant[]
/** The layer a line grows in: its own, else its species'. */
export type StrataOf = (line: Pick<PatchPlant, 'species_id' | 'variety_id' | 'strata'>) => PlantStrata

export const keyOf = ({ species_id, variety_id }: Pick<PatchPlant, 'species_id' | 'variety_id'>) => `${species_id}:${variety_id ?? ''}`

/** One press sets them this much closer, or further apart. */
const CLOSER = 1.25
/** Never more than so many times, nor less than this part of, what the layer is planted at. */
const [MOST, LEAST] = [4, 0.08]
/** As the server keeps it (plants per m²). */
const kept = (density: number) => Math.max(0.001, Math.round(density * 1000) / 1000)

const densityOf = (line: PatchPlant, strataOf: StrataOf) => line.density ?? DENSITY[strataOf(line)]
/** How much of the ground a line takes, 1 when it has it all; a fixed count takes what it takes. */
const shareOf = (line: PatchPlant, strataOf: StrataOf) => (line.count != null ? 0 : densityOf(line, strataOf) / DENSITY[strataOf(line)])
const total = (lines: Plants, strataOf: StrataOf) => lines.reduce((sum, line) => sum + shareOf(line, strataOf), 0)
const scaled = (line: PatchPlant, by: number, strataOf: StrataOf): PatchPlant => (line.count != null || by === 1 ? line : { ...line, density: kept(densityOf(line, strataOf) * by) })

/** A line as the server writes it, alone at the density of its layer. */
export const lineOf = (species_id: number, variety_id: number | null, density: number, position = 1): PatchPlant => ({ species_id, variety_id, strata: null, density, count: null, position })

/** One more species: each gives it an equal part of its room. The same list when it grows there already. */
export function added(lines: Plants, species: Pick<PatchPlant, 'species_id' | 'variety_id'>, strataOf: StrataOf): PatchPlant[] {
  if (lines.some((line) => keyOf(line) === keyOf(species))) return [...lines]
  const own = lines.filter((line) => line.count == null)
  const room = own.length ? total(lines, strataOf) : 1
  const part = room / (own.length + 1)
  const position = Math.max(0, ...lines.map((line) => line.position ?? 0)) + 1
  return [...lines.map((line) => scaled(line, own.length / (own.length + 1), strataOf)), lineOf(species.species_id, species.variety_id, kept(DENSITY[strataOf({ ...species, strata: null })] * part), position)]
}

/** One less: the others take its room back. */
export function without(lines: Plants, key: string, strataOf: StrataOf): PatchPlant[] {
  const left = lines.filter((line) => keyOf(line) !== key)
  const [room, held] = [total(lines, strataOf), total(left, strataOf)]
  return left.map((line) => scaled(line, held > 0 ? room / held : 1, strataOf))
}

/** Another species in the same room, at the density of its own layer. */
export function replaced(lines: Plants, key: string, by: Pick<PatchPlant, 'species_id' | 'variety_id'>, strataOf: StrataOf): PatchPlant[] {
  const was = lines.find((line) => keyOf(line) === key)
  if (!was || keyOf(by) === key) return [...lines]
  if (lines.some((line) => keyOf(line) === keyOf(by))) return without(lines, key, strataOf)
  const line = { ...was, ...by, strata: null }
  return lines.map((one) => (one !== was ? one : was.count != null ? line : { ...line, density: kept(shareOf(was, strataOf) * DENSITY[strataOf(line)]) }))
}

/** Closer together, or further apart. Null: as close, or as far apart, as they go. */
export function spaced(lines: Plants, key: string, closer: boolean, strataOf: StrataOf): PatchPlant[] | null {
  const was = lines.find((line) => keyOf(line) === key)
  if (!was) return null
  if (was.count != null) {
    const count = Math.max(1, Math.round(was.count * (closer ? CLOSER : 1 / CLOSER)) + (was.count < 3 ? (closer ? 1 : -1) : 0))
    return count === was.count ? null : lines.map((line) => (line === was ? { ...line, count } : line))
  }
  const usual = DENSITY[strataOf(was)]
  const now = densityOf(was, strataOf)
  const density = kept(Math.min(usual * MOST, Math.max(usual * LEAST, now * (closer ? CLOSER : 1 / CLOSER))))
  return density === now ? null : lines.map((line) => (line === was ? { ...line, density } : line))
}

/** How many of a line stand on so many m² (PatchItem#quantity). */
export const standing = (line: PatchPlant, areaM2: number, strataOf: StrataOf): number => line.count ?? Math.max(1, Math.round(densityOf(line, strataOf) * areaM2))
/** From one to the next (m). */
export const apart = (line: PatchPlant, areaM2: number, strataOf: StrataOf): number => 1 / Math.sqrt(Math.max(1e-4, line.count != null ? line.count / Math.max(0.1, areaM2) : densityOf(line, strataOf)))

/** How far apart the plants of a hedge can stand (m). */
const LADDER = [0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
/** The next one up or down; null at the end of what its sheet allows. */
export function nextSpacing(now: number, wider: boolean, { min, max }: { min: number; max: number }): number | null {
  const allowed = LADDER.filter((one) => one >= min && one <= max)
  return (wider ? allowed.find((one) => one > now + 1e-6) : [...allowed].reverse().find((one) => one < now - 1e-6)) ?? null
}
/** HedgePlants.count: one every `spacing` metres along the line, on each row. */
export const hedgeCount = (lengthM: number, rows: number, spacing: number): number => (Math.floor(lengthM / spacing) + 1) * rows
