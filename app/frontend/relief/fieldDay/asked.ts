// Read by the 3D page before the notebook is fetched: no import.

/** The work to open the notebook on, from the address on a page's code: « ?stakes=1327 », or the plants of a row. */
export function stakesAsked(search: string): number[] | null {
  const ids = (new URLSearchParams(search).get('stakes') ?? '').split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0)
  return ids.length ? ids : null
}
