import { router } from '@inertiajs/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { gbifNames } from './gbifQueue'
import {
  NAME, bestPage, decisionOf, fieldOf, isBlank, isDone, isMerging, isSettled, leftOf, linesOf, mergeIncoming, mergeOptions,
  nameOptions, neighbourStep, nextToSettle, normalized, optionsOf, readNumber, sheetsToSettle, sizeIn, type NameOption, type Option, type Step,
} from './model'
import type { Decisions, FieldDecision, FieldSpecs, GbifName, MergePick, MergeTarget, Naming, PageKey, PhotoChoices, Proof, ReviewSheet, Value } from './types'

export type View = 'sheet' | 'field' | 'end'
export type Tab = PageKey | 'more'
/** What is being written on the focused line. */
export type Draft = { value: Value; page: Proof | null; url: string; quote?: string }
type Cursor = { view: View; sid: number | null; line: string | null; field: string }
type Past = { cursor: Cursor } & ({ kind: 'decisions'; id: number; before: Decisions } | { kind: 'finish'; id: number })
export type Props = { sheets: ReviewSheet[]; questions: ReviewSheet[]; fields: FieldSpecs }

const SAVE_AFTER = 500
const message = (error: unknown) => (error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('plant_review.errors.failed'))

/**
 * The whole state of the review screen: the sheets of the lot, where the
 * reviewer stands, and what each gesture does. Decisions are kept on the
 * server as they come; the catalogue only changes when a sheet is published.
 */
export function useReview({ sheets: given, questions: asked, fields: specs }: Props) {
  const [sheets, setSheets] = useState(() => given.map(normalized))
  const questions = useMemo(() => asked.map(normalized), [asked])
  const [cursor, setCursor] = useState<Cursor>(() => start(given.map(normalized)))
  const [tab, setTab] = useState<Tab>('wikipedia_en')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [nameShown, setNameShown] = useState(false)
  const [targets, setTargets] = useState<Record<number, MergeTarget>>({})
  const [names, setNames] = useState<Record<number, GbifName[] | 'unavailable'>>({})
  const [queueOpen, setQueueOpen] = useState(false)
  const [readerOpen, setReaderOpen] = useState(false)
  const [past, setPast] = useState<Past[]>([])

  const sheet = sheets.find((s) => s.id === cursor.sid) ?? questions.find((s) => s.id === cursor.sid) ?? null
  /** Another reviewer's question: read, answer, but decide nothing. */
  const isQuestion = !!sheet && !sheets.includes(sheet)
  const locked = !sheet || isQuestion || isDone(sheet)
  const naming = sheet?.decisions.naming
  const target = naming?.act === 'merge' ? targets[naming.target_id] ?? null : null
  const steps: Step[] = !sheet ? []
    : cursor.view === 'field' ? sheetsToSettle(sheets, cursor.field).map((s) => ({ id: s.id, line: cursor.field }))
      : linesOf(sheet, target, nameShown).map((line) => ({ id: sheet.id, line }))
  /** The fields where some sheet of the lot is worth a look. */
  const openFields = Object.keys(specs).filter((f) => sheetsToSettle(sheets, f).length > 0)

  // Keyboard handlers and timers read the last state, not the one they were made with.
  const now = { sheets, questions, cursor, sheet, draft, target, steps, past, tab, locked, targets, openFields }
  const last = useRef(now)
  last.current = now

  /* Moving */

  const focus = useCallback((id: number | null, line: string | null, view: View = last.current.cursor.view, field = last.current.cursor.field, list = last.current.sheets) => {
    const s = list.find((x) => x.id === id) ?? last.current.questions.find((x) => x.id === id)
    if (id !== last.current.cursor.sid) setNameShown(false)
    setCursor({ view, sid: id, line, field })
    setDraft(null)
    if (!s) return
    const best = line === NAME ? 'gbif' : bestPage(line ? fieldOf(s, line) : undefined)
    if (best) setTab(best)
  }, [])

  const firstOpen = (s: ReviewSheet) => (isDone(s) || isMerging(s) ? null : linesOf(s, null).find((l) => !isSettled(s, l)) ?? null)
  const openSheet = useCallback((id: number, list = last.current.sheets) => {
    const s = list.find((x) => x.id === id) ?? last.current.questions.find((x) => x.id === id)
    if (!s) return
    setQueueOpen(false)
    setReaderOpen(false)
    focus(id, last.current.questions.includes(s) ? null : firstOpen(s), 'sheet', undefined, list)
  }, [focus])

  const openField = useCallback((field: string) => {
    const rows = sheetsToSettle(last.current.sheets, field)
    const s = rows.find((x) => !isSettled(x, field)) ?? rows[0]
    setQueueOpen(false)
    focus(s?.id ?? null, s ? field : null, 'field', field)
  }, [focus])

  const setView = (view: 'sheet' | 'field') => {
    if (view === 'field') {
      const { sheets: list, openFields: fields, cursor: c } = last.current
      return openField((c.line && fields.includes(c.line) ? c.line : fields.find((f) => sheetsToSettle(list, f).some((s) => !isSettled(s, f)))) ?? fields[0] ?? 'flowering_months')
    }
    const { sheet: s, sheets: list } = last.current
    const next = s && !isDone(s) ? s : list.find((x) => !isDone(x))
    if (next) openSheet(next.id)
    else setCursor((c) => ({ ...c, view: 'end' }))
  }

  const move = (by: 1 | -1) => {
    const { steps: list, cursor: c } = last.current
    const next = neighbourStep(list, c.sid ?? 0, c.line, by)
    if (next) focus(next.id, next.line)
  }

  /** The sheet before or after, among those still to do. */
  const turn = (by: 1 | -1) => {
    const { sheets: list, cursor: c } = last.current
    const open = list.filter((s) => !isDone(s) || s.id === c.sid)
    if (open.length === 0) return
    openSheet(open[(open.findIndex((s) => s.id === c.sid) + by + open.length) % open.length].id)
  }

  /* Keeping decisions */

  // One thing at a time per sheet: a publication never overtakes the
  // decisions sent before it.
  const chains = useRef(new Map<number, Promise<unknown>>())
  const enqueue = <T,>(id: number, job: () => Promise<T>): Promise<T> => {
    const run = (chains.current.get(id) ?? Promise.resolve()).then(job, job)
    chains.current.set(id, run.catch(() => undefined))
    return run
  }
  const timers = useRef(new Map<number, number>())
  const saveNow = (id: number) => {
    window.clearTimeout(timers.current.get(id))
    if (!timers.current.delete(id)) return
    const s = last.current.sheets.find((x) => x.id === id)
    if (!s || isDone(s)) return
    enqueue(id, () => api(`/plants/review/${id}`, { method: 'PATCH', body: { decisions: s.decisions } }))
      .catch((error) => toast(error instanceof ApiError && error.status < 500 ? message(error) : t('plant_review.top.saving_failed'), { tone: 'error' }))
  }
  const saveSoon = (id: number) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.set(id, window.setTimeout(() => saveNow(id), SAVE_AFTER))
  }
  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden') [...timers.current.keys()].forEach(saveNow) }
    document.addEventListener('visibilitychange', flush)
    const leaving = router.on('before', () => [...timers.current.keys()].forEach(saveNow))
    return () => { document.removeEventListener('visibilitychange', flush); leaving(); [...timers.current.keys()].forEach(saveNow) }
  }, [])

  const put = (id: number, change: (s: ReviewSheet) => ReviewSheet) => {
    const list = last.current.sheets.map((s) => (s.id === id ? change(s) : s))
    last.current.sheets = list
    setSheets(list)
    return list
  }
  const remember = (entry: Past) => setPast((p) => [...p.slice(-59), entry])

  const decide = (change: Partial<Decisions>, id = last.current.cursor.sid) => {
    const s = last.current.sheets.find((x) => x.id === id)
    if (!s || isDone(s)) return null
    remember({ kind: 'decisions', id: s.id, before: s.decisions, cursor: last.current.cursor })
    const list = put(s.id, (x) => ({ ...x, decisions: { ...x.decisions, ...change } }))
    saveSoon(s.id)
    return list
  }

  const advance = (list: ReviewSheet[]) => {
    const { cursor: c, steps: before } = last.current
    const s = list.find((x) => x.id === c.sid)
    const chain = c.view === 'field' || !s ? before : linesOf(s, null, true).map((line) => ({ id: s.id, line }))
    const next = nextToSettle(chain, list, c.sid ?? 0, c.line)
    focus(next?.id ?? c.sid, next?.line ?? null, undefined, undefined, list)
  }

  const settle = (field: string, decision: FieldDecision) => {
    const s = last.current.sheet
    if (!s) return
    const list = decide({ fields: { ...s.decisions.fields, [field]: decision } })
    if (list) advance(list)
  }

  const take = (o: Option) => {
    const { cursor: c, locked: closed } = last.current
    if (closed || !c.line) return
    const e = o.own ? undefined : o.by.find((x) => x.citable)
    settle(c.line, { value: o.value, how: o.own ? 'keep' : 'take', ...(e && { page: e.page as Proof, url: e.url ?? undefined, excerpt: e.excerpt ?? undefined }) })
  }

  /* The name, and merging */

  const loadTarget = useCallback((id: number, targetId: number) => {
    if (last.current.targets[targetId]) return
    api<MergeTarget>(`/plants/review/${id}/compare?with=${targetId}`)
      .then((found) => setTargets((all) => ({ ...all, [targetId]: found })))
      .catch(() => toast(t('plant_review.errors.no_target'), { tone: 'error' }))
  }, [])
  const targetId = naming?.act === 'merge' ? naming.target_id : null
  useEffect(() => { if (targetId && sheet && !isDone(sheet)) loadTarget(sheet.id, targetId) }, [targetId, sheet?.id, loadTarget])

  const chooseName = (choice: Naming) => {
    if (last.current.locked) return
    const list = decide({ naming: choice })
    if (list) advance(list)
  }
  const pickMerge = (field: string, pick: MergePick) => {
    const s = last.current.sheet
    if (s) decide({ merge: { ...s.decisions.merge, [field]: pick } })
  }

  /** The nth option of the focused line: 0 is the sheet's own value. */
  const choose = (i: number) => {
    const { sheet: s, cursor: c, target: into, locked: closed } = last.current
    if (closed || !s || !c.line) return
    if (c.line === NAME) { const o: NameOption | undefined = nameOptions(s, into)[i]; if (o) chooseName(o.naming); return }
    if (isMerging(s)) { const o = into && mergeOptions(s, into, c.line)[i]; if (o) pickMerge(c.line, o.pick); return }
    const f = fieldOf(s, c.line)
    const o = f && optionsOf(f, specs[c.line])[i]
    if (o) take(o)
  }

  /* Writing another value */

  const edit = (quote?: string) => {
    const { sheet: s, cursor: c, locked: closed, tab: page } = last.current
    if (closed || !s || !c.line || c.line === NAME || isMerging(s)) return
    const kind = specs[c.line].kind
    const own = decisionOf(s, c.line)?.value ?? fieldOf(s, c.line)?.value ?? null
    let value: Value = Array.isArray(own) ? [...own] as Value : own ?? (['many', 'months', 'countries'].includes(kind) ? [] : '')
    if (typeof value === 'number') value = String(value).replace('.', ',')
    if (quote && kind === 'metres') value = String(sizeIn(quote) ?? value).replace('.', ',')
    if (quote && kind === 'text') value = quote
    setReaderOpen(false)
    setDraft({ value, page: quote ? (page as Proof) : null, url: '', quote })
  }

  const saveDraft = (urlOf: (page: Proof) => string | undefined) => {
    const { draft: d, cursor: c } = last.current
    if (!d || !c.line) return
    const { kind } = specs[c.line]
    let value = d.value
    if (['metres', 'zone', 'rating', 'years', 'count'].includes(kind)) {
      value = readNumber(String(d.value ?? ''), kind)
      if (value === null) return toast(t(kind === 'metres' ? 'plant_review.errors.metres' : 'plant_review.errors.whole'), { tone: 'error' })
    } else if (typeof value === 'string') value = value.trim()
    if (isBlank(value) && !Array.isArray(value)) return toast(t('plant_review.errors.blank'), { tone: 'error' })
    if (d.page === 'web' && !/^https?:\/\/[^\s/]+\.[^\s/]+\S*$/.test(d.url.trim())) return toast(t('plant_review.errors.url'), { tone: 'error' })
    if (d.page === 'web' && /^https?:\/\/([^/]+\.)?pfaf\.org(\/|$|:)/i.test(d.url.trim())) return toast(t('plant_review.errors.pfaf'), { tone: 'error' })
    settle(c.line, { value, how: 'edit', ...(d.page && { page: d.page, url: d.page === 'web' ? d.url.trim() : urlOf(d.page) }), ...(d.quote && d.page?.startsWith('wikipedia') && { excerpt: d.quote }) })
  }

  const photos = (change: (p: PhotoChoices) => PhotoChoices) => {
    const s = last.current.sheet
    if (s) decide({ photos: change(s.decisions.photos ?? {}) })
  }

  /* Ending a sheet */

  const goOn = (id: number, list: ReviewSheet[]) => {
    const i = list.findIndex((s) => s.id === id)
    const next = [...list.slice(i + 1), ...list.slice(0, i)].find((s) => !isDone(s))
    if (next) openSheet(next.id, list)
    else { setCursor((c) => ({ ...c, view: 'end', line: null })); setReaderOpen(false) }
  }

  // The reviewer is already on the next sheet while this one leaves; if the
  // server refuses it, they come back to it with the reason.
  const finish = (s: ReviewSheet, outcome: 'published' | 'merged' | 'rejected' | 'asking', path: string, body: unknown, said: string) => {
    window.clearTimeout(timers.current.get(s.id))
    timers.current.delete(s.id)
    const from = last.current.cursor
    goOn(s.id, put(s.id, (x) => ({ ...x, outcome })))
    const undoable = outcome === 'published' || outcome === 'rejected'
    if (undoable) remember({ kind: 'finish', id: s.id, cursor: from })
    enqueue(s.id, () => api(`/plants/review/${s.id}/${path}`, { method: 'POST', body }))
      .then(() => toast(said, { tone: 'success', action: undoable ? { label: t('plant_review.done.undo'), run: () => undoFinish(s.id) } : undefined }))
      .catch((error) => {
        const list = put(s.id, (x) => ({ ...x, outcome: null }))
        setPast((p) => p.filter((e) => !(e.kind === 'finish' && e.id === s.id)))
        openSheet(s.id, list)
        const field = error instanceof ApiError && typeof error.data.field === 'string' ? error.data.field : error instanceof ApiError && error.data.error === 'name_taken' ? NAME : null
        if (field) focus(s.id, field, 'sheet', undefined, list)
        toast(message(error), { tone: 'error' })
      })
  }

  const publish = async (asIs = false) => {
    const { sheet: s, cursor: c, target: into, locked: closed } = last.current
    if (closed || !s || c.view !== 'sheet') return
    if (s.doubtfulName && !s.decisions.naming) { focus(s.id, NAME); return toast(t('plant_review.done.name_first')) }
    if (leftOf(s) > 0 && !asIs) return focus(s.id, firstOpen(s))
    const named = s.decisions.naming
    const latin = named?.act === 'rename' ? named.to : s.latinName
    if (named?.act === 'merge') {
      if (!into) return
      const vars = { name: s.latinName, target: into.latinName }
      if (!(await confirmAction({ title: t('plant_review.confirm_merge.title', vars), body: t('plant_review.confirm_merge.body', vars), confirmLabel: t('plant_review.confirm_merge.ok') }))) return
      return finish(s, 'merged', 'publish', { decisions: s.decisions }, t('plant_review.done.merged', vars))
    }
    finish(s, 'published', 'publish', { decisions: s.decisions }, t('plant_review.done.published', { name: latin }))
  }

  const reject = () => {
    const { sheet: s, cursor: c, locked: closed } = last.current
    if (!closed && s && c.view === 'sheet') finish(s, 'rejected', 'reject', { decisions: s.decisions }, t('plant_review.done.rejected', { name: s.latinName }))
  }
  const ask = (question: string) => {
    const { sheet: s, locked: closed } = last.current
    if (!closed && s) finish(s, 'asking', 'ask', { question, decisions: s.decisions }, t('plant_review.done.asked', { name: s.latinName }))
  }
  const answer = (id: number, text: string) => api(`/plants/review/${id}/answer`, { method: 'POST', body: { answer: text } })
    .then(() => {
      toast(t('plant_review.ask.answered_toast'), { tone: 'success' })
      const next = last.current.sheets.find((s) => !isDone(s))
      if (next) openSheet(next.id)
      else setCursor((c) => ({ ...c, sid: null, line: null, view: 'sheet' }))
      router.reload({ only: ['questions', 'stock'] })
    })
    .catch((error) => toast(message(error), { tone: 'error' }))

  const undoFinish = (id: number) => {
    if (!last.current.sheets.some((s) => s.id === id && isDone(s))) return
    setPast((p) => p.filter((e) => !(e.kind === 'finish' && e.id === id)))
    return enqueue(id, () => api<{ sheet: ReviewSheet }>(`/plants/review/${id}/reopen`, { method: 'POST' }))
      .then(({ sheet: back }) => {
        const list = put(id, (x) => ({ ...normalized(back), naming: back.naming ?? x.naming, doubtfulName: back.naming ? back.doubtfulName : x.doubtfulName, outcome: null }))
        openSheet(id, list)
        toast(t('plant_review.done.undone'))
      })
      .catch((error) => toast(message(error), { tone: 'error' }))
  }

  const undo = () => {
    const entry = last.current.past[last.current.past.length - 1]
    if (!entry) return toast(t('plant_review.done.nothing_to_undo'))
    if (entry.kind === 'finish') return void undoFinish(entry.id)
    setPast((p) => p.slice(0, -1))
    const s = last.current.sheets.find((x) => x.id === entry.id)
    if (!s || isDone(s)) return
    const list = put(entry.id, (x) => ({ ...x, decisions: entry.before }))
    saveSoon(entry.id)
    focus(entry.cursor.sid, entry.cursor.line, entry.cursor.view, entry.cursor.field, list)
    toast(t('plant_review.done.undone'))
  }

  /* What arrives while one reads */

  useEffect(() => {
    const list = mergeIncoming(last.current.sheets, given.map(normalized))
    last.current.sheets = list
    setSheets(list)
    // A new lot opens on its first sheet; a returned one leaves nothing open.
    const { cursor: c, questions: others } = last.current
    const gone = c.sid !== null && ![...list, ...others].some((s) => s.id === c.sid)
    if (c.sid !== null && c.view !== 'end' && !gone) return
    const next = list.find((s) => !isDone(s))
    if (next) openSheet(next.id, list)
    else if (gone) setCursor({ view: list.length ? 'end' : 'sheet', sid: null, line: null, field: '' })
  }, [given])

  const reading = sheets.some((s) => !isDone(s) && s.check === 'pending')
  useEffect(() => {
    if (!reading) return
    const timer = window.setInterval(() => router.reload({ only: ['sheets'] }), 5000)
    return () => window.clearInterval(timer)
  }, [reading])

  const readPages = (id: number) => api(`/plants/review/${id}/check`, { method: 'POST' })
    .then(() => put(id, (s) => ({ ...s, check: 'pending' })))
    .catch((error) => toast(message(error), { tone: 'error' }))

  // GBIF is asked about every name of the lot as it opens, a few at a time.
  const askedGbif = useRef(new Set<number>())
  const askGbif = useCallback((id: number) => {
    askedGbif.current.add(id)
    gbifNames(id).then((answer) => {
      if ('unavailable' in answer) return setNames((all) => ({ ...all, [id]: 'unavailable' }))
      setNames((all) => ({ ...all, [id]: answer.names }))
      put(id, (s) => ({
        ...s, naming: answer.naming, doubtfulName: answer.doubtfulName, family: answer.family ?? s.family, gbifKey: answer.gbifKey,
        fields: s.fields.map((f) => answer.fields.find((x) => x.field === f.field) ?? f),
      }))
    })
  }, [])
  const ids = sheets.filter((s) => !isDone(s)).map((s) => s.id).join()
  useEffect(() => { ids.split(',').filter(Boolean).map(Number).forEach((id) => { if (!askedGbif.current.has(id)) askGbif(id) }) }, [ids, askGbif])

  return {
    specs, sheets, questions, sheet, isQuestion, locked, target, steps, openFields, names,
    view: cursor.view, line: cursor.line, field: cursor.field, tab, draft, queueOpen, readerOpen,
    setTab, setDraft, setQueueOpen, setReaderOpen, setView,
    showName: () => { setNameShown(true); if (sheet) focus(sheet.id, NAME) }, nameShown,
    focus, openSheet, openField, move, turn, choose, chooseName, pickMerge, edit, saveDraft, photos,
    publish, reject, ask, answer, reopen: undoFinish, undo, readPages, askGbif,
  }
}
export type Review = ReturnType<typeof useReview>

/** Where one arrives: the sheet named in the address, else the first one to do. */
function start(sheets: ReviewSheet[]): Cursor {
  const wanted = typeof window === 'undefined' ? 0 : Number(new URLSearchParams(window.location.search).get('sheet'))
  const s = sheets.find((x) => x.id === wanted) ?? sheets.find((x) => !isDone(x))
  if (!s) return { view: sheets.length ? 'end' : 'sheet', sid: null, line: null, field: '' }
  return { view: 'sheet', sid: s.id, line: isDone(s) || isMerging(s) ? null : linesOf(s, null).find((l) => !isSettled(s, l)) ?? null, field: '' }
}
