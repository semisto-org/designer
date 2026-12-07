import clsx from 'clsx'
import { Camera, ChevronDown, CircleDot, Compass, Droplets, Eye, EyeOff, PenLine, ShieldAlert, Tag } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { strataLabel } from '@/components/plants/format'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { DESIGN_LAYERS, featureColor, layerColor } from '@/map/drawing/catalog'
import { isPlantLike, strataKey, UNKNOWN_STRATA } from '@/map/drawing/hidden'
import { setHiddenKinds, setHiddenLayers, setHiddenSoil, setHiddenStrata, setCrownsHidden, setLabelsHidden, setShownTag, showEverything, toggled, useDrawingState } from '@/map/drawing/store'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { tagCounts } from '@/map/tags/tags'
import { LAYER_COLORS } from '@/map/layers/features'
import { photoActions, usePhotos } from '@/map/photos/store'
import { usePlanting } from '@/map/plants/store'
import { plantStrata, STRATA_COLORS } from '@/map/plants/strata'
import { soilActions, useSoil } from '@/map/soil/store'
import { SOIL_MARKERS, type SoilMarker } from '@/map/soil/visibility'
import { GROUP_COLORS } from '@/map/sectors/sectors'
import { mapSectors, presentGroups } from '@/map/sectors/SectorsOverlay'
import { sectorView, useSectorView } from '@/map/sectors/store'
import { STRATA } from '@/types/plants'
import type { MapFeature } from '@/types'
import { localeTag } from '@/lib/locale'
import { sheetOf, sketchLayers, UNSHEETED, useSketchLayers } from '@/map/ink/sketchLayers'

/** The colours of the soil markers on the map (see map/soil/layers). */
const SOIL_COLORS: Record<SoilMarker, string> = { bioindicators: '#d9a527', samples: '#3d7d42' }

/** One line under a layer: a kind of element, or (plants) a strata. */
type Part = { key: string; label: string; color: string; count: number; hidden: boolean; toggle: () => void }

/**
 * "Calques": show or hide each design layer, and inside it each kind of
 * element (plants: each strata; what exists: also the bio-indicator plants
 * and soil sampling points), the photos and the sector analysis (kept on
 * the map to present a design, group by group), for this viewer only.
 */
export default function LayersPanel() {
  const editor = useEditor()
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const hiddenKinds = useDrawingState((s) => s.hiddenKinds)
  const hiddenStrata = useDrawingState((s) => s.hiddenStrata)
  const hiddenSoil = useDrawingState((s) => s.hiddenSoil)
  const labelsHidden = useDrawingState((s) => s.labelsHidden)
  const crownsHidden = useDrawingState((s) => s.crownsHidden)
  const soil = useSoil()
  const { data: planting } = usePlanting(editor.map.id)
  const photos = usePhotos()
  const placedPhotos = photos.photos.filter((p) => p.lng != null && p.lat != null).length
  const sectors = useSectorView()
  const sectorCount = mapSectors(editor.features).length
  const sectorGroups = presentGroups(editor.features, (editor.map.center ?? editor.instance.getCenter().toArray())[1])
  // Layers with something hidden inside open first: it must be easy to find again.
  const [opened, setOpened] = useState<string[]>(() => [...new Set([
    ...(hiddenStrata.length ? ['plants'] : []),
    ...(hiddenSoil.length ? ['existing'] : []),
    ...(sketchLayers.hiddenCount() ? ['sketches'] : []),
    ...editor.features.filter((f) => f.properties.kind && hiddenKinds.includes(f.properties.kind)).map((f) => f.properties.layer as string),
  ])])

  // Sketches have their own group, « Croquis », sheet by sheet: they are not counted with the notes.
  const drawn = editor.features.filter((f) => f.properties.status !== 'rejected' && f.properties.kind !== 'sketch')
  const counts = new Map<string, number>()
  drawn.forEach((f) => counts.set(f.properties.layer, (counts.get(f.properties.layer) ?? 0) + 1))
  // Bio-indicator plants and sampling points are drawn by the « Sol » module, as part of what exists.
  const soilCounts: Record<SoilMarker, number> = {
    bioindicators: soil.observations.filter((o) => o.status !== 'draft' && o.lng != null && o.lat != null).length,
    samples: soil.samples.filter((s) => s.lng != null && s.lat != null).length,
  }
  counts.set('existing', (counts.get('existing') ?? 0) + soilCounts.bioindicators + soilCounts.samples)

  function soilParts(): Part[] {
    return SOIL_MARKERS.filter((marker) => soilCounts[marker] > 0).map((marker) => {
      const shown = soil.showOnMap && !hiddenSoil.includes(marker)
      return {
        key: `soil:${marker}`,
        label: t(`drawing.layers_panel.soil.${marker}`),
        color: SOIL_COLORS[marker],
        count: soilCounts[marker],
        hidden: !shown,
        toggle: () => {
          if (shown) return setHiddenSoil([...hiddenSoil, marker])
          // The « Sol » switch was off: turn it back on for this marker only.
          if (!soil.showOnMap) {
            soilActions.setShowOnMap(true)
            setHiddenSoil(SOIL_MARKERS.filter((m) => m !== marker))
          } else {
            setHiddenSoil(hiddenSoil.filter((m) => m !== marker))
          }
        },
      }
    })
  }

  function partsOf(layer: string): Part[] {
    const inLayer = drawn.filter((f) => f.properties.layer === layer)
    const parts: Part[] = []
    if (layer === 'plants' && planting) {
      const byStrata = new Map<string, number>()
      inLayer.filter(isPlantLike).forEach((f) => {
        const key = strataKey(plantStrata(f as MapFeature, planting))
        byStrata.set(key, (byStrata.get(key) ?? 0) + 1)
      })
      for (const key of [...STRATA, UNKNOWN_STRATA]) {
        const count = byStrata.get(key)
        if (!count) continue
        parts.push({
          key: `strata:${key}`,
          label: key === UNKNOWN_STRATA ? t('plants.legend.unknown_strata') : strataLabel(key),
          color: key === UNKNOWN_STRATA ? '#6b665c' : STRATA_COLORS[key as keyof typeof STRATA_COLORS],
          count,
          hidden: hiddenStrata.includes(key),
          toggle: () => setHiddenStrata(toggled(hiddenStrata, key)),
        })
      }
    }
    const byKind = new Map<string, { count: number; color: string }>()
    // Sectors have their own line below: they are drawn around the terrain, not with the notes.
    inLayer.filter((f) => !isPlantLike(f) && f.properties.kind && f.properties.kind !== 'sector').forEach((f) => {
      const kind = f.properties.kind as string
      const entry = byKind.get(kind) ?? { count: 0, color: featureColor(f) }
      entry.count += 1
      byKind.set(kind, entry)
    })
    const kinds = [...byKind.entries()]
      .map(([kind, { count, color }]) => ({ kind, count, color, label: t(`editor.kinds.${kind}`) }))
      .sort((a, b) => a.label.localeCompare(b.label, localeTag()))
    for (const { kind, count, color, label } of kinds) {
      parts.push({
        key: `kind:${kind}`, label, color, count,
        hidden: hiddenKinds.includes(kind),
        toggle: () => setHiddenKinds(toggled(hiddenKinds, kind)),
      })
    }
    if (layer === 'existing') parts.push(...soilParts())
    return parts
  }

  const soilHidden = (soilCounts.bioindicators > 0 || soilCounts.samples > 0) && (hiddenSoil.length > 0 || !soil.showOnMap)
  const sectorsHidden = sectors.onMap && sectors.hiddenGroups.length > 0
  const shownTag = useDrawingState((s) => s.shownTag)
  const tags = tagCounts(editor.features)
  const waterFocus = DESIGN_LAYERS.every((layer) => (layer === 'water') !== hidden.includes(layer))
  const sheets = useSketchLayers((st) => st.layers)
  const hiddenSheets = useSketchLayers((st) => st.hidden)
  const sketchesHidden = hiddenSheets.length > 0
  const somethingHidden = sketchesHidden || shownTag != null || hidden.length > 0 || hiddenKinds.length > 0 || hiddenStrata.length > 0 || !photos.showOnMap || soilHidden || sectorsHidden || labelsHidden || crownsHidden

  return (
    <div className="space-y-3">
      <p className="text-sm text-loam-600">{t('drawing.layers_panel.intro')}</p>
      {/* Water first: one click leaves the water alone on the map, a second brings everything back. */}
      <Button
        variant={waterFocus ? 'primary' : 'secondary'} size="sm" aria-pressed={waterFocus}
        onClick={() => setHiddenLayers(waterFocus ? [] : DESIGN_LAYERS.filter((layer) => layer !== 'water'))}
        title={t('drawing.layers_panel.water_focus_hint')}
      >
        <Droplets className="h-4 w-4" aria-hidden />{t(waterFocus ? 'drawing.layers_panel.water_focus_off' : 'drawing.layers_panel.water_focus')}
      </Button>
      <ul className="divide-y divide-loam-100">
        {DESIGN_LAYERS.map((layer) => {
          const visible = !hidden.includes(layer)
          const parts = partsOf(layer)
          const open = opened.includes(layer)
          return (
            <li key={layer}>
              <div className="flex items-center">
                <ToggleRow
                  shown={visible}
                  label={t(`editor.layers.${layer}`)}
                  ariaLabel={t('drawing.layers_panel.toggle', { layer: t(`editor.layers.${layer}`) })}
                  marker={<Dot color={LAYER_COLORS[layer] ?? layerColor(layer)} faded={!visible} />}
                  count={t('drawing.layers_panel.count', { count: counts.get(layer) ?? 0 })}
                  onClick={() => setHiddenLayers(toggled(hidden, layer))}
                  extra={layer === 'networks' && <ShieldAlert className="ml-1.5 inline h-3.5 w-3.5 text-loam-400" aria-hidden />}
                />
                {parts.length > 0 && <FoldButton open={open} layer={t(`editor.layers.${layer}`)} onClick={() => setOpened(toggled(opened, layer))} />}
                {parts.length === 0 && <span className="ml-1 w-9 shrink-0" aria-hidden />}
              </div>
              {open && parts.length > 0 && (
                <ul className={clsx('mb-2 ml-6 border-l border-loam-100 pl-2', !visible && 'opacity-50')}>
                  {parts.map((part) => (
                    <li key={part.key}>
                      <ToggleRow
                        shown={!part.hidden}
                        label={part.label}
                        ariaLabel={t('drawing.layers_panel.toggle', { layer: part.label })}
                        marker={<Dot color={part.color} faded={part.hidden} small />}
                        count={String(part.count)}
                        onClick={part.toggle}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
        <SketchSheets
          features={editor.features}
          sheets={sheets}
          hidden={hiddenSheets}
          open={opened.includes('sketches')}
          onFold={() => setOpened(toggled(opened, 'sketches'))}
        />
        {/* Not a design layer, but what one looks for here to clear the map. */}
        <li className="flex items-center">
          <ToggleRow
            shown={photos.showOnMap}
            label={t('soil_photos.toggle.layer')}
            ariaLabel={t('drawing.layers_panel.toggle', { layer: t('soil_photos.toggle.layer') })}
            marker={<Camera className={clsx('h-3.5 w-3.5 shrink-0 text-prune-600', !photos.showOnMap && 'opacity-30')} aria-hidden />}
            count={t('drawing.layers_panel.photos_count', { count: placedPhotos })}
            onClick={() => photoActions.setShowOnMap(!photos.showOnMap)}
          />
          <span className="ml-1 w-9 shrink-0" aria-hidden />
        </li>
        {/* The names written on the map: off, each one shows on hover only (LabelPeek). */}
        <li className="flex items-center">
          <ToggleRow
            shown={!labelsHidden}
            label={t('drawing.layers_panel.labels')}
            ariaLabel={t('drawing.layers_panel.toggle', { layer: t('drawing.layers_panel.labels') })}
            marker={<Tag className={clsx('h-3.5 w-3.5 shrink-0 text-loam-600', labelsHidden && 'opacity-30')} aria-hidden />}
            count={labelsHidden ? t('drawing.layers_panel.labels_on_hover') : ''}
            onClick={() => setLabelsHidden(!labelsHidden)}
          />
          <span className="ml-1 w-9 shrink-0" aria-hidden />
        </li>
        {/* The plant crowns and their shade: off, the plants are points, to place them over a drone view (Eric). */}
        <li className="flex items-center">
          <ToggleRow
            shown={!crownsHidden}
            label={t('drawing.layers_panel.crowns')}
            ariaLabel={t('drawing.layers_panel.toggle', { layer: t('drawing.layers_panel.crowns') })}
            marker={<CircleDot className={clsx('h-3.5 w-3.5 shrink-0 text-leaf-600', crownsHidden && 'opacity-30')} aria-hidden />}
            count={crownsHidden ? t('drawing.layers_panel.crowns_points_only') : ''}
            onClick={() => setCrownsHidden(!crownsHidden)}
          />
          <span className="ml-1 w-9 shrink-0" aria-hidden />
        </li>
        {/* The sector analysis around the terrain: off unless asked, to present a design. */}
        <li>
          <div className="flex items-center">
            <ToggleRow
              shown={sectors.onMap}
              label={t('sectors.layer')}
              ariaLabel={t('drawing.layers_panel.toggle', { layer: t('sectors.layer') })}
              marker={<Compass className={clsx('h-3.5 w-3.5 shrink-0 text-humus-600', !sectors.onMap && 'opacity-30')} aria-hidden />}
              count={t('sectors.layer_count', { count: sectorCount + (sectorGroups.includes('sun') ? 2 : 0) })}
              onClick={() => sectorView.setOnMap(!sectors.onMap)}
            />
            <span className="ml-1 w-9 shrink-0" aria-hidden />
          </div>
          {sectors.onMap && sectorGroups.length > 1 && (
            <ul className="mb-2 ml-6 border-l border-loam-100 pl-2">
              {sectorGroups.map((group) => {
                const label = t(`sectors.groups.${group}`)
                const groupHidden = sectors.hiddenGroups.includes(group)
                return (
                  <li key={group}>
                    <ToggleRow
                      shown={!groupHidden}
                      label={label}
                      ariaLabel={t('drawing.layers_panel.toggle', { layer: label })}
                      marker={<Dot color={GROUP_COLORS[group]} faded={groupHidden} small />}
                      count=""
                      onClick={() => sectorView.toggleGroup(group)}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </li>
      </ul>
      {/* One tag on its own (a flow, a phase): its elements and those with no tag. */}
      {(tags.length > 0 || shownTag) && (
        <Field label={t('tags.shown_label')} hint={t('tags.shown_hint')}>
          <Select value={shownTag ?? ''} onChange={(e) => setShownTag(e.target.value || null)}>
            <option value="">{t('tags.shown_all')}</option>
            {shownTag && !tags.some(({ tag }) => tag.toLocaleLowerCase(localeTag()) === shownTag.toLocaleLowerCase(localeTag())) && <option value={shownTag}>{shownTag}</option>}
            {tags.map(({ tag }) => <option key={tag} value={tag}>{tag}</option>)}
          </Select>
        </Field>
      )}
      {somethingHidden && (
        <button type="button" onClick={() => { showEverything(); hiddenSheets.forEach((id) => sketchLayers.toggleHidden(id)); photoActions.setShowOnMap(true); soilActions.setShowOnMap(true); sectorView.setHiddenGroups([]) }} className="text-sm font-medium text-prune-700 hover:underline">
          {t('drawing.layers_panel.show_all')}
        </button>
      )}
      <p className="flex items-start gap-1.5 text-sm text-loam-500">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        {t('drawing.layers_panel.sensitive')}
      </p>
    </div>
  )
}

/**
 * « Croquis »: the named sheets of the « Main levée » pen (map/ink), each
 * shown or hidden for this viewer, and the sketches drawn before sheets
 * existed. The sheets are created and renamed in the pen's tool.
 */
function SketchSheets({ features, sheets, hidden, open, onFold }: {
  features: MapFeature[]; sheets: { id: number; name: string }[]; hidden: number[]; open: boolean; onFold: () => void
}) {
  const counts = new Map<number, number>()
  for (const f of features) {
    if (f.properties.kind !== 'sketch' || f.properties.status === 'rejected') continue
    const sheet = sheetOf(f.properties)
    counts.set(sheet, (counts.get(sheet) ?? 0) + 1)
  }
  const rows = [
    ...[...sheets].reverse().map((sheet) => ({ id: sheet.id, label: sheet.name })),
    ...(counts.get(UNSHEETED) ? [{ id: UNSHEETED, label: t('ink.layers.earlier') }] : []),
  ]
  if (rows.length === 0) return null
  const total = [...counts.values()].reduce((a, b) => a + b, 0)
  const allHidden = rows.every((row) => hidden.includes(row.id))
  const label = t('drawing.layers_panel.sketches')
  // The group's eye: hides every sheet, or shows them all back.
  const toggleAll = () => rows.forEach((row) => { if (hidden.includes(row.id) !== allHidden) return; sketchLayers.toggleHidden(row.id) })
  return (
    <li>
      <div className="flex items-center">
        <ToggleRow
          shown={!allHidden}
          label={label}
          ariaLabel={t('drawing.layers_panel.toggle', { layer: label })}
          marker={<PenLine className={clsx('h-3.5 w-3.5 shrink-0 text-loam-700', allHidden && 'opacity-30')} aria-hidden />}
          count={t('drawing.layers_panel.count', { count: total })}
          onClick={toggleAll}
        />
        <FoldButton open={open} layer={label} onClick={onFold} />
      </div>
      {open && (
        <ul className="mb-2 ml-6 border-l border-loam-100 pl-2">
          {rows.map((row) => (
            <li key={row.id}>
              <ToggleRow
                shown={!hidden.includes(row.id)}
                label={row.label}
                ariaLabel={t('drawing.layers_panel.toggle', { layer: row.label })}
                marker={<PenLine className={clsx('h-3 w-3 shrink-0 text-loam-500', hidden.includes(row.id) && 'opacity-30')} aria-hidden />}
                count={String(counts.get(row.id) ?? 0)}
                onClick={() => sketchLayers.toggleHidden(row.id)}
              />
            </li>
          ))}
          <li className="px-1 py-1.5 text-sm text-loam-500">{t('drawing.layers_panel.sketches_hint')}</li>
        </ul>
      )}
    </li>
  )
}

/** Opens or folds what a layer holds. */
function FoldButton({ open, layer, onClick }: { open: boolean; layer: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={t(open ? 'drawing.layers_panel.fold' : 'drawing.layers_panel.unfold', { layer })}
      className="ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-md text-loam-500 hover:bg-loam-50"
    >
      <ChevronDown className={clsx('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden />
    </button>
  )
}

function Dot({ color, faded, small = false }: { color: string; faded: boolean; small?: boolean }) {
  return (
    <span
      className={clsx('shrink-0 rounded-full ring-2 ring-white', small ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5', faded && 'opacity-30')}
      style={{ background: color }}
    />
  )
}

function ToggleRow({ shown, label, ariaLabel, marker, count, onClick, extra }: {
  shown: boolean; label: string; ariaLabel: string; marker: ReactNode; count: string; onClick: () => void; extra?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={shown}
      aria-label={ariaLabel}
      className="flex w-full min-w-0 flex-1 items-center gap-3 px-1 py-2 text-left hover:bg-loam-50"
    >
      {marker}
      <span className={clsx('min-w-0 flex-1 truncate text-sm', shown ? 'text-loam-900' : 'text-loam-400 line-through decoration-loam-300')}>
        {label}
        {extra}
      </span>
      <span className="shrink-0 text-sm text-loam-400">{count}</span>
      {shown ? <Eye className="h-4 w-4 shrink-0 text-loam-500" /> : <EyeOff className="h-4 w-4 shrink-0 text-loam-400" />}
    </button>
  )
}
