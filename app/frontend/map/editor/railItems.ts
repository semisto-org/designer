/**
 * Which tools the rail lists in a step. A first visit should not meet thirty
 * panels at once: each step shows its essential tools, and the others wait
 * behind « N autres outils » until the person unfolds the step. The open
 * panel and the one the « À faire maintenant » card points to always stay in
 * view.
 */
export type RailCandidate = { id: string; essential?: boolean }

export type RailContext = {
  /** Unfolded by the person (kept in this browser). */
  expanded: boolean
  /** Panels that never hide: the open one, the one to do now. */
  pinned: ReadonlyArray<string | null>
}

export type RailGroupItems<T> = { shown: T[]; hidden: number }

export function railItems<T extends RailCandidate>(items: T[], context: RailContext): RailGroupItems<T> {
  if (context.expanded) return { shown: items, hidden: 0 }
  const shown = items.filter((item) => item.essential || context.pinned.includes(item.id))
  // A step without any essential tool lists them all: never an empty step.
  if (shown.length === 0) return { shown: items, hidden: 0 }
  return { shown, hidden: items.length - shown.length }
}

/** The steps unfolded in this browser, read from localStorage (a JSON list). */
export function parseExpanded(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** Tools in the phone's tool bar, beside « Plus ». */
export const PHONE_BAR_SIZE = 5

/**
 * Tools the phone's bar never offers, even when essential (Michael,
 * 2026-12-13): the project sheet and the water sources are desk work, they
 * stay in « Plus ». Their place goes to « 3D », a link and not a panel.
 */
export const PHONE_BAR_LEFT_OUT: ReadonlyArray<string> = ['project', 'water-sources', 'actions']

export type PhoneBarCandidate = RailCandidate & { group: string }

/**
 * The tools of the phone's bar: five, never a scrolling row. The essential
 * tools of the step in focus come first, then those of the other steps in
 * the journey's order; the open panel and the one to do now always take a
 * place (they replace the last ones). The step in focus leads the bar, the
 * others follow in the journey's order.
 * Every tool stays one touch away in « Plus ».
 */
export function phoneBarItems<T extends PhoneBarCandidate>(
  items: T[],
  context: { groups: ReadonlyArray<string>; focus: string | null; pinned: ReadonlyArray<string | null>; size?: number },
): T[] {
  const size = context.size ?? PHONE_BAR_SIZE
  const rank = (item: T) => {
    const index = context.groups.indexOf(item.group)
    const group = item.group === context.focus ? -1 : index < 0 ? context.groups.length : index
    return group * 1000 + items.indexOf(item)
  }
  const pinned = context.pinned.flatMap((id) => items.filter((item) => item.id === id))
  const essentials = items.filter((item) => item.essential)
  const focused = essentials.filter((item) => item.group === context.focus)
  const others = essentials.filter((item) => item.group !== context.focus).sort((a, b) => rank(a) - rank(b))
  const chosen: T[] = []
  for (const item of [...pinned, ...focused, ...others]) {
    if (chosen.length >= size) break
    if (!chosen.includes(item)) chosen.push(item)
  }
  return chosen.sort((a, b) => rank(a) - rank(b))
}
