import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { useEditor } from '@/map/editor/EditorContext'
import { numberProperty, ownProperties } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { plantStrata, speciesStrata } from '@/map/plants/strata'
import type { MapFeature } from '@/types'
import type { PlantObservation, SpeciesSheet } from '@/types/plants'
import type { Survival } from './logic'

/** What a plant's panel knows of it: species, cultivar, strata, planting, where it stands in its life. */
export function usePlantFacts(feature: MapFeature) {
  const editor = useEditor()
  const { data } = usePlanting(editor.map.id)
  const p = feature.properties
  const speciesId = numberProperty(feature, 'species_id')
  const varietyId = numberProperty(feature, 'variety_id')
  const species = speciesId != null ? data?.species[String(speciesId)] : undefined
  const variety = varietyId != null ? data?.varieties[String(varietyId)] : undefined
  return {
    data, speciesId, varietyId, species, variety,
    /** The layer it shows in (lowered by its training), and the one its species grows in. */
    strata: plantStrata(feature, data),
    grows: speciesStrata(feature, data),
    number: numberProperty(feature, 'number'),
    plantedOn: typeof p.planted_on === 'string' ? p.planted_on : null,
    draft: p.status === 'draft',
  }
}

export type PlantFacts = ReturnType<typeof usePlantFacts>

/** Writes a plant's own properties (null removes one); false when it failed, after telling why. */
export function useSaveProperties(feature: MapFeature) {
  const editor = useEditor()
  return async (patch: Record<string, unknown>): Promise<boolean> => {
    const properties = { ...ownProperties(feature), ...patch }
    Object.keys(properties).forEach((key) => properties[key] == null && delete properties[key])
    try {
      await editor.updateFeature(feature.properties.id, { properties })
      return true
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
      return false
    }
  }
}

const sheets = new Map<string, SpeciesSheet>()

/** The catalogue's sheet of a species (months, sizes, roots), kept for the visit. */
export function useSpeciesSheet(slug: string | null | undefined): SpeciesSheet | null {
  const [sheet, setSheet] = useState<SpeciesSheet | null>(slug ? sheets.get(slug) ?? null : null)
  useEffect(() => {
    const known = slug ? sheets.get(slug) : undefined
    setSheet(known ?? null)
    if (!slug || known) return
    const controller = new AbortController()
    api<{ species: SpeciesSheet }>(`/plants/${slug}`, { signal: controller.signal })
      .then((r) => { sheets.set(slug, r.species); setSheet(r.species) })
      .catch(() => undefined)
    return () => controller.abort()
  }, [slug])
  return sheet
}

export type Journal = {
  /** Null while loading. */
  entries: PlantObservation[] | null
  /** The last entry that says how it is doing. */
  latest: PlantObservation | null
  add: (body: FormData) => Promise<void>
  remove: (id: number) => Promise<void>
}

/** A plant's journal, shared by the head (its state), the « Suivi » tab and the note sheet. */
export function useJournal(feature: MapFeature, planted: boolean): Journal {
  const editor = useEditor()
  const base = `/maps/${editor.map.id}/features/${feature.properties.id}/plant_observations`
  const [loaded, setLoaded] = useState<{ base: string; entries: PlantObservation[] } | null>(null)

  useEffect(() => {
    if (!planted) return
    const controller = new AbortController()
    api<{ observations: PlantObservation[] }>(base, { signal: controller.signal })
      .then((r) => setLoaded({ base, entries: r.observations }))
      .catch(() => undefined)
    return () => controller.abort()
  }, [base, planted])

  const add = useCallback(async (body: FormData) => {
    const r = await api<{ observations: PlantObservation[] }>(base, { method: 'POST', body })
    setLoaded({ base, entries: r.observations })
  }, [base])
  const remove = useCallback(async (id: number) => {
    const r = await api<{ observations: PlantObservation[] }>(`${base}/${id}`, { method: 'DELETE' })
    setLoaded({ base, entries: r.observations })
  }, [base])

  // Another plant's journal never shows, even for the time of a request.
  const entries = planted && loaded?.base === base ? loaded.entries : null
  const latest = useMemo(() => entries?.find((o) => o.survival) ?? null, [entries])
  return { entries, latest, add, remove }
}

export const survivalOf = (latest: PlantObservation | null): Survival | null => (latest?.survival as Survival | undefined) ?? null
