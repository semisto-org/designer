import { Sun, TreeDeciduous } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'

type AtYear = { key: 'today' | number; date: string; heightM: number; seasonHoursPerDay: number; yearHours: number; openYearHours: number }
type Blocker = { id: number; name: string | null; kind: string; direction: string; distanceM: number; heightM: number; seasonHoursPerDay: number }
type Light = 'full_sun' | 'half_shade' | 'shade'
type Fit = 'good' | 'short' | 'too_shady' | 'too_sunny' | 'unknown'
type PlantSun = {
  atYears: Array<AtYear | null>
  detail: { key: 'today' | number; blockers: Blocker[] } | null
  light: Light | null
  fit: Fit | null
  horizon: 'terrain' | 'flat'
}

// Computed again when a plant, a hedge or a building of the design moves.
const SHADING_KINDS = new Set(['plant', 'existing_tree', 'hedge', 'windbreak', 'existing_hedge', 'hedge_bank', 'building', 'shed', 'shelter', 'greenhouse', 'fruit_store', 'poultry_house', 'wall'])

const LIGHT_TONES: Record<Light, string> = { full_sun: 'bg-humus-100 text-humus-800', half_shade: 'bg-leaf-100 text-leaf-800', shade: 'bg-loam-200 text-loam-800' }
const FIT_TONES: Record<Fit, string> = { good: 'text-leaf-700', short: 'text-humus-700', too_shady: 'text-clay-600', too_sunny: 'text-humus-700', unknown: 'text-loam-600' }

const atLabel = (key: 'today' | number) => (key === 'today' ? t('sun.plant.at.today') : t('sun.plant.at.year', { year: key }))
const hours = (value: number) => formatNumber(Math.round(value * 10) / 10)

/**
 * « Son soleil » on a plant's sheet: the hours of direct sun that reach the
 * top of its crown, per day over April to September and over the year,
 * today and at years 5, 15 and 30 of the design as its neighbours grow
 * (Sun::PlantSun), set against what its species asks for, with what shades
 * it most. A model: it sends the person to look at the spot on a June noon.
 */
export default function PlantSunSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const [sun, setSun] = useState<PlantSun | null | 'none'>(null)
  const version = useMemo(() => editor.features
    .filter((f) => SHADING_KINDS.has(f.properties.kind) && f.properties.status === 'active')
    .map((f) => `${f.properties.id}:${f.properties.lockVersion ?? ''}`).join(','),
  [editor.features])

  useEffect(() => {
    const controller = new AbortController()
    api<{ sun: PlantSun | null }>(`/maps/${editor.map.id}/sun/plant?feature_id=${feature.properties.id}`, { signal: controller.signal })
      .then((r) => setSun(r.sun ?? 'none'))
      .catch(() => undefined)
    return () => controller.abort()
  }, [editor.map.id, feature.properties.id, version])

  if (sun === 'none') return null
  const lines = sun ? sun.atYears.filter((line): line is AtYear => line != null) : []
  const main = sun?.detail ? lines.find((line) => line.key === sun.detail?.key) : lines[lines.length - 1]

  return (
    <section className="space-y-2 border-t border-loam-100 pt-3 text-sm">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-loam-500">{t('sun.plant.title')}</h3>
      {sun == null && <p className="text-loam-500">{t('sun.plant.loading')}</p>}
      {sun && main && (
        <>
          <div className="flex items-start gap-2">
            <Sun className="mt-0.5 h-4 w-4 shrink-0 text-humus-600" aria-hidden />
            <p className="text-loam-800">
              <span className="font-medium">{atLabel(main.key)}</span>{' · '}
              {t('sun.plant.per_day', { hours: hours(main.seasonHoursPerDay) })}
              <span className="block text-loam-500">{t('sun.plant.per_year', { hours: formatNumber(main.yearHours) })}</span>
            </p>
            {sun.light && <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-sm ${LIGHT_TONES[sun.light]}`}>{t(`sun.plant.light.${sun.light}`)}</span>}
          </div>
          {sun.fit && sun.fit !== 'unknown' && <p className={FIT_TONES[sun.fit]}>{t(`sun.plant.fit.${sun.fit}`)}</p>}
          {lines.length > 1 && (
            <ol className="flex flex-wrap gap-x-3 gap-y-1 text-loam-600" aria-label={t('sun.plant.title')}>
              {lines.map((line) => (
                <li key={String(line.key)} className={line === main ? 'font-medium text-loam-800' : undefined}>
                  {atLabel(line.key)} {hours(line.seasonHoursPerDay)} h
                </li>
              ))}
            </ol>
          )}
          {sun.detail?.blockers.map((b) => (
            <p key={b.id} className="flex gap-2 text-loam-700">
              <TreeDeciduous className="mt-0.5 h-4 w-4 shrink-0 text-loam-500" aria-hidden />
              {b.distanceM < 1
                ? t('sun.plant.blocker_over', { name: b.name ?? t(`editor.kinds.${b.kind}`), height: hours(b.heightM), hours: hours(b.seasonHoursPerDay) })
                : t('sun.plant.blocker', {
                  name: b.name ?? t(`editor.kinds.${b.kind}`), height: hours(b.heightM), direction: t(`sun.plant.directions.${b.direction}`),
                  distance: formatNumber(b.distanceM), hours: hours(b.seasonHoursPerDay),
                })}
            </p>
          ))}
          <p className="text-loam-500">
            {t('sun.plant.how', { horizon: t(sun.horizon === 'terrain' ? 'sun.plant.horizon_terrain' : 'sun.plant.horizon_flat') })}{' '}
            {t('sun.plant.go_see')}
          </p>
        </>
      )}
    </section>
  )
}
