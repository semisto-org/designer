// Which « Calque de croquis » a sketch is on, without the store (tested on its own).

/** The key of the sketches on no sheet, in `hidden` and in counts. */
export const UNSHEETED = 0

/** The sheet a sketch is on, or UNSHEETED. */
export const sheetOf = (properties: Record<string, unknown>) => Number(properties.sketch_layer_id) || UNSHEETED

/** The sketches (feature ids) of the sheets this viewer hides. */
export function hiddenSketchIds(features: { properties: Record<string, unknown> }[], hidden: number[]): number[] {
  if (hidden.length === 0) return []
  const set = new Set(hidden)
  return features
    .filter((f) => f.properties.kind === 'sketch' && set.has(sheetOf(f.properties)))
    .map((f) => f.properties.id as number)
}
