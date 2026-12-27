// The library's elements as volumes in the 3D view: a bench, a yurt, a fire
// pit, a flight of steps… each made of a few simple solids at its real size,
// turned to the side it faces. Pure functions, no three.js: furnishingModels.ts
// builds the meshes. `furnishingParts` needs no saved element, so the same
// volumes can follow the pointer before anything is set down.

import type { Geometry, Position } from 'geojson'
import { footprintOf, headingOf } from '../map/drawing/footprint.ts'
import { insideRing } from './design.ts'
import { toGrid, type GridMeta } from './grid.ts'

type XY = { x: number; y: number }
type Props = Record<string, unknown>
type Feature = { geometry?: Geometry | null; properties?: Props | null }

/** `prism`: a gable, its ridge along the front. `stone`: a rough round. `dome`: the upper half of a ball. */
export type PartShape = 'box' | 'cylinder' | 'cone' | 'dome' | 'sphere' | 'prism' | 'stone'

/** One solid, in metres, seen by someone standing on the element and looking the way it faces. */
export type Part = {
  shape: PartShape
  /** Its middle to the right and ahead of the element's point, and its underside above the ground, as it stands upright. */
  at: [right: number, ahead: number, bottom: number]
  /** Along the front, from back to front, and up, before it is turned. */
  size: [length: number, depth: number, height: number]
  /** Degrees, around its middle: `pitch` tips its top ahead, `roll` to the right, then `yaw` turns it clockwise. */
  turn?: { pitch?: number; roll?: number; yaw?: number }
  color: string
}

/**
 * How the parts stand on uneven ground: all from the ground at the element's
 * point (`spot`), level on the highest ground under it with a base below
 * (`level`), each on the ground right under it (`each`), or hung between the
 * ground of two ends (`span`).
 */
export type Standing = 'spot' | 'level' | 'each' | 'span'

/** One element standing on the grid (metres). */
export type Furnishing = XY & {
  id: string
  featureId: number | null
  kind: string
  /** The side it faces, degrees from north, clockwise. */
  heading: number
  parts: Part[]
  standing: Standing
  /** What it covers, for a level base. */
  base?: { length: number; width: number; round: boolean }
  /** The two ends its parts hang between, and which share of the way it covers. */
  span?: { from: XY; to: XY; start: number; end: number; length: number }
}

export const WOOD = { light: '#c19a6b', mid: '#a47b50', dark: '#6f5238', grey: '#9c968a', bark: '#5d4a38' } as const
const STONE = { light: '#b9b2a4', mid: '#98917f', dark: '#746e62' } as const
const METAL = '#7d8387'
const CANVAS = { cream: '#efe6d2', sand: '#d9c7a1', green: '#7d8a5c' } as const
const LEAF = { light: '#8fa65a', mid: '#6b8745', dark: '#4d6a35' } as const
const EARTH = '#5f4836'
const GLASS = '#b7d0d3'

const MAX_PARTS = 400
const MAX_FURNISHINGS = 1500

type Turn = Part['turn']
const solid = (shape: PartShape) => (right: number, ahead: number, bottom: number, length: number, depth: number, height: number, color: string, turn?: Turn): Part =>
  ({ shape, at: [right, ahead, bottom], size: [length, depth, height], color, ...(turn && { turn }) })
export const box = solid('box')
export const cone = solid('cone')
export const dome = solid('dome')
export const prism = solid('prism')
export const stone = solid('stone')
export const sphere = solid('sphere')
/** An upright post or drum. */
export const post = (right: number, ahead: number, bottom: number, diameter: number, height: number, color: string, turn?: Turn) =>
  solid('cylinder')(right, ahead, bottom, diameter, diameter, height, color, turn)
/** A log lying along the front, `yaw` turning it. */
export const log = (right: number, ahead: number, bottom: number, diameter: number, length: number, color: string, yaw = 0) =>
  solid('cylinder')(right, ahead, bottom + diameter / 2 - length / 2, diameter, diameter, length, color, { roll: 90, yaw })

function num(p: Props, key: string, usual: number, min = 0.05, max = 60): number {
  const typed = Number(p[key])
  return p[key] != null && p[key] !== '' && Number.isFinite(typed) && typed > 0 ? Math.min(max, Math.max(min, typed)) : usual
}

/** The same shuffle (0 to 1) for the same piece each time. */
function shuffle(k: number): number {
  const s = Math.sin(k * 78.233 + 12.9898) * 43758.5453
  return s - Math.floor(s)
}

const range = (count: number) => Array.from({ length: Math.max(0, count) }, (_, i) => i)
/** `count` places spread evenly from edge to edge of a length, middle at 0. */
const spread = (count: number, length: number) => range(count).map((i) => (count === 1 ? 0 : -length / 2 + (length * i) / (count - 1)))
/** Pieces standing in a ring, each turned to face the middle. */
const ring = (count: number, radius: number, piece: (right: number, ahead: number, yaw: number, i: number) => Part[]) =>
  range(count).flatMap((i) => {
    const angle = (i / count) * Math.PI * 2
    return piece(radius * Math.sin(angle), radius * Math.cos(angle), (angle * 180) / Math.PI, i)
  })
const corners = (length: number, width: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([r, a]) => [(r * length) / 2, (a * width) / 2] as const)

/** A pile of stones or logs in a cone: rings that shrink as they climb. */
function heap(diameter: number, height: number, piece: number, make: (right: number, ahead: number, bottom: number, k: number) => Part): Part[] {
  const layers = Math.max(1, Math.round(height / (piece * 0.7)))
  let k = 0
  return range(layers).flatMap((layer) => {
    const radius = Math.max(0, (diameter / 2) * (1 - layer / layers) - piece / 2)
    const count = Math.min(26, Math.max(1, Math.round((Math.PI * 2 * radius) / (piece * 0.85))))
    return ring(count, radius, (right, ahead) => [make(right, ahead, (height * layer) / layers, k++)])
  })
}

/** Two wheels on each side, at `apart` from the middle. */
const wheels = (apart: number, width: number, diameter: number) =>
  [-1, 1].flatMap((end) => [-1, 1].map((side) => log(end * apart, side * (width / 2 - 0.12), 0, diameter, 0.2, '#2f2c29', 90)))

/** What each element is made of. */
const MODELS: Record<string, (p: Props) => Part[]> = {
  rock: (p) => {
    const [d, h] = [num(p, 'diameter_m', 1.5), num(p, 'height_m', 0.8)]
    return [
      stone(0, 0, -h * 0.35, d, d * 0.82, h * 1.35, STONE.mid, { yaw: 25 }),
      stone(d * 0.34, d * 0.2, -h * 0.2, d * 0.45, d * 0.4, h * 0.7, STONE.dark, { yaw: 70 }),
    ]
  },
  stump: (p) => {
    const [d, h] = [num(p, 'diameter_m', 0.6), num(p, 'height_m', 0.4)]
    return [
      post(0, 0, -0.1, d, h + 0.1, WOOD.bark),
      post(0, 0, h, d * 0.88, 0.015, WOOD.light),
      ...ring(5, d * 0.48, (r, a, yaw) => [box(r, a, -0.08, d * 0.22, d * 0.5, h * 0.35, WOOD.bark, { yaw, pitch: 18 })]),
    ]
  },
  boundary_stone: () => [box(0, 0, -0.2, 0.18, 0.18, 0.6, STONE.light), prism(0, 0, 0.4, 0.18, 0.18, 0.06, STONE.light)],

  bike_rack: (p) => {
    const length = num(p, 'length_m', 2.5)
    const count = Math.min(40, Math.max(1, Math.round(num(p, 'bikes', 5, 1, 80) / 2) + 1))
    return spread(count, length - 0.1).flatMap((r) => [
      post(r, -0.35, -0.2, 0.05, 1, METAL), post(r, 0.35, -0.2, 0.05, 1, METAL), log(r, 0, 0.78, 0.05, 0.75, METAL, 90),
    ])
  },
  sign: (p) => {
    const type = String(p.sign_type ?? 'information')
    if (type === 'plant_label') return [post(0, 0, -0.1, 0.03, 0.5, WOOD.dark), box(0, 0.03, 0.32, 0.22, 0.015, 0.14, WOOD.light, { pitch: -30 })]
    if (type === 'direction') {
      return [
        post(0, 0, -0.3, 0.1, 2.4, WOOD.mid),
        box(0.35, 0.02, 1.75, 0.8, 0.03, 0.15, WOOD.light, { yaw: 8 }),
        box(-0.32, -0.02, 1.5, 0.75, 0.03, 0.15, WOOD.light, { yaw: 40 }),
        box(0.3, 0.02, 1.25, 0.65, 0.03, 0.15, WOOD.light, { yaw: -35 }),
      ]
    }
    // A panel leaning back, to read standing up.
    return [
      post(-0.4, 0, -0.3, 0.09, 1.35, WOOD.dark), post(0.4, 0, -0.3, 0.09, 1.35, WOOD.dark),
      box(0, 0.05, 0.75, 1.1, 0.04, 0.75, WOOD.mid, { pitch: -28 }), box(0, 0.075, 0.8, 1, 0.02, 0.65, CANVAS.cream, { pitch: -28 }),
    ]
  },

  compost_toilet: (p) => {
    const { length: l, width: w } = footprintOf('rect', p, { length_m: 1.5, width_m: 1.5 })
    return [
      box(0, 0, 0, l * 0.92, w * 0.92, 2.1, WOOD.mid),
      box(0, w * 0.46, 0.25, Math.min(0.75, l * 0.6), 0.04, 1.75, WOOD.light),
      box(0, w * 0.48, 1.62, 0.16, 0.03, 0.16, WOOD.dark, { roll: 45 }),
      box(0, w / 2 + 0.12, 0, Math.min(0.9, l * 0.7), 0.3, 0.2, WOOD.dark),
      box(0, 0, 2.18, l * 1.15, w * 1.2, 0.06, METAL, { pitch: -8 }),
      post(l * 0.3, -w * 0.52, 0.2, 0.11, 2.6, METAL),
    ]
  },
  light_dwelling: (p) => {
    const type = String(p.dwelling_type ?? 'yurt')
    const { length: l, width: w } = footprintOf('rect', p, { length_m: 6, width_m: 6 })
    if (type === 'dome') {
      return [dome(0, 0, 0, l, l, l * 0.52, CANVAS.cream), box(0, l * 0.47, 0, l * 0.24, l * 0.1, Math.min(2, l * 0.36), WOOD.mid), box(0, l * 0.36, l * 0.24, l * 0.4, 0.1, l * 0.16, GLASS, { pitch: -45 })]
    }
    if (type === 'tipi') {
      const h = l * 1.15
      return [
        cone(0, 0, 0, l, l, h, CANVAS.cream),
        cone(0, l * 0.42, 0, l * 0.2, 0.3, h * 0.24, WOOD.dark),
        ...ring(7, l * 0.05, (r, a, yaw) => [post(r, a, h * 0.86, 0.07, h * 0.24, WOOD.dark, { pitch: 14, yaw })]),
      ]
    }
    if (type === 'tent') {
      const h = Math.max(1.2, Math.min(2.6, w * 0.65))
      return [prism(0, 0, 0, l, w, h, CANVAS.sand), box(l / 2, 0, 0, 0.03, w * 0.3, h * 0.55, WOOD.dark), log(0, 0, h - 0.03, 0.06, l + 0.4, WOOD.dark)]
    }
    // A yurt: a drum of felt under a low cone, with its crown of light.
    return [
      post(0, 0, 0, l, 1.65, CANVAS.cream), post(0, 0, 1.2, l * 1.004, 0.1, WOOD.light),
      cone(0, 0, 1.65, l * 1.06, l * 1.06, l * 0.24, CANVAS.sand), dome(0, 0, 1.65 + l * 0.2, l * 0.2, l * 0.2, l * 0.05, GLASS),
      box(0, l / 2, 0, 1, 0.12, 1.6, WOOD.dark), box(0, l / 2 + 0.07, 0.08, 0.8, 0.05, 1.45, WOOD.light),
    ]
  },
  tiny_house: (p) => {
    const { length: l, width: w } = footprintOf('rect', p, { length_m: 7, width_m: 2.5 })
    return [
      ...wheels(l * 0.12, w, 0.62),
      box(0, 0, 0.5, l, w, 0.12, METAL), box(0, 0, 0.62, l, w, 2.2, WOOD.mid),
      prism(0, 0, 2.82, l * 1.06, w * 1.16, Math.min(1.2, w * 0.42), '#4e5557'),
      box(l * 0.12, w / 2, 0.65, 0.85, 0.05, 1.95, WOOD.dark), box(l * 0.12, w / 2 + 0.25, 0, 0.9, 0.5, 0.35, WOOD.light),
      box(-l * 0.24, w / 2, 1.35, l * 0.24, 0.05, 0.9, GLASS), box(l / 2, 0, 1.4, 0.05, w * 0.4, 0.8, GLASS),
    ]
  },
  living_wagon: (p) => {
    const { length: l, width: w } = footprintOf('rect', p, { length_m: 6, width_m: 2.4 })
    const [floor, wall] = [0.75, 1.85]
    const eaves = floor + wall
    const rise = w * 0.26
    // Its round roof: a flattened drum lying along the wagon, its lower half inside the walls.
    const roof = (length: number, wide: number, up: number, color: string) => solid('cylinder')(0, 0, eaves - length / 2, up * 2, wide, length, color, { roll: 90 })
    return [
      ...wheels(l * 0.33, w, 0.85),
      ...[-1, 1].flatMap((end) => [-1, 1].map((side) => log(end * l * 0.33, side * (w / 2 - 0.01), 0.32, 0.2, 0.06, WOOD.light, 90))),
      box(0, 0, floor - 0.12, l, w * 0.94, 0.12, WOOD.dark), box(0, 0, floor, l * 0.96, w * 0.94, wall, '#7c3f34'),
      ...spread(Math.max(3, Math.round(l / 1.2) + 1), l * 0.95).flatMap((r) => [-1, 1].map((side) => box(r, side * w * 0.473, floor, 0.07, 0.03, wall, CANVAS.sand))),
      roof(l * 1.08, w * 1.12, rise, '#5c6b4a'), box(0, 0, eaves - 0.08, l, w * 1.02, 0.1, CANVAS.sand),
      box(l * 0.16, w * 0.475, floor + 0.03, 0.75, 0.05, 1.7, WOOD.light), ...range(3).map((i) => box(l * 0.16, w / 2 + 0.15 + i * 0.24, 0, 0.8, 0.24, (floor * (3 - i)) / 4, WOOD.mid)),
      box(-l * 0.2, w * 0.475, floor + 0.7, 0.8, 0.05, 0.75, GLASS), ...[-1, 1].map((s) => box(-l * 0.2 + s * 0.56, w * 0.48, floor + 0.68, 0.3, 0.05, 0.8, LEAF.mid)),
      box(l * 0.48, 0, floor + 0.7, 0.05, w * 0.36, 0.75, GLASS),
      post(-l * 0.32, -w * 0.2, eaves, 0.13, rise + 0.55, METAL), log(l * 0.6, 0, 0.42, 0.08, l * 0.24, WOOD.dark),
    ]
  },
  caravan: (p) => {
    const { length: l, width: w } = footprintOf('rect', p, { length_m: 6, width_m: 2.3 })
    return [
      ...wheels(l * 0.12, w, 0.62),
      box(0, 0, 0.45, l * 0.9, w, 1.9, CANVAS.cream), box(0, 0, 0.75, l, w * 0.98, 1.3, CANVAS.cream),
      box(0, 0, 0.95, l * 1.002, w * 1.004, 0.12, LEAF.mid),
      box(-l * 0.22, w / 2, 1.3, l * 0.25, 0.03, 0.6, GLASS), box(l * 0.18, w / 2, 0.5, 0.65, 0.03, 1.7, WOOD.light),
      log(l * 0.62, 0, 0.5, 0.09, l * 0.3, METAL),
    ]
  },
  mobile_home: (p) => {
    const { length: l, width: w } = footprintOf('rect', p, { length_m: 8, width_m: 4 })
    const [floor, wall] = [0.5, 2.3]
    return [
      ...corners(l * 0.86, w * 0.8).map(([r, a]) => box(r, a, 0, 0.4, 0.4, floor, STONE.mid)),
      box(0, 0, floor - 0.14, l * 0.99, w * 0.98, 0.14, METAL), box(0, 0, floor, l * 0.98, w * 0.96, wall, CANVAS.cream),
      ...range(4).map((i) => box(0, 0, floor + ((i + 1) * wall) / 5, l * 0.982, w * 0.964, 0.02, CANVAS.sand)),
      prism(0, 0, floor + wall, l * 1.02, w * 1.06, Math.min(0.7, w * 0.15), '#6d6f6b'),
      box(l * 0.08, w * 0.48, floor + 0.04, 0.85, 0.06, 1.95, WOOD.mid), ...range(2).map((i) => box(l * 0.08, w / 2 + 0.13 + i * 0.28, 0, 1, 0.28, (floor * (2 - i)) / 3, WOOD.light)),
      box(-l * 0.24, w * 0.48, floor + 0.5, l * 0.24, 0.06, 1.35, GLASS), box(l * 0.34, w * 0.48, floor + 1, l * 0.13, 0.06, 0.85, GLASS),
      box(l * 0.49, 0, floor + 0.9, 0.06, w * 0.4, 0.95, GLASS),
    ]
  },
  solar_panels: (p) => {
    const [l, w] = [num(p, 'length_m', 3.4), num(p, 'width_m', 1.8)]
    const tilt = Math.min(89, Math.max(0, Number(p.tilt_deg ?? 35) || 0))
    const rise = w * Math.sin((tilt * Math.PI) / 180)
    const run = w * Math.cos((tilt * Math.PI) / 180)
    const middle = 0.5 + rise / 2
    const count = Math.max(1, Math.round(l / 1.1))
    return [
      box(0, 0, middle - 0.02, l, w, 0.04, METAL, { pitch: tilt }),
      ...spread(count, l - l / count).map((r) => box(r, 0.02, middle, l / count - 0.05, w - 0.06, 0.05, '#26364f', { pitch: tilt })),
      ...spread(Math.max(2, Math.ceil(l / 2)), l * 0.8).flatMap((r) => [
        post(r, run * 0.38, -0.3, 0.06, 0.8 + rise * 0.12, METAL), post(r, -run * 0.38, -0.3, 0.06, 0.8 + rise * 0.88, METAL),
      ]),
    ]
  },

  cold_frame: (p) => {
    const [l, w, h] = [num(p, 'length_m', 1.5), num(p, 'width_m', 1), num(p, 'height_m', 0.4)]
    const tilt = (Math.atan2(h * 0.35, w) * 180) / Math.PI
    return [
      box(0, 0, 0, l, w, h * 0.62, WOOD.mid), box(0, -w * 0.47, 0, l, w * 0.06, h * 0.97, WOOD.mid),
      box(0, 0, h * 0.8, l, w * 1.05, 0.03, GLASS, { pitch: tilt }), box(0, 0, h * 0.82, 0.05, w * 1.05, 0.04, WOOD.light, { pitch: tilt }),
    ]
  },
  herb_spiral: (p) => {
    const [d, h] = [num(p, 'diameter_m', 2), num(p, 'height_m', 0.8)]
    const turns = 2.25
    const count = Math.min(90, Math.round((d * 26) / 2) + 14)
    return [
      cone(0, 0, 0, d * 0.98, d * 0.98, h * 1.05, EARTH),
      ...range(count).flatMap((k) => {
        const t = k / count
        const angle = t * turns * Math.PI * 2
        const radius = (d / 2) * (1 - t * 0.88)
        const [r, a] = [radius * Math.sin(angle), radius * Math.cos(angle)]
        const parts = [stone(r, a, h * t * 0.85 - 0.05, 0.24, 0.2, 0.24, k % 3 ? STONE.light : STONE.mid, { yaw: k * 47 })]
        if (k % 4 === 2) parts.push(sphere(r * 0.8, a * 0.8, h * t * 0.85 + 0.08, 0.26, 0.26, 0.24, [LEAF.light, LEAF.mid, '#8d86ad'][(k >> 2) % 3]))
        return parts
      }),
    ]
  },
  mushroom_logs: (p) => {
    const [l, w] = [num(p, 'length_m', 2), num(p, 'width_m', 1)]
    const count = Math.min(60, Math.max(1, Math.round(num(p, 'logs', 8, 1, 200))))
    // Leaning on a rail, bark to the shade.
    return [
      post(-l / 2, -w * 0.2, -0.2, 0.08, 1, WOOD.dark), post(l / 2, -w * 0.2, -0.2, 0.08, 1, WOOD.dark), log(0, -w * 0.2, 0.74, 0.08, l + 0.1, WOOD.dark),
      ...spread(count, l * 0.9).flatMap((r, i) => {
        const side = i % 2 ? 1 : -1
        return [
          post(r, -w * 0.2 + side * 0.24, -0.02, 0.13, 1.05, WOOD.bark, { pitch: -side * 27 }),
          sphere(r + 0.05, -w * 0.2 + side * 0.36, 0.35 + 0.25 * shuffle(i), 0.1, 0.1, 0.05, CANVAS.sand),
        ]
      }),
    ]
  },
  mulch_area: (p) => {
    const [d, h] = [num(p, 'diameter_m', 3), num(p, 'height_m', 1.2)]
    return [cone(0, 0, -0.05, d, d * 0.95, h, '#86643f'), cone(d * 0.16, d * 0.1, -0.05, d * 0.66, d * 0.7, h * 0.72, '#9a7650')]
  },
  wood_store: (p) => {
    const [l, w, h] = [num(p, 'length_m', 3), num(p, 'width_m', 1), num(p, 'height_m', 1.8)]
    const piece = Math.max(0.16, Math.sqrt((l * h) / 150))
    const rows = Math.max(1, Math.floor((h - 0.35) / piece))
    const columns = Math.max(1, Math.floor((l - 0.2) / piece))
    return [
      ...corners(l, w * 0.9).map(([r, a]) => post(r, a, -0.2, 0.1, h + 0.2 + (a > 0 ? 0.12 : -0.06), WOOD.dark)),
      box(0, 0, 0.08, l, w * 0.85, 0.06, WOOD.dark),
      box(0, 0, h + 0.02, l + 0.3, w + 0.4, 0.06, METAL, { pitch: -((Math.atan2(0.18, w) * 180) / Math.PI) }),
      ...range(rows).flatMap((row) => spread(columns, (columns - 1) * piece).map((r, i) =>
        log(r, 0, 0.14 + row * piece, piece * 0.96, w * (0.72 + 0.12 * shuffle(row * 31 + i)), (row + i) % 3 ? WOOD.light : WOOD.mid, 90))),
    ]
  },

  bench: (p) => {
    const [l, w] = [num(p, 'length_m', 1.6), num(p, 'width_m', 0.6)]
    const type = String(p.bench_type ?? 'backrest')
    if (type === 'log') {
      return [log(0, 0, 0.1, 0.42, l, WOOD.bark), box(0, 0, 0.44, l * 0.97, 0.34, 0.04, WOOD.light), ...[-1, 1].map((s) => log(s * l * 0.32, 0, 0, 0.16, 0.5, WOOD.dark, 90))]
    }
    if (type === 'stone') return [box(0, 0, 0.36, l, Math.min(w, 0.5), 0.1, STONE.light), ...[-1, 1].map((s) => box(s * l * 0.34, 0, -0.1, 0.22, Math.min(w, 0.5) * 0.8, 0.46, STONE.mid))]
    const seat = Math.min(w * 0.75, 0.5)
    const legs = [-1, 1].flatMap((s) => [box(s * l * 0.4, seat * 0.36, -0.05, 0.07, 0.07, 0.47, WOOD.dark), box(s * l * 0.4, -seat * 0.36, -0.05, 0.07, 0.07, 0.47, WOOD.dark)])
    const slats = spread(3, seat * 0.7).map((a) => box(0, a, 0.42, l, seat * 0.3, 0.04, WOOD.light))
    if (type === 'plain') return [...legs, ...slats]
    return [
      ...legs, ...slats,
      ...[-1, 1].map((s) => box(s * l * 0.4, -seat * 0.56, 0.4, 0.06, 0.05, 0.5, WOOD.dark, { pitch: -10 })),
      box(0, -seat * 0.54, 0.56, l, 0.03, 0.12, WOOD.light, { pitch: -10 }), box(0, -seat * 0.59, 0.74, l, 0.03, 0.12, WOOD.light, { pitch: -10 }),
    ]
  },
  table: (p) => {
    const [l, w] = [num(p, 'length_m', 2), num(p, 'width_m', 1.6)]
    const type = String(p.table_type ?? 'picnic')
    if (type === 'round') {
      return [
        post(0, 0, 0.7, l * 0.6, 0.05, WOOD.light), post(0, 0, 0, 0.14, 0.7, WOOD.dark),
        ...ring(Math.max(3, Math.round(l * 2)), l * 0.43, (r, a) => [post(r, a, 0, 0.32, 0.44, WOOD.mid)]),
      ]
    }
    const top = type === 'picnic' ? w * 0.48 : w
    const boards = Math.max(2, Math.round(top / 0.16))
    const tabletop = spread(boards, top - top / boards).map((a) => box(0, a, 0.71, l, top / boards - 0.012, 0.04, WOOD.light))
    if (type === 'garden') return [...tabletop, ...corners(l * 0.88, w * 0.8).map(([r, a]) => box(r, a, -0.03, 0.08, 0.08, 0.74, WOOD.dark))]
    return [
      ...tabletop,
      ...[-1, 1].map((s) => box(0, s * w * 0.42, 0.42, l, 0.26, 0.04, WOOD.light)),
      ...[-1, 1].flatMap((s) => [
        box(s * l * 0.36, 0, 0.34, 0.07, w * 0.95, 0.08, WOOD.dark),
        ...[-1, 1].map((q) => box(s * l * 0.36, q * w * 0.24, -0.04, 0.07, 0.09, 0.84, WOOD.dark, { pitch: -q * 24 })),
      ]),
    ]
  },
  fire_pit: (p) => {
    const d = num(p, 'diameter_m', 1.2)
    const count = Math.max(6, Math.min(30, Math.round((Math.PI * d) / 0.26)))
    return [
      post(0, 0, -0.04, d * 0.85, 0.06, '#3a3431'),
      ...ring(count, d * 0.46, (r, a, yaw, i) => [stone(r, a, -0.06, 0.26, 0.2, 0.22 + 0.06 * shuffle(i), i % 2 ? STONE.mid : STONE.dark, { yaw })]),
      ...ring(5, d * 0.13, (r, a, yaw) => [post(r, a, 0.02, 0.07, d * 0.38, WOOD.bark, { pitch: -28, yaw })]),
      cone(0, 0, 0.04, d * 0.2, d * 0.2, d * 0.34, '#e2852f'),
    ]
  },
  oven: (p) => {
    const [l, w] = [num(p, 'length_m', 1.6), num(p, 'width_m', 1.8)]
    const type = String(p.oven_type ?? 'bread')
    if (type === 'barbecue') {
      return [
        box(-l * 0.42, 0, 0, l * 0.14, w * 0.8, 1, '#a4694c'), box(l * 0.42, 0, 0, l * 0.14, w * 0.8, 1, '#a4694c'), box(0, -w * 0.36, 0, l * 0.98, w * 0.12, 1.2, '#a4694c'),
        box(0, 0, 0.62, l * 0.72, w * 0.7, 0.06, '#3a3431'), box(0, 0, 0.86, l * 0.72, w * 0.7, 0.02, METAL),
      ]
    }
    if (type === 'rocket_stove') {
      const d = Math.min(l, w) * 0.6
      return [box(0, 0, 0, d, d, 0.75, '#c08f63'), post(0, -d * 0.1, 0.75, d * 0.5, 0.05, '#3a3431'), box(0, d * 0.5, 0.12, d * 0.36, 0.04, 0.24, '#2f2c29'), box(0, d * 0.72, 0.08, d * 0.4, d * 0.45, 0.05, STONE.mid)]
    }
    const d = Math.min(l, w) * 0.94
    return [
      box(0, 0, 0, l, w, 0.85, STONE.mid), box(0, 0, 0.85, l * 1.04, w * 1.04, 0.07, STONE.light),
      dome(0, -w * 0.02, 0.92, d, d, d * 0.52, '#c99a6b'), box(0, d * 0.44, 0.92, d * 0.4, d * 0.16, d * 0.26, '#2f2c29'),
      post(0, d * 0.22, 0.92 + d * 0.36, 0.2, d * 0.45, '#b5855a'),
    ]
  },
  gathering_circle: (p) => {
    const d = num(p, 'diameter_m', 6)
    const seats = Math.min(80, Math.max(3, Math.round(num(p, 'seats', 12, 1, 200))))
    const type = String(p.seating ?? 'logs')
    const radius = Math.max(0.3, d / 2 - 0.25)
    if (type === 'benches') {
      const count = Math.max(3, Math.ceil(seats / 3))
      const long = Math.max(0.5, ((Math.PI * 2 * radius) / count) * 0.8)
      return ring(count, radius, (r, a, yaw) => [box(r, a, 0.4, long, 0.36, 0.06, WOOD.light, { yaw }), box(r, a, -0.1, long * 0.75, 0.2, 0.5, WOOD.dark, { yaw })])
    }
    const wide = Math.min(0.5, ((Math.PI * 2 * radius) / seats) * 0.85)
    if (type === 'stones') return ring(seats, radius, (r, a, yaw, i) => [stone(r, a, -0.12, wide * 1.15, wide, 0.55 + 0.08 * shuffle(i), i % 2 ? STONE.light : STONE.mid, { yaw })])
    return ring(seats, radius, (r, a) => [post(r, a, -0.08, wide * 0.85, 0.5, WOOD.bark), post(r, a, 0.42, wide * 0.76, 0.012, WOOD.light)])
  },

  swing: (p) => {
    const [l, w, h] = [num(p, 'length_m', 3.2), num(p, 'width_m', 2), num(p, 'height_m', 2.3)]
    const seats = Math.min(10, Math.max(1, Math.round(num(p, 'seats', 2, 1, 20))))
    const lean = (Math.atan2(w / 2, h) * 180) / Math.PI
    const leg = Math.hypot(w / 2, h) + 0.2
    return [
      log(0, 0, h - 0.06, 0.13, l, WOOD.mid),
      ...[-1, 1].flatMap((s) => [-1, 1].map((q) => post(s * l * 0.46, (q * w) / 4, h / 2 - leg / 2 - 0.05, 0.11, leg, WOOD.mid, { pitch: -q * lean }))),
      ...spread(seats, seats === 1 ? 0 : l * 0.92 - l / seats).flatMap((r) => [
        post(r - 0.22, 0, 0.45, 0.02, h - 0.45, '#cbbf9f'), post(r + 0.22, 0, 0.45, 0.02, h - 0.45, '#cbbf9f'), box(r, 0, 0.42, 0.5, 0.2, 0.04, WOOD.dark),
      ]),
    ]
  },
  treehouse: (p) => {
    const [l, w] = [num(p, 'length_m', 2.5), num(p, 'width_m', 2.5)]
    const floor = num(p, 'height_m', 2.5, 0.3, 15)
    const cabin = { l: l * 0.8, w: w * 0.66 }
    const reach = Math.min(0.9, floor * 0.3)
    return [
      ...corners(l * 0.86, w * 0.86).map(([r, a]) => post(r, a, -0.4, 0.16, floor + 0.4, WOOD.bark)),
      box(0, 0, floor, l, w, 0.1, WOOD.light),
      box(0, -w * 0.13, floor + 0.1, cabin.l, cabin.w, 1.6, WOOD.mid), prism(0, -w * 0.13, floor + 1.7, l * 0.95, cabin.w * 1.25, 0.75, WOOD.dark),
      box(-cabin.l * 0.18, w * 0.2, floor + 0.12, 0.6, 0.04, 1.25, WOOD.dark), box(cabin.l * 0.25, w * 0.2, floor + 0.75, 0.45, 0.04, 0.45, GLASS),
      ...spread(5, l * 0.96).map((r) => box(r, w * 0.48, floor + 0.1, 0.05, 0.05, 0.85, WOOD.dark)), box(0, w * 0.48, floor + 0.92, l, 0.07, 0.05, WOOD.light),
      // The ladder, at the end of the balcony.
      ...[-0.2, 0.2].map((s) => post(l / 2 + reach / 2, w * 0.3 + s, 0, 0.06, Math.hypot(floor, reach), WOOD.light, { roll: -(Math.atan2(reach, floor) * 180) / Math.PI })),
      ...range(Math.max(1, Math.floor(floor / 0.32))).map((i) => log(l / 2 + reach * (1 - (i + 1) * 0.32 / floor), w * 0.3, (i + 1) * 0.32, 0.045, 0.4, WOOD.light, 90)),
    ]
  },
  den: (p) => {
    const [d, h] = [num(p, 'diameter_m', 2.5), num(p, 'height_m', 2)]
    const woven = String(p.den_type ?? 'willow') === 'willow'
    const count = Math.max(9, Math.min(40, Math.round((Math.PI * d) / (woven ? 0.28 : 0.4))))
    const lean = (Math.atan2(d / 2, h) * 180) / Math.PI
    const rods = ring(count, d / 4, (r, a, yaw, i) => (i === 0 ? [] : [post(r, a, h / 2 - Math.hypot(d / 2, h) / 2, woven ? 0.05 : 0.09, Math.hypot(d / 2, h) * 1.08, WOOD.bark, { pitch: -lean, yaw })]))
    if (!woven) return rods
    // Living willow, in leaf, its door left open to the front.
    return [...rods, ...range(4).flatMap((row) => {
      const at = d * 0.47 * (1 - (row + 0.5) / 4.6)
      const tufts = Math.max(5, Math.round((Math.PI * 2 * at) / 0.42))
      return ring(tufts, at, (r, a, _yaw, i) => ((i === 0 || i === tufts - 1) && row < 2 ? [] : [sphere(r, a, (h * (row + 0.35)) / 4.4, 0.42, 0.42, h * 0.24, i % 2 ? LEAF.light : LEAF.mid)]))
    })]
  },
  disc_golf: (p) => {
    if (String(p.disc_golf_part ?? 'tee') === 'tee') {
      const [l, w] = [num(p, 'length_m', 1.5), num(p, 'width_m', 3)]
      return [box(0, 0, -0.12, l, w, 0.18, STONE.light), post(l / 2 + 0.25, -w * 0.3, -0.2, 0.09, 1.3, WOOD.mid), box(l / 2 + 0.25, -w * 0.3 + 0.05, 0.75, 0.3, 0.03, 0.3, LEAF.mid)]
    }
    return [
      post(0, 0, -0.2, 0.05, 1.6, METAL), post(0, 0, 0.55, 0.66, 0.04, METAL), post(0, 0, 1.3, 0.56, 0.12, '#e0b53c'),
      ...ring(14, 0.32, (r, a) => [post(r, a, 0.57, 0.012, 0.2, METAL)]),
      ...ring(12, 0.17, (r, a, yaw) => [post(r, a, 0.62, 0.014, 0.7, '#b9bec1', { pitch: 13, yaw })]),
    ]
  },

  nest_box: (p) => {
    const h = num(p, 'height_m', 3, 0.1, 15)
    const type = String(p.nest_type ?? 'tits')
    if (type === 'hedgehog') return [box(0, 0, 0, 0.6, 0.45, 0.32, WOOD.mid), box(0, 0.02, 0.32, 0.7, 0.55, 0.03, WOOD.dark, { pitch: 6 }), box(0.14, 0.225, 0, 0.14, 0.02, 0.14, '#2f2c29'), sphere(-0.1, -0.05, 0.22, 0.75, 0.6, 0.28, LEAF.dark)]
    const [l, w, tall] = type === 'owl' ? [0.75, 0.5, 0.5] : type === 'kestrel' ? [0.5, 0.35, 0.35] : type === 'bats' ? [0.4, 0.12, 0.6] : [0.18, 0.18, 0.3]
    const hole = type === 'robin' || type === 'kestrel'
      ? box(0, w / 2, h + tall * 0.45, l * 0.84, 0.02, tall * 0.42, '#2f2c29')
      : type === 'bats' ? box(0, 0, h - 0.01, l * 0.8, w * 0.5, 0.02, '#2f2c29') : post(0, w / 2, h + tall * 0.55, Math.min(0.13, l * 0.3), 0.02, '#2f2c29', { pitch: 90 })
    return [post(0, -w / 2 - 0.06, -0.3, 0.11, h + tall + 0.35, WOOD.bark), box(0, 0, h, l, w, tall, WOOD.light), box(0, 0.03, h + tall, l * 1.2, w * 1.35, 0.03, WOOD.dark, { pitch: 10 }), hole]
  },
  insect_hotel: (p) => {
    const [l, w, h] = [num(p, 'length_m', 1.2), num(p, 'width_m', 0.4), num(p, 'height_m', 1.6)]
    const foot = Math.min(0.3, h * 0.2)
    const body = h * 0.82 - foot
    const [rows, columns] = [Math.max(2, Math.round(body / 0.4)), Math.max(2, Math.round(l / 0.45))]
    const fills = [WOOD.light, '#b5694a', '#c9b47c', WOOD.bark, STONE.mid]
    return [
      ...[-1, 1].map((s) => box(s * l * 0.46, 0, -0.2, 0.07, w * 0.8, h * 0.82 + 0.2, WOOD.dark)),
      box(0, -w * 0.4, foot, l, 0.03, body, WOOD.dark),
      ...range(rows + 1).map((i) => box(0, 0, foot + (body * i) / rows - 0.015, l, w * 0.86, 0.03, WOOD.dark)),
      ...range(rows * columns).map((i) => box((((i % columns) + 0.5) / columns - 0.5) * l * 0.94, 0, foot + (body * Math.floor(i / columns)) / rows + 0.02, (l * 0.9) / columns - 0.02, w * 0.78, body / rows - 0.05, fills[(i * 3 + Math.floor(i / columns)) % fills.length])),
      prism(0, 0, h * 0.82, l * 1.16, w * 1.6, h * 0.18, '#8a5a44'),
    ]
  },
  wood_pile: (p) => {
    const [l, w, h] = [num(p, 'length_m', 2.5), num(p, 'width_m', 1.5), num(p, 'height_m', 1)]
    const piece = Math.max(0.12, Math.min(0.24, h * 0.24))
    const rows = Math.max(1, Math.round(h / (piece * 0.85)))
    let k = 0
    return range(rows).flatMap((row) => {
      const across = Math.min(14, Math.max(1, Math.round((w / piece) * (1 - row / (rows + 0.6)))))
      return spread(across, (across - 1) * piece).map((a) => {
        k += 1
        return log((shuffle(k) - 0.5) * l * 0.15, a, row * piece * 0.82, piece * (0.8 + 0.35 * shuffle(k + 9)), l * (0.7 + 0.2 * shuffle(k + 5)), k % 3 ? WOOD.bark : WOOD.grey, (shuffle(k + 2) - 0.5) * 18)
      })
    })
  },
  stone_pile: (p) => {
    const [d, h] = [num(p, 'diameter_m', 2), num(p, 'height_m', 0.8)]
    const piece = Math.max(0.18, Math.min(0.45, d * 0.18))
    return [cone(0, 0, -0.05, d * 0.85, d * 0.85, h * 0.92, STONE.dark), ...heap(d, h, piece, (r, a, b, k) => stone(r, a, b - piece * 0.25, piece * (0.9 + 0.5 * shuffle(k)), piece, piece * 0.8, [STONE.light, STONE.mid, STONE.dark][k % 3], { yaw: k * 53 }))]
  },
  perch: (p) => {
    const h = num(p, 'height_m', 4, 0.5, 15)
    return [post(0, 0, -0.4, 0.1, h + 0.4, WOOD.bark), log(0, 0, h - 0.02, 0.06, 0.7, WOOD.mid)]
  },

  animal_shelter: (p) => {
    const [l, w, h] = [num(p, 'length_m', 4), num(p, 'width_m', 3), num(p, 'height_m', 2.3)]
    const tilt = (Math.atan2(h * 0.18, w) * 180) / Math.PI
    // Three walls, open to the side it faces.
    return [
      box(0, -w * 0.48, 0, l, 0.06, h * 0.82, WOOD.mid),
      ...[-1, 1].map((s) => box(s * l * 0.49, 0, 0, 0.06, w * 0.96, h * 0.84, WOOD.mid)),
      ...spread(Math.max(2, Math.ceil(l / 3) + 1), l * 0.97).map((r) => post(r, w * 0.47, 0, 0.14, h * 0.97, WOOD.dark)),
      box(0, 0, h * 0.91, l * 1.08, w * 1.14, 0.07, '#7b4a3a', { pitch: -tilt }),
      box(0, -w * 0.05, 0.01, l * 0.94, w * 0.84, 0.06, '#d4b876'),
    ]
  },
  drinking_trough: (p) => {
    const [l, w] = [num(p, 'length_m', 1.4), num(p, 'width_m', 0.6)]
    return [box(0, 0, -0.03, l, w, 0.55, METAL), box(0, 0, 0.5, l * 0.92, w * 0.84, 0.035, '#7fb0bd')]
  },
  hay_rack: (p) => {
    const [l, w] = [num(p, 'length_m', 2), num(p, 'width_m', 1.2)]
    return [
      ...corners(l, w).map(([r, a]) => post(r, a, -0.1, 0.09, 1.95, WOOD.dark)),
      prism(0, 0, 1.8, l * 1.2, w * 1.3, 0.45, '#7b4a3a'),
      box(0, 0, 0.55, l * 0.9, w * 0.6, 0.85, '#d4b876'), box(0, 0, 0.4, l, w * 0.9, 0.12, WOOD.mid),
      ...[-1, 1].flatMap((s) => spread(Math.max(3, Math.round(l / 0.25)), l * 0.92).map((r) => post(r, s * w * 0.38, 0.5, 0.035, 0.95, WOOD.light, { pitch: s * 12 }))),
    ]
  },
}

/** Those that keep level, on a base where the ground drops away. */
const LEVEL = new Set(['compost_toilet', 'light_dwelling', 'tiny_house', 'living_wagon', 'caravan', 'mobile_home', 'wood_store', 'oven', 'animal_shelter', 'table', 'insect_hotel'])
/** Those whose pieces each stand on their own ground. */
const EACH = new Set(['gathering_circle'])

/** Those drawn as an outline, edged with boards. */
const AROUND = new Set(['nursery_bed', 'sandpit'])

const has = (table: object, kind: string) => Object.prototype.hasOwnProperty.call(table, kind)

/** Does an element of this kind stand in 3D by itself, its mark on the ground no longer needed? */
export function standsInRelief(kind: unknown): boolean {
  return typeof kind === 'string' && (has(MODELS, kind) || has(LINES, kind))
}

/** The volumes of a point element from its card (sizes, kind of bench…), or none for a kind without a model. */
export function furnishingParts(kind: string, properties: Props | null | undefined): Part[] {
  return has(MODELS, kind) ? MODELS[kind](properties ?? {}).slice(0, MAX_PARTS) : []
}

const STEP_RUN = 0.36
const STEP_COLORS: Record<string, string> = { wood: WOOD.mid, stone: STONE.light, brick: '#a4694c', concrete: '#a8a6a0' }

/** A flight of steps: one tread every 36 cm along the line, each on its own ground. */
function treads(p: Props, length: number): Part[] {
  const width = num(p, 'width_m', 1.2)
  const material = String(p.material ?? 'wood')
  const color = STEP_COLORS[material] ?? WOOD.mid
  const count = Math.min(MAX_PARTS / 2, Math.max(1, Math.round(length / STEP_RUN)))
  const run = length / count
  return range(count).flatMap((i) => {
    const ahead = (i + 0.5) * run
    // Wood: a log holds each tread of trodden earth.
    if (material === 'wood') return [box(0, ahead, -0.18, width * 0.94, run, 0.24, '#8d7355'), log(0, ahead - run / 2, -0.06, 0.14, width, color)]
    return [box(0, ahead, -0.18, width, run * 0.97, 0.28, color)]
  })
}

const BRIDGE_WOOD: Record<string, [string, string]> = { larch: ['#b98d5f', '#7b5a3c'], oak: ['#a08763', '#64503a'], grey: ['#aaa598', '#6d675d'] }

/** A stretch of footbridge: boards over two beams, with its railings. */
function bridge(p: Props, length: number): Part[] {
  const width = num(p, 'width_m', 1.2)
  const [boards, frame] = BRIDGE_WOOD[String(p.wood)] ?? BRIDGE_WOOD.larch
  const count = Math.min(180, Math.max(1, Math.round(length / 0.16)))
  const pieces = Math.max(1, Math.ceil(length / 2))
  const sides = p.railing === 'none' ? [] : p.railing === 'one_side' ? [1] : [-1, 1]
  const along = (right: number, bottom: number, wide: number, tall: number, color: string) => box(right, length / 2, bottom, wide, length, tall, color)
  return [
    ...[-1, 1].map((s) => along(s * width * 0.36, -0.06, 0.12, 0.24, frame)),
    ...range(count).map((i) => box(0, ((i + 0.5) * length) / count, 0.18, width, (length / count) * 0.92, 0.04, boards)),
    ...sides.flatMap((s) => [
      ...range(pieces + 1).map((i) => box(s * width * 0.48, (i * length) / pieces, 0, 0.08, 0.08, 1.2, frame)),
      along(s * width * 0.48, 1.2, 0.11, 0.05, boards), along(s * width * 0.48, 0.7, 0.04, 0.08, boards),
    ]),
  ]
}

/** A hammock between its two posts or trees, sagging in the middle. */
function hammock(length: number): Part[] {
  const count = 14
  const sag = Math.min(0.8, length * 0.2)
  const level = (t: number) => 1.45 - sag * 4 * t * (1 - t)
  return [
    post(0, 0, -0.4, 0.14, 2.1, WOOD.bark), post(0, length, -0.4, 0.14, 2.1, WOOD.bark),
    ...range(count).map((i) => {
      const [a, b] = [i / count, (i + 1) / count]
      const cloth = a >= 0.15 && b <= 0.86
      const run = length / count
      const drop = level(a) - level(b)
      return box(0, ((a + b) / 2) * length, (level(a) + level(b)) / 2, cloth ? 0.75 : 0.04, Math.hypot(run, drop) * 1.04, 0.03, cloth ? '#d9825a' : '#cbbf9f', { pitch: (Math.atan2(drop, run) * 180) / Math.PI })
    }),
  ]
}

const LINES: Record<string, { standing: Standing; parts: (p: Props, length: number) => Part[] }> = {
  steps: { standing: 'each', parts: treads },
  footbridge: { standing: 'span', parts: bridge },
  hammock: { standing: 'span', parts: (_p, length) => hammock(length) },
}

/** Boards around an outline, in pieces short enough to follow the ground. */
function edging(length: number, height: number): Part[] {
  const count = Math.min(120, Math.max(1, Math.ceil(length)))
  return range(count).map((i) => box(0, ((i + 0.5) * length) / count, -0.1, 0.05, length / count + 0.03, height + 0.1, WOOD.mid))
}

/** One piece on every spot of a grid laid inside an outline (grid metres), counted from a point. */
function laid(outline: XY[], centre: XY, finest: number, piece: (right: number, ahead: number, step: number, k: number) => Part): Part[] {
  const [xs, ys] = [outline.map((p) => p.x), outline.map((p) => p.y)]
  const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const step = Math.max(finest, Math.sqrt(((east - west) * (south - north)) / 300))
  const parts: Part[] = []
  for (let y = north + step / 2; y < south; y += step) {
    for (let x = west + step / 2; x < east && parts.length < MAX_PARTS; x += step) {
      if (insideRing(x, y, outline)) parts.push(piece(x - centre.x, centre.y - y, step, parts.length))
    }
  }
  return parts
}

const headingBetween = (a: XY, b: XY) => ((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI + 360) % 360

/**
 * The elements of the map that stand in 3D. One rejected, still an AI's
 * draft or taken away stands nowhere. `partsOf` gives a point element's
 * volumes, when a caller knows more kinds than these.
 */
export function furnishings(meta: GridMeta, features: readonly Feature[], partsOf: (kind: string, properties: Props) => Part[] = furnishingParts): Furnishing[] {
  const standing: Furnishing[] = []
  for (const feature of features) {
    if (standing.length >= MAX_FURNISHINGS) break
    const props = feature.properties ?? {}
    const { geometry } = feature
    const kind = typeof props.kind === 'string' ? props.kind : null
    if (!kind || !geometry || (props.status && props.status !== 'active') || typeof props.removed_on === 'string') continue
    const own = { id: String(props.id ?? standing.length), featureId: typeof props.id === 'number' ? props.id : null, kind }
    const place = (p: Position): XY => {
      const { x, y } = toGrid(meta, p)
      return { x, y }
    }

    if (geometry.type === 'Point' && geometry.coordinates.length >= 2) {
      const parts = partsOf(kind, props)
      if (!parts.length) continue
      standing.push({
        ...own, ...place(geometry.coordinates), heading: headingOf(props), parts,
        standing: LEVEL.has(kind) ? 'level' : EACH.has(kind) ? 'each' : 'spot',
        ...(LEVEL.has(kind) && { base: footprintOf('rect', props) }),
      })
    } else if (geometry.type === 'LineString' && has(LINES, kind)) {
      const line = geometry.coordinates.map(place)
      const lengths = line.slice(1).map((p, i) => Math.hypot(p.x - line[i].x, p.y - line[i].y))
      const total = lengths.reduce((sum, l) => sum + l, 0)
      const { standing: how, parts } = LINES[kind]
      let gone = 0
      lengths.forEach((length, i) => {
        if (length < 0.05) return
        standing.push({
          ...own, id: `${own.id}-${i}`, ...line[i], heading: headingBetween(line[i], line[i + 1]), parts: parts(props, length).slice(0, MAX_PARTS), standing: how,
          ...(how === 'span' && { span: { from: line[0], to: line[line.length - 1], start: gone / total, end: (gone + length) / total, length } }),
        })
        gone += length
      })
    } else if (geometry.type === 'Polygon' && AROUND.has(kind) && geometry.coordinates[0]?.length >= 4) {
      const outline = geometry.coordinates[0].map(place)
      outline.slice(1).forEach((to, i) => {
        const from = outline[i]
        const length = Math.hypot(to.x - from.x, to.y - from.y)
        if (length < 0.05) return
        standing.push({ ...own, id: `${own.id}-${i}`, ...from, heading: headingBetween(from, to), parts: edging(length, kind === 'sandpit' ? 0.25 : 0.2), standing: 'each' })
      })
      const inside = kind === 'sandpit'
        ? laid(outline, outline[0], 0.2, (right, ahead, step) => box(right, ahead, -0.1, step * 1.02, step * 1.02, 0.2, '#e0c894'))
        : laid(outline, outline[0], 0.45, (right, ahead, _step, k) => cone(right, ahead, 0, 0.2, 0.2, 0.25 + 0.2 * shuffle(k), k % 2 ? LEAF.light : LEAF.mid))
      standing.push({ ...own, id: `${own.id}-inside`, ...outline[0], heading: 0, parts: inside, standing: 'each' })
    }
  }
  return standing
}

/** Where a part stands on the grid, its element turned to face its heading. */
export function partSpot({ x, y, heading }: Pick<Furnishing, 'x' | 'y' | 'heading'>, [right, ahead]: Part['at']): XY {
  const turn = (heading * Math.PI) / 180
  return { x: x + right * Math.cos(turn) + ahead * Math.sin(turn), y: y + right * Math.sin(turn) - ahead * Math.cos(turn) }
}
