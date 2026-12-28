// What a plant's panel decides, without React: the tab it opens on, what to
// look at this month, its year in bars, the plant before and after it, the
// crowns that meet its own. Tested in test/frontend/plants/panel_logic.test.ts.

export type PanelTab = 'follow' | 'place' | 'sheet'
export const PANEL_TABS: readonly PanelTab[] = ['follow', 'place', 'sheet']

export type PlantState = { draft: boolean; planted: boolean; known: boolean }

/** In the ground: how it is doing. On paper: whether it is well placed. Unknown: who it is. */
export function defaultTab({ draft, planted, known }: PlantState): PanelTab {
  if (!known) return 'sheet'
  return draft || !planted ? 'place' : 'follow'
}

/** Arrow keys in the row of tabs. */
export function tabAfter(tab: PanelTab, key: string): PanelTab | null {
  const at = PANEL_TABS.indexOf(tab)
  if (key === 'ArrowRight') return PANEL_TABS[(at + 1) % PANEL_TABS.length]
  if (key === 'ArrowLeft') return PANEL_TABS[(at + PANEL_TABS.length - 1) % PANEL_TABS.length]
  if (key === 'Home') return PANEL_TABS[0]
  if (key === 'End') return PANEL_TABS[PANEL_TABS.length - 1]
  return null
}

/** Pixels scrolled before the head shrinks, and under which it grows back. */
const COMPACT_AT = 70
const ROOMY_AT = 6
/** Under this much to scroll, shrinking the head would make the page fit and grow it back at once. */
const COMPACT_OVERFLOW = 170

/** Whether the head is compact after a scroll: two thresholds, so it never flickers between the two. */
export function compactAfter(compact: boolean, top: number, overflow: number): boolean {
  if (compact) return top >= ROOMY_AT
  return top > COMPACT_AT && overflow > COMPACT_OVERFLOW
}

/** The ids before and after this plant in the order of their numbers, going round. */
export function plantsAround(id: number, plants: { id: number; number: number | null }[]): { previous: number; next: number } | null {
  const ordered = [...plants].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id - b.id)
  const at = ordered.findIndex((p) => p.id === id)
  if (at < 0 || ordered.length < 2) return null
  return { previous: ordered[(at + ordered.length - 1) % ordered.length].id, next: ordered[(at + 1) % ordered.length].id }
}

export type Survival = 'established' | 'struggling' | 'dead'
export type YearMonths = { flowering: number[]; pruning: number[]; harvest: number[] }
export type AdviceKey = 'dead' | 'struggling_woody' | 'struggling_low' | 'flowering' | 'harvest' | 'pruning'
  | 'winter' | 'spring' | 'summer_young' | 'summer' | 'autumn'
export type NextVisit = { event: 'leafing' | 'flowering' | 'harvest' | 'pruning'; month: number }

const LEAFING = 4
const monthBefore = (m: number) => (m === 1 ? 12 : m - 1)
const monthsUntil = (from: number, to: number) => (to - from + 12) % 12

/** The first month of each run in a list of months (December to January is one run). */
export function runStarts(months: number[]): number[] {
  if (months.length >= 12) return []
  return [...new Set(months)].filter((m) => !months.includes(monthBefore(m))).sort((a, b) => a - b)
}

/**
 * « À voir ce mois-ci » for a plant in the ground: one or two things to go
 * and look at, most pressing first, then when to come back. How it was seen
 * last comes before what the calendar says, and the calendar before the season.
 */
export function monthAdvice({ month, survival, woody, winters, months }: {
  /** 1 to 12. */
  month: number
  survival: Survival | null
  /** A tree or a shrub: its wood tells how it is. */
  woody: boolean
  /** Winters in the ground, null when unknown. */
  winters: number | null
  months: YearMonths
}): { keys: AdviceKey[]; next: NextVisit | null } {
  if (survival === 'dead') return { keys: ['dead'], next: null }
  const keys: AdviceKey[] = []
  if (survival === 'struggling') keys.push(woody ? 'struggling_woody' : 'struggling_low')
  if (months.flowering.includes(month)) keys.push('flowering')
  if (months.harvest.includes(month)) keys.push('harvest')
  if (months.pruning.includes(month)) keys.push('pruning')
  if (keys.length === 0) {
    if (month >= 11 || month <= 2) keys.push('winter')
    else if (month <= 5) keys.push('spring')
    else if (month <= 8) keys.push(winters != null && winters < 3 ? 'summer_young' : 'summer')
    else keys.push('autumn')
  }
  // In winter a plant in trouble gives its answer when the leaves come out.
  if (survival === 'struggling' && (month >= 9 || month < LEAFING)) return { keys: keys.slice(0, 2), next: { event: 'leafing', month: LEAFING } }
  const coming: NextVisit[] = [
    ...runStarts(months.flowering).map((m) => ({ event: 'flowering' as const, month: m })),
    ...runStarts(months.harvest).map((m) => ({ event: 'harvest' as const, month: m })),
    ...runStarts(months.pruning).map((m) => ({ event: 'pruning' as const, month: m })),
  ].filter((v) => v.month !== month)
  coming.sort((a, b) => monthsUntil(month, a.month) - monthsUntil(month, b.month))
  return { keys: keys.slice(0, 2), next: coming[0] ?? null }
}

/** Runs of months as spans of the twelve-column strip; a run over New Year is cut in two. */
export function monthSpans(months: number[]): { from: number; to: number }[] {
  const spans: { from: number; to: number }[] = []
  for (let m = 1; m <= 12; m++) {
    if (!months.includes(m)) continue
    const last = spans[spans.length - 1]
    if (last && last.to === m - 1) last.to = m
    else spans.push({ from: m, to: m })
  }
  return spans
}

/** The same months as one says them: December to February is one run, not two. */
export function monthRuns(months: number[]): { from: number; to: number }[] {
  const spans = monthSpans(months)
  if (spans.length < 2 || spans[0].from !== 1 || spans[spans.length - 1].to !== 12) return spans
  return [...spans.slice(1, -1), { from: spans[spans.length - 1].from, to: spans[0].to }]
}

export type Crown = { id: number; x: number; y: number; radius: number; height: number }

/** Crowns nearer than this almost touch (m). */
const CLOSE_M = 0.5
/** Below this share of the taller one's height, a plant lives in the layer under it, not against it. */
const SAME_LAYER = 0.5

/**
 * The plants whose crown meets this one's at a given size, the most
 * overlapping first. A low plant under a tall crown is a layer of the forest
 * garden, not a neighbour in its way. Coordinates in metres.
 */
export function crownsMeeting(me: Crown, others: Crown[]): { id: number; gapM: number }[] {
  return others
    .filter((o) => o.id !== me.id && Math.min(o.height, me.height) >= SAME_LAYER * Math.max(o.height, me.height))
    .map((o) => ({ id: o.id, gapM: Math.hypot(o.x - me.x, o.y - me.y) - o.radius - me.radius }))
    .filter((o) => o.gapM < CLOSE_M)
    .sort((a, b) => a.gapM - b.gapM)
}

export type WindSummary = 'none' | 'sheltered' | 'exposed' | 'exposed_cold' | 'mixed' | 'mixed_cold'

/** The winds of the place in one line: which it is sheltered from, and whether the cold one of spring reaches it. */
export function windSummary(winds: { type: 'wind' | 'cold_wind'; sheltered: boolean }[]): WindSummary {
  if (winds.length === 0) return 'none'
  const open = winds.filter((w) => !w.sheltered)
  if (open.length === 0) return 'sheltered'
  const cold = open.some((w) => w.type === 'cold_wind')
  if (open.length === winds.length) return cold ? 'exposed_cold' : 'exposed'
  return cold ? 'mixed_cold' : 'mixed'
}
