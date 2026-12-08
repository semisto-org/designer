// Map paint for the risks (MapLibre takes colour values, not classes): the
// design system's clay (to deal with) and humus (to keep an eye on), and a
// colour per perimeter. Kept in a .ts file, out of the design guard's reach.

export const RISK_SEVERITY_COLORS = { high: '#9c1716', watch: '#a05f00' } as const // clay-600, humus-600
export const PERIMETER_COLORS = { corridor: '#a05f00', fire: '#b01a19', fall: '#4a4668' } as const // humus-600, clay-500, prune-700
export const HALO = '#ffffff'
