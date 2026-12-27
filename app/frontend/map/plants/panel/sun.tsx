import { TreeDeciduous } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'

type AtYear = { key: 'today' | number; date: string; heightM: number; seasonHoursPerDay: number; yearHours: number; openYearHours: number }
type Blocker = { id: number; name: string | null; kind: string; direction: string; distanceM: number; heightM: number; seasonHoursPerDay: number }
type Light = 'full_sun' | 'half_shade' | 'shade'
type Fit = 'good' | 'short' | 'too_shady' | 'too_sunny' | 'unknown'
export type PlantSun = {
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
 * « Son soleil »: the hours of direct sun that reach the top of a plant's
 * crown, per day over April to September and over the year, today and at
 * years 5, 15 and 30 of the design as its neighbours grow (Sun::PlantSun),
 * set against what its species asks for. 'none' when it has no answer.
 */
export function usePlantSun(feature: MapFeature): PlantSun | null | 'none' {
  const editor = useEditor()
  const [sun, setSun] = useState<{ id: number; value: PlantSun | 'none' } | null>(null)
  const id = feature.properties.id
  const version = useMemo(() => editor.features
    .filter((f) => SHADING_KINDS.has(f.properties.kind) && f.properties.status === 'active')
    .map((f) => `${f.properties.id}:${f.properties.lockVersion ?? ''}`).join(','),
  [editor.features])

  useEffect(() => {
    const controller = new AbortController()
    api<{ sun: PlantSun | null }>(`/maps/${editor.map.id}/sun/plant?feature_id=${id}`, { signal: controller.signal })
      .then((r) => setSun({ id, value: r.sun ?? 'none' }))
      .catch(() => undefined)
    return () => controller.abort()
  }, [editor.map.id, id, version])

  return sun?.id === id ? sun.value : null
}

/** The line of a year of the design: that year's, else the nearest one before it, else the first known. */
export function sunAt(sun: PlantSun, year: number | null): AtYear | null {
  const lines = sun.atYears.filter((line): line is AtYear => line != null)
  if (year == null) return lines.find((line) => line.key === sun.detail?.key) ?? lines[lines.length - 1] ?? null
  const age = (line: AtYear) => (line.key === 'today' ? 0 : line.key)
  return lines.filter((line) => age(line) <= year).pop() ?? lines[0] ?? null
}

/** Its sun in one line: hours a day, and whether that suits it. */
export function sunSummary(sun: PlantSun, year: number | null): string {
  const line = sunAt(sun, year)
  if (!line) return ''
  const perDay = t('sun.plant.per_day', { hours: hours(line.seasonHoursPerDay) })
  return sun.fit === 'good' ? `${perDay}. ${t('sun.plant.fit.good')}` : `${perDay}.`
}

/** Under the line: the years as the garden grows, what shades it most, and how it is counted. */
export function SunDetails({ sun }: { sun: PlantSun }) {
  const lines = sun.atYears.filter((line): line is AtYear => line != null)
  const main = sunAt(sun, null)
  return (
    <>
      <p className="flex flex-wrap items-center gap-2">
        {sun.light && <span className={`rounded-full px-2 py-0.5 ${LIGHT_TONES[sun.light]}`}>{t(`sun.plant.light.${sun.light}`)}</span>}
        {main && <span>{atLabel(main.key)} : {t('sun.plant.per_year', { hours: formatNumber(main.yearHours) })}</span>}
      </p>
      {sun.fit && sun.fit !== 'unknown' && sun.fit !== 'good' && <p className={FIT_TONES[sun.fit]}>{t(`sun.plant.fit.${sun.fit}`)}</p>}
      {lines.length > 1 && (
        <ol className="flex flex-wrap gap-x-3 gap-y-1" aria-label={t('sun.plant.title')}>
          {lines.map((line) => (
            <li key={String(line.key)} className={line === main ? 'font-medium text-loam-900' : undefined}>
              {atLabel(line.key)} {hours(line.seasonHoursPerDay)} h
            </li>
          ))}
        </ol>
      )}
      {sun.detail?.blockers.map((b) => (
        <p key={b.id} className="flex gap-2">
          <TreeDeciduous className="mt-0.5 h-4 w-4 shrink-0 text-loam-500" aria-hidden />
          {b.distanceM < 1
            ? t('sun.plant.blocker_over', { name: b.name ?? t(`editor.kinds.${b.kind}`), height: hours(b.heightM), hours: hours(b.seasonHoursPerDay) })
            : t('sun.plant.blocker', {
              name: b.name ?? t(`editor.kinds.${b.kind}`), height: hours(b.heightM), direction: t(`sun.plant.directions.${b.direction}`),
              distance: formatNumber(b.distanceM), hours: hours(b.seasonHoursPerDay),
            })}
        </p>
      ))}
      <p className="text-loam-600">
        {t('sun.plant.how', { horizon: t(sun.horizon === 'terrain' ? 'sun.plant.horizon_terrain' : 'sun.plant.horizon_flat') })}{' '}
        {t('sun.plant.go_see')}
      </p>
    </>
  )
}
