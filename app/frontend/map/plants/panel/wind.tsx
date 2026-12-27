import { Compass, ShieldCheck, Wind } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { rangeText } from '@/map/sectors/labels'
import type { MapFeature } from '@/types'

type Shelter = { id: number; name: string | null; kind: string; heightM: number; distanceM: number; reachM: number }
/** The first year a planned or young hedge will shelter the tree, when nothing does today. */
type Later = Shelter & { planned: boolean; year: number; inYears: number }
export type Exposure = { type: 'wind' | 'cold_wind'; fromDeg: number; toDeg: number; season: string; source: 'sector' | 'climate'; name: string | null; shelter: Shelter | null; later: Later | null }

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const SHELTER_KINDS = ['sector', 'hedge', 'windbreak', 'existing_hedge', 'wall', 'hedge_bank', 'dead_hedge']

/**
 * « À l'abri du vent ? » for a tree: for each wind of the place (the map's
 * wind sectors, else the observed climate's prevailing wind and cold spring
 * wind), the hedge, windbreak or wall that shelters it, within ten times the
 * height it has today (Wind::Shelter), or the wind it stays open to, and the
 * year a planned or young hedge will shelter it. 'none' for a low plant.
 */
export function useWindShelter(feature: MapFeature): Exposure[] | null | 'none' {
  const editor = useEditor()
  const id = feature.properties.id
  const [winds, setWinds] = useState<{ id: number; value: Exposure[] | 'none' } | null>(null)
  // Computed again when a hedge, a wind sector or the tree itself moves.
  const version = useMemo(() => editor.features
    .filter((f) => SHELTER_KINDS.includes(f.properties.kind) && f.properties.status === 'active')
    .map((f) => `${f.properties.id}:${f.properties.lockVersion ?? ''}`).join(',') + `|${feature.properties.lockVersion ?? ''}`,
  [editor.features, feature.properties.lockVersion])

  useEffect(() => {
    const controller = new AbortController()
    api<{ shelter: { winds: Exposure[] } | null }>(`/maps/${editor.map.id}/wind/shelter?feature_id=${id}`, { signal: controller.signal })
      .then((r) => setWinds({ id, value: r.shelter ? r.shelter.winds : 'none' }))
      .catch(() => undefined)
    return () => controller.abort()
  }, [editor.map.id, id, version])

  return winds?.id === id ? winds.value : null
}

/** Each wind with what shelters the tree from it, and the way to the sectors when the winds come from the climate alone. */
export function WindDetails({ winds }: { winds: Exposure[] }) {
  const editor = useEditor()
  return (
    <>
      <ul className="space-y-1.5">
        {winds.map((w, i) => {
          const range = rangeText(w.fromDeg, w.toDeg)
          const wind = w.name ?? t(`wind.shelter.${w.type}`)
          return (
            <li key={i} className="flex gap-2">
              {w.shelter
                ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" aria-hidden />
                : <Wind className="mt-0.5 h-4 w-4 shrink-0 text-humus-600" aria-hidden />}
              <span className="text-loam-800">
                {w.shelter
                  ? t('wind.shelter.sheltered', {
                    wind, range, by: w.shelter.name ? `« ${w.shelter.name} »` : t(`wind.shelter.kinds.${w.shelter.kind}`),
                    distance: formatNumber(Math.round(w.shelter.distanceM)), reach: formatNumber(w.shelter.reachM),
                  })
                  : w.later
                    ? t(w.later.planned ? 'wind.shelter.later_planned' : 'wind.shelter.later', {
                      wind, range, year: w.later.year, height: formatNumber(w.later.heightM),
                      by: capitalized(w.later.name ? `« ${w.later.name} »` : t(`wind.shelter.kinds.${w.later.kind}`)),
                    })
                    : t(w.type === 'cold_wind' ? 'wind.shelter.exposed_cold' : 'wind.shelter.exposed', { wind, range })}
                {w.source === 'climate' && <span className="text-loam-500">{` (${t('wind.shelter.from_climate')})`}</span>}
              </span>
            </li>
          )
        })}
      </ul>
      {winds.some((w) => w.source === 'climate') && (
        <Button size="sm" variant="ghost" onClick={() => editor.openPanel('sectors')}>
          <Compass className="h-4 w-4" aria-hidden />{t('wind.shelter.open_sectors')}
        </Button>
      )}
    </>
  )
}
