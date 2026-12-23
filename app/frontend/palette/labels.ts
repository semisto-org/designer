// The A6 field labels of a map's plants (PlantLabels on the server), without
// React: the data of one label, how the sheets are cut, the heights it
// writes and the address of the page for the plants chosen in the palette.
// The page draws them with pages/maps/plant_labels/show.tsx.

export type LabelMonths = { flowering: number[]; fruiting: number[]; harvest: number[]; pruning: number[] }

export type PlantLabel = {
  id: number
  number: number | null
  name: string | null
  featureName: string | null
  /** The plant's sheet in the editor: its QR code. */
  url: string
  varietyName?: string | null
  latinName?: string
  nature?: { strata: string; heightMin: number | null; heightMax: number | null }
  /** heightMax: what the project keeps it to (a pollard, another strata), null when it grows as in nature. */
  project?: { strata: string; heightMax: number | null }
  training?: string | null
  graftForm?: string | null
  edibleParts?: string[]
  edibleRating?: number | null
  medicinalRating?: number | null
  ecoServices?: string[]
  months?: LabelMonths
  plantedOn?: string | null
  plantedPrecision?: 'year' | 'unknown' | null
}

/** The calendar rows of a label, in the order of Eric's model. */
export const MONTH_ROWS = ['flowering', 'fruiting', 'harvest', 'pruning'] as const

/** `items` cut in groups of `size` (the cards of each A4 sheet). */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** A height range in metres: [min, max], [null, max] or nothing. */
export function heightParts(min: number | null | undefined, max: number | null | undefined): { min?: number; max: number } | null {
  if (max == null && min == null) return null
  if (min != null && max != null && min !== max) return { min: Math.min(min, max), max: Math.max(min, max) }
  return { max: (max ?? min) as number }
}

/**
 * The labels page for the plants the person chose: the ticked ones, else the
 * ones the filters show, else (nothing filtered) every plant of the map.
 */
export function labelsHref(mapId: number, ids: { selected: number[]; shown: number[]; all: number }): string {
  const base = `/maps/${mapId}/palette/labels`
  const chosen = ids.selected.length > 0 ? ids.selected : ids.shown.length < ids.all ? ids.shown : []
  return chosen.length > 0 ? `${base}?ids=${[...chosen].sort((a, b) => a - b).join(',')}` : base
}
