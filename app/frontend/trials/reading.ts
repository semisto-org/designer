// The companion's first words on a tried place (« Et chez toi ? »): the
// numbers of Trials::Reading turned into a few plain sentences, slope and
// water first (water before plants), then the sun, then the room there is.
// Pure: it says which sentence (a key of trials.reading) with which values;
// the page translates them.
import type { Compass, TrialReading } from '../types/trials.ts'

/** Below this the slope is called gentle (in %). */
const GENTLE_PCT = 4
/** One fruit tree with its shrubs and its herbs, about every 50 m² planted. */
export const M2_PER_TREE = 50
/** The share of a plot that ends up under trees: the house, the yard, the
    paths and the clearings keep the rest. */
export const PLANTED_SHARE = { low: 0.25, high: 0.5 }

export type Facing = 'north' | 'east' | 'south' | 'west'

export type ReadingLine =
  | { key: 'slope'; downhill: Compass; slope: number; drop: number }
  | { key: 'gentle'; downhill: Compass; slope: number }
  | { key: 'water_side'; side: Compass }
  | { key: 'water_low' }
  | { key: 'sun'; facing: Facing }
  | { key: 'flat' }
  | { key: 'area'; area: number; from: number; to: number }
  | { key: 'small'; area: number }

const FACING: Record<Compass, Facing> = {
  n: 'north', ne: 'north', nw: 'north', e: 'east', w: 'west', s: 'south', se: 'south', sw: 'south',
}

export function readingLines(reading: TrialReading, areaM2: number | null): ReadingLine[] {
  const out: ReadingLine[] = []
  const { slope_pct: slope, downhill } = reading
  if (slope != null && downhill) {
    out.push(slope < GENTLE_PCT || reading.drop_m == null
      ? { key: 'gentle', downhill, slope }
      : { key: 'slope', downhill, slope, drop: reading.drop_m })
    out.push(reading.low_side ? { key: 'water_side', side: reading.low_side } : { key: 'water_low' })
    out.push({ key: 'sun', facing: FACING[downhill] })
  } else if (slope != null) {
    out.push({ key: 'flat' })
  }
  const area = areaM2 ?? reading.area_m2
  if (area) {
    const from = Math.round((area * PLANTED_SHARE.low) / M2_PER_TREE)
    const to = Math.round((area * PLANTED_SHARE.high) / M2_PER_TREE)
    out.push(from >= 1 && to > from ? { key: 'area', area, from, to } : { key: 'small', area })
  }
  return out
}
