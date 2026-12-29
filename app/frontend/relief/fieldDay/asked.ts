// Read by the 3D page before the notebook is fetched: no import.

/** As FieldDay::Staking::MOST_IN_ALL. */
const MOST = 240

/** The work to open the notebook on, from the address on a page's code: « ?stakes=1327 », or the plants of a row, « ?stakes=1201-1224,1230 ». */
export function stakesAsked(search: string): number[] | null {
  const ids = (new URLSearchParams(search).get('stakes') ?? '').split(',').flatMap((text) => {
    const [from, to = from] = text.split('-').map(Number)
    return Number.isInteger(from) && Number.isInteger(to) && from > 0 ? Array.from({ length: Math.min(MOST, Math.max(0, to - from + 1)) }, (_, i) => from + i) : []
  })
  return ids.length ? ids.slice(0, MOST) : null
}

/** Its page, for a work with more stakes than a page holds: « &part=2 ». */
export function partAsked(search: string): number | null {
  const part = Number(new URLSearchParams(search).get('part'))
  return Number.isInteger(part) && part > 0 ? part : null
}
