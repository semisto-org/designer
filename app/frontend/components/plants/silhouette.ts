// The adult plant drawn to scale beside a person, with its roots under the
// ground line, for the species sheet and a plant's sheet on the map
// (« À taille adulte », Eric's Caragana sheet, Michael 2026-12-04: the adult
// alone). Pure geometry in metres, no React: PlantSilhouette.tsx draws it.
// The crown follows the catalogue's height, spread and crown form; the roots
// are a scheme of their type (pivotante, traçante…), not a measure.

import type { Strata } from '@/types/plants'

export const PERSON_M = 1.75

export type SilhouetteInput = {
  strata: Strata
  plantType: string | null
  heightM: number | null
  spreadM: number | null
  crownForm: string | null
  rootSystem: string | null
}

export type RootShape = 'taproot' | 'deep' | 'fibrous' | 'spreading' | 'shallow' | 'unknown'

export type Silhouette = {
  height: number
  spread: number
  /** The crown's drawing: wash outlines and ink lines (trunks, stems), y up from the ground, x from the plant's axis. */
  wash: string[]
  ink: string[]
  roots: { shape: RootShape; depth: number; width: number; lines: string[] }
  /** The frame to show, in metres: x from left, y from the bottom (the roots' tip). */
  box: { left: number; right: number; top: number; bottom: number }
  personX: number
}

const ROOTS: readonly RootShape[] = ['taproot', 'deep', 'fibrous', 'spreading', 'shallow']
const LOW_STRATA: readonly Strata[] = ['herbaceous', 'ground_cover', 'root', 'aquatic']

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const f = (n: number) => Number(n.toFixed(3))

/** A closed ellipse as an SVG path (y up: callers flip). */
function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M ${f(cx - rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)} Z`
}

function crown(input: SilhouetteInput, h: number, s: number): { wash: string[]; ink: string[] } {
  const half = s / 2
  if (input.strata === 'vine') {
    // A climber up its post: the post, and leaves along it.
    const leaves = Array.from({ length: 5 }, (_, k) => ellipse((k % 2 ? 1 : -1) * half * 0.35, h * (0.25 + k * 0.16), half * 0.55, h * 0.1))
    return { wash: leaves, ink: [`M 0 0 L 0 ${f(h)}`, `M ${f(-half * 0.2)} ${f(h * 0.1)} Q ${f(half * 0.4)} ${f(h * 0.5)} ${f(-half * 0.1)} ${f(h * 0.95)}`] }
  }
  if (LOW_STRATA.includes(input.strata)) {
    // A tuft: a low dome with a few stems.
    const stems = [-0.6, -0.25, 0.1, 0.45].map((x) => `M ${f(x * half)} 0 L ${f(x * half * 1.3)} ${f(h * 0.85)}`)
    return { wash: [`M ${f(-half)} 0 Q ${f(-half)} ${f(h * 1.15)} 0 ${f(h)} Q ${f(half)} ${f(h * 1.15)} ${f(half)} 0 Z`], ink: stems }
  }
  const form = input.crownForm ?? (input.strata === 'shrub' ? 'multi_stem' : 'round')
  const clear = input.strata === 'shrub' || form === 'multi_stem' ? h * 0.12 : h * (form === 'conical' ? 0.12 : 0.3)
  const ch = h - clear
  const trunk = `M 0 0 L 0 ${f(clear + ch * 0.35)}`
  switch (form) {
    case 'columnar':
      return { wash: [ellipse(0, clear + ch / 2, Math.min(half, h * 0.16), ch / 2)], ink: [trunk] }
    case 'conical':
      return { wash: [`M ${f(-half)} ${f(clear)} L 0 ${f(h)} L ${f(half)} ${f(clear)} Q 0 ${f(clear - ch * 0.08)} ${f(-half)} ${f(clear)} Z`], ink: [`M 0 0 L 0 ${f(h * 0.9)}`] }
    case 'spreading':
      return { wash: [ellipse(0, clear + ch * 0.45, half, ch * 0.45)], ink: [trunk, `M 0 ${f(clear)} L ${f(-half * 0.5)} ${f(clear + ch * 0.4)}`, `M 0 ${f(clear)} L ${f(half * 0.55)} ${f(clear + ch * 0.35)}`] }
    case 'weeping': {
      const drops = [-0.8, -0.4, 0.4, 0.8].map((x) => `M ${f(x * half)} ${f(clear + ch * 0.7)} Q ${f(x * half * 1.08)} ${f(clear + ch * 0.3)} ${f(x * half)} ${f(clear * 0.6)}`)
      return { wash: [`M ${f(-half)} ${f(clear * 0.6)} Q ${f(-half * 1.1)} ${f(h)} 0 ${f(h)} Q ${f(half * 1.1)} ${f(h)} ${f(half)} ${f(clear * 0.6)} Z`], ink: [trunk, ...drops] }
    }
    case 'multi_stem': {
      const stems = [-0.35, -0.1, 0.15, 0.4].map((x) => `M ${f(x * half * 0.4)} 0 L ${f(x * half)} ${f(clear + ch * 0.55)}`)
      return { wash: [ellipse(0, clear + ch * 0.5, half, ch * 0.5)], ink: stems }
    }
    default:
      return { wash: [ellipse(0, clear + ch / 2, half, ch / 2)], ink: [trunk] }
  }
}

/** The roots as a scheme of their type, under the ground (negative y). */
function roots(shape: RootShape, h: number, s: number): { depth: number; width: number; lines: string[] } {
  const depth = shape === 'taproot' ? clamp(h * 0.35, 0.5, 4)
    : shape === 'deep' ? clamp(h * 0.4, 0.6, 5)
      : shape === 'fibrous' ? clamp(h * 0.22, 0.3, 1.5)
        : shape === 'spreading' ? clamp(h * 0.15, 0.3, 1.2)
          : shape === 'shallow' ? clamp(h * 0.1, 0.2, 0.6)
            : clamp(h * 0.2, 0.3, 1.5)
  const width = shape === 'taproot' ? s * 0.5 : shape === 'deep' ? s * 0.9 : shape === 'fibrous' ? s * 0.8
    : shape === 'spreading' ? s * 1.5 : shape === 'shallow' ? s * 1.2 : s * 0.8
  const w = width / 2
  const lines: string[] = []
  if (shape === 'taproot') {
    lines.push(`M 0 0 Q ${f(w * 0.08)} ${f(-depth * 0.5)} 0 ${f(-depth)}`)
    for (const k of [0.2, 0.45, 0.7]) lines.push(`M 0 ${f(-depth * k)} Q ${f(w * (1 - k))} ${f(-depth * (k + 0.05))} ${f(w * (1.1 - k))} ${f(-depth * (k + 0.15))}`, `M 0 ${f(-depth * (k + 0.08))} Q ${f(-w * (1 - k))} ${f(-depth * (k + 0.12))} ${f(-w * (1.1 - k))} ${f(-depth * (k + 0.22))}`)
  } else {
    const n = shape === 'fibrous' ? 9 : 7
    for (let k = 0; k < n; k++) {
      const x = -w + (2 * w * k) / (n - 1)
      const down = shape === 'deep' ? depth * (0.6 + 0.4 * (1 - Math.abs(x) / w)) : depth * (0.55 + 0.45 * (1 - Math.abs(x) / w))
      lines.push(`M 0 0 Q ${f(x * 0.4)} ${f(-down * 0.25)} ${f(x)} ${f(-down)}`)
    }
  }
  return { depth, width, lines }
}

export function silhouette(input: SilhouetteInput): Silhouette | null {
  const height = input.heightM && input.heightM > 0 ? input.heightM : null
  if (!height) return null
  const spread = input.spreadM && input.spreadM > 0 ? input.spreadM : Math.max(height * 0.6, 0.3)
  const shape: RootShape = ROOTS.includes(input.rootSystem as RootShape) ? (input.rootSystem as RootShape) : 'unknown'
  const { wash, ink } = crown(input, height, spread)
  const r = roots(shape, height, spread)
  const halfWide = Math.max(spread, r.width) / 2
  const gap = Math.max(0.5, Math.min(height, 3) * 0.25)
  const personX = -halfWide - gap - 0.35
  const margin = Math.max(height, PERSON_M) * 0.08
  return {
    height, spread, wash, ink,
    roots: { shape, ...r },
    box: { left: personX - 0.45 - margin, right: halfWide + margin, top: Math.max(height * (input.crownForm === 'weeping' ? 1.05 : 1.12), PERSON_M) + margin, bottom: -r.depth - margin },
    personX,
  }
}

/** A person standing, facing us, PERSON_M tall, feet at (x, 0), y up. */
export function personPath(x: number): string {
  const head = `M ${f(x + 0.11)} 1.64 A 0.11 0.11 0 1 0 ${f(x - 0.11)} 1.64 A 0.11 0.11 0 1 0 ${f(x + 0.11)} 1.64 Z`
  const body = [
    [-0.2, 1.48], [0.2, 1.48], [0.26, 0.85], [0.18, 0.85], [0.15, 1.2], [0.13, 0.9], [0.14, 0], [0.03, 0], [0, 0.82],
    [-0.03, 0], [-0.14, 0], [-0.13, 0.9], [-0.15, 1.2], [-0.18, 0.85], [-0.26, 0.85],
  ].map(([dx, y], i) => `${i ? 'L' : 'M'} ${f(x + dx)} ${f(y)}`).join(' ')
  return `${head} ${body} Z`
}
