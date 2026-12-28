import { DAM_INK, INKS, WOOD_INK } from '@/territories/plan/ink'

/** One colour let into another, as two washes mix on the paper. */
export function mix(a: string, b: string, share: number): string {
  const part = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return `#${[1, 3, 5].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * share).toString(16).padStart(2, '0')).join('')}`
}

// Tokens of application.css, as strings: the washes are mixed from them and from the plan's inks.
export const PAPER = '#f7f3ea' // loam-50
export const INK = '#2b2940' // prune-900
const SAND = '#e2dacb' // loam-200
const STONE = '#8d89ad' // prune-400
const BARK = '#5a3500' // humus-800
const MANGO = '#ef9b0d' // humus-400
const GRENADE = '#b01a19' // clay-500
const LEAF = '#afbd00' // leaf-400
const PEACH = '#f3b58a'

export const WASH = {
  sky: mix(INKS.basin, PAPER, 0.62),
  storm: mix(INKS.town, INKS.basin, 0.35),
  sun: '#f8d08e', // humus-200
  hill: mix(WOOD_INK, INKS.basin, 0.4),
  hillNear: mix(INKS.edge, WOOD_INK, 0.45),
  grass: mix(INKS.edge, LEAF, 0.2),
  grassDark: mix(INKS.row, INKS.hedge, 0.35),
  straw: mix('#f4b44c', SAND, 0.25), // humus-300
  earth: mix(BARK, DAM_INK, 0.45),
  subsoil: mix(DAM_INK, PEACH, 0.5),
  rock: mix(DAM_INK, STONE, 0.45),
  bark: mix(BARK, INK, 0.3),
  water: mix(INKS.basin, INKS.pond, 0.3),
  mud: mix(DAM_INK, BARK, 0.25),
  wall: mix(PEACH, SAND, 0.55),
  slate: mix(INKS.town, INK, 0.25),
  road: mix(INKS.town, SAND, 0.6),
  hide: SAND,
  patch: mix(INKS.town, INK, 0.35),
  fawn: mix(INKS.forest, BARK, 0.3),
  worm: mix(INKS.orchard, GRENADE, 0.25),
  red: GRENADE, mango: MANGO, plum: INKS.garden, blossom: INKS.orchard, night: INKS.town, stone: STONE,
  // The leaves: light side, body, shade.
  walnut: [LEAF, INKS.row, INKS.hedge],
  chestnut: [INKS.edge, mix(INKS.row, WOOD_INK, 0.4), INKS.hedge],
  alder: [WOOD_INK, mix(INKS.link, INKS.hedge, 0.4), INKS.hedge],
  willow: [mix(INKS.edge, SAND, 0.45), mix(WOOD_INK, INKS.edge, 0.55), WOOD_INK],
  maple: [mix(LEAF, MANGO, 0.25), INKS.edge, INKS.row],
  fruit: [INKS.edge, INKS.row, WOOD_INK],
  hazel: [LEAF, INKS.edge, INKS.row],
  berry: [INKS.edge, WOOD_INK, INKS.hedge],
} as const

export type Leaves = readonly [string, string, string]
