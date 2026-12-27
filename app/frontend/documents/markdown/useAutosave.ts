import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import type { MapDocumentData } from '@/types/documents'

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error'
export type Conflict = { message: string; mine: string }
/** What a flush came to: `stale`, someone else's text replaced ours (the page says so). */
export type SaveOutcome = 'saved' | 'stale' | 'failed'
type Saved = { document: MapDocumentData; checksum: string }
type Stale = { message: string; content: string; checksum: string; document: MapDocumentData }

const DELAY = 1200
const RETRY = 5000

/**
 * Saves a Markdown page while it is written: a pause in typing sends the
 * text with the checksum it was based on. If someone else saved meanwhile,
 * the server keeps their text and sends it back; ours is kept aside
 * (`conflict.mine`) so nothing typed is lost. A failed save is retried.
 * Written together (`live`), there is no conflict: everyone holds the same
 * text, sends it as it is, and says whether the last edit was their own.
 * `flush` saves at once (the « Enregistrer » button) and says how it went;
 * leaving the page inside the app saves the last words too.
 */
export function useAutosave({ url, checksum: initial, live = false, onSaved, onStale }: {
  url: string
  checksum: string | null
  live?: boolean
  onSaved: (doc: MapDocumentData) => void
  onStale: (content: string, doc: MapDocumentData) => void
}) {
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [conflict, setConflict] = useState<Conflict | null>(null)
  // When this page last saved: said beside « Enregistré ».
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const base = useRef(initial)
  const draft = useRef<string | null>(null)
  const mine = useRef(false)
  const epoch = useRef<number | null>(null)
  const inFlight = useRef<Promise<SaveOutcome> | null>(null)
  const outcome = useRef<SaveOutcome>('saved')
  const timer = useRef<number | undefined>(undefined)
  const callbacks = useRef({ onSaved, onStale })
  callbacks.current = { onSaved, onStale }

  const flush = useCallback(async (): Promise<SaveOutcome> => {
    window.clearTimeout(timer.current)
    if (inFlight.current) await inFlight.current
    const text = draft.current
    if (text === null) return outcome.current
    const author = mine.current
    draft.current = null
    mine.current = false
    setStatus('saving')
    inFlight.current = (async (): Promise<SaveOutcome> => {
      try {
        const body = live ? { content: text, live: true, mine: author, epoch: epoch.current } : { content: text, base: base.current }
        const saved = await api<Saved>(url, { method: 'PATCH', body })
        base.current = saved.checksum
        callbacks.current.onSaved(saved.document)
        setSavedAt(new Date())
        setStatus(draft.current === null ? 'saved' : 'dirty')
        return 'saved'
      } catch (error) {
        if (live && error instanceof ApiError && error.status === 409) {
          // A text rewritten meanwhile: the page starts again from it.
          setStatus('saved')
          return 'stale'
        } else if (error instanceof ApiError && error.status === 409) {
          const stale = error.data as unknown as Stale
          base.current = stale.checksum
          setConflict({ message: stale.message, mine: text })
          callbacks.current.onStale(stale.content, stale.document)
          setStatus('saved')
          return 'stale'
        } else {
          // Kept for the next try, unless something newer was typed.
          draft.current ??= text
          mine.current ||= author
          setStatus('error')
          timer.current = window.setTimeout(() => void flush(), RETRY)
          return 'failed'
        }
      } finally {
        inFlight.current = null
      }
    })()
    outcome.current = await inFlight.current
    // Words typed during the save go right after it.
    if (outcome.current !== 'failed' && draft.current !== null) return flush()
    return outcome.current
  }, [url, live])

  const change = useCallback((text: string, own = true, inEpoch: number | null = null) => {
    if (inEpoch !== epoch.current) mine.current = false
    draft.current = text
    epoch.current = inEpoch
    mine.current ||= own
    setStatus((s) => (s === 'error' ? s : 'dirty'))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), DELAY)
  }, [flush])

  // Leaving with unsaved words: the browser asks first.
  useEffect(() => {
    function onLeave(event: BeforeUnloadEvent) {
      if (draft.current === null && !inFlight.current) return
      // Someone else's words: their own page saves them.
      if (live && draft.current !== null && !mine.current) return
      event.preventDefault()
      void flush()
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [flush, live])

  // Leaving by a link of the app (no `beforeunload` there): the words of
  // the last second are saved on the way out.
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    if (draft.current !== null && (!live || mine.current)) void flush()
  }, [flush, live])

  return { status, savedAt, change, flush, conflict, dismissConflict: () => setConflict(null) }
}
