import { useCallback, useEffect, useRef, useState } from 'react'
import { merge3, same, type Json } from '@/collab/merge'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { OfferData, OfferInputs, OfferMeasures, OfferResult, OfferVersionSummary } from '@/types/offers'

export type SaveStatus = 'new' | 'pending' | 'saving' | 'saved' | 'error'
type Response = { offer: OfferData; measures: OfferMeasures; result: OfferResult }
type LiveResponse = Response & { versions: OfferVersionSummary[] }

const DEBOUNCE_MS = 600

/**
 * The working offer: local inputs saved shortly after each change
 * (optimistic locking with lockVersion); the server answers with the
 * normalised inputs, the map's measures and the recomputed budget.
 *
 * Several people on the page at once: a teammate's save reaches this tab
 * (`refresh`, on the map's live hint) and is merged with what this tab has
 * not saved yet; a save that meets a newer copy merges the same way and
 * saves again, so nobody's work is thrown away. Only when both changed the
 * same field does `conflict` say so (this tab's value is kept).
 */
export function useOfferAutosave(mapId: number, initial: OfferData, initialMeasures: OfferMeasures, initialResult: OfferResult, canEdit: boolean) {
  const url = `/maps/${mapId}/offer`
  // The formula this page prices (the offer's own, or another: Offer::Formulas).
  const formula = initial.formula && initial.formula !== 'main' ? initial.formula : null
  const saveUrl = formula ? `${url}?formula=${encodeURIComponent(formula)}` : url
  const [formulas, setFormulas] = useState(initial.formulas ?? [])
  const [inputs, setInputsState] = useState(initial.inputs)
  const [measures, setMeasures] = useState(initialMeasures)
  const [result, setResult] = useState(initialResult)
  const [persisted, setPersisted] = useState(initial.persisted)
  const [templateId, setTemplateId] = useState(initial.templateId)
  const [pricing, setPricing] = useState(initial.pricing)
  // A pricing switch waiting for the next save: { id } (null id: Semisto's).
  const pendingTemplate = useRef<{ id: number | null } | null>(null)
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
    lockVersion.current = data.offer.lockVersion
    base.current = data.offer.inputs
    basePersisted.current = data.offer.persisted
    setPersisted(data.offer.persisted)
    setTemplateId(data.offer.templateId)
    setPricing(data.offer.pricing)
    setFormulas(data.offer.formulas ?? [])
    setMeasures((current) => ({ ...data.measures, candidates: data.measures.candidates ?? current.candidates }))
    setResult(data.result)
    if (force || !dirty.current) {
      latest.current = data.offer.inputs
      setInputsState(data.offer.inputs)
    }
  }, [])

  /**
   * Takes a teammate's newer copy and puts back on top what this tab had
   * not saved yet; returns the fields both changed. Before the offer's first
   * save its lines have no stable ids yet: the saved copy is taken as is.
   */
  const rebase = useCallback((data: Response): string[] => {
    const theirs = data.offer.inputs
    const { value, clashes } = basePersisted.current
      ? merge3(base.current as unknown as Json, latest.current as unknown as Json, theirs as unknown as Json)
      : { value: theirs as unknown as Json, clashes: [] }
    adopt(data, true)
    if (same(value, theirs as unknown as Json)) {
      dirty.current = false
    } else {
      latest.current = value as unknown as OfferInputs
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
    const template = pendingTemplate.current
    pendingTemplate.current = null
    const run = (async () => {
      try {
        const offer = { inputs: latest.current, lock_version: lockVersion.current, ...(template ? { template_id: template.id ?? '' } : {}) }
        // A new pricing brings its rates: take the server's inputs back.
        adopt(await api<Response>(saveUrl, { method: 'PATCH', body: { offer } }), template != null && !dirty.current)
        setStatus(dirty.current ? 'pending' : 'saved')
      } catch (error) {
        if (error instanceof ApiError && error.status === 409 && error.data.offer) {
          const data = error.data as unknown as Response
          const firstSave = !basePersisted.current
          const clashes = rebase(data)
          const name = data.offer.updatedBy ?? t('offers.live.someone')
          if (firstSave) setConflict(t('offers.live.taken', { name }))
          else if (clashes.length > 0) setConflict(t('offers.live.clash', { name }))
          if (template && dirty.current) pendingTemplate.current = template
          setStatus(dirty.current ? 'pending' : 'saved')
        } else {
          dirty.current = true
          if (template) pendingTemplate.current = template
          setStatus('error')
        }
      }
    })()
    inflight.current = run
    await run
    inflight.current = null
    if (dirty.current) timer.current = window.setTimeout(() => void save(), DEBOUNCE_MS)
  }, [adopt, canEdit, rebase, saveUrl])

  /**
   * A teammate saved: read the offer back and merge it with this tab's
   * unsaved changes. Returns the versions, for the list beside.
   */
  const refresh = useCallback(async (): Promise<OfferVersionSummary[] | null> => {
    if (inflight.current) await inflight.current
    const data = await api<LiveResponse>(`${url}.json?live=1${formula ? `&formula=${encodeURIComponent(formula)}` : ''}`)
    // A save left meanwhile: it meets the newer copy and merges itself.
    if (inflight.current) return data.versions
    if (data.offer.persisted && data.offer.lockVersion <= lockVersion.current && basePersisted.current) return data.versions
    if (dirty.current) {
      const clashes = rebase(data)
      if (clashes.length > 0) setConflict(t('offers.live.clash', { name: data.offer.updatedBy ?? t('offers.live.someone') }))
      if (dirty.current) setStatus('pending')
    } else {
      adopt(data, true)
    }
    return data.versions
  }, [adopt, formula, rebase, url])

  const setInputs = useCallback((next: OfferInputs) => {
    if (!canEdit) return
    latest.current = next
    setInputsState(next)
    dirty.current = true
    setStatus('pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), DEBOUNCE_MS)
  }, [canEdit, save])

  /** Prices the offer with another template (null: Semisto's), saved at once. */
  const setTemplate = useCallback((id: number | null) => {
    if (!canEdit) return
    pendingTemplate.current = { id }
    setTemplateId(id)
    dirty.current = true
    void save()
  }, [canEdit, save])

  /** Saves now (a version is about to be taken). */
  const flush = useCallback(async () => {
    if (!persisted && !dirty.current) dirty.current = true
    await save()
  }, [persisted, save])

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

  return { inputs, setInputs, measures, result, status, persisted, templateId, pricing, formula: formula ?? 'main', formulas, setFormulas, setTemplate, save, flush, adopt, refresh, conflict, clearConflict: () => setConflict(null) }
}
