import type { StyleSpecification } from 'maplibre-gl'

/**
 * The base of a publication whose place is veiled (`placeHidden`): plain
 * notebook paper, no photo nor street map to say where the garden is.
 */
export const PAPER_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'paper', type: 'background', paint: { 'background-color': '#f6f1e7' } }],
}
