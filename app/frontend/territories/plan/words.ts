import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { PlanFigures, PlanKind, PlanSpot } from '@/types/territories'

const p = (key: string, options?: Record<string, string | number>) => t(`territories.plan.${key}`, options)
export const count = (value: number, digits = 0) => value.toLocaleString(localeTag(), { maximumFractionDigits: digits })
const hectares = (value: number) => count(value, value < 10 ? 1 : 0)
/** A volume worked out from a rule is not known to the last cubic metre. */
const hundreds = (value: number) => Math.round(value / 100) * 100
const kilometres = (metres: number) => count(metres / 1000)

type Works = Partial<PlanFigures> & { hedge_m: number; ponds: number; farm_ha: number }

/** In the order a team would work: soil and water first, then the links, then the food. */
export const KINDS: PlanKind[] = ['soils', 'basin', 'wet', 'hedge', 'row', 'pond', 'way', 'link', 'edge', 'orchard', 'forest', 'garden', 'town']

/** How much of a kind the plan has: « 20 retenues sèches »; null where it has none. */
export function amount(kind: PlanKind, works: Works): string | null {
  const area = (value?: number) => (value ? p(`kinds.${kind}.count`, { area: hectares(value) }) : null)
  const number = (value?: number) => (value ? p(`kinds.${kind}.count`, { count: value }) : null)
  const length = (value?: number) => (value ? p(`kinds.${kind}.count`, { km: kilometres(value) }) : null)
  switch (kind) {
    case 'soils': return works.soils ? area(works.farm_ha) : null
    case 'basin': return number(works.basins)
    case 'wet': return area(works.bank_ha)
    case 'hedge': return length(works.hedge_m)
    case 'row': return length(works.row_m)
    case 'pond': return number(works.ponds)
    case 'way': return area(works.way_ha)
    case 'link': return number(works.links)
    case 'edge': return area(works.edge_ha)
    case 'orchard': return area(works.orchard_ha)
    case 'forest': return area(works.forest_ha)
    case 'garden': return area(works.garden_ha)
    case 'town': return area(works.town_ha)
  }
}

/** What is known of a work where it stands; null when only its kind was asked about. */
export function here({ kind, ha, slope, away_m, drained_ha, km2, m3, high_m, long_m, houses }: PlanSpot): string | null {
  const steep = slope == null ? '' : count(slope * 100)
  const near = away_m == null ? '' : count(Math.max(50, Math.round(away_m / 50) * 50))
  switch (kind) {
    case 'basin':
      if (m3 == null || high_m == null || long_m == null || km2 == null) return null
      return [p('kinds.basin.here', { high: count(high_m, 1), long: count(long_m), volume: count(m3), km2: count(km2, 1) }), houses ? p('kinds.basin.houses', { count: houses }) : null].filter(Boolean).join(' ')
    case 'hedge': return drained_ha ? p('kinds.hedge.here', { area: hectares(drained_ha) }) : null
    case 'wet':
    case 'link': return ha ? p(`kinds.${kind}.here`, { area: hectares(ha) }) : null
    case 'orchard': return ha ? p('kinds.orchard.here', { area: hectares(ha), away: near }) : null
    case 'garden':
    case 'forest': return ha ? p(`kinds.${kind}.here`, { area: hectares(ha), slope: steep, away: near }) : null
    case 'town': return ha && m3 ? p('kinds.town.here', { area: hectares(ha), volume: count(hundreds(m3)) }) : null
    default: return null
  }
}

/** Why it goes there and what it gives, in the figures of the whole plan. */
export function why(kind: PlanKind, works: Works): string {
  return p(`kinds.${kind}.why`, {
    before: count(works.network_ha?.[0] ?? 0), after: count(works.network_ha?.[1] ?? 0),
    volume: count(hundreds(works.town_m3 ?? 0)), rate: count(((works.soils?.rate ?? 1) - 1) * 100), storage: count(((works.soils?.storage ?? 1) - 1) * 100),
  })
}
