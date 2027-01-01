import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { Footprints, Split } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'

/** GET /maps/:id/relief/overflow (Relief::OverflowPoint). */
type Overflow = {
  point: [number, number]
  groundM: number
  rimHighM: number
  outlet: 'low_point' | 'spillway'
  spillway: { id: number; point: [number, number]; groundM: number | null; aboveLowM: number | null } | null
}

const SOURCE = 'overflow-point'
const LAYERS = ['overflow-point-halo', 'overflow-point-dot', 'overflow-point-label'] as const
// design-lint-ok: MapLibre paints with colours, not CSS classes; the red of the clay (error) token and the paper halo
const RED = '#b5452f'
// design-lint-ok: MapLibre paints with colours, not CSS classes; the paper halo of every map label
const PAPER = '#ffffff'

function install(map: MapLibreMap, point: [number, number]) {
  const data = { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: point }, properties: {} }
  const source = map.getSource(SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    LAYERS.forEach((id) => map.getLayer(id) && map.moveLayer(id))
    return
  }
  map.addSource(SOURCE, { type: 'geojson', data })
  map.addLayer({ id: LAYERS[0], type: 'circle', source: SOURCE, paint: { 'circle-radius': 11, 'circle-color': RED, 'circle-opacity': 0.25 } })
  map.addLayer({ id: LAYERS[1], type: 'circle', source: SOURCE, paint: { 'circle-radius': 5, 'circle-color': RED, 'circle-stroke-color': PAPER, 'circle-stroke-width': 2 } })
  map.addLayer({
    id: LAYERS[2], type: 'symbol', source: SOURCE,
    layout: { 'text-field': t('water_links.overflow.map_label'), 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top' },
    paint: { 'text-color': RED, 'text-halo-color': PAPER, 'text-halo-width': 1.5 },
  })
}

function uninstall(map: MapLibreMap) {
  LAYERS.forEach((id) => map.getLayer(id) && map.removeLayer(id))
  if (map.getSource(SOURCE)) map.removeSource(SOURCE)
}

const cm = (m: number) => formatNumber(Math.round(m * 100))

/**
 * « Débordement » of a pond, a basin, a wetland or a dry pond: the lowest
 * point of its outline on the relief, drawn red on the map while it is
 * selected (where the water leaves when it is full), and its spillway if one
 * is set on the edge: whether the water really leaves by it.
 */
export default function OverflowSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const map = editor.instance
  const p = feature.properties
  const [overflow, setOverflow] = useState<Overflow | null>(null)
  const [missing, setMissing] = useState(false)
  const spillways = editor.features.filter((f) => f.properties.kind === 'spillway').map((f) => `${f.properties.id}:${f.properties.lockVersion}`).join(',')

  useEffect(() => {
    const controller = new AbortController()
    api<Overflow | null>(`/maps/${editor.map.id}/relief/overflow?feature_id=${p.id}`, { signal: controller.signal })
      .then((result) => { setOverflow(result ?? null); setMissing(!result) })
      .catch(() => { if (!controller.signal.aborted) { setOverflow(null); setMissing(true) } })
    return () => controller.abort()
  }, [editor.map.id, p.id, p.lockVersion, spillways])

  const point = overflow && overflow.outlet === 'low_point' ? overflow.point : null
  useEffect(() => {
    if (!point || !map) return
    const timer = window.setTimeout(() => install(map, point), 0)
    const reinstall = () => { if (!map.getSource(SOURCE)) install(map, point) }
    map.on('styledata', reinstall)
    return () => {
      window.clearTimeout(timer)
      map.off('styledata', reinstall)
      uninstall(map)
    }
  }, [map, point?.[0], point?.[1]])

  async function placeSpillway() {
    if (!overflow) return
    const created = await editor.createFeature({
      layer: 'water', kind: 'spillway', geometry: { type: 'Point', coordinates: overflow.point },
      // Proposed at the low point: still to make, and this pond's (MapFeature::WaterLinks).
      properties: { width_m: 1, spillway_lining: 'stones', from_id: p.id, planned: true },
    })
    editor.select(created.properties.id)
  }

  if (missing) {
    return (
      <Box>
        <p className="text-loam-500">{t('water_links.overflow.no_relief')}</p>
      </Box>
    )
  }
  if (!overflow) return null
  const rise = overflow.rimHighM - overflow.groundM
  return (
    <Box>
      {overflow.outlet === 'spillway' ? (
        <p className="text-leaf-800">{t('water_links.overflow.by_spillway')}</p>
      ) : (
        <>
          <p className="font-medium text-loam-900">{t('water_links.overflow.low_point', { cm: cm(rise) })}</p>
          {overflow.spillway && overflow.spillway.aboveLowM != null && (
            <p className="text-humus-800">{t('water_links.overflow.spillway_too_high', { cm: cm(overflow.spillway.aboveLowM) })}</p>
          )}
          {!overflow.spillway && editor.canEdit && (
            <Button variant="secondary" size="sm" onClick={() => void placeSpillway()}>
              <Split className="h-4 w-4" aria-hidden />
              {t('water_links.overflow.place')}
            </Button>
          )}
        </>
      )}
      <p className="flex items-start gap-1.5 text-leaf-800">
        <Footprints className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {t('water_links.overflow.look')}
      </p>
    </Box>
  )
}

function Box({ children }: { children: React.ReactNode }) {
  return (
    <section className="space-y-1 border-t border-loam-100 pt-3">
      <h3 className="text-sm font-medium text-loam-700">{t('water_links.overflow.title')}</h3>
      <div className="space-y-2 rounded-2xl bg-loam-50 p-3 text-sm text-loam-700">{children}</div>
    </section>
  )
}
