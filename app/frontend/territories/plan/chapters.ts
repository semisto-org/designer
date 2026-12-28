import type { WaterView } from '@/territories/storm/waterLayer'
import type { PlanKind, PlanPlace, Storm, StormWorks } from '@/types/territories'

export type ChapterName = 'flood' | 'origin' | 'slopes' | 'hold' | 'room' | 'feed' | 'change' | 'neighbours' | 'pilot' | 'start'
export type Chapter = {
  name: ChapterName
  /** The water that is shown, and of which landscape. */
  water: WaterView | null
  scenario: 'plan' | 'neighbours'
  /** The works that stand out; none: the land alone; null: all of them. */
  kinds: PlanKind[] | null
  /** Where one stands: over the whole commune, or at a place of the visit. */
  at: PlanPlace | null
}

const SLOPES: PlanKind[] = ['soils', 'hedge', 'row', 'way', 'alley']
const HOLD: PlanKind[] = ['basin', 'pond', 'town']
const ROOM: PlanKind[] = ['wet']
const FEED: PlanKind[] = ['alley', 'forest', 'orchard', 'garden', 'link', 'edge']

/** Only the pages this plan has something to show on; `made`: the kinds of works it has. */
export function chaptersOf(plan: StormWorks, storm: Storm, made: PlanKind[]): Chapter[] {
  const visits = plan.works?.visits ?? []
  const first = (...kinds: PlanKind[]) => kinds.map((kind) => visits.find((place) => place.kind === kind)).find((place) => place) ?? null
  const has = (kinds: PlanKind[]) => kinds.some((kind) => made.includes(kind))
  const told = plan.changes != null && plan.change != null
  const beside = storm.neighbours !== plan ? storm.neighbours : undefined
  const pages: (Chapter | false)[] = [
    { name: 'flood', water: 'before', scenario: 'plan', kinds: [], at: null },
    told && { name: 'origin', water: 'origin', scenario: 'plan', kinds: [], at: null },
    has(SLOPES) && { name: 'slopes', water: null, scenario: 'plan', kinds: SLOPES, at: first('hedge', 'alley') },
    has(HOLD) && { name: 'hold', water: 'highest', scenario: 'plan', kinds: HOLD, at: first('basin') },
    has(ROOM) && { name: 'room', water: 'highest', scenario: 'plan', kinds: ROOM, at: first('wet') },
    has(FEED) && { name: 'feed', water: null, scenario: 'plan', kinds: FEED, at: first('alley', 'orchard', 'forest') },
    told && { name: 'change', water: 'change', scenario: 'plan', kinds: ['basin', 'wet'], at: null },
    beside?.changes != null && beside.change != null && { name: 'neighbours', water: 'change', scenario: 'neighbours', kinds: [], at: null },
    !!plan.pilots?.valleys.length && { name: 'pilot', water: null, scenario: 'plan', kinds: [], at: null },
    { name: 'start', water: null, scenario: 'plan', kinds: null, at: null },
  ]
  return pages.filter((page) => page !== false)
}
