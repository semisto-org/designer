/** A length of the page's own CSS (`--scene-left`: rem, or px) in pixels; 12 when it says nothing. */
export function lengthOf(value: string): number {
  const number = parseFloat(value)
  if (!Number.isFinite(number)) return 12
  return number * (value.trim().endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1)
}
