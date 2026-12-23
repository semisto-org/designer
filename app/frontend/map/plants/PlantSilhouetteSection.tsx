import { useEffect, useState } from 'react'
import { PlantSilhouette } from '@/components/plants/PlantSilhouette'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { numberProperty } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { speciesStrata } from '@/map/plants/strata'
import type { MapFeature } from '@/types'
import type { SpeciesSheet } from '@/types/plants'

/**
 * « À taille adulte » on a plant's sheet: its species grown, beside a person,
 * with its roots (the species sheet's drawing), at the strata it has here.
 */
export default function PlantSilhouetteSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const { data } = usePlanting(editor.map.id)
  const speciesId = numberProperty(feature, 'species_id')
  const slug = speciesId != null ? data?.species[String(speciesId)]?.slug : undefined
  const strata = speciesStrata(feature, data)
  const [sheet, setSheet] = useState<SpeciesSheet | null>(null)

  useEffect(() => {
    if (!slug) { setSheet(null); return }
    const controller = new AbortController()
    api<{ species: SpeciesSheet }>(`/plants/${slug}`, { signal: controller.signal })
      .then((r) => setSheet(r.species))
      .catch(() => undefined)
    return () => controller.abort()
  }, [slug])

  if (!sheet || sheet.heightMaxM == null) return null
  return (
    <section className="space-y-2 border-t border-loam-100 pt-3 text-sm">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-loam-500">{t('plants.silhouette.title')}</h3>
      <PlantSilhouette plant={{
        strata: strata ?? sheet.strata, plantType: sheet.plantType, heightM: sheet.heightMaxM,
        spreadM: sheet.spreadMaxM ?? sheet.crownM, crownForm: sheet.crownForm, rootSystem: sheet.rootSystem,
      }} />
    </section>
  )
}
