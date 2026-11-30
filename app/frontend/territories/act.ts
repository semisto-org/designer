import type { BasinPriority, NotebookSummary, TerritoryItem } from '../types/territories'

/**
 * The reading behind « Agir » (pages/territories/show, ActPanel): which
 * sub-basins come first, what their damage and works are, and the answer
 * in one sentence. Pure, so the order and the sentence are tested.
 */
type Translate = (key: string, options?: Record<string, string | number>) => string

/** Damage the dossier dated (TerritoryItem::DAMAGE_KINDS): what makes a sub-basin urgent. */
export const DAMAGE_KINDS = ['flood', 'mudflow', 'erosion']
const PRIORITY_RANK: Record<BasinPriority, number> = { high: 0, medium: 1, low: 2 }

/**
 * A sub-basin's title often ends with its official code (« … Tourinnes-la-Grosse
 * (DyGe165) »): the name is for people, the code for the river contract.
 */
export function basinName(title: string): { name: string; code: string | null } {
  const match = title.match(/^(.*?)\s*\(([A-Za-z]{2,}\d+)\)\s*$/)
  return match ? { name: match[1], code: match[2] } : { name: title, code: null }
}

/** The place a sub-basin is known by, for a sentence: « … – Tourinnes-la-Grosse » gives the village. */
export function basinPlace(title: string): string {
  const { name } = basinName(title)
  const parts = name.split(/\s+[–—-]\s+/)
  return parts.length > 1 ? parts[parts.length - 1] : name
}

export type BasinRow = {
  item: TerritoryItem
  level: BasinPriority | null
  /** 1, 2, 3 for « où agir d'abord » (the notebook's order), null for the others. */
  rank: number | null
  damage: { id: number; year: string | null }[]
  leads: TerritoryItem[]
}

/**
 * The sub-basins in the order a collège should read them: the notebook's
 * « où agir d'abord » first (same order, same numbers as on the map), then
 * the others by priority and from upstream down.
 */
export function basinRows(items: TerritoryItem[], summary: NotebookSummary): BasinRow[] {
  const kept = items.filter((item) => item.status === 'active')
  const first = summary.priorities.map((p) => p.id)
  const rows = kept.filter((item) => item.kind === 'basin').map((item): BasinRow => ({
    item,
    level: summary.basinPriorities[String(item.id)] ?? item.properties.priority ?? null,
    rank: first.includes(item.id) ? first.indexOf(item.id) + 1 : null,
    damage: kept
      .filter((m) => m.kind === 'marker' && m.properties.basin_id === item.id && DAMAGE_KINDS.includes(m.properties.marker_kind ?? ''))
      .map((m) => ({ id: m.id, year: m.properties.occurred_on?.slice(0, 4) ?? null }))
      .sort((x, y) => (x.year ?? '').localeCompare(y.year ?? '')),
    leads: kept.filter((lead) => lead.kind === 'lead' && lead.properties.basin_id === item.id),
  }))
  return rows.sort((x, y) =>
    (x.rank ?? 99) - (y.rank ?? 99)
    || (x.level ? PRIORITY_RANK[x.level] : 9) - (y.level ? PRIORITY_RANK[y.level] : 9)
    || y.damage.length - x.damage.length
    || (x.item.properties.order ?? 99) - (y.item.properties.order ?? 99))
}

/**
 * The answer in one sentence, written from the dossier only: dated damage
 * and where most of it fell, what the commune already voted, how many
 * works are proposed. Nothing the dossier does not hold.
 */
export function territoryHeadline(summary: NotebookSummary, rows: BasinRow[], tr: Translate): string {
  const worst = rows.find((row) => row.damage.length >= 2)
  return headlineFrom(summary, worst ? { title: worst.item.title, damage: worst.damage.length } : null, tr)
}

/**
 * The same sentence from the notebook's summary alone (the printed notebook
 * has no dossier entries): the most damaged of « où agir d'abord ».
 */
export function notebookHeadline(summary: NotebookSummary, tr: Translate): string {
  const worst = summary.priorities.find((basin) => basin.damage >= 2)
  return headlineFrom(summary, worst ? { title: worst.title, damage: worst.damage } : null, tr)
}

function headlineFrom(summary: NotebookSummary, worst: { title: string; damage: number } | null, tr: Translate): string {
  const a = (key: string, options?: Record<string, string | number>) => tr(`territories.act.${key}`, options)
  const parts: string[] = []
  if (summary.damage.count > 0) {
    const damage = summary.damage.since
      ? a('headline.damage_since', { count: summary.damage.count, year: summary.damage.since })
      : a('headline.damage', { count: summary.damage.count })
    parts.push(worst ? a('headline.damage_in', { damage, count: worst.damage, basin: basinPlace(worst.title) }) : `${damage}.`)
  } else if (summary.basins > 0) {
    parts.push(a('headline.no_damage', { count: summary.basins }))
  }
  if (summary.expectations.count > 0) parts.push(a('headline.expectations', { count: summary.expectations.count }))
  parts.push(summary.leads.count > 0 ? a('headline.leads', { count: summary.leads.count }) : a('headline.no_leads'))
  return parts.join(' ')
}

