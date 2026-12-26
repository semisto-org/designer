// The formatting of a message: the few signs of Markdown a discussion needs
// (**bold**, *italic*, ~~struck~~, `code`, lists, « > » quotes). The body
// stays plain text; only what is shown changes. The phone app carries a copy
// of this file (mobile/src/lib/format.ts, kept identical by its tests), and
// Collab::MessageFormat reads the same signs for e-mails and excerpts: the
// three share test/fixtures/files/message_format_cases.json. No imports, so
// node:test can load it.

export type Mark = 'bold' | 'italic' | 'strike' | 'code'

/** A stretch of text with its marks. */
export type Span = { text: string; marks: Mark[] }

export type Block =
  | { kind: 'text'; spans: Span[] }
  | { kind: 'quote'; spans: Span[] }
  | { kind: 'bullets'; items: Span[][] }
  | { kind: 'numbers'; start: number; items: Span[][] }

const SIGNS: [string, Mark][] = [['**', 'bold'], ['~~', 'strike'], ['`', 'code'], ['*', 'italic'], ['_', 'italic']]
const WORD = /[\p{L}\p{N}_]/u
const SPACE = /\s/
const URL_HERE = /https?:\/\/[^\s<>"']+/iy

/** Where the sign opened at `from` closes, or -1: on the same line, against the text, never inside a word. */
function closing(text: string, sign: string, from: number): number {
  for (let j = from + 1; j <= text.length - sign.length; j++) {
    if (text[j] === '\n') return -1
    if (!text.startsWith(sign, j)) continue
    // Of « *** », the last signs close.
    while (text.startsWith(sign, j + 1)) j++
    if (sign === '*' && text[j - 1] === '*') continue
    const after = text[j + sign.length]
    if (SPACE.test(text[j - 1]) || (after !== undefined && WORD.test(after))) continue
    return j
  }
  return -1
}

/** Where the line of `from` ends. */
function lineEnd(text: string, from: number): number {
  const end = text.indexOf('\n', from)
  return end < 0 ? text.length : end
}

/** Reads the marks inside a line or a paragraph. A link keeps its signs. */
export function formatSpans(text: string, marks: Mark[] = []): Span[] {
  const spans: Span[] = []
  let plain = ''
  // A sign that does not close before the end of its line does not for a later one either: looked for once.
  const unclosed = new Map<string, number>()
  const flush = () => { if (plain) spans.push({ text: plain, marks }); plain = '' }
  let i = 0
  scan: while (i < text.length) {
    URL_HERE.lastIndex = i
    const url = URL_HERE.exec(text)
    if (url) {
      const link = url[0].replace(/[*_~`]+$/, '')
      plain += link
      i += link.length
      continue
    }
    for (const [sign, mark] of SIGNS) {
      if (marks.includes(mark) || !text.startsWith(sign, i)) continue
      const before = text[i - 1]
      const from = i + sign.length
      const next = text[from]
      if ((before !== undefined && WORD.test(before)) || next === undefined || SPACE.test(next)) continue
      if (next === sign[0] && (sign !== '**' || text[from + 1] === '*')) continue
      if (from < (unclosed.get(sign) ?? 0)) continue
      const end = closing(text, sign, from)
      if (end < 0) { unclosed.set(sign, lineEnd(text, from)); continue }
      const inner = text.slice(from, end)
      flush()
      spans.push(...(mark === 'code' ? [{ text: inner, marks: [...marks, mark] }] : formatSpans(inner, [...marks, mark])))
      i = end + sign.length
      continue scan
    }
    plain += text[i]
    i++
  }
  flush()
  return spans
}

const BULLET = /^ {0,3}[-*•] +(\S.*)$/
const NUMBER = /^ {0,3}(\d{1,3})[.)] +(\S.*)$/
const QUOTE = /^> ?(.*)$/

/** Splits a message into paragraphs, lists and quotes. */
export function formatBlocks(body: string): Block[] {
  const blocks: Block[] = []
  let lines: string[] = []
  let kind: 'text' | 'quote' = 'text'
  const flush = () => {
    const text = lines.join('\n').replace(/^(?:[ \t]*\n)+|\s+$/g, '')
    if (text) blocks.push({ kind, spans: formatSpans(text) })
    lines = []
  }
  for (const line of body.split('\n')) {
    const bullet = BULLET.exec(line)
    const number = bullet ? null : NUMBER.exec(line)
    const last = blocks[blocks.length - 1]
    if (bullet) {
      const open = lines.length === 0
      flush()
      if (open && last?.kind === 'bullets') last.items.push(formatSpans(bullet[1]))
      else blocks.push({ kind: 'bullets', items: [formatSpans(bullet[1])] })
    } else if (number) {
      const open = lines.length === 0
      flush()
      if (open && last?.kind === 'numbers') last.items.push(formatSpans(number[2]))
      else blocks.push({ kind: 'numbers', start: Number(number[1]), items: [formatSpans(number[2])] })
    } else {
      const quote = QUOTE.exec(line)
      const wanted = quote ? 'quote' : 'text'
      if (wanted !== kind) flush()
      kind = wanted
      lines.push(quote ? quote[1] : line)
    }
  }
  flush()
  return blocks
}

/** A text box: what it holds and what is selected in it. */
export type Field = { text: string; start: number; end: number }

/** Puts the sign around the selection, or takes it away; with nothing selected, the cursor waits between the two. */
export function toggleMark({ text, start, end }: Field, sign: '**' | '*' | '~~'): Field {
  // Selecting by double tap often takes the space along.
  while (start < end && SPACE.test(text[start])) start++
  while (end > start && SPACE.test(text[end - 1])) end--
  const size = sign.length
  const inside = text.slice(start, end)
  const alone = (at: number, step: number) => sign !== '*' || text[at + step] !== '*'
  if (text.slice(start - size, start) === sign && text.slice(end, end + size) === sign && start >= size && alone(start - 1, -1) && alone(end, 1)) {
    return { text: text.slice(0, start - size) + inside + text.slice(end + size), start: start - size, end: end - size }
  }
  return { text: text.slice(0, start) + sign + inside + sign + text.slice(end), start: start + size, end: end + size }
}

export type LineKind = 'bullets' | 'numbers' | 'quote'
const PREFIX: Record<LineKind, RegExp> = { bullets: /^[-*•] +/, numbers: /^\d{1,3}[.)] +/, quote: /^> ?/ }

/** Makes the selected lines a list or a quote, or ordinary lines again. */
export function toggleLines({ text, start, end }: Field, kind: LineKind): Field {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const stop = text.indexOf('\n', end)
  const to = stop < 0 ? text.length : stop
  const lines = text.slice(from, to).split('\n')
  const on = lines.every((line) => PREFIX[kind].test(line))
  const made = lines.map((line, index) => {
    if (on) return line.replace(PREFIX[kind], '')
    const bare = line.replace(PREFIX.bullets, '').replace(PREFIX.numbers, '').replace(PREFIX.quote, '')
    return (kind === 'bullets' ? '- ' : kind === 'quote' ? '> ' : `${index + 1}. `) + bare
  }).join('\n')
  const next = text.slice(0, from) + made + text.slice(to)
  const moved = made.length - (to - from)
  // One line keeps its cursor in place; several stay selected.
  return lines.length === 1
    ? { text: next, start: Math.max(from, start + moved), end: Math.max(from, end + moved) }
    : { text: next, start: from, end: to + moved }
}

/**
 * A line break just typed at `cursor` inside a list: the next item starts by
 * itself, and a break on an empty item leaves the list. Null elsewhere.
 */
export function continueList(text: string, cursor: number): { text: string; cursor: number } | null {
  if (text[cursor - 1] !== '\n') return null
  const from = text.lastIndexOf('\n', cursor - 2) + 1
  const line = text.slice(from, cursor - 1)
  const match = /^( {0,3})(?:([-*•])|(\d{1,3})([.)]))( +)(.*)$/.exec(line)
  if (!match) return null
  const [, indent, bullet, number, dot, gap, rest] = match
  if (!rest.trim()) return { text: text.slice(0, from) + text.slice(cursor), cursor: from }
  const prefix = `${indent}${bullet ?? `${Number(number) + 1}${dot}`}${gap}`
  return { text: text.slice(0, cursor) + prefix + text.slice(cursor), cursor: cursor + prefix.length }
}
