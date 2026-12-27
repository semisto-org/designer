// The search of the element library: the name first, then the other words an
// element answers to (« pergola » finds « Support de grimpante »), then what
// it is for. A slip of the pen is forgiven when nothing else answers. Kept
// free of React and of the strings for node:test.

import { escape, fold, looselyFound, words } from '../../quick_switcher/match.ts'

export type SearchEntry = {
  kind: string
  name: string
  /** Other words people use for it, its family and its group. */
  keywords: string
  /** What it is for. */
  about: string
}

/** The kinds answering every word typed, best first; the library's order within a rank. */
export function searchLibrary(entries: readonly SearchEntry[], query: string): string[] {
  const terms = words(query)
  if (!terms.length) return []
  const whole = fold(query.trim())
  const starts = (text: string) => terms.every((term) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(term)}`, 'u').test(text))
  const holds = (text: string) => terms.every((term) => text.includes(term))
  const folded = entries.map((entry) => ({ kind: entry.kind, name: fold(entry.name), named: fold(`${entry.name} ${entry.keywords}`), all: fold(`${entry.name} ${entry.keywords} ${entry.about}`) }))
  const ranked = folded.flatMap(({ kind, name, named, all }, index) => {
    const rank = name.startsWith(whole) ? 0 : starts(name) ? 1 : starts(named) ? 2 : holds(name) ? 3 : starts(all) ? 4 : null
    return rank == null ? [] : [{ kind, index, rank }]
  })
  const found = ranked.length ? ranked : folded.flatMap(({ kind, named }, index) =>
    (terms.every((term) => named.includes(term) || looselyFound(term, named)) ? [{ kind, index, rank: 5 }] : []))
  return found.sort((a, b) => a.rank - b.rank || a.index - b.index).map(({ kind }) => kind)
}
