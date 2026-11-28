import { useCallback, useEffect, useRef, useState } from 'react'
import { mergeText } from '@/collab/mergeText'
import { api } from '@/lib/api'
import { requestJourneyRefresh } from '@/lib/journeyFlags'
import type { ProjectData, ProjectDraft, ProjectProgress, SectionValues } from '@/types/journey'

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

const DEBOUNCE_MS = 700
const RETRY_MS = 4000
/** A field typed in this long ago is still « mine »: a teammate's copy does not replace it. */
const TYPING_MS = 5000

type Patch = Record<string, Record<string, unknown>>

const isBlank = (value: unknown) =>
  value == null || value === '' || (Array.isArray(value) && value.length === 0) || value === false

function csrfToken(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? ''
}

/**
 * The project sheet with autosave: edits update the screen immediately and
 * are sent to the server a moment later, a few fields at a time (the server
 * merges at field level, so a phone and a laptop never overwrite each
 * other). Failures keep the edits and retry; leaving the page flushes.
 * `endpoint` is the sheet's address: `/maps/:id/project` for the people
 * working on the map, `/fiche-projet/:token` for its private link.
 */
export function useProjectSheet(
  endpoint: string, initial: ProjectData, initialProgress: ProjectProgress, canEdit: boolean, initialDrafts: ProjectDraft[] = [],
) {
  const [project, setProject] = useState<ProjectData>(initial)
  const [progress, setProgress] = useState<ProjectProgress>(initialProgress)
  const [drafts, setDrafts] = useState<ProjectDraft[]>(initialDrafts)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const pending = useRef<Patch>({})
  const timer = useRef<number | undefined>(undefined)
  const inflight = useRef(false)
  const failures = useRef(0)
  const alive = useRef(true)
  const projectRef = useRef(project)
  projectRef.current = project
  // When this tab last changed each field (« section.field »).
  const touched = useRef<Record<string, number>>({})
  // The sheet as the server last knew it: what a text being typed started from.
  const server = useRef<ProjectData>(initial)

  const hasPending = () => Object.keys(pending.current).length > 0

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    if (inflight.current || !hasPending()) return
    const patch = pending.current
    pending.current = {}
    inflight.current = true
    if (alive.current) setStatus('saving')
    try {
      const result = await api<{ progress: ProjectProgress }>(endpoint, { method: 'PATCH', body: { project: patch } })
      failures.current = 0
      for (const [section, fields] of Object.entries(patch)) {
        if (section !== 'meta') server.current = { ...server.current, [section]: { ...(server.current[section] ?? {}), ...fields } }
      }
      if (!alive.current) return
      setProgress(result.progress)
      setStatus(hasPending() ? 'dirty' : 'saved')
      requestJourneyRefresh()
    } catch {
      // Put the edits back (newer edits to the same field win) and try again.
      for (const [section, fields] of Object.entries(patch)) {
        pending.current[section] = { ...fields, ...(pending.current[section] ?? {}) }
      }
      failures.current += 1
      if (alive.current) setStatus('error')
      timer.current = window.setTimeout(() => void flush(), Math.min(RETRY_MS * failures.current, 30_000))
    } finally {
      inflight.current = false
      if (alive.current && hasPending() && failures.current === 0) timer.current = window.setTimeout(() => void flush(), DEBOUNCE_MS)
    }
  }, [endpoint])

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current)
    setStatus('dirty')
    timer.current = window.setTimeout(() => void flush(), DEBOUNCE_MS)
  }, [flush])

  const setField = useCallback((section: string, field: string, value: unknown) => {
    if (!canEdit) return
    setProject((current) => {
      const values: SectionValues = { ...(current[section] ?? {}) }
      if (isBlank(value)) delete values[field]
      else values[field] = value
      return { ...current, [section]: values }
    })
    pending.current[section] = { ...(pending.current[section] ?? {}), [field]: isBlank(value) ? null : value }
    touched.current[`${section}.${field}`] = Date.now()
    schedule()
  }, [canEdit, schedule])

  const setDone = useCallback((section: string, done: boolean) => {
    if (!canEdit) return
    // `meta.done` is sent whole: the server replaces the list.
    const base = (pending.current.meta?.done as string[] | undefined) ?? projectRef.current.meta?.done ?? []
    const next = new Set(base)
    if (done) next.add(section)
    else next.delete(section)
    const list = Array.from(next)
    pending.current.meta = { done: list }
    setProject((current) => ({ ...current, meta: { ...current.meta, done: list } }))
    schedule()
  }, [canEdit, schedule])

  // Flush when the tab is hidden or closed, and when leaving the view.
  useEffect(() => {
    alive.current = true
    const onHide = () => {
      if (hasPending() && !inflight.current) {
        const patch = pending.current
        pending.current = {}
        // keepalive lets the request outlive the page.
        void fetch(endpoint, {
          method: 'PATCH', keepalive: true, credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
          body: JSON.stringify({ project: patch }),
        }).catch(() => { pending.current = { ...patch, ...pending.current } })
      }
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') onHide() }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)
    return () => {
      alive.current = false
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
      window.clearTimeout(timer.current)
      if (hasPending() && !inflight.current) {
        const patch = pending.current
        pending.current = {}
        void api(endpoint, { method: 'PATCH', body: { project: patch } }).catch(() => undefined)
      }
    }
  }, [endpoint])

  const retry = useCallback(() => {
    failures.current = 0
    void flush()
  }, [flush])

  /**
   * Accepts or refuses answers an AI proposed (one draft, or « all »). The
   * server answers with the sheet as it now stands; edits not sent yet stay
   * on top of it.
   */
  const review = useCallback(async (id: number | 'all', decision: 'accept' | 'reject') => {
    if (!canEdit) return
    await flush()
    const result = await api<{ project: ProjectData; progress: ProjectProgress; drafts: ProjectDraft[] }>(
      `${endpoint}/drafts/${id}/${decision}`, { method: 'POST' },
    )
    if (!alive.current) return
    adoptServer(result)
    if (decision === 'accept') requestJourneyRefresh()
  }, [canEdit, flush, endpoint])

  /**
   * Takes the server's sheet, with this tab's edits not sent yet, and the
   * fields it is typing in, kept on top: a teammate's answer to another
   * question appears, the sentence one is writing never jumps.
   */
  function adoptServer(result: { project: ProjectData; progress: ProjectProgress; drafts?: ProjectDraft[] }) {
    const next: ProjectData = { ...result.project }
    const mine: Patch = {}
    for (const [section, fields] of Object.entries(pending.current)) mine[section] = { ...fields }
    const now = Date.now()
    for (const [key, at] of Object.entries(touched.current)) {
      if (now - at > TYPING_MS) continue
      const [section, field] = key.split('.')
      if (section === 'meta') continue
      mine[section] = { [field]: projectRef.current[section]?.[field] ?? null, ...(mine[section] ?? {}) }
    }
    for (const [section, fields] of Object.entries(mine)) {
      if (section === 'meta') continue
      const values: SectionValues = { ...(next[section] ?? {}) }
      for (const [field, value] of Object.entries(fields)) {
        // A text both are writing: keep the teammate's words too, word by word.
        const base = server.current[section]?.[field]
        const theirs = result.project[section]?.[field]
        let kept = value
        if (typeof value === 'string' && typeof theirs === 'string' && theirs !== base && theirs !== value) {
          const merged = mergeText(typeof base === 'string' ? base : '', value, theirs)
          if (merged !== null) {
            kept = merged
            pending.current[section] = { ...(pending.current[section] ?? {}), [field]: merged }
            schedule()
          }
        }
        if (isBlank(kept)) delete values[field]
        else values[field] = kept
      }
      next[section] = values
    }
    server.current = result.project
    if (pending.current.meta) next.meta = { ...next.meta, ...(pending.current.meta as ProjectData['meta']) }
    setProject(next)
    setProgress(result.progress)
    if (result.drafts) setDrafts(result.drafts)
  }

  /** A teammate (or the AI, or the private link) changed the sheet: read it again. */
  const refresh = useCallback(async () => {
    const result = await api<{ project: ProjectData; progress: ProjectProgress; drafts?: ProjectDraft[] }>(endpoint)
    if (alive.current) adoptServer(result)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint])

  return { project, progress, drafts, status, setField, setDone, review, retry, flush, refresh }
}

export type ProjectSheetApi = ReturnType<typeof useProjectSheet>
