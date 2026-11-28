/**
 * Where a caret at `at` in `before` belongs in `after`, once someone
 * else's words were merged into the text: unchanged when all the change is
 * after it, moved by the change when all of it is before.
 */
export function keepCaret(before: string, after: string, at: number): number {
  if (before.slice(0, at) === after.slice(0, at)) return Math.min(at, after.length)
  const tail = before.length - at
  if (tail <= after.length && before.slice(at) === after.slice(after.length - tail)) return after.length - tail
  return Math.min(at, after.length)
}
