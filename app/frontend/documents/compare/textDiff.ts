/**
 * What changed between two texts, the way a reviewer reads it: lines first
 * (a paragraph moved or rewritten), then words inside the lines that changed.
 * Myers' algorithm, with a limit so that two unrelated files do not freeze a
 * phone: past it, `null` (« trop de changements pour les lister »).
 */

export type Op = 'eq' | 'del' | 'ins'

/** One line of a document's text, and the page it is on (PDFs). */
export type TextLine = { text: string; page: number | null }

export type DiffPart = { op: Op; text: string }

/** A place where the two versions differ. */
export type Change = {
  /** Page of the proposed version where it shows (or of the current one, for a removal). */
  page: number | null
  oldPage: number | null
  parts: DiffPart[]
  added: number
  removed: number
}

export type Block = { op: 'eq'; lines: TextLine[] } | { op: 'change'; change: Change }

export type TextDiff = { blocks: Block[]; changes: Change[]; added: number; removed: number }

/** The shortest edit script from `a` to `b` (Myers), or null past `maxD` edits. */
export function myers(a: number[], b: number[], maxD = 2000): Op[] | null {
  const n = a.length
  const m = b.length
  const limit = Math.min(n + m, maxD)
  const offset = limit + 1
  const v = new Int32Array(2 * limit + 3)
  const trace: Int32Array[] = []
  for (let d = 0; d <= limit; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) { x++; y++ }
      v[offset + k] = x
      if (x >= n && y >= m) {
        trace.push(v.slice(offset - d, offset + d + 1))
        return backtrack(trace, n, m)
      }
    }
    trace.push(v.slice(offset - d, offset + d + 1))
  }
  return null
}

function backtrack(trace: Int32Array[], n: number, m: number): Op[] {
  const ops: Op[] = []
  let x = n
  let y = m
  for (let d = trace.length - 1; d > 0; d--) {
    const prev = trace[d - 1]
    const k = x - y
    const at = (kk: number) => prev[kk + d - 1]
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1
    const prevX = at(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) { ops.push('eq'); x--; y-- }
    if (prevK === k + 1) { ops.push('ins'); y-- } else { ops.push('del'); x-- }
    x = prevX
    y = prevY
  }
  while (x > 0 && y > 0) { ops.push('eq'); x--; y-- }
  return ops.reverse()
}

/** Same strings, same numbers: comparing numbers is what keeps Myers fast. */
function interner() {
  const ids = new Map<string, number>()
  return (s: string) => {
    let id = ids.get(s)
    if (id === undefined) { id = ids.size; ids.set(s, id) }
    return id
  }
}

const words = (text: string) => text.match(/\s+|[^\s]+/g) ?? []
const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

/** Words of the old and new passage, joined into runs of the same kind. */
function wordParts(before: string, after: string): DiffPart[] {
  const a = words(before)
  const b = words(after)
  const id = interner()
  const ops = a.length + b.length < 6000 ? myers(a.map(id), b.map(id), 400) : null
  if (!ops) {
    return [before && { op: 'del' as const, text: before }, after && { op: 'ins' as const, text: after }].filter(Boolean) as DiffPart[]
  }
  const parts: DiffPart[] = []
  let i = 0
  let j = 0
  for (const op of ops) {
    const text = op === 'ins' ? b[j++] : a[i++]
    if (op === 'eq') j++
    const last = parts[parts.length - 1]
    if (last && last.op === op) last.text += text
    else parts.push({ op, text })
  }
  // Spaces alone between two changes read better inside them.
  return parts.filter((p, n) => !(p.op === 'eq' && !p.text.trim() && n > 0 && n < parts.length - 1 && parts[n - 1].op !== 'eq' && parts[n + 1].op !== 'eq'))
}

/** Lines of the current version → lines of the proposed one. */
export function diffLines(before: TextLine[], after: TextLine[], maxD = 3000): TextDiff | null {
  const id = interner()
  const ops = myers(before.map((l) => id(l.text)), after.map((l) => id(l.text)), maxD)
  if (!ops) return null
  const blocks: Block[] = []
  const changes: Change[] = []
  let i = 0
  let j = 0
  let removedLines: TextLine[] = []
  let addedLines: TextLine[] = []
  const flush = () => {
    if (!removedLines.length && !addedLines.length) return
    const parts = wordParts(removedLines.map((l) => l.text).join('\n'), addedLines.map((l) => l.text).join('\n'))
    const change: Change = {
      page: addedLines[0]?.page ?? after[j]?.page ?? after[j - 1]?.page ?? null,
      oldPage: removedLines[0]?.page ?? null,
      parts,
      added: parts.filter((p) => p.op === 'ins').reduce((sum, p) => sum + countWords(p.text), 0),
      removed: parts.filter((p) => p.op === 'del').reduce((sum, p) => sum + countWords(p.text), 0),
    }
    if (change.added || change.removed) {
      changes.push(change)
      blocks.push({ op: 'change', change })
    }
    removedLines = []
    addedLines = []
  }
  for (const op of ops) {
    if (op === 'eq') {
      flush()
      const last = blocks[blocks.length - 1]
      if (last?.op === 'eq') last.lines.push(after[j])
      else blocks.push({ op: 'eq', lines: [after[j]] })
      i++
      j++
    } else if (op === 'del') {
      // A change stays on one page, so that it can be found on it.
      if (removedLines.length && removedLines[removedLines.length - 1].page !== before[i].page) flush()
      removedLines.push(before[i++])
    } else {
      if (addedLines.length && addedLines[addedLines.length - 1].page !== after[j].page) flush()
      addedLines.push(after[j++])
    }
  }
  flush()
  return {
    blocks, changes,
    added: changes.reduce((sum, c) => sum + c.added, 0),
    removed: changes.reduce((sum, c) => sum + c.removed, 0),
  }
}

/** A text cut into lines without blanks or doubled spaces (a PDF's text runs, a Markdown file). */
export function toLines(text: string, page: number | null = null): TextLine[] {
  return text.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).map((line) => ({ text: line, page }))
}
