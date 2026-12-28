import type { ExpressionSpecification } from 'maplibre-gl'
import type { PlanKind } from '@/types/territories'

/** The washes the plan is painted with, one for each kind of work. */
export const INKS: Record<PlanKind, string> = {
  basin: '#3f7fb5',
  wet: '#3d9c8c',
  way: '#d9d93f',
  pond: '#2c6aa8',
  hedge: '#23522b',
  row: '#5f8a2f',
  alley: '#b8860f',
  link: '#1f7a4d',
  edge: '#93b04a',
  orchard: '#e88ba6',
  forest: '#cf7a2b',
  garden: '#a2457c',
  town: '#6f6680',
  soils: '#94a83c',
}
/** The woods of today, under it all. */
export const WOOD_INK = '#5c7d54'
export const DAM_INK = '#7a5c2c'
/** Brooks and ditches. */
export const WATER_INK = '#2b7f9e'
/** The rows of a field planted in rows, by what grows in them. */
const ROW_INKS = { nut: '#4f5d1f', hazel: '#8a6a24', fruit: '#c0476a', berry: '#7d3c86' }

/** A kind's wash, for a layer that draws several. */
export const INK_OF_KIND = ['match', ['get', 'kind'], ...Object.entries(INKS).flat(), DAM_INK] as unknown as ExpressionSpecification

export const rowInk = () => ['match', ['get', 'species'], ...Object.entries(ROW_INKS).flat(), INKS.alley] as unknown as ExpressionSpecification
