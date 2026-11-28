import { useCallback, useEffect, useRef, useState } from 'react'
import { merge3, same, type Json } from '@/collab/merge'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { FinanceInputs, FinancePlanData, FinanceResult } from '@/types/climate_finance'

export type SaveStatus = 'new' | 'pending' | 'saving' | 'saved' | 'error'
type Response = { plan: FinancePlanData; result: FinanceResult; sync?: { added: number; updated: number } }

const DEBOUNCE_MS = 700

/**
 * Local state of the plan's inputs, saved to the server shortly after each
 * change (optimistic locking with lockVersion). The server answers with
 * the normalised inputs and the recomputed result. Several people on the
 * plan: a teammate's save arrives (`refresh`, on the map's live hint) and
 * is merged with what this tab has not saved yet; a save that meets a
 * newer copy merges the same way and saves again. Only when both changed
 * the same field does `conflict` say so (this tab's value is kept).
 */
export function usePlanAutosave(mapId: number, initial: FinancePlanData, initialResult: FinanceResult, canEdit: boolean) {
  const url = `/maps/${mapId}/finances`
  const [inputs, setInputsState] = useState(initial.inputs)
  const [result, setResult] = useState(initialResult)
  const [status, setStatus] = useState<SaveStatus>(initial.persisted ? 'saved' : 'new')
  const [conflict, setConflict] = useState<string | null>(null)
  const latest = useRef(initial.inputs)
  // The server's copy this tab last read: what a merge starts from.
  const base = useRef(initial.inputs)
  const basePersisted = useRef(initial.persisted)
  const lockVersion = useRef(initial.lockVersion)
  const dirty = useRef(false)
  const inflight = useRef<Promise<void> | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const adopt = useCallback((data: Response, force = false) => {
    lockVersion.current = data.plan.lockVersion
    base.current = data.plan.inputs
    basePersisted.current = data.plan.persisted
    setResult(data.result)
    if (force || !dirty.current) {
      latest.current = data.plan.inputs
      setInputsState(data.plan.inputs)
    }
  }, [])

  /** Takes the server's copy and lays this tab's unsaved changes on top. */
  const rebase = useCallback((data: Response): string[] => {
    const theirs = data.plan.inputs
    const { value, clashes } = basePersisted.current
      ? merge3(base.current as unknown as Json, latest.current as unknown as Json, theirs as unknown as Json)
      : { value: theirs as unknown as Json, clashes: [] }
    adopt(data, true)
    if (same(value, theirs as unknown as Json)) {
      dirty.current = false
    } else {
      latest.current = value as unknown as FinanceInputs
      setInputsState(latest.current)
      dirty.current = true
    }
    return clashes
  }, [adopt])

  const save = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    if (inflight.current) await inflight.current
    if (!dirty.current || !canEdit) return
    dirty.current = false
    setStatus('saving')
    const run = (async () => {
      try {
        adopt(await api<Response>(url, { method: 'PATCH', body: { plan: { inputs: latest.current, lock_version: lockVersion.current } } }))
        setStatus(dirty.current ? 'pending' : 'saved')
      } catch (error) {
        if (error instanceof ApiError && error.status === 409 && error.data.plan) {
          const data = error.data as unknown as Response
          const firstSave = !basePersisted.current
          const clashes = rebase(data)
          const name = data.plan.updatedBy ?? t('finances.live.someone')
          if (firstSave) setConflict(t('finances.live.taken', { name }))
          else if (clashes.length > 0) setConflict(t('finances.live.clash', { name }))
          setStatus(dirty.current ? 'pending' : 'saved')
        } else {
          dirty.current = true
          setStatus('error')
        }
      }
    })()
    inflight.current = run
    await run
    inflight.current = null
    if (dirty.current) timer.current = window.setTimeout(() => void save(), DEBOUNCE_MS)
  }, [adopt, canEdit, rebase, url])

  /** A teammate saved: read the plan back and merge it with this tab's unsaved changes. */
  const refresh = useCallback(async () => {
    if (inflight.current) await inflight.current
    const data = await api<Response>(`${url}.json?live=1`)
    // A save left meanwhile: it meets the newer copy and merges itself.
    if (inflight.current) return
    if (data.plan.persisted && data.plan.lockVersion <= lockVersion.current && basePersisted.current) return
    if (dirty.current) {
      const clashes = rebase(data)
      if (clashes.length > 0) setConflict(t('finances.live.clash', { name: data.plan.updatedBy ?? t('finances.live.someone') }))
      if (dirty.current) setStatus('pending')
    } else {
      adopt(data, true)
      setStatus(data.plan.persisted ? 'saved' : 'new')
    }
  }, [adopt, rebase, url])

  const setInputs = useCallback((next: FinanceInputs) => {
    if (!canEdit) return
    latest.current = next
    setInputsState(next)
    dirty.current = true
    setStatus('pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), DEBOUNCE_MS)
  }, [canEdit, save])

  /** Saves pending changes, then imports the map's plants into the plan. */
  const syncFromMap = useCallback(async () => {
    await save()
    const data = await api<Response>(`${url}/sync`, { method: 'POST' })
    adopt(data, true)
    setStatus('saved')
    return data.sync ?? { added: 0, updated: 0 }
  }, [adopt, save, url])

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current || inflight.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.clearTimeout(timer.current)
    }
  }, [])

  return { inputs, setInputs, result, status, save, refresh, syncFromMap, conflict, clearConflict: () => setConflict(null) }
}
