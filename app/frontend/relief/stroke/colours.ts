// The colours of what the hand draws on the land: the pencil, the water, the
// leaves, the shade. From the design system's tokens (application.css), as
// the canvas needs them; the water is the blue of the 3D's ponds.

export const PAPER = '#fdfbf6'
export const PENCIL = '#3c3956'
export const WATER = '#3b82b4'
export const WATER_LIGHT = '#a9d6ee'
export const WASH = '#5fb0dc'
export const LEAF = '#4d5500'
export const LEAF_LIGHT = '#c2cf45'
export const SHADE = '#5b5781'
export const SHADE_LIGHT = '#d1cce2'
export const EARTH = '#b48a58'
/** How well a spot suits the plant in hand. */
export const FITS = { good: '#afbd00', fair: '#ef9b0d', poor: '#b01a19', unknown: '#d1cce2' } as const
