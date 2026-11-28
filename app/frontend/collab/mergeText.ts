/**
 * Two people writing the same long text at once (notes, a letter, an
 * answer of the project sheet): a three-way merge of words, so that one
 * person's sentence and the other's paragraph both stay. `base` is the
 * text both started from, `mine` this tab's, `theirs` the server's.
 *
 * Returns the merged text, or null when both changed the same words (or
 * wrote at the very same spot) differently: the caller then keeps its own
 * value and says so.
 */
export function mergeText(base: string, mine: string, theirs: string): string | null {
  if (mine === theirs) return mine
  if (base === mine) return theirs
  if (base === theirs) return mine
  const b = tokens(base)
  const hunks = [...changes(b, tokens(mine), 'mine'), ...changes(b, tokens(theirs), 'theirs')]
  if (hunks.some((h) => h === null)) return null
  const sorted = (hunks as Hunk[]).sort((x, y) => x.start - y.start || x.end - y.end)

  const out: string[] = []
  let at = 0
  let last: Hunk | null = null
  for (const hunk of sorted) {
    if (last && (hunk.start < at || hunk.start === last.start)) {
      // Both touched the same words, or wrote at the same spot: fine only for the very same change.
      if (hunk.start === last.start && hunk.end === last.end && hunk.text.join('') === last.text.join('')) continue
      return null
    }
    out.push(...b.slice(at, hunk.start), ...hunk.text)
    at = hunk.end
    last = hunk
  }
  out.push(...b.slice(at))
  return out.join('')
}

interface Hunk { start: number; end: number; text: string[]; side: 'mine' | 'theirs' }

/** Words, with the spaces and line breaks around them as their own tokens. */
export function tokens(text: string): string[] {
  return text.match(/\s+|[^\s]+/g) ?? []
}

/** Above this many cells, the comparison would be too slow for an old computer: no merge. */
const MAX_CELLS = 2_000_000

/** The changes from `base` to `next`, as ranges of `base` replaced by new tokens; null when too large to compare. */
function changes(base: string[], next: string[], side: Hunk['side']): (Hunk | null)[] {
  let head = 0
  while (head < base.length && head < next.length && base[head] === next[head]) head += 1
  let tail = 0
  while (tail < base.length - head && tail < next.length - head && base[base.length - 1 - tail] === next[next.length - 1 - tail]) tail += 1
  const a = base.slice(head, base.length - tail)
  const c = next.slice(head, next.length - tail)
  if (a.length === 0 && c.length === 0) return []
  if (a.length * c.length > MAX_CELLS) return [null]

  // Longest common subsequence of the middle parts.
  const width = c.length + 1
  const lcs = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = c.length - 1; j >= 0; j -= 1) {
      lcs[i * width + j] = a[i] === c[j] ? lcs[(i + 1) * width + j + 1] + 1 : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1])
    }
  }
  const hunks: Hunk[] = []
  let i = 0
  let j = 0
  let open: Hunk | null = null
  const flush = () => {
    if (open) hunks.push(open)
    open = null
  }
  while (i < a.length || j < c.length) {
    if (i < a.length && j < c.length && a[i] === c[j]) {
      flush()
      i += 1
      j += 1
    } else if (j < c.length && (i === a.length || lcs[i * width + j + 1] >= lcs[(i + 1) * width + j])) {
      open ??= { start: head + i, end: head + i, text: [], side }
      open.text.push(c[j])
      j += 1
    } else {
      open ??= { start: head + i, end: head + i, text: [], side }
      i += 1
      open.end = head + i
    }
  }
  flush()
  return hunks
}
