import { Footprints, PencilLine, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { chosenSupport, climbingCandidates, climbsOn, CLIMBING_REACH_M } from '@/map/plants/climbing'
import { numberProperty, ownProperties } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { plantStrata } from '@/map/plants/strata'
import type { MapFeature } from '@/types'
import type { PlantingState } from '@/types/plants'

const TREE_SHARE = 0.7

/**
 * « Grimpe sur » on a climber's sheet: what it climbs on (`climbs_on`), a
 * support drawn for it, a tree, a wall or a fence within a few metres, with
 * a warning when it climbs on nothing and a button to draw its support.
 * The 3D view grows it up to that height (Relief::GrowingPlants).
 */
export default function ClimbsOnSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const { data } = usePlanting(editor.map.id)
  const [busy, setBusy] = useState(false)
  const isClimber = (f: MapFeature) => plantStrata(f, data) === 'vine'
  const candidates = useMemo(
    () => (data ? climbingCandidates(feature, editor.features, (f) => plantStrata(f, data) === 'vine') : []),
    [feature, editor.features, data],
  )
  if (!data || !isClimber(feature)) return null

  const named = climbsOn(feature)
  const support = chosenSupport(feature, editor.features)
  // Never higher than the climber itself grows.
  const ownSpecies = numberProperty(feature, 'species_id')
  const ownHeight = ownSpecies != null ? data.species[String(ownSpecies)]?.heightMaxM ?? null : null
  const reach = support ? heightOf(support, data) : null
  const height = reach != null && ownHeight != null ? Math.min(reach, ownHeight) : reach

  const save = async (id: number | null) => {
    const properties = ownProperties(feature)
    if (id == null) delete properties.climbs_on
    else properties.climbs_on = id
    try {
      await editor.updateFeature(feature.properties.id, { properties })
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  const drawSupport = async () => {
    if (!editor.canEdit) return
    editor.notify(t('plants.climbing.drawing'))
    const geometry = await editor.draw('linestring')
    if (!geometry) return
    setBusy(true)
    try {
      const created = await editor.createFeature({
        layer: 'structures', kind: 'climber_support', geometry,
        properties: { support_type: 'concrete_mesh', height_m: 2 },
      })
      await save(created.properties.id)
      editor.notify(t('plants.climbing.drawn'))
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-2 border-t border-loam-100 pt-3 text-sm">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-loam-500">{t('plants.climbing.title')}</h3>
      {(candidates.length > 0 || support) && (
        <label className="block space-y-1">
          <span className="text-loam-600">{t('plants.climbing.label')}</span>
          <Select
            value={support ? String(support.properties.id) : ''}
            disabled={!editor.canEdit}
            onChange={(e) => save(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{t('plants.climbing.nothing')}</option>
            {candidates.map(({ feature: f, distanceM }) => (
              <option key={f.properties.id} value={f.properties.id}>
                {t('plants.climbing.option', { name: labelOf(f, data), distance: formatNumber(distanceM) })}
              </option>
            ))}
          </Select>
        </label>
      )}
      {support && height != null && <p className="text-loam-600">{t('plants.climbing.height', { height: formatNumber(Math.round(height * 10) / 10) })}</p>}
      {!support && (
        <p className="flex gap-2 text-humus-800">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-humus-600" aria-hidden />
          <span>
            {named != null ? t('plants.climbing.gone') : t('plants.climbing.missing')}
            {candidates.length === 0 && <> {t('plants.climbing.nothing_near', { reach: CLIMBING_REACH_M })}</>}
          </span>
        </p>
      )}
      {!support && editor.canEdit && (
        <Button size="sm" variant="secondary" onClick={drawSupport} disabled={busy}>
          <PencilLine className="h-4 w-4" aria-hidden />{t('plants.climbing.draw')}
        </Button>
      )}
      <p className="flex gap-2 text-loam-500">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{t('plants.climbing.go_see')}
      </p>
    </section>
  )
}

function labelOf(f: MapFeature, data: PlantingState): string {
  const p = f.properties
  if (p.name) return String(p.name)
  if (p.kind === 'plant') {
    const speciesId = numberProperty(f, 'species_id')
    const species = speciesId != null ? data.species[String(speciesId)] : undefined
    const name = species ? species.commonName ?? species.latinName : t('editor.kinds.plant')
    return p.number != null ? t('plants.climbing.plant_number', { name, number: String(p.number) }) : name
  }
  return t(`editor.kinds.${p.kind}`)
}

/** How high it goes on its support (m), as ClimbingSupport.height_of. */
function heightOf(f: MapFeature, data: PlantingState): number | null {
  const p = f.properties
  const typed = Number(p.height_m)
  const own = Number.isFinite(typed) && typed > 0 ? typed : null
  if (p.kind === 'plant') {
    const speciesId = numberProperty(f, 'species_id')
    const tree = speciesId != null ? data.species[String(speciesId)]?.heightMaxM : null
    return tree ? tree * TREE_SHARE : null
  }
  if (p.kind === 'existing_tree') return own ? own * TREE_SHARE : null
  return own
}
