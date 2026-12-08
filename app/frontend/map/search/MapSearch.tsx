import * as maplibregl from 'maplibre-gl'
import { Search } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { focusFeature } from '@/map/feature_updates/focus'
import { withoutNumber } from '@/map/plants/labelRank'
import { isPlant, numberProperty } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { isPlannedPlant } from '@/map/scenario'
import { mapSearch, type MapElementEntry } from '@/quick_switcher/onMap'
import { openQuickSwitcher, shortcutLabel } from '@/quick_switcher/QuickSwitcher'
import type { MapFeature } from '@/types'
import type { PlantingState } from '@/types/plants'

const PULSE_MS = 2600

/**
 * « Je veux trouver mon noyer » (Eric, December 2026): while the editor is
 * open, the quick switcher (⌘J) also finds this map's elements
 * (quick_switcher/onMap). Choosing one selects it, frames it and makes it
 * pulse a moment, so the eye finds it among a hundred crowns.
 */
export default function MapSearch() {
  const editor = useEditor()
  const { data: planting } = usePlanting(editor.map.id)
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const latest = useRef({ editor, planting, isDesktop })
  latest.current = { editor, planting, isDesktop }

  useEffect(() => {
    const mapId = editor.map.id
    mapSearch.current = {
      mapId,
      entries: () => elementEntries(latest.current.editor.features, latest.current.planting ?? null),
      open: (id) => {
        const { editor, isDesktop } = latest.current
        const feature = editor.features.find((f) => f.properties.id === id)
        if (!feature) return
        focusFeature(editor, feature, null, isDesktop)
        pulse(editor, feature)
      },
    }
    return () => {
      if (mapSearch.current?.mapId === mapId) mapSearch.current = null
    }
  }, [editor.map.id])

  return null
}

/** The magnifier in the editor's header, for a phone or a tablet without a keyboard. */
export function MapSearchButton() {
  return (
    <IconButton size="sm" label={t('map_search.button', { shortcut: shortcutLabel() })} onClick={openQuickSwitcher}>
      <Search aria-hidden />
    </IconButton>
  )
}

/** A ring that swells three times where the element is, then goes. */
function pulse(editor: Editor, feature: MapFeature) {
  const g = feature.geometry
  const at = g.type === 'Point' ? g.coordinates : null
  const element = document.createElement('div')
  element.className = 'pointer-events-none relative h-10 w-10'
  element.innerHTML = '<span class="absolute inset-0 animate-ping rounded-full border-4 border-humus-500"></span><span class="absolute inset-3 rounded-full border-2 border-humus-600"></span>'
  const center = at ?? centreOf(feature)
  if (!center) return
  const marker = new maplibregl.Marker({ element }).setLngLat(center as [number, number]).addTo(editor.instance)
  window.setTimeout(() => marker.remove(), PULSE_MS)
}

function centreOf(feature: MapFeature): number[] | null {
  const points: number[][] = []
  const walk = (value: unknown) => {
    if (Array.isArray(value) && typeof value[0] === 'number') points.push(value as number[])
    else if (Array.isArray(value)) value.forEach(walk)
  }
  walk((feature.geometry as { coordinates?: unknown }).coordinates)
  if (!points.length) return null
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** What the switcher can find on the map: every element still in play, plants by number, name and species. */
export function elementEntries(features: MapFeature[], planting: PlantingState | null): MapElementEntry[] {
  const entries: MapElementEntry[] = []
  for (const f of features) {
    const p = f.properties
    if (p.status === 'rejected') continue
    const kind = p.kind ? t(`editor.kinds.${p.kind}`) : ''
    const tags = (p.tags ?? []).join(' ')
    if (isPlant(f)) {
      const species = planting?.species[String(numberProperty(f, 'species_id'))]
      const variety = species ? planting?.varieties[String(numberProperty(f, 'variety_id'))] : undefined
      const number = numberProperty(f, 'number')
      const own = p.name ? withoutNumber(p.name) : ''
      const speciesName = species ? (species.commonName ?? species.latinName) : ''
      const name = own || (speciesName ? (variety ? `${speciesName} '${variety.name}'` : speciesName) : kind)
      const latin = variety?.latinName ?? species?.latinName ?? ''
      const state = isPlannedPlant(p) ? t('map_search.planned') : t('map_search.planted')
      entries.push({
        id: p.id,
        title: number ? `${number} · ${name}` : name,
        detail: [latin, state].filter(Boolean).join(' · '),
        number: number ?? null,
        terms: [speciesName, variety?.name, latin, species?.latinName, tags, own ? speciesName : ''].filter(Boolean).join(' '),
      })
    } else {
      entries.push({
        id: p.id,
        title: p.name?.trim() || kind,
        detail: p.name?.trim() ? kind : t(`editor.layers.${p.layer}`),
        number: null,
        terms: [kind, tags].filter(Boolean).join(' '),
      })
    }
  }
  return entries
}
