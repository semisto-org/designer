// The card of a building clicked in the 3D view that has no sheet to open. A
// neighbour read from OpenStreetMap only has a guessed roof; where the
// region publishes a 3D model of its buildings, the roof shown is the
// measured one. One click takes it over as a building of the map, with its
// footprint and height, and its sheet opens. On that sheet, MeasuredRoof
// goes from the measured roof to one's own and back.
import { X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { storedProperties } from '@/map/drawing/catalog'
import { saveFeature } from '@/map/drawing/save'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'
import type { BuildingPick } from './controller.ts'
import { formatNumber } from './format.ts'

/** The roof keys of a building's card, as the 3D view reads them (relief/buildings.ts). */
export type RoofProps = { roof?: string | null; height_m?: number; eaves_m?: number | null; ridge?: string; roof_flip?: boolean }

function metres(value: number): string {
  return formatNumber(value, value % 1 ? 1 : 0)
}

/** The roof shown, as the fields of a building's sheet: where one starts from to set one's own. */
function ownRoof(pick: BuildingPick): RoofProps {
  const height = Math.min(80, Math.max(1, Math.round(pick.height * 2) / 2))
  return {
    height_m: height, roof: pick.roof,
    ...(pick.roof !== 'flat' ? { eaves_m: Math.min(height, Math.max(0.5, Math.round(pick.eaves * 2) / 2)) } : {}),
  }
}

export function RoofCard({ mapId, pick, feature, canEdit, onFeature, onClose }: {
  mapId: number
  pick: BuildingPick
  /** The drawn building, null for an OpenStreetMap one. */
  feature: MapFeature | null
  canEdit: boolean
  /** The neighbour taken over, now an element of the map. */
  onFeature: (feature: MapFeature) => void
  onClose: () => void
}) {
  return (
    <div
      className="absolute inset-x-3 top-(--card-top,0.75rem) z-30 space-y-3 rounded-2xl border border-loam-200 bg-white/95 p-4 pr-10 text-sm text-loam-600 shadow-lg backdrop-blur sm:inset-x-auto sm:bottom-(--card-bottom,7rem) sm:right-(--card-right,0.75rem) sm:top-auto sm:w-80"
      aria-live="polite"
    >
      <IconButton label={t('relief.page.roof.close')} size="sm" className="absolute right-1.5 top-1.5" onClick={onClose}>
        <X />
      </IconButton>
      {feature
        ? <DrawnRoof feature={feature} pick={pick} />
        : <MappedBuilding mapId={mapId} pick={pick} canEdit={canEdit} onFeature={onFeature} />}
    </div>
  )
}

/**
 * A neighbour from OpenStreetMap (its guessed height) or from the region's
 * 3D model (its measured roof), and « Régler son toit » to add it to the map.
 */
function MappedBuilding({ mapId, pick, canEdit, onFeature }: {
  mapId: number; pick: BuildingPick; canEdit: boolean; onFeature: (feature: MapFeature) => void
}) {
  const [busy, setBusy] = useState(false)
  const model = pick.source === 'model'
  async function takeOver() {
    setBusy(true)
    try {
      onFeature(await api<MapFeature>(`/maps/${mapId}/features`, {
        method: 'POST',
        body: { feature: { layer: 'existing', kind: 'building', geometry: { type: 'Polygon', coordinates: model ? pick.rings.slice(0, 1) : pick.rings }, properties: ownRoof(pick) } },
      }))
    } catch {
      toast(t('relief.page.roof.failed'), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div>
        <p className="font-semibold text-loam-900">
          {t(model ? 'relief.page.roof.title_model' : 'relief.page.roof.title_osm')}
        </p>
        <p>{t(`relief.page.roof.source.${pick.source}`, { height: metres(pick.height), eaves: metres(pick.eaves) })}</p>
      </div>
      {canEdit ? (
        <>
          <p>{t(model ? 'relief.page.roof.take_over_model' : 'relief.page.roof.take_over_intro')}</p>
          <Button size="sm" className="w-full" onClick={takeOver} disabled={busy}>
            {busy ? t('relief.page.roof.taking_over') : t('relief.page.roof.take_over')}
          </Button>
        </>
      ) : (
        <p className="text-loam-500">{t('relief.page.roof.viewer')}</p>
      )}
    </>
  )
}

/** A drawn building while presenting: what it is, nothing to set. */
function DrawnRoof({ feature, pick }: { feature: MapFeature; pick: BuildingPick }) {
  const props = feature.properties as MapFeature['properties'] & RoofProps
  return (
    <div>
      <p className="font-semibold text-loam-900">{props.name || t(`editor.kinds.${props.kind}`)}</p>
      <p>{t(`drawing.options.roof.${props.roof ?? 'flat'}`)} · {metres(pick.height)} m</p>
    </div>
  )
}

/**
 * On the sheet of a building of the map: whether its roof is the one its
 * region measured, and the way from one to the other. The roof itself is
 * set in the sheet's fields, and seen at once in 3D.
 */
export function MeasuredRoof({ feature, pick }: { feature: MapFeature; pick: BuildingPick }) {
  const editor = useEditor()
  const [busy, setBusy] = useState(false)
  const id = feature.properties.id
  async function change(roof: RoofProps) {
    setBusy(true)
    const { roof: _own, ...rest } = storedProperties(feature)
    await saveFeature(editor, id, { properties: { ...rest, ...roof } })
    setBusy(false)
  }
  const measured = pick.featureId == null && pick.source === 'model'
  if (!measured && !editor.canEdit) return null
  if (!measured && (!pick.overridesModel || feature.properties.planned)) {
    if (feature.properties.kind !== 'building') return null
    return <p className="text-sm text-loam-600">{t('relief.page.roof.measure_hint')} {t('relief.page.roof.complex_hint')}</p>
  }
  return (
    <div className="space-y-2 rounded-2xl bg-loam-50 p-3 text-sm text-loam-700">
      <p>{measured
        ? t('relief.page.roof.source.model', { height: metres(pick.height), eaves: metres(pick.eaves) })
        : t('relief.page.roof.back_to_model_hint')}</p>
      {editor.canEdit && (
        <Button size="sm" variant="secondary" className="w-full" disabled={busy} onClick={() => void change(measured ? ownRoof(pick) : {})}>
          {t(measured ? 'relief.page.roof.take_over' : 'relief.page.roof.back_to_model')}
        </Button>
      )}
    </div>
  )
}
