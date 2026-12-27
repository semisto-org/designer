// The rest of the library as volumes in the 3D view: tanks, taps, compost
// bins, pipes and cables, paths, rivers, wet ground… furnishings.ts holds what
// one sits on, plays with or lives in, and the solids both are made of. A line
// stands in short pieces that follow the ground, a surface as what grows or
// lies on it, a path or a river as a ribbon (roadModels.ts). Pure functions,
// no three.js.

import type { Geometry, Position } from 'geojson'
import { gasTankSize, headingOf } from '../map/drawing/footprint.ts'
import { displayGeometry } from '../map/zones/zones.ts'
import { insideRing } from './design.ts'
import { box, cone, dome, furnishingParts, furnishings, log, post, prism, sphere, standsInRelief, stone, WOOD, type Furnishing, type Part } from './furnishings.ts'
import { toGrid, type GridMeta } from './grid.ts'
import type { Road, RoadSurface } from './roads.ts'
import { densified, type XY } from './shapeTool.ts'

type Props = Record<string, unknown>
type Feature = { geometry?: Geometry | null; properties?: Props | null }

const STONE = ['#b9b2a4', '#98917f', '#746e62'] as const
const LEAF = ['#8fa65a', '#6b8745', '#4d6a35'] as const
const [METAL, DARK, CONCRETE, WATER, STRAW, EARTH, BRICK, CREAM] = ['#7d8387', '#2f2c29', '#b3b0a8', '#6fa3b5', '#d4b876', '#6b5340', '#a4694c', '#efe6d2']
/** The colours the networks are marked with on a building site. */
const NETWORK: Record<string, string> = { water: '#2f6fb0', electricity: '#c0392b', gas: '#e0b53c', ethernet: '#5a9a57' }

/** Of one element: its solids, and the pieces its line or surface is cut in. */
const MAX_PIECES = 400
const MAX_FIXTURES = 6000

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
const row = (count: number, step: number) => range(count).map((i) => (i - (count - 1) / 2) * step)
const ring = (count: number, radius: number, piece: (right: number, ahead: number, yaw: number, i: number) => Part[]) =>
  range(count).flatMap((i) => {
    const angle = (i / count) * Math.PI * 2
    return piece(radius * Math.sin(angle), radius * Math.cos(angle), (angle * 180) / Math.PI, i)
  })

// ---- What grows and lies about ---------------------------------------------------

const tuft = (r: number, a: number, height: number, color: string, k = 0): Part[] =>
  range(3).map((i) => cone(r + 0.07 * (i - 1), a + 0.06 * ((i % 2) - 0.5), -0.02, 0.09, 0.09, height * (0.75 + 0.25 * shuffle(k + i)), color, { roll: (i - 1) * 14 }))
const rushes = (r: number, a: number, height: number, k: number): Part[] => [
  ...tuft(r, a, height, LEAF[(k % 2) + 1], k),
  ...(k % 3 ? [] : [post(r + 0.05, a, height * 0.72, 0.045, 0.16, '#6b4a30')]),
]
const flower = (r: number, a: number, k: number): Part[] => [
  post(r, a, 0, 0.02, 0.4, LEAF[1]), sphere(r, a, 0.38, 0.11, 0.11, 0.08, ['#d98cae', '#e0b53c', '#8d86ad', '#f1ece0'][k % 4]),
]
const tree = (r: number, a: number, height: number, k: number): Part[] => [
  post(r, a, -0.2, height * 0.05 + 0.06, height * 0.5, WOOD.bark), sphere(r, a, height * 0.32, height * 0.55, height * 0.55, height * 0.68, LEAF[k % 3]),
]
const puddle = (r: number, a: number, d: number): Part => post(r, a, 0, d, 0.03, WATER)
const drop = (r: number, a: number, bottom: number, size: number, color = NETWORK.water): Part[] => [sphere(r, a, bottom, size, size, size, color), cone(r, a, bottom + size * 0.62, size * 0.82, size * 0.82, size * 0.85, color)]

// ---- Points ------------------------------------------------------------------------

/** A stake with a small painted plate: what one notes on the spot. */
const plate = (color: string, mark: Part[] = []): Part[] => [post(0, -0.03, -0.3, 0.07, 1.6, WOOD.mid), box(0, 0.02, 0.92, 0.42, 0.03, 0.32, CREAM), box(0, 0.015, 0.89, 0.48, 0.025, 0.38, color), ...mark]

/** Season signs, by what they speak of. */
const SIGNS: Array<[RegExp, string, Part[]]> = [
  [/frost|snow/, '#86abc6', [box(0, 0.045, 1.065, 0.22, 0.02, 0.03, '#5c88a8'), ...[60, -60].map((roll) => box(0, 0.045, 1.065, 0.22, 0.02, 0.03, '#5c88a8', { roll }))]],
  [/mist|puddle|waterlogged/, NETWORK.water, [box(0, 0.045, 1.0, 0.26, 0.02, 0.03, NETWORK.water), box(0, 0.045, 1.08, 0.26, 0.02, 0.03, NETWORK.water), box(0, 0.045, 1.16, 0.26, 0.02, 0.03, NETWORK.water)]],
  [/sun|dries|shade/, '#e0a83c', [sphere(0, 0.045, 0.99, 0.17, 0.04, 0.17, '#e0a83c')]],
  [/wind/, METAL, [box(0.02, 0.045, 1.12, 0.26, 0.02, 0.03, METAL), box(-0.03, 0.045, 1.03, 0.2, 0.02, 0.03, METAL)]],
  [/tracks|nest|browsing|pollinators|amphibians/, '#8a5a44', [sphere(0, 0.045, 0.98, 0.13, 0.03, 0.11, '#8a5a44'), ...[-0.09, 0, 0.09].map((r) => sphere(r, 0.045, 1.11, 0.05, 0.03, 0.06, '#8a5a44'))]],
  [/./, LEAF[1], [sphere(0, 0.045, 0.98, 0.14, 0.03, 0.2, LEAF[1], { roll: 35 })]],
]

/** A hand pump, a motor under its lid, a solar pump, a wind pump, a ram. */
function pump(p: Props): Part[] {
  const kind = String(p.pump_power ?? 'electric')
  const slab = box(0, 0, -0.1, 0.8, 0.8, 0.2, CONCRETE)
  if (kind === 'manual') return [slab, post(0, 0, 0.1, 0.16, 0.85, LEAF[2]), post(0, 0, 0.95, 0.2, 0.1, LEAF[2]), box(0, 0.16, 0.72, 0.06, 0.28, 0.06, LEAF[2]), box(0, -0.3, 0.75, 0.05, 0.6, 0.05, DARK, { pitch: -35 })]
  if (kind === 'wind') {
    return [
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([r, a]) => post(r * 0.32, a * 0.32, -0.2, 0.06, 6.2, METAL, { roll: -r * 5, pitch: -a * 5 })),
      ...row(4, 1.4).map((h) => box(0, 0, h + 2.7, 1.05 - (h + 2.1) * 0.17, 1.05 - (h + 2.1) * 0.17, 0.04, METAL)),
      ...range(12).map((i) => box(Math.sin((i * Math.PI) / 6) * 0.6, 0.22, 6.1 + Math.cos((i * Math.PI) / 6) * 0.6 - 0.35, 0.2, 0.02, 0.7, CREAM, { roll: i * 30 })),
      box(0, -0.6, 5.95, 0.03, 0.9, 0.3, BRICK),
    ]
  }
  if (kind === 'ram') return [slab, post(0, -0.12, 0.1, 0.26, 0.6, '#3f6f8f'), dome(0, -0.12, 0.7, 0.26, 0.26, 0.12, '#3f6f8f'), box(0, 0.12, 0.16, 0.14, 0.5, 0.12, DARK), post(0, 0.26, 0.26, 0.1, 0.16, METAL)]
  const motor = [slab, log(0, 0, 0.16, 0.28, 0.42, kind === 'solar' ? '#5a9a57' : '#3f6f8f'), box(0.26, 0, 0.12, 0.14, 0.2, 0.34, DARK), post(-0.2, 0, 0.3, 0.07, 0.35, METAL)]
  return kind === 'solar' ? [...motor, post(0, -0.7, -0.3, 0.08, 1.7, METAL), box(0, -0.7, 1.42, 1.1, 0.75, 0.05, '#26364f', { pitch: 35 })] : motor
}

/** A tank by its capacity: a cube in its cage, a drum above ground, a lid over a buried one. */
function tank(p: Props): Part[] {
  const litres = num(p, 'capacity_l', 5000, 50, 1_000_000)
  const type = String(p.tank_type ?? 'buried')
  if (type === 'ibc') {
    const count = Math.min(12, Math.max(1, Math.round(litres / 1000)))
    return row(count, 1.3).flatMap((r) => [
      box(r, 0, 0, 1.2, 1, 0.14, WOOD.mid), box(r, 0, 0.14, 1.12, 0.92, 0.95, '#dfe4e2'), post(r, 0, 1.09, 0.2, 0.06, DARK), box(r, 0.5, 0.18, 0.1, 0.08, 0.1, DARK),
      ...[0.3, 0.62, 0.94].flatMap((h) => [-1, 1].map((s) => box(r, s * 0.48, h, 1.18, 0.03, 0.03, METAL))),
      ...row(4, 0.38).flatMap((x) => [-1, 1].map((s) => box(r + x, s * 0.49, 0.14, 0.03, 0.03, 0.98, METAL))),
    ])
  }
  const depth = num(p, 'depth_m', type === 'buried' ? 2 : 1.6, 0.3, 6)
  const d = Math.min(14, Math.max(0.6, Math.sqrt((4 * litres) / 1000 / depth / Math.PI)))
  if (type === 'buried') {
    const rise = num(p, 'above_ground_m', 0.12, 0.05, 4)
    return [post(0, 0, -0.15, d, rise + 0.1, '#8d8574'), post(0, 0, rise - 0.06, Math.min(0.75, d * 0.6), 0.12, CONCRETE), box(0, 0, rise + 0.06, 0.18, 0.04, 0.03, DARK), post(d * 0.36, 0, 0, 0.09, rise + 0.55, METAL), post(d * 0.36, 0, rise + 0.52, 0.16, 0.05, DARK)]
  }
  const height = num(p, 'above_ground_m', depth, 0.3, 8)
  if (type === 'masonry' || type === 'self_built') {
    const count = Math.max(8, Math.min(40, Math.round(d * 4)))
    return [
      post(0, 0, -0.2, d, height + 0.1, STONE[1]), post(0, 0, height - 0.1, d * 0.86, 0.03, WATER),
      ...ring(count, d / 2 - 0.06, (r, a, yaw, i) => [box(r, a, height - 0.12, (Math.PI * d) / count, 0.26, 0.16, STONE[i % 3], { yaw })]),
    ]
  }
  return [
    post(0, 0, -0.05, d, height, '#4d6a55'), ...[0.25, 0.5, 0.75].map((t) => post(0, 0, height * t, d * 1.015, 0.05, '#3f5847')),
    cone(0, 0, height - 0.05, d, d, d * 0.1, '#3f5847'), post(d * 0.2, 0, height, 0.4, 0.12, DARK), box(0, d / 2 + 0.05, 0.15, 0.08, 0.16, 0.08, '#e0b53c'),
  ]
}

/** Gas in a white drum on its two feet, or buried: its manhole and, as for a pipe, the paint that says where it lies. */
function gasTank(p: Props): Part[] {
  const { length: l, diameter: d } = gasTankSize(p.capacity_l)
  if (p.tank_type === 'buried') {
    const dashes = (long: number, side: number, yaw: number) => {
      const count = Math.max(2, Math.round(long / 0.5))
      return row(count, long / count).flatMap((t) => [-1, 1].map((s) => (yaw ? box(s * side, t, -0.12, 0.08, (long / count) * 0.6, 0.15, NETWORK.gas) : box(t, s * side, -0.12, (long / count) * 0.6, 0.08, 0.15, NETWORK.gas))))
    }
    return [
      ...dashes(l, d / 2, 0), ...dashes(d, l / 2, 90),
      post(0, 0, -0.2, 0.62, 0.5, '#4f7a4a'), post(0, 0, 0.3, 0.7, 0.07, '#3f6340'), dome(0, 0, 0.37, 0.66, 0.66, 0.08, '#3f6340'), box(0, 0.33, 0.24, 0.12, 0.05, 0.08, DARK),
    ]
  }
  const [white, foot] = ['#f1f1ec', 0.24]
  return [
    log(0, 0, foot, d, l - d / 2, white), ...[-1, 1].map((s) => sphere(s * (l / 2 - d / 4), 0, foot, d / 2, d, d, white)),
    ...[-1, 1].flatMap((s) => [
      box(s * l * 0.27, 0, -0.15, 0.24, d * 0.85, 0.22, CONCRETE),
      ...[-1, 1].map((a) => box(s * l * 0.27, a * d * 0.27, 0.07, 0.1, 0.07, foot + d * 0.12, '#dcdcd4', { pitch: a * -14 })),
      box(s * l * 0.3, 0, foot + d - 0.02, 0.09, 0.03, 0.1, white),
    ]),
    // The valves under their hood, and the hose down to the ground.
    post(l * 0.12, 0, foot + d - 0.06, 0.42, 0.2, white), dome(l * 0.12, 0, foot + d + 0.14, 0.42, 0.42, 0.07, white),
    post(l * 0.12 + 0.3, 0, foot + d - 0.03, 0.05, 0.16, DARK), post(l / 2 + 0.04, 0, -0.1, 0.035, foot + d * 0.6, NETWORK.gas),
  ]
}

function compost(p: Props): Part[] {
  const type = String(p.compost_type ?? 'bins')
  if (type === 'heap') return [cone(0, 0, -0.05, 1.8, 1.5, 0.95, EARTH), cone(0.3, 0.1, -0.05, 1.2, 1.1, 0.7, '#7b6249'), ...ring(9, 0.6, (r, a, _yaw, i) => [box(r, a, 0.2 + 0.2 * shuffle(i), 0.3, 0.05, 0.03, i % 2 ? STRAW : LEAF[1], { yaw: i * 47 })])]
  if (type === 'worm') return [...[0, 1, 2].map((i) => box(0, 0, 0.2 + i * 0.22, 0.6, 0.5, 0.2, i % 2 ? WOOD.light : WOOD.mid)), box(0, 0, 0.86, 0.66, 0.56, 0.05, WOOD.dark), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([r, a]) => box(r * 0.25, a * 0.2, -0.05, 0.06, 0.06, 0.26, WOOD.dark))]
  const bins = Math.min(12, Math.max(1, Math.round(num(p, 'bins', 3, 1, 12))))
  const slats = (r: number, a: number, long: number, yaw: number) => range(5).map((i) => box(r, a, 0.02 + i * 0.2, long, 0.03, 0.15, i % 2 ? WOOD.light : WOOD.mid, { yaw }))
  return [
    ...slats(0, -0.5, bins, 0),
    ...range(bins + 1).flatMap((i) => slats(i - bins / 2, 0, 1, 90)),
    ...range(bins).flatMap((i) => {
      const full = [0.75, 0.5, 0.25][i % 3]
      return [
        ...range(2).map((k) => box(i - (bins - 1) / 2, 0.5, 0.02 + k * 0.2, 0.96, 0.03, 0.15, WOOD.mid)),
        box(i - (bins - 1) / 2, 0, 0, 0.92, 0.92, full, ['#7b6249', EARTH, '#4a3829'][i % 3]), cone(i - (bins - 1) / 2, 0, full, 0.8, 0.8, 0.14, ['#8fa65a', EARTH, '#4a3829'][i % 3]),
      ]
    }),
  ]
}

/** A hen house on its feet, its ramp to the front, as large as its flock asks. */
function poultryHouse(p: Props): Part[] {
  const usual: Record<string, number> = { quails: 0.05, ducks: 0.35, geese: 0.6 }
  const area = Math.min(30, Math.max(0.8, num(p, 'capacity', 6, 1, 500) * (usual[String(p.species)] ?? 0.25)))
  const w = Math.sqrt(area / 1.4)
  const l = w * 1.4
  const h = Math.max(0.8, Math.min(2.1, 0.7 + w * 0.45))
  // Ducks and geese walk in on the level.
  const foot = p.species === 'ducks' || p.species === 'geese' ? 0.08 : 0.4
  return [
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([r, a]) => box(r * l * 0.44, a * w * 0.42, -0.6, 0.09, 0.09, foot + 0.6, WOOD.dark)),
    box(0, 0, foot, l, w, h, WOOD.mid), prism(0, 0, foot + h, l * 1.12, w * 1.25, w * 0.4, '#7b4a3a'),
    box(-l * 0.22, w / 2, foot + 0.04, 0.32, 0.03, 0.42, DARK), box(l * 0.2, w / 2, foot + h * 0.5, l * 0.28, 0.03, h * 0.3, CREAM),
    ...(foot > 0.2 ? [box(-l * 0.22, w / 2 + 0.42, foot / 2 - 0.02, 0.3, 0.95, 0.03, WOOD.light, { pitch: 25 })] : []),
    box(l / 2 + 0.14, -w * 0.1, foot + 0.1, 0.28, w * 0.6, 0.3, WOOD.light),
  ]
}

function fruitStore(p: Props): Part[] {
  const type = String(p.store_type ?? 'cellar')
  if (type === 'fridge') return [box(0, 0, 0, 0.7, 0.7, 1.85, '#e8ebea'), box(0, 0.36, 0.7, 0.68, 0.02, 0.02, METAL), box(0.26, 0.38, 0.95, 0.03, 0.05, 0.5, METAL)]
  if (type === 'cellar') {
    // Dug in, its vault under the turf, its door to the front.
    return [
      dome(0, -0.6, -0.1, 4.4, 4.2, 1.75, LEAF[1]), box(0, 1.35, -0.2, 2, 0.35, 1.95, STONE[1]), box(0, 1.55, 0, 0.95, 0.06, 1.55, WOOD.dark),
      ...[-1, 1].map((s) => box(s * 1.15, 1.75, -0.2, 0.3, 0.9, 1.1, STONE[0], { yaw: s * 20 })), post(0.6, -0.8, 1.4, 0.14, 0.65, METAL),
    ]
  }
  const [l, w, h, wall, roof] = type === 'cold_room' ? [3, 2.4, 2.3, '#e8ebea', METAL] : type === 'barn' ? [6, 4.5, 3, WOOD.mid, '#7b4a3a'] : [3, 2.4, 2.1, WOOD.mid, '#7b4a3a']
  return [
    box(0, 0, 0, l, w, h, wall), type === 'cold_room' ? box(0, 0, h, l * 1.03, w * 1.03, 0.1, roof) : prism(0, 0, h, l * 1.08, w * 1.15, w * 0.4, roof),
    box(0, w / 2, 0, type === 'barn' ? 2.2 : 0.95, 0.05, h * 0.85, type === 'cold_room' ? CONCRETE : WOOD.dark),
    ...(type === 'cold_room' ? [box(l * 0.32, w / 2 + 0.15, h * 0.6, 0.7, 0.3, 0.5, METAL)] : [box(l * 0.32, w / 2, h * 0.45, 0.45, 0.04, 0.45, '#b7d0d3')]),
  ]
}

function gate(p: Props): Part[] {
  const vehicle = p.gate_type === 'vehicle'
  const w = num(p, 'width_m', vehicle ? 3.5 : 1, 0.5, 10)
  const h = vehicle ? 1.2 : 1.1
  const leaves = w > 2.4 ? 2 : 1
  const wide = w / leaves - 0.06
  return [
    ...[-1, 1].map((s) => post(s * (w / 2 + 0.07), 0, -0.4, 0.15, h + 0.65, WOOD.dark)),
    ...row(leaves, w / leaves).flatMap((r, i) => [
      ...[0.12, h * 0.5, h - 0.1].map((b) => box(r, 0, b, wide, 0.05, 0.09, WOOD.light)),
      ...[-1, 1].map((s) => box(r + s * (wide / 2 - 0.05), 0, 0.08, 0.09, 0.06, h, WOOD.light)),
      box(r, 0.03, h * 0.5, Math.hypot(wide * 0.9, h * 0.8), 0.03, 0.08, WOOD.mid, { roll: (i ? 1 : -1) * (Math.atan2(h * 0.8, wide * 0.9) * 180) / Math.PI }),
    ]),
  ]
}

const beehives = (p: Props): Part[] => {
  const count = Math.min(40, Math.round(num(p, 'hives', 1, 1, 100)))
  const across = Math.min(count, 10)
  return range(count).flatMap((i) => {
    const [r, a] = [((i % across) - (across - 1) / 2) * 0.9, -Math.floor(i / across) * 2]
    const paint = ['#e6d9b4', '#b8c9c4', '#dcb87a'][i % 3]
    return [
      ...[-1, 1].map((s) => box(r + s * 0.18, a, -0.05, 0.07, 0.5, 0.35, WOOD.dark)),
      box(r, a + 0.03, 0.3, 0.52, 0.58, 0.05, WOOD.dark), box(r, a, 0.35, 0.46, 0.46, 0.3, paint), box(r, a, 0.66, 0.46, 0.46, 0.17, paint), box(r, a, 0.83, 0.52, 0.52, 0.09, METAL),
      box(r, a + 0.235, 0.36, 0.3, 0.02, 0.03, DARK),
    ]
  })
}

const POINTS: Record<string, (p: Props) => Part[]> = {
  water_tank: tank, gas_tank: gasTank,
  storage_pit: (p) => {
    const depth = num(p, 'depth_m', 2, 0.3, 8)
    const d = Math.min(8, Math.max(1.2, Math.sqrt((4 * num(p, 'capacity_l', 5000, 50, 500_000)) / 1000 / depth / Math.PI)))
    const round = p.pit_origin === 'masonry' || p.pit_origin === 'self_built'
    return round
      ? [post(0, 0, -0.1, d, 0.14, EARTH), ...ring(Math.round(d * 5), d / 2, (r, a, yaw, i) => [stone(r, a, -0.08, 0.62, 0.4, 0.42, STONE[i % 3], { yaw })]), post(0, 0, 0.06, d * 0.8, 0.04, WATER)]
      : [box(0, 0, -0.1, d * 1.1, d * 0.85, 0.24, CONCRETE), box(-d * 0.2, 0, 0.14, 0.7, 0.7, 0.07, METAL), box(-d * 0.2, 0, 0.21, 0.2, 0.04, 0.03, DARK), post(d * 0.36, 0, 0.1, 0.12, 0.7, METAL)]
  },
  downspout: (p) => {
    const d = Math.max(0.08, num(p, 'diameter_mm', 80, 20, 400) / 1000)
    return [post(0, 0, 0.05, d, 2.65, METAL), box(0, 0, 2.62, d * 2.2, d * 2.2, 0.2, METAL), ...[0.6, 1.5, 2.3].map((h) => post(0, 0, h, d * 1.35, 0.04, DARK)), box(0, d * 1.4, 0, d * 1.05, d * 3, d, METAL, { pitch: 20 }), box(0, 0.35, -0.05, 0.4, 0.55, 0.1, CONCRETE)]
  },
  spillway: (p) => {
    const w = num(p, 'width_m', 1, 0.2, 20)
    const lining = String(p.spillway_lining ?? 'stones')
    if (lining === 'pipe') return [box(0, 0, 0, 0.22, 1.6, 0.22, METAL), stone(-0.3, 0.6, -0.1, 0.4, 0.35, 0.3, STONE[1]), stone(0.32, 0.7, -0.1, 0.42, 0.3, 0.32, STONE[0]), puddle(0, 1.1, 0.7)]
    const wings = [-1, 1].flatMap((s) => row(4, 0.42).map((a, i) => stone(s * (w / 2 + 0.12), a, -0.12, 0.42, 0.4, 0.42, lining === 'grass' ? LEAF[i % 2] : STONE[(i + 1) % 3], { yaw: i * 60 })))
    if (lining === 'concrete') return [box(0, 0, -0.1, w, 1.8, 0.14, CONCRETE), ...[-1, 1].map((s) => box(s * (w / 2 + 0.07), 0, -0.1, 0.14, 1.8, 0.4, CONCRETE)), box(0, 0.1, 0.03, w * 0.8, 1.7, 0.03, WATER)]
    if (lining === 'grass') return [...wings, ...row(4, 0.4).flatMap((a, i) => row(Math.min(20, Math.ceil(w / 0.35)), 0.35).flatMap((r, j) => tuft(r, a, 0.14, LEAF[(i + j) % 2], i * 9 + j)))]
    return [...wings, ...range(Math.min(80, Math.ceil(w * 9))).map((i) => stone((shuffle(i) - 0.5) * w, (shuffle(i + 40) - 0.5) * 1.7, -0.13, 0.3, 0.26, 0.2, STONE[i % 3], { yaw: i * 47 })), box(0, 0, 0.02, w * 0.5, 1.7, 0.03, WATER)]
  },
  pump,
  well: () => [
    ...range(3).flatMap((level) => ring(12, 0.6, (r, a, yaw, i) => [box(r, a, -0.1 + level * 0.3, 0.34, 0.24, 0.28, STONE[(i + level) % 3], { yaw: yaw + (level % 2) * 6 })])),
    post(0, 0, 0.2, 1, 0.04, WATER), ...[-1, 1].map((s) => box(s * 0.62, 0, 0.7, 0.1, 0.1, 1.35, WOOD.dark)), log(0, 0, 1.45, 0.12, 1.3, WOOD.mid), post(0.1, 0, 0.95, 0.02, 0.5, STRAW), post(0.1, 0, 0.8, 0.22, 0.24, WOOD.light),
    prism(0, 0, 2.02, 1.7, 1.3, 0.5, '#7b4a3a'),
  ],
  spring: () => [
    ...ring(9, 0.55, (r, a, yaw, i) => (i === 0 ? [] : [stone(r, a, -0.12, 0.45, 0.35, 0.4 + 0.25 * shuffle(i), STONE[i % 3], { yaw })])),
    puddle(0, 0, 0.95), box(0, 0.95, 0, 0.28, 1.1, 0.03, WATER), stone(0, -0.6, -0.1, 0.8, 0.5, 0.8, STONE[1]), sphere(0, 0, -0.05, 0.3, 0.3, 0.16, '#b7d0d3'), ...rushes(-0.7, 0.3, 0.6, 1), ...rushes(0.7, -0.2, 0.5, 3),
  ],
  soakaway: (p) => {
    const d = num(p, 'diameter_m', 1, 0.3, 5)
    return [post(0, 0, -0.1, d, 0.13, STONE[2]), ...range(Math.min(70, Math.ceil(d * d * 28))).map((i) => {
      const [angle, radius] = [i * 2.4, (Math.sqrt((i + 0.5) / Math.min(70, Math.ceil(d * d * 28))) * d) / 2]
      return stone(Math.sin(angle) * radius, Math.cos(angle) * radius, -0.04, 0.17, 0.15, 0.14, STONE[i % 3], { yaw: i * 31 })
    }), post(0, 0, 0, 0.12, 0.35, METAL), post(0, 0, 0.35, 0.16, 0.04, DARK)]
  },
  fountain: () => [
    post(0, 0, -0.1, 1.9, 0.5, STONE[0]), post(0, 0, 0.36, 1.65, 0.03, WATER), post(0, 0, 0.3, 0.26, 0.65, STONE[1]), post(0, 0, 0.92, 0.85, 0.12, STONE[0]), post(0, 0, 1.03, 0.72, 0.02, WATER),
    ...ring(8, 0.26, (r, a, yaw) => [post(r, a, 1.0, 0.03, 0.36, '#c5dbe0', { pitch: 28, yaw })]), post(0, 0, 1.02, 0.05, 0.5, '#c5dbe0'),
  ],
  infiltration_test: (p) => {
    const d = Math.max(0.1, num(p, 'hole_diameter_cm', 30, 5, 200) / 100)
    const rule = [post(d * 0.7, 0, -0.1, 0.03, 0.75, WOOD.light), ...range(5).map((i) => box(d * 0.7, 0.02, 0.1 + i * 0.12, 0.07, 0.02, 0.015, DARK))]
    if (p.method === 'ring') return [...ring(18, d / 2, (r, a, yaw) => [box(r, a, -0.05, (Math.PI * d) / 17, 0.015, 0.25, METAL, { yaw })]), post(0, 0, 0, d * 0.96, 0.12, WATER), ...rule]
    return [post(0, 0, 0, d, 0.03, '#3f5f6b'), ...ring(12, d / 2 + 0.03, (r, a, yaw, i) => [stone(r, a, -0.04, 0.12, 0.1, 0.09, i % 2 ? EARTH : '#7b6249', { yaw })]), cone(-d - 0.15, 0, -0.03, 0.55, 0.5, 0.26, EARTH), ...rule]
  },
  storm_observation: (p) => [...plate(NETWORK.water, drop(0, 0.05, 0.98, 0.13)), puddle(0.5, 0.4, p.muddy ? 0.9 : 0.7), ...(p.muddy ? [post(0.5, 0.4, -0.01, 1.2, 0.03, '#8b6f52')] : [])],
  gate, compost, beehive: beehives, poultry_house: poultryHouse, fruit_store: fruitStore,
  valve: (p) => {
    const color = NETWORK[String(p.network ?? 'water')] ?? NETWORK.water
    return [box(0, 0, -0.1, 0.45, 0.45, 0.14, CONCRETE), post(0, 0, 0.04, 0.09, 0.42, METAL), post(0, 0, 0.46, 0.32, 0.03, color), ...[0, 90].map((yaw) => box(0, 0, 0.49, 0.3, 0.04, 0.02, color, { yaw })), box(0, 0, 0.14, 0.42, 0.11, 0.11, METAL)]
  },
  meter: (p) => {
    const network = String(p.network ?? 'water')
    if (network === 'water') return [box(0, 0, -0.1, 0.65, 0.5, 0.16, CONCRETE), box(0, 0, 0.06, 0.55, 0.4, 0.03, DARK), post(0, 0, 0.09, 0.2, 0.05, NETWORK.water), post(0, 0, 0.14, 0.15, 0.01, CREAM)]
    return [box(0, 0, -0.1, 0.5, 0.3, 0.25, CONCRETE), box(0, 0, 0.15, 0.48, 0.28, 0.95, '#dcd8cc'), box(0, 0.145, 0.68, 0.28, 0.02, 0.28, '#b7d0d3'), box(0, 0.145, 0.25, 0.3, 0.02, 0.1, NETWORK[network] ?? METAL)]
  },
  socket: (p) => {
    const color = p.network === 'ethernet' ? NETWORK.ethernet : NETWORK.electricity
    return [box(0, 0, -0.2, 0.12, 0.1, 1.05, WOOD.dark), box(0, 0.08, 0.6, 0.18, 0.08, 0.24, '#dcd8cc'), box(0, 0.13, 0.67, 0.12, 0.03, 0.12, color, { pitch: -12 }), box(0, 0, 0.84, 0.22, 0.24, 0.03, METAL)]
  },
  tap: (p) => [
    box(0, 0, -0.2, 0.13, 0.13, 1.15, WOOD.dark), post(0, 0.14, 0.78, 0.045, 0.16, '#c9a14a', { pitch: 90 }), post(0, 0.2, 0.68, 0.045, 0.14, '#c9a14a'), box(0, 0.13, 0.9, 0.13, 0.03, 0.03, p.potable === false ? '#c0392b' : NETWORK.water),
    box(0, 0.35, -0.05, 0.6, 0.6, 0.09, STONE[0]), post(0, 0.3, 0.04, 0.28, 0.27, METAL), post(0, 0.3, 0.28, 0.25, 0.01, WATER),
  ],
  note_point: () => plate('#726b9f', range(3).map((i) => box(i === 2 ? -0.05 : 0, 0.045, 1.14 - i * 0.07, i === 2 ? 0.2 : 0.3, 0.015, 0.02, '#726b9f'))),
  point: () => [post(0, 0, -0.3, 0.05, 1.7, WOOD.mid), box(0.21, 0, 1.12, 0.38, 0.02, 0.25, '#c85c43')],
  season_sign: (p) => {
    const [, color, mark] = SIGNS.find(([words]) => words.test(String(p.sign ?? 'leaf'))) as (typeof SIGNS)[number]
    return plate(color, mark)
  },
}

// ---- Lines: short pieces that follow the ground --------------------------------------

/** One piece of a line: how long, how far from its start, its rank. */
type Run = { length: number; from: number; index: number; last: boolean }
type LineModel = { step: number; parts: (p: Props, run: Run) => Part[] }

/** A pipe or a cable: a tube on the ground, or the dashes one paints over what is buried, with a stake now and then. */
function buriedLine(color: string, buried: boolean, diameter: number, run: Run, extras: Part[] = []): Part[] {
  const { length, index, last } = run
  if (!buried) return [box(0, length / 2, 0, diameter, length * 1.02, diameter, color), ...extras]
  const stake = index % 8 === 0 || last ? [box(0, last && index % 8 ? length : 0, -0.1, 0.06, 0.06, 0.55, WOOD.light), box(0, last && index % 8 ? length : 0, 0.33, 0.07, 0.07, 0.12, color)] : []
  return [box(0, length / 2, -0.12, 0.14, length * 0.62, 0.16, color), ...stake]
}
const millimetres = (p: Props, usual: number) => Math.max(0.05, num(p, 'diameter_mm', usual, 5, 1000) / 1000)

const LINES: Record<string, LineModel> = {
  // Tufts and stones along the crest, short strokes down one side as on a map.
  slope_break: { step: 1.2, parts: (_p, { length, index }) => [...tuft(0, length * 0.25, 0.35, LEAF[index % 3], index), ...tuft(0.15, length * 0.75, 0.28, LEAF[(index + 1) % 3], index + 5), ...(index % 2 ? [stone(-0.12, length / 2, -0.12, 0.45, 0.35, 0.36, STONE[index % 3], { yaw: index * 40 })] : [])] },
  gutter: {
    step: 2,
    parts: (p, { length, index }) => {
      const w = num(p, 'width_cm', 12, 5, 60) / 100
      const color = { zinc: '#9aa3a7', pvc: '#dcd8cc', copper: '#a9684a', steel: '#6f777b' }[String(p.material)] ?? '#9aa3a7'
      const eave = 2.55
      return [
        box(0, length / 2, eave, w, length * 1.01, 0.025, color), ...[-1, 1].map((s) => box((s * w) / 2, length / 2, eave, 0.02, length * 1.01, w * 0.6, color)),
        ...(index % 2 ? [] : [post(0, 0, -0.2, 0.05, eave + 0.2, WOOD.grey)]),
      ]
    },
  },
  overflow_pipe: { step: 1.2, parts: (p, run) => buriedLine('#b0703c', p.buried === true, millimetres(p, 110), run) },
  water_pipe: { step: 1.2, parts: (p, run) => buriedLine(p.potable === false ? '#6f8f7a' : NETWORK.water, Number(p.depth_cm ?? 60) > 0, millimetres(p, 32), run) },
  gas_line: { step: 1.2, parts: (p, run) => buriedLine(NETWORK.gas, Number(p.depth_cm ?? 60) > 0, millimetres(p, 40), run) },
  ethernet_line: { step: 1.2, parts: (p, run) => buriedLine(NETWORK.ethernet, p.buried !== false, 0.05, run) },
  irrigation_line: {
    step: 1,
    parts: (p, run) => {
      const { length, index } = run
      const type = String(p.irrigation_type ?? 'drip')
      if (type === 'soaker') return buriedLine('#6b4f3a', false, 0.055, run)
      if (type === 'drip') return buriedLine(DARK, p.buried === true, 0.045, run, [sphere(0, length / 2, 0.01, 0.09, 0.09, 0.05, NETWORK.water)])
      // Sprinklers on their stakes, their ring of drops around them.
      const every = type === 'sprinkler' ? 6 : 2
      const [height, reach] = type === 'sprinkler' ? [0.9, 1.6] : [0.3, 0.6]
      return buriedLine(DARK, p.buried === true, 0.045, run, index % every ? [] : [post(0, 0, 0, 0.03, height, METAL), box(0, 0, height, 0.14, 0.05, 0.05, NETWORK.water), ...ring(8, reach, (r, a) => [sphere(r, a, height * 0.55, 0.06, 0.06, 0.08, '#a9cbd5')]), ...ring(8, reach / 2, (r, a) => [sphere(r, a, height + 0.12, 0.05, 0.05, 0.07, '#a9cbd5')])])
    },
  },
  electric_line: { step: 1.2, parts: (_p, run) => buriedLine(NETWORK.electricity, true, 0.05, run) },
  // The way the water ran: arrows lying on the ground.
  storm_observation: { step: 1.6, parts: (p, { length }) => [box(0, length * 0.3, 0.02, 0.14, length * 0.6, 0.05, p.muddy ? '#8b6f52' : NETWORK.water), cone(0, length * 0.72, 0.045 - length * 0.17, 0.4, 0.07, length * 0.34, p.muddy ? '#8b6f52' : NETWORK.water, { pitch: 90 })] },
  // Stones and rushes along the banks; the water itself is a ribbon.
  river: {
    step: 1.6,
    parts: (p, { length, index }) => {
      const w = num(p, 'width_m', 3, 0.2, 60)
      return [-1, 1].flatMap((s, side) => {
        const k = index * 2 + side
        return [stone(s * (w / 2 + 0.05), shuffle(k) * length, -0.15, 0.35 + 0.3 * shuffle(k + 7), 0.35, 0.35, STONE[k % 3], { yaw: k * 50 }), ...(k % 3 === 0 ? rushes(s * (w / 2 + 0.35), shuffle(k + 3) * length, 0.8, k) : [])]
      })
    },
  },
  // Stepping stones one stride apart; a wood-chip path is held by its logs.
  path: { step: 1.2, parts: pathEdge },
  path_existing: { step: 1.2, parts: pathEdge },
  track: { step: 1.6, parts: (p, { length, index }) => (p.surface === 'paved' ? [] : [-1, 1].flatMap((s) => tuft(s * (num(p, 'width_m', 3, 0.5, 20) / 2 + 0.15), shuffle(index + s) * length, 0.25, LEAF[(index + s + 3) % 3], index))) },
}

function pathEdge(p: Props, { length, index }: Run): Part[] {
  const w = num(p, 'width_m', 1.2, 0.2, 10)
  const surface = String(p.surface ?? 'earth')
  if (surface === 'stepping_stones') {
    const count = Math.max(1, Math.round(length / 0.6))
    return range(count).map((i) => stone((shuffle(index * 3 + i) - 0.5) * w * 0.3, ((i + 0.5) * length) / count, -0.11, 0.52, 0.44, 0.2, STONE[(index + i) % 3], { yaw: (index * 3 + i) * 40 }))
  }
  if (surface === 'wood_chips') return [-1, 1].map((s) => box(s * (w / 2 + 0.05), length / 2, -0.06, 0.1, length * 0.96, 0.17, index % 2 ? WOOD.bark : WOOD.mid))
  if (surface === 'stone' || surface === 'paved') return [-1, 1].map((s) => box(s * (w / 2 + 0.05), length / 2, -0.08, 0.1, length * 0.97, 0.13, STONE[index % 2]))
  return index % 2 ? [] : [-1, 1].flatMap((s) => tuft(s * (w / 2 + 0.12), shuffle(index + s) * length, 0.2, LEAF[(index + s + 3) % 3], index))
}

/** Overhead lines: poles at every bend and in between, the wires sagging from one to the next. */
const overhead = (p: Props) => p.buried === false || (p.buried == null && Number(p.height_m) > 0)
function poles(p: Props) {
  const high = p.voltage === 'high_voltage'
  const medium = p.voltage === 'medium_voltage'
  return { high, wires: high || medium ? 3 : 2, height: num(p, 'height_m', high ? 25 : medium ? 11 : 7, 2, 60), apart: high ? 250 : medium ? 80 : 40, arm: high ? 4 : medium ? 0.9 : 0.35 }
}
function pole(p: Props): Part[] {
  const { high, height, wires, arm } = poles(p)
  const cross = [box(0, 0, height - 0.12, arm * 2 + 0.3, 0.12, 0.12, high ? METAL : WOOD.dark), ...row(wires, (arm * 2) / (wires - 1)).map((r) => post(r, 0, height, 0.12, 0.18, CREAM))]
  if (!high) return [post(0, 0, -0.6, 0.26, height + 0.6, WOOD.dark), ...cross]
  const foot = height * 0.11
  const lean = (Math.atan2(foot * 0.8, height) * 180) / Math.PI
  return [
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([r, a]) => box(r * foot * 0.6, a * foot * 0.6, -0.3, 0.18, 0.18, height + 0.4, METAL, { roll: -r * lean, pitch: -a * lean })),
    ...range(6).map((i) => { const wide = foot * 2 * (1 - (0.8 * (i + 1)) / 7.2); return box(0, 0, (height * (i + 1)) / 7, wide, wide, 0.1, METAL) }), ...cross,
  ]
}
function wires(p: Props, length: number): Part[] {
  const { height, wires: count, arm } = poles(p)
  const pieces = 12
  const sag = Math.min(height * 0.25, length * 0.025)
  const level = (t: number) => height + 0.16 - sag * 4 * t * (1 - t)
  return row(count, (arm * 2) / (count - 1)).flatMap((r) => range(pieces).map((i) => {
    const [a, b] = [i / pieces, (i + 1) / pieces]
    const fall = level(a) - level(b)
    return box(r, ((a + b) / 2) * length, (level(a) + level(b)) / 2, 0.05, Math.hypot(length / pieces, fall) * 1.01, 0.05, DARK, { pitch: (Math.atan2(fall, length / pieces) * 180) / Math.PI })
  }))
}

// ---- Surfaces: what grows or lies on them ----------------------------------------------

/** What stands at one spot of a surface; `edge`: along its outline. */
type Scatter = { step: number; piece: (k: number, right: number, ahead: number, p: Props) => Part[]; edge?: { step: number; piece: (k: number, p: Props) => Part[] } }

const COVERS: Record<string, Scatter> = {
  lawn: { step: 1.1, piece: (k, r, a) => tuft(r, a, 0.1, LEAF[k % 2], k) },
  meadow: { step: 0.9, piece: (k, r, a) => (k % 4 ? tuft(r, a, 0.45, k % 3 ? LEAF[0] : STRAW, k) : flower(r, a, k)) },
  woodland: { step: 5, piece: (k, r, a) => tree(r, a, 8 + 6 * shuffle(k), k) },
  // Only its grass: its trees are plants, each drawn where it stands. Trees made
  // up here would pass for real ones that the plan does not know.
  orchard: { step: 1.1, piece: (k, r, a) => tuft(r, a, 0.1, LEAF[k % 2], k) },
  crop: { step: 0.8, piece: (k, r, a) => [post(r, a, 0, 0.03, 0.6, STRAW), sphere(r, a, 0.55, 0.08, 0.08, 0.2, STRAW), ...tuft(r + 0.15, a, 0.5, STRAW, k)] },
  vegetable_garden: { step: 1, piece: (k, r, a) => [box(r, a, -0.05, 0.98, 0.6, 0.17, EARTH), ...[-0.3, 0, 0.3].map((x) => (k % 3 === 0 ? sphere(r + x, a, 0.1, 0.26, 0.26, 0.2, LEAF[0]) : k % 3 === 1 ? cone(r + x, a, 0.1, 0.14, 0.14, 0.36, LEAF[1]) : sphere(r + x, a, 0.1, 0.2, 0.2, 0.24, '#7c6a86')))] },
  fallow: { step: 1.2, piece: (k, r, a) => (k % 3 ? tuft(r, a, 0.7, k % 2 ? STRAW : LEAF[0], k) : [sphere(r, a, -0.1, 0.8, 0.7, 0.65, LEAF[2])]) },
  bare: { step: 0.9, piece: (k, r, a) => [stone(r, a, -0.07, 0.22, 0.18, 0.15, k % 3 ? EARTH : STONE[1], { yaw: k * 40 })] },
}

const SURFACES: Record<string, (p: Props) => Scatter> = {
  wet_area: () => ({ step: 0.9, piece: (k, r, a) => (k % 6 === 2 ? [puddle(r, a, 0.6 + 0.3 * shuffle(k))] : rushes(r, a, 0.6 + 0.3 * shuffle(k), k)) }),
  land_cover: (p) => COVERS[String(p.cover)] ?? COVERS.meadow,
  grass_strip: (p) => (p.cover === 'lawn' ? COVERS.lawn : { ...COVERS.meadow, step: 0.7 }),
  rain_garden: () => ({
    step: 0.75,
    piece: (k, r, a) => (k % 5 === 0 ? [puddle(r, a, 0.5)] : k % 5 === 1 ? flower(r, a, k) : rushes(r, a, 0.55 + 0.25 * shuffle(k), k)),
    edge: { step: 0.5, piece: (k) => [stone(0, 0.25, -0.1, 0.48, 0.36, 0.3, STONE[k % 3], { yaw: k * 35 })] },
  }),
  lagoon: (p) => (p.lagoon_type === 'lagoon_ponds'
    ? { step: 1.6, piece: (k, r, a) => (k % 5 ? [] : rushes(r, a, 0.9, k)), edge: { step: 0.9, piece: (k) => (k % 2 ? rushes(0, 0.4, 1, k) : [stone(0, 0.4, -0.1, 0.5, 0.4, 0.3, STONE[k % 3])]) } }
    // Reeds in their gravel bed, held by boards.
    : { step: 0.55, piece: (k, r, a) => [...rushes(r, a, 1.3 + 0.4 * shuffle(k), k), stone(r + 0.2, a + 0.1, -0.05, 0.14, 0.12, 0.1, STONE[k % 3])], edge: { step: 1, piece: () => [box(0, 0.5, -0.15, 0.08, 1.03, 0.45, WOOD.mid)] } }),
  storage_pit: () => ({ step: 4, piece: () => [], edge: { step: 0.6, piece: (k) => [stone(0, 0.3, -0.1, 0.62, 0.42, 0.5, STONE[k % 3], { yaw: k * 12 })] } }),
  storm_observation: (p) => ({ step: 1.1, piece: (k, r, a) => [post(r, a, 0, 0.9 + 0.5 * shuffle(k), 0.03, p.muddy ? '#8b6f52' : WATER)] }),
}

/** The colour laid on the ground under what stands on a surface, and how strongly. */
export function groundTint(kind: unknown, properties: Props | null | undefined): { color: string; alpha: number } | null {
  const p = properties ?? {}
  const surface = { earth: '#8b7355', grass: '#7f9a55', gravel: '#b5ae9f', paved: '#9b958a' }
  switch (kind) {
    case 'wet_area': return { color: '#4f7f78', alpha: 0.35 }
    case 'land_cover': return p.cover === 'bare' || p.cover === 'vegetable_garden' ? { color: '#7b6249', alpha: 0.55 } : p.cover === 'crop' ? { color: STRAW, alpha: 0.4 } : { color: LEAF[1], alpha: 0.3 }
    case 'grass_strip': return { color: LEAF[0], alpha: 0.45 }
    case 'rain_garden': return { color: '#4f6f58', alpha: 0.5 }
    case 'lagoon': return p.lagoon_type === 'lagoon_ponds' ? { color: '#4a7d8c', alpha: 0.75 } : { color: '#9a9484', alpha: 0.6 }
    case 'storage_pit': return { color: '#4a7d8c', alpha: 0.7 }
    case 'water_tank': return { color: '#8d8574', alpha: 0.4 }
    case 'storm_observation': return { color: p.muddy ? '#8b6f52' : NETWORK.water, alpha: 0.4 }
    case 'parking': return { color: surface[String(p.surface) as keyof typeof surface] ?? surface.gravel, alpha: 0.75 }
    case 'playground': return { color: '#b58a5c', alpha: 0.65 }
    default: return null
  }
}

const headingBetween = (a: XY, b: XY) => ((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI + 360) % 360
const between = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y)

/** A surface seen along its longest side: its middle, where that side heads, how long and deep it is. */
export function framed(outline: readonly XY[]): { centre: XY; heading: number; length: number; width: number } {
  let [from, to] = [outline[0], outline[1]]
  outline.slice(1).forEach((p, i) => { if (between(outline[i], p) > between(from, to)) [from, to] = [outline[i], p] })
  const long = between(from, to) || 1
  const [ux, uy] = [(to.x - from.x) / long, (to.y - from.y) / long]
  const along = outline.map((p) => p.x * ux + p.y * uy)
  const across = outline.map((p) => -p.x * uy + p.y * ux)
  const [a, b, c, d] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)]
  const [m, n] = [(a + b) / 2, (c + d) / 2]
  // Its front is the long side: it faces a quarter turn from it.
  return { centre: { x: m * ux - n * uy, y: m * uy + n * ux }, heading: (headingBetween(from, to) + 270) % 360, length: b - a, width: d - c }
}

/** Spots of a surface, on a grid widened so as never to have too many. */
function spots(outline: readonly XY[], step: number): XY[] {
  const { centre, heading, length, width } = framed(outline)
  const wide = Math.max(step, Math.sqrt((length * width) / MAX_PIECES))
  const turn = (heading * Math.PI) / 180
  const found: XY[] = []
  let k = 0
  for (let a = -width / 2 + wide / 2; a < width / 2; a += wide) {
    for (let r = -length / 2 + wide / 2; r < length / 2; r += wide) {
      k += 1
      const [right, ahead] = [r + (shuffle(k) - 0.5) * wide * 0.35, a + (shuffle(k + 0.5) - 0.5) * wide * 0.35]
      const spot = { x: centre.x + right * Math.cos(turn) + ahead * Math.sin(turn), y: centre.y + right * Math.sin(turn) - ahead * Math.cos(turn) }
      if (insideRing(spot.x, spot.y, outline as XY[])) found.push(spot)
    }
  }
  return found.length || outline.length < 3 ? found : [centre]
}

/** A slide, a climbing frame and a spring horse, as far as there is room. */
function playground(length: number, width: number): Part[] {
  const slide = [
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([r, a]) => box(r * 0.5, a * 0.5, -0.3, 0.1, 0.1, 2.9, WOOD.mid)), box(0, 0, 1.4, 1.1, 1.1, 0.08, WOOD.light), prism(0, 0, 2.6, 1.4, 1.4, 0.6, '#c85c43'),
    box(0, 1.65, 0.75, 0.55, 2.7, 0.05, '#d9a83f', { pitch: 30 }), ...[-1, 1].map((s) => box(s * 0.28, 1.65, 0.8, 0.04, 2.7, 0.16, WOOD.dark, { pitch: 30 })), ...range(5).map((i) => box(0, -0.6 - (4 - i) * 0.1, 0.22 + i * 0.26, 0.7, 0.08, 0.05, WOOD.dark)),
  ]
  const horse = (r: number, a: number, color: string) => [post(r, a, 0, 0.18, 0.4, METAL), box(r, a, 0.4, 0.18, 0.75, 0.3, color), box(r, a + 0.33, 0.6, 0.14, 0.2, 0.45, color), box(r, a + 0.2, 0.85, 0.42, 0.04, 0.04, DARK)]
  const logs = range(5).map((i) => post(-length * 0.32 + i * 0.5, -width * 0.28, -0.3, 0.3, 0.5 + 0.15 * (i % 3), i % 2 ? WOOD.bark : WOOD.mid))
  if (length < 4 || width < 4) return horse(0, 0, '#c85c43')
  return [...slide, ...horse(-length * 0.32, width * 0.15, '#5b8f8a'), ...horse(-length * 0.32 + 1.1, width * 0.2, '#d9a83f'), ...(length > 6 ? logs : [])]
}

// ---- Everything together -----------------------------------------------------------------

const has = (table: object, kind: string) => Object.prototype.hasOwnProperty.call(table, kind)
/** Those that keep level on a slope, on a base. */
const LEVEL = new Set(['fruit_store', 'water_tank', 'storage_pit', 'fountain', 'compost'])

/** The ground such an element covers, read from its solids; a heap or a turfed cellar lies on the slope itself. */
function levelBase(kind: string, props: Props, parts: readonly Part[]): Furnishing['base'] | null {
  if (!LEVEL.has(kind) || props.compost_type === 'heap' || (kind === 'fruit_store' && String(props.store_type ?? 'cellar') === 'cellar')) return null
  const reach = (axis: 0 | 1) => 2 * Math.max(...parts.map((p) => Math.abs(p.at[axis]) + p.size[axis] / 2))
  const [widest] = [...parts].sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])
  const round = widest.shape === 'cylinder'
  return { length: round ? widest.size[0] : reach(0), width: round ? widest.size[1] : reach(1), round }
}
/** Surfaces made in one piece, on their own frame. */
const FRAMED = new Set(['water_tank', 'parking', 'playground'])
const RIBBONS = new Set(['path', 'path_existing', 'track', 'river'])

/** Does this element have its model here, so that its flat mark can go? */
export function hasModel(kind: unknown, geometry?: Geometry | null): boolean {
  if (standsInRelief(kind)) return true
  if (typeof kind !== 'string') return false
  switch (geometry?.type) {
    case 'Point': return has(POINTS, kind)
    case 'LineString': return has(LINES, kind)
    case 'Polygon': return has(SURFACES, kind) || FRAMED.has(kind)
    default: return false
  }
}

/** The volumes of any point element of the library, from its card; none for a kind drawn otherwise. */
export function pointParts(kind: string, properties: Props | null | undefined): Part[] {
  return has(POINTS, kind) ? POINTS[kind](properties ?? {}).slice(0, MAX_PIECES) : furnishingParts(kind, properties)
}

const placed = (meta: GridMeta) => (p: Position): XY => {
  const { x, y } = toGrid(meta, p)
  return { x, y }
}
const shown = (props: Props) => (!props.status || props.status === 'active') && typeof props.removed_on !== 'string'

/** The pieces a line is cut in: about `step` long, longer when there would be too many. */
function pieces(line: readonly XY[], step: number): Array<{ from: XY; to: XY; run: Run }> {
  const total = line.slice(1).reduce((sum, p, i) => sum + between(line[i], p), 0)
  const points = densified([...line], Math.max(step, total / MAX_PIECES))
  let gone = 0
  return points.slice(1).flatMap((to, i) => {
    const from = points[i]
    const length = between(from, to)
    if (length < 0.02) return []
    const run = { length, from: gone, index: i, last: i === points.length - 2 }
    gone += length
    return [{ from, to, run }]
  })
}

/** Every element of the library that stands in 3D: the furnishings, and the rest of the map's elements. */
export function fixtures(meta: GridMeta, features: readonly Feature[]): Furnishing[] {
  const standing = furnishings(meta, features)
  const place = placed(meta)
  for (const feature of features) {
    if (standing.length >= MAX_FIXTURES) break
    const props = feature.properties ?? {}
    const kind = typeof props.kind === 'string' ? props.kind : null
    if (!kind || !feature.geometry || !shown(props)) continue
    const own = { id: `f${String(props.id ?? standing.length)}`, featureId: typeof props.id === 'number' ? props.id : null, kind }
    const geometry = (displayGeometry(feature as never) as Geometry | null) ?? feature.geometry

    if (geometry.type === 'Point' && has(POINTS, kind)) {
      const parts = pointParts(kind, props)
      const base = levelBase(kind, props, parts)
      standing.push({ ...own, ...place(geometry.coordinates), heading: headingOf(props), parts, standing: base ? 'level' : 'spot', ...(base && { base }) })
    } else if (geometry.type === 'LineString' && kind === 'electric_line' && overhead(props)) {
      standing.push(...overheadLine(own, geometry.coordinates.map(place), props))
    } else if (geometry.type === 'LineString' && has(LINES, kind)) {
      const { step, parts } = LINES[kind]
      for (const { from, to, run } of pieces(geometry.coordinates.map(place), step)) {
        const solids = parts(props, run)
        if (solids.length) standing.push({ ...own, id: `${own.id}-${run.index}`, ...from, heading: headingBetween(from, to), parts: solids, standing: 'span', span: { from, to, start: 0, end: 1, length: run.length } })
      }
    } else if (geometry.type === 'Polygon' && geometry.coordinates[0]?.length >= 4) {
      const outline = geometry.coordinates[0].map(place)
      if (FRAMED.has(kind)) standing.push(...inFrame(own, outline, props))
      if (!has(SURFACES, kind)) continue
      const { step, piece, edge } = SURFACES[kind](props)
      const [origin] = outline
      standing.push({ ...own, ...origin, heading: 0, parts: spots(outline, step).flatMap((p, k) => piece(k, p.x - origin.x, origin.y - p.y, props)), standing: 'each' })
      if (edge) standing.push(...along(own, outline, edge.step, (k) => edge.piece(k, props)))
    }
  }
  return standing
}

type Own = Pick<Furnishing, 'id' | 'featureId' | 'kind'>

/** The same piece all around an outline. */
function along(own: Own, outline: readonly XY[], step: number, piece: (k: number, length: number) => Part[]): Furnishing[] {
  return pieces(outline, step).map(({ from, to, run }) => ({ ...own, id: `${own.id}-e${run.index}`, ...from, heading: headingBetween(from, to), parts: piece(run.index, run.length), standing: 'each' as const }))
}

function overheadLine(own: Own, line: readonly XY[], props: Props): Furnishing[] {
  const { apart } = poles(props)
  const feet = densified([...line], apart)
  return feet.flatMap((from, i): Furnishing[] => {
    const to = feet[i + 1]
    const heading = to ? headingBetween(from, to) : headingBetween(feet[i - 1] ?? from, from)
    const foot: Furnishing = { ...own, id: `${own.id}-p${i}`, ...from, heading, parts: pole(props), standing: 'spot' }
    if (!to) return [foot]
    const length = between(from, to)
    return length < 0.05 ? [foot] : [foot, { ...own, id: `${own.id}-w${i}`, ...from, heading, parts: wires(props, length), standing: 'span', span: { from, to, start: 0, end: 1, length } }]
  })
}

/** What is made of one piece on a surface: a tank to its outline, the bays of a car park, the games of a playground. */
function inFrame(own: Own, outline: readonly XY[], props: Props): Furnishing[] {
  const { centre, heading, length, width } = framed(outline)
  const base = { length, width, round: false }
  if (own.kind === 'playground') {
    return [
      { ...own, ...centre, heading, parts: playground(length, width), standing: 'each' },
      ...along(own, outline, 1.5, (k, long) => [box(0, long / 2, -0.1, 0.2, long * 0.98, 0.32, k % 2 ? WOOD.bark : WOOD.mid)]),
    ]
  }
  if (own.kind === 'parking') {
    // One bay each 2.5 m, both sides of the lane when there is the depth for it.
    const wanted = Math.round(num(props, 'spaces', 200, 1, 200))
    const across = Math.max(1, Math.floor(length / 2.5))
    const rows = width >= 15 ? [-1, 1] : [-1]
    const bay = Math.min(5, width)
    const bays = rows.flatMap((side) => row(across, 2.5).map((r) => ({ r, side }))).slice(0, Math.min(wanted, 120))
    const inside = (r: number, a: number) => {
      const turn = (heading * Math.PI) / 180
      return insideRing(centre.x + r * Math.cos(turn) + a * Math.sin(turn), centre.y + r * Math.sin(turn) - a * Math.cos(turn), outline as XY[])
    }
    return [{
      ...own, ...centre, heading, standing: 'each', parts: bays.flatMap(({ r, side }) => {
        const edge = side * (width / 2 - 0.5)
        if (!inside(r, edge)) return []
        const lane = range(4).flatMap((i) => [-1.25, 1.25].map((s) => box(r + s, side * (width / 2 - 0.3 - ((i + 0.5) * bay) / 4), -0.1, 0.1, bay / 4, 0.14, '#ece7da')))
        return [log(r, edge, 0, 0.2, 1.7, WOOD.mid), ...lane]
      }),
    }]
  }
  // A tank drawn to its outline: its walls or its slab, level.
  const buried = String(props.tank_type ?? 'buried') === 'buried'
  const rise = num(props, 'above_ground_m', buried ? 0.15 : num(props, 'depth_m', 1.6, 0.3, 6), 0.05, 8)
  const xs = outline.slice(0, -1)
  const radii = xs.map((p) => between(centre, p))
  const round = xs.length >= 8 && Math.max(...radii) - Math.min(...radii) < Math.max(...radii) * 0.12
  const solid = (l: number, w: number, bottom: number, height: number, color: string) => (round ? post(0, 0, bottom, l, height, color) : box(0, 0, bottom, l, w, height, color))
  return [{
    ...own, ...centre, heading, standing: 'level', base: { ...base, round },
    parts: [
      solid(length, width, -0.1, rise + 0.1, buried ? CONCRETE : STONE[1]),
      ...(buried ? [post(0, 0, rise, Math.min(0.75, width * 0.5), 0.1, METAL)] : [solid(length * 0.94, width * 0.94, rise - 0.02, 0.05, WATER)]),
    ],
  }]
}

// ---- Paths, tracks and rivers: a ribbon on the ground --------------------------------------

const RIBBON_SURFACES: Record<string, RoadSurface> = { earth: 'path', grass: 'mown', gravel: 'gravel', wood_chips: 'chips', paved: 'paved', stone: 'paved' }

/** The ribbons laid on the ground, at their width and in their material. */
export function ribbons(meta: GridMeta, features: readonly Feature[]): Road[] {
  const place = placed(meta)
  let node = -1
  return features.flatMap((feature): Road[] => {
    const props = feature.properties ?? {}
    const kind = String(props.kind)
    if (!RIBBONS.has(kind) || !shown(props) || !feature.geometry) return []
    const geometry = (displayGeometry(feature as never) as Geometry | null) ?? feature.geometry
    if (geometry.type !== 'LineString' || props.surface === 'stepping_stones') return []
    const line = geometry.coordinates.map(place)
    const total = line.slice(1).reduce((sum, p, i) => sum + between(line[i], p), 0)
    if (total < 0.1) return []
    const points = densified(line, Math.max(1, total / 2000)).filter((p, i, all) => i === 0 || between(all[i - 1], p) > 0.01)
    let gone = 0
    const metres = points.map((p, i) => (gone += i ? between(points[i - 1], p) : 0))
    const river = kind === 'river'
    const width = num(props, 'width_m', river ? 3 : kind === 'track' ? 3 : 1.2, 0.2, 60)
    const surface: RoadSurface = river ? (props.permanent === false ? 'gravel' : 'water')
      : props.surface == null || props.surface === 'earth' ? (kind === 'track' ? 'ruts' : 'path') : RIBBON_SURFACES[String(props.surface)] ?? 'path'
    return [{
      id: `f${String(props.id)}`, kind, surface, points, along: metres, half: points.map(() => width / 2),
      spec: { width, rank: river ? 0 : kind === 'track' ? 2 : 1, surface, marks: 'none', speed: 0 },
      start: node--, end: node--, nodes: [], oneway: 0, maxspeed: null, bridge: false,
    }]
  })
}
