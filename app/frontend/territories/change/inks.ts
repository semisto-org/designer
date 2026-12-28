/**
 * The colours of what the works change to the water, shared by the map
 * (storm/waterShaders.ts) and its legend: green where it stands lower, blue
 * where it is let in on purpose, orange where it stands higher.
 */
export const CHANGE_INKS = { same: '#a9bfcb', lower: '#8cc152', freed: '#2e7d32', welcome: '#2f74b5', higher: '#e07b1a' } as const
/** Where the water of a place fell: where the works may go, or farther. */
export const ORIGIN_INKS = { here: '#3f8fbf', farther: '#8e4585' } as const

/** A colour as a shader reads it. */
export function shade(ink: string): string {
  return `vec3(${[1, 3, 5].map((k) => (parseInt(ink.slice(k, k + 2), 16) / 255).toFixed(3)).join(', ')})`
}
