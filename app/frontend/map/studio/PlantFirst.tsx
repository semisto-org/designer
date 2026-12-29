import { booleanPointInPolygon, distance, polygon } from '@turf/turf'
import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { PlainButton } from '@/components/ui/PlainButton'
import { api } from '@/lib/api'
import { formatLength, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import { isPlant, numberProperty } from '@/map/plants/properties'
import { usePlanting } from '@/map/plants/store'
import { shadowCasters } from '@/map/time/casters'
import { lookOf, SEASONS, spriteOf } from '@/public_maps/garden'
import type { MapFeature } from '@/types'
import type { PlantingState, PlantSearchResult, SpeciesSummary } from '@/types/plants'
import { Sprite } from './art'
import { plantIt } from './hands'
import { exposureOf, fits, hoursOfSun, rankPlants, type Spot } from './spot'
import { studioStore, useStudio, type PlantInHand } from './store'

type Choice = { species: SpeciesSummary; varietyId: number | null; name: string; mine: boolean }

const STRATA: Record<PlantInHand['size'], string[]> = { tree: ['canopy', 'sub_canopy'], shrub: ['shrub'] }
/** Nothing further than this (m) shades a spot or crowds it. */
const NEAR = 60
const OFFERED = 4

/** « Quel arbre ? »: the place is chosen, what it says of itself, and a few plants that would do well there. */
export function PlantFirst() {
  const plant = useStudio((s) => s.plant)
  return plant?.at ? <Choose key={plant.at.join()} plant={plant} at={plant.at} /> : null
}

function Choose({ plant, at }: { plant: PlantInHand; at: [number, number] }) {
  const editor = useEditor()
  const { data } = usePlanting(editor.map.id)
  const spot = useSpot(at, data, plant.featureId)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const found = useCatalogue(plant.size, query, data)
  const q = query.trim().toLowerCase()
  const choices = useMemo(() => {
    const mine: Choice[] = (data?.palette ?? [])
      .filter((i) => STRATA[plant.size].includes(i.effectiveStrata) && (!q || `${i.name} ${i.latinName}`.toLowerCase().includes(q)))
      .map((i) => ({ species: i.species, varietyId: i.varietyId, name: i.name, mine: true }))
    const seen = new Set(mine.map((c) => c.species.id))
    const others: Choice[] = found.filter((s) => !seen.has(s.id)).map((species) => ({ species, varietyId: null, name: species.commonName ?? species.latinName, mine: false }))
    return rankPlants([...mine, ...others], spot, (c) => c.species, (c) => c.mine).slice(0, q ? 8 : OFFERED)
  }, [data, found, plant.size, q, spot])

  const cancel = () => {
    studioStore.set({ plant: null })
    if (plant.featureId != null) editor.select(plant.featureId)
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // the latest `cancel`, always
  const pick = async (choice: Choice | null) => {
    if (busy) return
    setBusy(true)
    await plantIt(editor, plant, choice && { id: choice.species.id, varietyId: choice.varietyId, name: choice.name })
    setBusy(false)
  }
  // Whoever works at the keyboard is taken to the question; on a touch screen this opens nothing.
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus({ preventScroll: true }), [])
  const light = exposureOf(spot.june)
  return (
    <ZoneCard id="studio-plant" zone="right" priority={PRIORITY.identify} className="max-h-full">
      <section aria-label={plant.size === 'tree' ? t('studio.plant.which_tree') : t('studio.plant.which_shrub')} className="studio-card flex max-h-full w-80 flex-col gap-3">
        <header className="flex items-start justify-between gap-2">
          <h2 ref={title} tabIndex={-1} className="font-serif text-2xl leading-tight text-prune-800">{plant.size === 'tree' ? t('studio.plant.which_tree') : t('studio.plant.which_shrub')}</h2>
          <IconButton label={t('common.cancel')} onClick={cancel} className="-mr-2 -mt-1"><X aria-hidden /></IconButton>
        </header>
        <div className="text-sm leading-relaxed text-loam-800">
          <p>
            {light === 'sun' ? t('studio.plant.light_sun', { hours: spot.june }) : light === 'partial-shade' ? t('studio.plant.light_partial', { hours: spot.june }) : t('studio.plant.light_shade', { hours: spot.june })}
            {' '}{t('studio.plant.light_december', { hours: spot.december })}
          </p>
          {spot.room != null && <p>{spot.room > 0.5 ? t('studio.plant.room', { room: formatLength(spot.room) }) : t('studio.plant.no_room')}</p>}
        </div>
        <label className="relative block">
          <span className="sr-only">{t('studio.plant.search')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-loam-500" aria-hidden />
          <Input type="search" value={query} placeholder={t('studio.plant.search')} onChange={(e) => setQuery(e.target.value)} className="!pl-9" />
        </label>
        <ul className="-mx-2 min-h-0 overflow-y-auto">
          {choices.map((c) => (
            <li key={`${c.species.id}-${c.varietyId ?? ''}`}>
              <PlainButton disabled={busy} onClick={() => void pick(c)} className="studio-plant">
                <Sprite name={spriteOf(lookOf({ latinName: c.species.latinName, strata: c.species.strata, plantType: c.species.plantType, foliage: c.species.foliageType }, c.species.id), SEASONS.summer, c.species.id)} size={56} />
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold text-loam-900">{c.name}</span>
                  <span className="block text-sm text-loam-700">{reason(c.species, spot, c.mine)}</span>
                </span>
              </PlainButton>
            </li>
          ))}
          {q && choices.length === 0 && <li className="px-2 py-3 text-sm text-loam-700">{t('studio.plant.none')}</li>}
        </ul>
        {plant.featureId == null && <Button variant="ghost" disabled={busy} className="min-h-11 self-center" onClick={() => void pick(null)}>{t('studio.plant.later')}</Button>}
      </section>
    </ZoneCard>
  )
}

/** Why this one: its size once grown, then what the spot has against it, or that it is already in the palette. */
function reason(species: SpeciesSummary, spot: Spot, mine: boolean): string {
  const size = species.heightMaxM ? t('studio.plant.size', { height: formatLength(species.heightMaxM), spread: formatLength(species.crownM) }) : t('studio.plant.spread', { spread: formatLength(species.crownM) })
  const says = !fits(species, spot) ? t('studio.plant.tight')
    : species.exposures.length > 0 && !species.exposures.includes(exposureOf(spot.june)) ? t('studio.plant.wrong_light')
      : mine ? t('studio.plant.in_palette') : null
  return says ? `${size} · ${says}` : size
}

/** What the place says of itself: the sun it gets once the trees around stand as shown, and the room left between them, adult. */
function useSpot(at: [number, number], data: PlantingState | null, itself?: number): Spot {
  const { features, moment, timeline, mode } = useEditor()
  return useMemo(() => {
    const near = features.filter((f) => {
      if (f.properties.id === itself) return false
      const first = firstPoint(f)
      return first != null && distance(first, at, { units: 'meters' }) < NEAR
    })
    const casters = shadowCasters({ features: near, moment, timeline, mode }, data)
    const shaded = (sun: { azimuth: number; altitude: number }) => casters.some((c) => c.shadow(sun).some((ring) => ring.length > 3 && booleanPointInPolygon(at, polygon([ring]))))
    const year = Number(timeline.today.slice(0, 4))
    let room: number | null = null
    for (const f of near) {
      if (f.geometry.type !== 'Point' || f.properties.status === 'rejected') continue
      const crown = f.properties.kind === 'existing_tree' ? Number(f.properties.crown_diameter_m) || 6
        : isPlant(f) ? data?.species[String(numberProperty(f, 'species_id'))]?.crownM : undefined
      if (!crown) continue
      const left = distance(f.geometry.coordinates as [number, number], at, { units: 'meters' }) - crown / 2
      room = room == null ? left : Math.min(room, left)
    }
    return { june: hoursOfSun('june', year, at, shaded), december: hoursOfSun('december', year, at, shaded), room }
  }, [at, data, features, moment, timeline, mode, itself])
}

function firstPoint(f: MapFeature): [number, number] | null {
  let c: unknown = 'coordinates' in f.geometry ? f.geometry.coordinates : null
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0]
  return Array.isArray(c) ? (c as [number, number]) : null
}

/** Edible plants of this size that live through the winters here; anything by its name once one types. */
function useCatalogue(size: PlantInHand['size'], query: string, data: PlantingState | null): SpeciesSummary[] {
  const [found, setFound] = useState<SpeciesSummary[]>([])
  const zone = data?.zone ?? null
  const country = data?.country ?? null
  const q = query.trim()
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    else {
      STRATA[size].forEach((s) => params.append('strata[]', s))
      params.set('edible', '1')
      params.set('no_invasive', '1')
      if (zone != null) params.set('zone', String(zone))
    }
    if (country) params.set('country', country)
    const timer = window.setTimeout(() => {
      api<PlantSearchResult>(`/plants?${params}`, { signal: controller.signal }).then((r) => setFound(r.results)).catch(() => undefined)
    }, q ? 250 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [size, q, zone, country])
  return found
}
