// The colours of the plants in the 3D view, shared by their simple shapes
// (plantModels.ts) and the plants drawn branch by branch (livingPlants.ts):
// a tree keeps its green when the eye comes closer.

import * as THREE from 'three'
import type { PlantStrata, ScenePlant, SeasonLook } from './growth.ts'
import { autumnColor, autumnStrength, densityOf, foliageColor } from './plantLook.ts'

/** Foliage greens per strata, as they look in summer (the 3D is not the legend). */
export const NATURAL_GREENS: Record<PlantStrata, string> = {
  canopy: '#4c6a2c',
  sub_canopy: '#68863a',
  shrub: '#7a9443',
  herbaceous: '#93a752',
  ground_cover: '#6f9a4f',
  vine: '#5b7a37',
  root: '#8ea25a',
  aquatic: '#5b8e6a',
}
/** What an AI proposes, drawn in pencil on the land: its leaves, its wood. */
export const PENCILLED = { leaf: '#cfc8e6', wood: '#7d78a0' }
/** Bare twigs in winter, a perennial's dry tuft. */
export const TWIGS = '#7d6c5c'
export const STRAW = '#a8976a'
/** The blue-grey a crown takes in shade, as the shaded ground's tint. */
const SHADE_TONE = '#1c2140'

/** `a` blended toward `b` by `t` (0–1), in place. */
export function blend(a: THREE.Color, b: string, t: number): THREE.Color {
  return t <= 0 ? a : a.lerp(new THREE.Color(b), Math.min(1, t))
}

/**
 * A plant's foliage in its season: in the natural view the species' own tone
 * (else its strata's green), in the strata view the strata's colour; each
 * plant a little lighter or darker and a touch warmer or cooler, then turned
 * towards its autumn colour.
 */
export function leafPaint(color: THREE.Color, plant: ScenePlant, season: SeasonLook, colors: Record<PlantStrata, string>, natural: boolean): THREE.Color {
  const look = plant.look
  const hsl = { h: 0, s: 0, l: 0 }
  color.set((natural && foliageColor(look)) || colors[plant.strata] || NATURAL_GREENS.shrub).getHSL(hsl)
  const jitter = ((plant.seed % 97) / 97 - 0.5) * 0.08
  const warmth = ((plant.seed % 89) / 89 - 0.5) * 0.04
  const lighter = natural ? densityOf(look).lightness : 0
  color.setHSL(hsl.h + jitter * 0.3 + warmth, Math.min(1, Math.max(0, hsl.s + warmth)), Math.min(0.85, Math.max(0.08, hsl.l + jitter + lighter)))
  return blend(color, autumnColor(look, plant.seed), season.autumn * autumnStrength(look))
}

/** A colour under another plant's shadow (`shaded`: 0 in the light, 1 all shaded), in place. */
export function shadePaint(color: THREE.Color, shaded: number): THREE.Color {
  return shaded > 0 ? blend(color, SHADE_TONE, shaded * 0.35).multiplyScalar(1 - shaded * 0.4) : color
}
