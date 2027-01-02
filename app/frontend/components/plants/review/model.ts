import type { Evidence, FieldSpecs, MergePick, MergeTarget, Naming, ReviewSheet, SheetField, Value } from './types'

// The rules of the review screen, without React: what each line offers, what
// is settled, what comes next. Tested in test/frontend/plants/review.test.ts.

/** The line of the plant's name, before its values. */
export const NAME = '_name'
const LISTS = ['many', 'months', 'countries']

export const isBlank = (v: Value | undefined): boolean => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

export function sameValue(a: Value | undefined, b: Value | undefined): boolean {
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b)
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && [...a].map(String).sort().join() === [...b].map(String).sort().join()
  return String(a) === String(b)
}

/** Both lists together, months in order. */
export function union(a: Value, b: Value): Value {
  const all = [...new Set([...((a ?? []) as (string | number)[]), ...((b ?? []) as (string | number)[])])]
  return (all.every((x) => typeof x === 'number') ? (all as number[]).sort((x, y) => x - y) : all) as Value
}

export type Option = {
  value: Value
  /** The sheet's own value. */
  own?: boolean
  /** The pages that say it. */
  by: Evidence[]
  neighbours?: boolean
  both?: boolean
}

/** What a line offers: the sheet's value first, then one per distinct value of the pages. */
export function optionsOf(f: SheetField, spec: FieldSpecs[string]): Option[] {
  const agrees = (e: Evidence) => e.relation === 'same' || e.relation === 'part'
  const options: Option[] = [{ value: f.value, own: true, by: f.evidence.filter(agrees) }]
  for (const e of f.evidence) {
    // PFAF only cross-checks: what it says is compared, never offered.
    if (agrees(e) || !e.citable) continue
    const known = options.find((o) => !o.own && sameValue(o.value, e.value))
    if (known) known.by.push(e)
    else options.push({ value: e.value, by: [e] })
  }
  if (f.warning && !options.some((o) => sameValue(o.value, f.warning!.value))) options.push({ value: f.warning.value, by: [], neighbours: true })
  if (LISTS.includes(spec.kind) && options[1] && !isBlank(f.value)) {
    const both = union(f.value, options[1].value)
    if (!options.some((o) => sameValue(o.value, both))) options.push({ value: both, by: options[1].by, both: true })
  }
  return options
}

/** What PFAF says that the sheet does not, to compare only. */
export const compared = (f: SheetField): Evidence[] => f.evidence.filter((e) => !e.citable && e.relation !== 'same' && e.relation !== 'part')

export const isDone = (s: ReviewSheet): boolean => s.outcome !== null
export const isMerging = (s: ReviewSheet): boolean => s.decisions.naming?.act === 'merge'
export const fieldOf = (s: ReviewSheet, field: string): SheetField | undefined => s.fields.find((f) => f.field === field)
export const decisionOf = (s: ReviewSheet, field: string) => s.decisions.fields?.[field]
/** The value as it will be published. */
export const valueOf = (s: ReviewSheet, field: string): Value => decisionOf(s, field)?.value ?? (decisionOf(s, field) ? null : fieldOf(s, field)?.value ?? null)

/** The values that differ between the sheet and the one it is merged into. */
export function mergeFields(s: ReviewSheet, target: MergeTarget): string[] {
  return s.fields.filter((f) => {
    const kept = target.values[f.field]
    if (isBlank(f.value) || sameValue(f.value, kept)) return false
    return !(Array.isArray(f.value) && Array.isArray(kept) && f.value.every((x) => (kept as (string | number)[]).includes(x)))
  }).map((f) => f.field)
}

export function mergeOptions(s: ReviewSheet, target: MergeTarget, field: string): { pick: MergePick; value: Value }[] {
  const kept = target.values[field] ?? null
  const mine = fieldOf(s, field)?.value ?? null
  const options: { pick: MergePick; value: Value }[] = [{ pick: 'kept', value: kept }, { pick: 'this', value: mine }]
  if (Array.isArray(mine) && Array.isArray(kept) && kept.length > 0) {
    const both = union(kept, mine)
    if (!sameValue(both, mine)) options.push({ pick: 'both', value: both })
  }
  return options
}

/** The value kept unless one chooses: the catalogue's, or this one's when it has none (as the server does). */
export const mergePick = (s: ReviewSheet, target: MergeTarget, field: string): MergePick =>
  s.decisions.merge?.[field] ?? (isBlank(target.values[field]) ? 'this' : 'kept')

export type NameOption = { naming: Naming; label: string; act: 'merge' | 'rename' | 'keep' }

/** What GBIF leads to: merge with the one the catalogue has, take the accepted name, or keep it. */
export function nameOptions(s: ReviewSheet, chosen?: MergeTarget | null): NameOption[] {
  const options: NameOption[] = []
  const suggested = s.naming?.suggestedName
  if (s.naming?.existing) options.push({ act: 'merge', label: s.naming.existing.latinName, naming: { act: 'merge', target_id: s.naming.existing.id } })
  else if (suggested) options.push({ act: 'rename', label: suggested, naming: { act: 'rename', to: suggested } })
  // A name or a duplicate the reviewer found by themselves stays on offer.
  const own = s.decisions.naming
  if (own?.act === 'rename' && own.to !== suggested) options.push({ act: 'rename', label: own.to, naming: own })
  if (own?.act === 'merge' && own.target_id !== s.naming?.existing?.id) options.push({ act: 'merge', label: chosen?.latinName ?? '…', naming: own })
  options.push({ act: 'keep', label: s.latinName, naming: { act: 'keep' } })
  return options
}

export const sameNaming = (a: Naming | undefined, b: Naming): boolean =>
  a?.act === b.act && (b.act === 'rename' ? (a as { to: string }).to === b.to : b.act === 'merge' ? (a as { target_id: number }).target_id === b.target_id : true)

export function isSettled(s: ReviewSheet, line: string): boolean {
  if (line === NAME) return !s.doubtfulName || s.decisions.naming !== undefined
  return isMerging(s) || decisionOf(s, line) !== undefined || fieldOf(s, line)?.state !== 'decide'
}

const ORDER = [['decide'], ['ok', 'partly', 'cross'], ['open']] as const
export type Groups = { decide: string[]; agree: string[]; open: string[] }

export function groupsOf(s: ReviewSheet): Groups {
  const [decide, agree, open] = ORDER.map((states) => s.fields.filter((f) => (states as readonly string[]).includes(f.state)).map((f) => f.field))
  return { decide, agree, open }
}

/** The lines of a sheet from top to bottom, the ones the arrows walk through. */
export function linesOf(s: ReviewSheet, target: MergeTarget | null, nameShown = false): string[] {
  const head = s.doubtfulName || s.decisions.naming !== undefined || nameShown ? [NAME] : []
  if (isMerging(s)) return target ? [...head, ...mergeFields(s, target)] : head
  const g = groupsOf(s)
  return [...head, ...g.decide, ...g.agree, ...g.open]
}

export const leftOf = (s: ReviewSheet): number => (isDone(s) ? 0 : linesOf(s, null).filter((l) => !isSettled(s, l)).length)

/** « Par champ »: the sheets where this value is worth a look. */
export const sheetsToSettle = (sheets: ReviewSheet[], field: string): ReviewSheet[] =>
  sheets.filter((s) => !isDone(s) && !isMerging(s) && fieldOf(s, field)?.state === 'decide')

export type Step = { id: number; line: string }
const at = (steps: Step[], id: number, line: string | null) => steps.findIndex((x) => x.id === id && x.line === line)

export function neighbourStep(steps: Step[], id: number, line: string | null, by: 1 | -1): Step | null {
  if (steps.length === 0) return null
  const i = at(steps, id, line)
  if (i < 0) return by > 0 ? steps[0] : steps[steps.length - 1]
  return steps[Math.min(steps.length - 1, Math.max(0, i + by))]
}

/** The next line still to settle after this one, going round. */
export function nextToSettle(steps: Step[], sheets: ReviewSheet[], id: number, line: string | null): Step | null {
  const i = at(steps, id, line)
  const unsettled = (x: Step) => { const s = sheets.find((y) => y.id === x.id); return !!s && !isSettled(s, x.line) }
  return [...steps.slice(i + 1), ...steps.slice(0, i + 1)].find(unsettled) ?? null
}

/** The page to read for a line: the one that says otherwise, else any that speaks of it. */
export function bestPage(f: SheetField | undefined): Evidence['page'] | null {
  if (!f) return null
  const wiki = f.evidence.filter((e) => e.page.startsWith('wikipedia'))
  return (wiki.find((e) => e.relation === 'adds' || e.relation === 'differs') ?? wiki[0] ?? f.evidence.find((e) => e.citable) ?? f.evidence[0])?.page ?? null
}

export type Piece = { text: string; fields: string[] }

/** A paragraph cut where passages of the page speak of a value, to highlight them. */
export function pieces(paragraph: string, passages: { field: string; excerpt: string }[]): Piece[] {
  const hits = passages.flatMap(({ field, excerpt }) => {
    // What was kept may have been cut short with an ellipsis.
    const words = excerpt.replace(/(…|\.\.\.)$/, '').trim()
    const from = words ? paragraph.indexOf(words) : -1
    return from < 0 ? [] : [{ from, to: from + words.length, field }]
  })
  if (hits.length === 0) return [{ text: paragraph, fields: [] }]
  const cuts = [...new Set([0, paragraph.length, ...hits.flatMap((h) => [h.from, h.to])])].sort((a, b) => a - b)
  return cuts.slice(0, -1).map((from, i) => ({
    text: paragraph.slice(from, cuts[i + 1]),
    fields: [...new Set(hits.filter((h) => h.from <= from && h.to >= cuts[i + 1]).map((h) => h.field))],
  }))
}

/** The size a passage gives, in metres (« growing 30 to 60 cm tall »), to start the editor with. */
export function sizeIn(text: string): number | null {
  const found = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(cm|m\b|met|mèt)/gi)].pop()
  if (!found) return null
  const n = parseFloat(found[1].replace(',', '.'))
  return found[2].toLowerCase() === 'cm' ? Math.round(n) / 100 : n
}

/** What the person typed, read for this field; null when it cannot be. */
export function readNumber(raw: string, kind: string): number | null {
  const n = Number(raw.trim().replace(',', '.'))
  if (!raw.trim() || !Number.isFinite(n) || n <= 0) return null
  if (kind === 'metres') return n < 200 ? n : null
  if (!Number.isInteger(n)) return null
  return kind === 'zone' ? (n <= 13 ? n : null) : kind === 'rating' ? (n <= 5 ? n : null) : n
}

/** A merged sheet comes back with little more than its name: the rest is empty, and it keeps a number of its own. */
export function normalized(s: ReviewSheet): ReviewSheet {
  const empty = { commonName: null, slug: '', plantType: null, genus: null, family: null, gbifKey: null, otherNames: [], proposedBy: null, proposedAt: '',
    mapsCount: 0, check: 'done' as const, naming: null, doubtfulName: false, fields: [], photos: [], decisions: {} }
  return { ...empty, ...s, id: s.id ?? -(s.reviewId ?? 0), decisions: s.decisions ?? {} }
}

/**
 * The lot as the server has it now, joined to the one on screen: new
 * comparisons come in, what is decided or finished here stays as it is.
 */
export function mergeIncoming(mine: ReviewSheet[], incoming: ReviewSheet[]): ReviewSheet[] {
  const same = (a: ReviewSheet, b: ReviewSheet) => a.id === b.id || (a.reviewId != null && a.reviewId === b.reviewId)
  const joined = incoming.map((s) => {
    const own = mine.find((x) => same(x, s))
    if (!own) return s
    if (own.outcome !== null) return own.outcome === 'asking' && s.outcome === null && s.question?.answer ? s : own
    if (s.outcome !== null) return own
    // GBIF is asked from here: what it said is not lost with a slower answer.
    const names = s.naming ? s.fields : s.fields.map((f) => (f.field.startsWith('common_names') ? own.fields.find((x) => x.field === f.field) ?? f : f))
    return { ...s, naming: s.naming ?? own.naming, doubtfulName: s.naming ? s.doubtfulName : own.doubtfulName, fields: names, decisions: own.decisions }
  })
  return [...joined, ...mine.filter((s) => s.outcome !== null && !incoming.some((x) => same(x, s)))]
}
