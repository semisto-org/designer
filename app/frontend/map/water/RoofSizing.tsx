import { Container, Footprints, Ruler } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { formatArea, formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'

/** The `sizing` of GET /maps/:id/water_links/:feature_id (WaterLinks::RoofSizing). */
type Sizing = {
  areaM2: number
  runoffPct: number
  annualRainfallMm: number
  rainfallDefault: boolean
  annualLiters: number
  tankLowL: number
  tankHighL: number
  tankL: number | null
  verdict: 'none' | 'under' | 'ok' | 'over'
  tanks: { id: number; label: string; liters: number }[]
  downspouts: { id: number; areaM2: number; diameterMm: number; currentMm: number | null }[]
  advisedDownspouts: number
}

const litres = (l: number) => formatNumber(Math.round(l))

/**
 * « Cuve et descentes » of a roof: what it collects in a year, the tank that
 * suits it (a house's needs to a dry summer's watering), whether the tanks it
 * fills already fit, and the diameter each downspout calls for.
 */
export default function RoofSizing({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const [sizing, setSizing] = useState<Sizing | null>(null)
  const id = feature.properties.id
  const version = editor.features.length

  useEffect(() => {
    let live = true
    api<{ sizing?: Sizing }>(`/maps/${editor.map.id}/water_links/${id}`)
      .then((r) => live && setSizing(r.sizing ?? null))
      .catch(() => live && setSizing(null))
    return () => { live = false }
  }, [editor.map.id, id, feature.properties.updatedAt, version])

  if (!sizing) return null
  const label = (spoutId: number) => {
    const f = editor.features.find((x) => x.properties.id === spoutId)
    return f?.properties.name || t('editor.kinds.downspout')
  }
  return (
    <section className="space-y-1 border-t border-loam-100 pt-3">
      <h3 className="text-sm font-medium text-loam-700">{t('water_links.sizing.title')}</h3>
      <div className="space-y-2 rounded-2xl bg-loam-50 p-3 text-sm text-loam-700">
        <p className="font-medium text-loam-900">
          {t('water_links.sizing.year', {
            liters: litres(sizing.annualLiters), area: formatArea(sizing.areaM2), pct: sizing.runoffPct, mm: formatNumber(sizing.annualRainfallMm),
          })}
        </p>
        {sizing.rainfallDefault && <p className="text-loam-500">{t('water_links.sizing.rainfall_default')}</p>}
        <p className="flex items-start gap-1.5">
          <Container className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
          {t('water_links.sizing.tank_range', { low: litres(sizing.tankLowL), high: litres(sizing.tankHighL) })}
        </p>
        <p className={sizing.verdict === 'ok' ? 'text-leaf-800' : sizing.verdict === 'none' ? 'text-loam-600' : 'text-humus-800'}>
          {t(`water_links.sizing.verdict.${sizing.verdict}`, { liters: litres(sizing.tankL ?? 0) })}
        </p>
        <div className="flex items-start gap-1.5">
          <Ruler className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
          {sizing.downspouts.length ? (
            <ul className="space-y-0.5">
              {sizing.downspouts.map((s) => (
                <li key={s.id}>
                  {t('water_links.sizing.downspout', { name: label(s.id), area: formatArea(s.areaM2), mm: s.diameterMm })}
                  {s.currentMm != null && s.currentMm < s.diameterMm && ` ${t('water_links.sizing.too_narrow', { mm: s.currentMm })}`}
                </li>
              ))}
            </ul>
          ) : (
            <span>{t('water_links.sizing.no_downspout', { count: sizing.advisedDownspouts })}</span>
          )}
        </div>
        <p className="flex items-start gap-1.5 text-leaf-800">
          <Footprints className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {t('water_links.sizing.look')}
        </p>
      </div>
    </section>
  )
}
