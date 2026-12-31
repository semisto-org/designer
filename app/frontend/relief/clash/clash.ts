// Two people on the same element, one with its sheet open: what the other just
// changed, field by field, and what one's own save laid over it without having
// seen it. Pure, tested in test/frontend/relief.

type Known = { geometry?: unknown; properties: { id: number; lockVersion?: number } & Record<string, unknown> }

/** What the server says of an element that nobody typed. */
const UNSAID = new Set(['id', 'layer', 'source', 'rationale', 'lockVersion', 'updatedAt'])
/** Kept in columns of their own; every other key is one of the element's properties. */
const COLUMNS = new Set(['kind', 'name', 'notes', 'status', 'style', 'tags', 'variant_id'])
/** A save this close to someone's change was made before one could read it. */
export const UNREAD_MS = 2_500

const lock = (feature: Known) => feature.properties.lockVersion ?? 0
const empty = (value: unknown) => value == null || value === '' || (Array.isArray(value) && !value.length)

export function same(a: unknown, b: unknown): boolean {
  if (empty(a) && empty(b)) return true
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const [mine, theirs] = [a as Record<string, unknown>, b as Record<string, unknown>]
  return [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].every((key) => same(mine[key], theirs[key]))
}

export const valueAt = (feature: Known, key: string): unknown => (key === 'geometry' ? feature.geometry : feature.properties[key])

/** The fields that differ between two copies: `geometry`, a column, or a property. */
export function changedKeys(before: Known, after: Known): string[] {
  const keys = new Set([...Object.keys(before.properties), ...Object.keys(after.properties)])
  return [
    ...(same(before.geometry, after.geometry) ? [] : ['geometry']),
    ...[...keys].filter((key) => !UNSAID.has(key) && !same(before.properties[key], after.properties[key])),
  ]
}

/** The save that puts one field back as `theirs` had it, over what the element is now. */
export function putBack(now: Known, theirs: Known, key: string): Record<string, unknown> {
  const value = valueAt(theirs, key)
  if (key === 'geometry' || COLUMNS.has(key)) return { [key]: value ?? null }
  const properties = Object.fromEntries(Object.entries(now.properties).filter(([name]) => !UNSAID.has(name) && !COLUMNS.has(name) && name !== key))
  return { properties: empty(value) ? properties : { ...properties, [key]: value } }
}

type Heard<F> = { theirs: F; who: string; keys: string[]; at: number; typed: Set<string> }
export type Over<F> = { theirs: F; who: string; key: string }

/** The element whose sheet is open: its copies as they came, and what others did to it. */
export class OpenElement<F extends Known> {
  id: number | null = null
  private copies: F[] = []
  private heard: Heard<F>[] = []

  /** A copy the page now holds. Answers what of someone else's it lays over, unread. */
  holds(feature: F, now: number): Over<F> | null {
    if (feature.properties.id !== this.id) {
      this.id = feature.properties.id
      this.copies = []
      this.heard = []
    }
    this.keep(feature)
    return this.over(feature, now)
  }

  /**
   * Someone else's copy, as it comes; `current` is what the page holds. Answers
   * the fields they changed. `typed` says of a field that one is writing in it.
   */
  hears(theirs: F, who: string, current: F, typed: (key: string) => boolean, now: number): string[] {
    const before = this.copies.filter((copy) => lock(copy) < lock(theirs)).sort((a, b) => lock(b) - lock(a))[0]
    const keys = before ? changedKeys(before, theirs) : []
    this.keep(theirs)
    this.heard = [...this.heard.slice(-4), { theirs, who, keys, at: now, typed: new Set(keys.filter(typed)) }]
    if (lock(current) > lock(theirs)) this.keep(current)
    return keys
  }

  differs(a: F, b: F) { return changedKeys(a, b) }

  /** One chose: nothing more to say of that field. */
  settled(key: string) {
    this.heard = this.heard.map((heard) => ({ ...heard, keys: heard.keys.filter((k) => k !== key) }))
  }

  /** What `mine`, a copy saved here, replaced of theirs before one could read it. */
  over(mine: F, now: number): Over<F> | null {
    if (this.heard.some((heard) => lock(heard.theirs) === lock(mine))) return null
    for (const heard of [...this.heard].reverse()) {
      if (lock(heard.theirs) >= lock(mine)) continue
      const key = heard.keys.find((k) => !same(valueAt(mine, k), valueAt(heard.theirs, k)) && (heard.typed.has(k) || now - heard.at < UNREAD_MS))
      // Told once: what one changes next, one changes knowing.
      this.heard = this.heard.filter((other) => lock(other.theirs) >= lock(mine))
      return key ? { theirs: heard.theirs, who: heard.who, key } : null
    }
    return null
  }

  private keep(feature: F) {
    if (this.copies.some((copy) => lock(copy) === lock(feature))) return
    this.copies = [...this.copies, feature].slice(-8)
  }
}
