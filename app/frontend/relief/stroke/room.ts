/** A length of the page's own CSS (`--scene-left`: rem, or px) in pixels; 12 when it says nothing. */
export function lengthOf(value: string): number {
  const number = parseFloat(value)
  if (!Number.isFinite(number)) return 12
  return number * (value.trim().endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1)
}

/** The ink in hand and its buttons: what hangs from the land keeps clear of them. */
export const GODET_ID = 'stroke-godet'
