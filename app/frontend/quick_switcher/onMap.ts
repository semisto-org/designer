// « Sur cette carte » in the quick switcher (Eric, December 2026: « je veux
// trouver mon noyer »): while a map is open in the editor, what is typed
// also finds its elements, by their number, their name, their species
// (common or latin), their variety, their kind or a tag. Choosing one
// frames it and makes it pulse. Kept free of React for node:test.
import { escape, fold, looselyFound, words } from './match.ts'

export type MapElementEntry = {
  id: number
  /** What the map writes beside it: « 12 · Noyer 'Franquette' », « Mare du bas ». */
  title: string
  /** Its kind or species, said under the title: « Juglans regia · Plantée en 2025 ». */
  detail: string
  /** A plant's number on the plan, for « 103 ». */
  number: number | null
  /** Anything else it answers to: latin name, tags, notes' first words. */
  terms: string
}

export type ElementMatch = { entry: MapElementEntry; highlight: [number, number] | null }

/** Elements answering what was typed, best first; a number typed alone finds that plant first. */
export function searchElements(entries: MapElementEntry[], query: string, limit = 8): ElementMatch[] {
  const terms = words(query)
  if (terms.length === 0) return []
  const whole = fold(query.trim())
  const typedNumber = /^#?\d{1,6}$/.test(query.trim()) ? Number(query.trim().replace('#', '')) : null
  const ranked: { entry: MapElementEntry; index: number; rank: number }[] = []
  entries.forEach((entry, index) => {
    const title = fold(entry.title)
    const rest = fold(`${entry.detail} ${entry.terms}`)
    let rank: number | null
    if (typedNumber != null && entry.number === typedNumber) rank = -1
    else if (terms.every((term) => title.includes(term) || rest.includes(term))) {
      if (title.startsWith(whole)) rank = 0
      else if (terms.every((term) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(term)}`, 'u').test(title))) rank = 1
      else if (terms.every((term) => title.includes(term))) rank = 2
      else rank = 3
    } else if (typedNumber == null && terms.every((term) => title.includes(term) || rest.includes(term) || looselyFound(term, `${title} ${rest}`))) rank = 4
    else rank = null
    if (rank != null) ranked.push({ entry, index, rank })
  })
  return ranked
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(({ entry }) => {
      const at = fold(entry.title).indexOf(terms[0])
      return { entry, highlight: at >= 0 ? [at, at + terms[0].length] : null }
    })
}

/**
 * The open map's elements, as the editor registers them while it is
 * mounted; null elsewhere. `entries` is read when the switcher searches,
 * so it always answers with the map as it is.
 */
export type MapSearch = { mapId: number; entries: () => MapElementEntry[]; open: (id: number) => void }

export const mapSearch: { current: MapSearch | null } = { current: null }
