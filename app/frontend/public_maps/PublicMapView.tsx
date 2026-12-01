import { ChevronDown, X } from 'lucide-react'
import * as maplibregl from 'maplibre-gl'
import { area } from '@turf/turf'
import type { Map as MapLibreMap, MapMouseEvent, StyleSpecification } from 'maplibre-gl'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LayerLegend } from '@/components/legend/LayerLegend'
import { formatArea, formatLength, t } from '@/lib/i18n'
import { installPublicLayers } from '@/collab/publicLayers'
import { installPublicAerialView } from '@/drone/layers'
import { measure } from '@/map/editor/measure'
import { featureAt, hitsAt } from '@/map/featurePick'
import { installBoundary } from '@/map/layers/boundary'
import { FEATURES_SOURCE, LAYER_COLORS, installFeatureLayers } from '@/map/layers/features'
import { useMapInstance } from '@/map/MapContext'
import { MapView } from '@/map/MapView'
import { displayGeometry } from '@/map/zones/zones'
import type { MapFeature } from '@/types'
import { GardenControls } from '@/public_maps/GardenControls'
import { featuresIn, featuresOfVariant, growthIn, hasProject, type Situation } from '@/public_maps/situation'
import { SEASONS, gardenAt, gardenPlants, seasonOf, yearFraction, yearNow, type GardenPlant, type SeasonKey } from '@/public_maps/garden'
import { loadAtlases, paintGarden, removeGarden, type Atlases } from '@/public_maps/gardenLayer'
import { installPathRibbons } from '@/public_maps/pathRibbons'
import { featureLabelFilter } from '@/map/layers/features'
import { previewYear } from '@/public_maps/preview'
import { plantLegend, plantNumber, plantNumbersAt, type StrataGroup } from '@/public_maps/plantNumbers'
import { paintPlantNumbers, removePlantNumbers, setPlantNumbersVisible } from '@/public_maps/plantNumbersLayer'
import { strataLabel } from '@/components/plants/format'
import { STRATA_COLORS, inkOn } from '@/map/plants/strataColors'
import type { PublicMapProps, PublicSectors } from '@/types/collab'
import { hideSectorOverlay, overlayBounds, showSectorOverlay } from '@/map/sectors/overlay'
import { arcRadius, GROUP_COLORS, isSectorType, SECTOR_COLORS, sectorGroup, type SectorGroup } from '@/map/sectors/sectors'

/**
 * The plan of a published map, read-only: the snapshot's boundary, layers
 * and region base layers, the garden through the years, the legend and a
 * card per element. Shared by the public view (/p/:token) and the offline
 * site (app/frontend/offline), which each add their own header and footer.
 * `children` are drawn inside the map (the client deliverable's photo and
 * soil points).
 */
export function PublicMapView({ className, mapStyle, children, onVariant, onSituation, onPlant, clientView = false, ...published }: PublicMapProps & {
  className?: string
  mapStyle?: StyleSpecification
  children?: ReactNode
  onVariant?: (id: number) => void
  onSituation?: (situation: Situation) => void
  /**
   * The client deliverable (Michael, 2026-12-01): a plan to read, not to set
   * up. The plant numbers always show, in their pastilles; a plant's name
   * shows on hover only; the legend keeps the strata and layers without
   * species or counts.
   */
  clientView?: boolean
  /** A numbered plant touched on the plan: the page opens its own sheet instead of the small card. */
  onPlant?: (plantId: number) => void
}) {
  const { map } = published
  // When the owner shows the project, the visitor switches between the land today and the project (project first).
  const project = useMemo(() => hasProject(published.features as never), [published.features])
  const [situation, setSituation] = useState<Situation>('project')
  // `published` is a new object at every render (the rest of the props):
  // the memo keys on its stable parts, so the layers below are not torn
  // down and rebuilt each time the garden's year moves.
  const { features: publishedFeatures, growth: publishedGrowth, variants } = published
  // Several variants published: the visitor switches between them (the first on arrival).
  const [variantId, setVariantId] = useState<number | null>(() => variants?.[0]?.id ?? null)
  const shown = useMemo(() => {
    const ofVariant = featuresOfVariant(publishedFeatures as never, variantId) as PublicMapProps['features']
    if (!project) return { features: ofVariant, growth: publishedGrowth ? growthIn(publishedGrowth, ofVariant as never) : publishedGrowth }
    const features = featuresIn(ofVariant as never, situation) as PublicMapProps['features']
    return { features, growth: publishedGrowth ? growthIn(publishedGrowth, features as never) : publishedGrowth }
  }, [publishedFeatures, publishedGrowth, project, situation, variantId])
  const props = { ...published, ...shown }
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = props.features.features.find((f) => f.properties.id === selectedId) ?? null
  const growthPlants = props.growth?.plants
  const onSelect = useCallback((id: number | null) => {
    if (id != null && onPlant && growthPlants?.some((p) => p.id === id)) {
      setSelectedId(null)
      onPlant(id)
      return
    }
    setSelectedId(id)
  }, [onPlant, growthPlants])
  const plants = useMemo(() => (props.growth ? gardenPlants(props.growth) : []), [props.growth])
  const [now] = useState(() => new Date())
  const today = props.growth ? yearNow(props.growth, now) : 0
  const season = seasonOf(yearFraction(now))
  const [moment, setMoment] = useState<{ year: number; season: SeasonKey }>({ year: today, season })
  const onMoment = useCallback((year: number, chosen: SeasonKey) => setMoment({ year, season: chosen }), [])
  // The visitor shows or hides the plant numbers (zone names are the owner's choice, at publication).
  const [showNumbers, setShowNumbers] = useState(true)
  const numbersShown = clientView || showNumbers
  const legend = useMemo(() => (props.growth ? plantLegend(props.growth, t('public_maps.display.unnamed_plant')) : []), [props.growth])
  // The sector analysis, when the owner shows it: the visitor hides or shows each group (sun, winds, views…).
  const sectorGroups = useMemo(() => (published.sectors ? publicSectorGroups(published.sectors) : []), [published.sectors])
  const [hiddenSectorGroups, setHiddenSectorGroups] = useState<SectorGroup[]>([])

  return (
    <div className={className}>
      <MapView
        className="absolute inset-0"
        center={map.center ?? undefined}
        zoom={map.zoom ?? (map.center ? 17 : 8)}
        bbox={map.bbox}
        style={mapStyle}
      >
        <PublicLayers {...props} selectedId={selectedId} onSelect={onSelect} clientView={clientView} />
        {plants.length > 0 && <Garden plants={plants} year={moment.year} season={moment.season} latitude={map.center?.[1] ?? plants[0].lat} />}
        {props.growth && props.growth.plants.length > 0 && <PlantNumbers growth={props.growth} year={moment.year} visible={numbersShown} />}
        {published.sectors && map.center && <PublicSectorArcs sectors={published.sectors} center={map.center} bbox={map.bbox} hidden={hiddenSectorGroups} />}
        {children}
      </MapView>
      {props.description && <About text={props.description} />}
      {props.growth && plants.length > 0 && published.showGrowth !== false && (
        <GardenControls
          origin={props.growth.origin}
          today={today}
          growTo={previewYear(today)}
          season={season}
          onChange={onMoment}
          className="absolute inset-x-2 bottom-10 md:inset-x-auto md:bottom-auto md:right-3 md:top-3 md:w-96"
        />
      )}
      <Legend
        {...props}
        raised={plants.length > 0 && published.showGrowth !== false}
        plantGroups={legend}
        clientView={clientView}
        showNumbers={showNumbers}
        onShowNumbers={setShowNumbers}
        situation={project ? situation : null}
        onSituation={(next) => {
          setSituation(next)
          onSituation?.(next)
        }}
        variants={project && situation === 'project' && variants && variants.length > 1 ? variants : []}
        variantId={variantId}
        onVariant={(id) => {
          setVariantId(id)
          onVariant?.(id)
        }}
        sectorGroups={sectorGroups}
        hiddenSectorGroups={hiddenSectorGroups}
        onToggleSectorGroup={(group) => setHiddenSectorGroups((hidden) => (hidden.includes(group) ? hidden.filter((g) => g !== group) : [...hidden, group]))}
      />
      {selected && <FeatureCard feature={selected} plant={props.growth?.plants.find((p) => p.id === selected.properties.id)} onClose={() => setSelectedId(null)} />}
    </div>
  )
}

/** Plants and trees already there: their pastille says their number, their name waits for the mouse. */
const NUMBERED_KINDS = ['plant', 'existing_tree']

function PublicLayers({ layers, features, map, aerialView, growth, selectedId, onSelect, clientView }: PublicMapProps & { selectedId: number | null; onSelect: (id: number | null) => void; clientView: boolean }) {
  const instance = useMapInstance()

  // The photos and region layers, under everything drawn (see installPublicLayers).
  useEffect(() => {
    if (!instance) return
    const remove = installPublicLayers(instance, layers)
    const removeAerial = aerialView ? installPublicAerialView(instance, aerialView, layers) : null
    return () => {
      removeAerial?.()
      remove()
    }
  }, [instance, layers, aerialView])

  useEffect(() => {
    if (!instance) return
    installBoundary(instance, map.boundary)
    installFeatureLayers(instance, features as never)
    installPathRibbons(instance, map.center?.[1] ?? 50)
    if (clientView && instance.getLayer('features-label')) {
      instance.setFilter('features-label', ['all', featureLabelFilter(), ['!', ['in', ['get', 'kind'], ['literal', NUMBERED_KINDS]]]] as never)
    }
  }, [instance, features, map.boundary, map.center, clientView])

  // The client deliverable: a plant's name under the mouse, in the dark pill
  // the other names wear (a tap opens its card on a touch screen).
  useEffect(() => {
    if (!instance || !clientView || !window.matchMedia?.('(hover: hover)').matches) return
    const names = new Map<number, string>()
    growth?.plants.forEach((plant) => plant.name && names.set(plant.id, plant.name))
    const nameOf = (id: number) => {
      const feature = (features.features as MapFeature[]).find((f) => f.properties.id === id)
      if (!feature || !NUMBERED_KINDS.includes(String(feature.properties.kind))) return null
      return (feature.properties.name as string | null) || names.get(id) || null
    }
    const element = document.createElement('div')
    element.className = 'pointer-events-none max-w-56 truncate rounded-md bg-black/70 px-2 py-0.5 text-sm text-white'
    const marker = new maplibregl.Marker({ element, anchor: 'top', offset: [0, 14] })
    let shown = false
    const onMove = (e: MapMouseEvent) => {
      const id = hitsAt(instance, e.point).map((hit) => hit.id).find((hit): hit is number => typeof hit === 'number' && nameOf(hit) != null)
      const text = id == null ? null : nameOf(id)
      if (!text) {
        if (shown) marker.remove()
        shown = false
        return
      }
      element.textContent = text
      marker.setLngLat(e.lngLat)
      if (!shown) marker.addTo(instance)
      shown = true
    }
    const onLeave = () => {
      if (shown) marker.remove()
      shown = false
    }
    instance.on('mousemove', onMove)
    instance.on('mouseout', onLeave)
    return () => {
      instance.off('mousemove', onMove)
      instance.off('mouseout', onLeave)
      marker.remove()
    }
  }, [instance, clientView, features, growth])

  useEffect(() => {
    if (!instance || selectedId == null) return
    instance.setFeatureState({ source: FEATURES_SOURCE, id: selectedId }, { selected: true })
    return () => {
      if (instance.getSource(FEATURES_SOURCE)) instance.setFeatureState({ source: FEATURES_SOURCE, id: selectedId }, { selected: false })
    }
  }, [instance, selectedId])

  useEffect(() => {
    if (!instance) return
    // The most precise element under the cursor wins (a plant over its zone), see `featurePick`.
    const areaOf = (id: number) => {
      const feature = (features.features as MapFeature[]).find((f) => f.properties.id === id)
      return feature ? area(feature) : Infinity
    }
    const onClick = (e: MapMouseEvent) => onSelect(featureAt(instance, e.point, areaOf))
    let over = false
    const onMove = (e: MapMouseEvent) => {
      const now = hitsAt(instance, e.point).some((hit) => hit.id != null)
      if (now === over) return
      over = now
      instance.getCanvas().style.cursor = now ? 'pointer' : ''
    }
    instance.on('click', onClick)
    instance.on('mousemove', onMove)
    return () => {
      instance.off('click', onClick)
      instance.off('mousemove', onMove)
    }
  }, [instance, onSelect, features])

  return null
}

/** The watercolour crowns of the published plants, at the year and season of the bar. */
function Garden({ plants, year, season, latitude }: { plants: GardenPlant[]; year: number; season: SeasonKey; latitude: number }) {
  const instance = useMapInstance()
  const [atlases, setAtlases] = useState<Atlases | null>(null)

  useEffect(() => {
    let alive = true
    loadAtlases().then((loaded) => alive && setAtlases(loaded), () => {})
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!instance || !atlases) return
    // Not isStyleLoaded() + 'load': once the first render is past, 'load'
    // never fires again while a tile is still loading (always, offline).
    whenStyleReady(instance, () => paintGarden(instance, atlases, gardenAt(plants, year, SEASONS[season]), latitude))
  }, [instance, atlases, plants, year, season, latitude])

  useEffect(() => () => {
    if (instance?.getStyle()) removeGarden(instance)
  }, [instance])

  return null
}

/** Each plant point's number in a pastille of its strata colour, hollow until planted. */
function PlantNumbers({ growth, year, visible }: { growth: NonNullable<PublicMapProps['growth']>; year: number; visible: boolean }) {
  const instance = useMapInstance()
  // Whole years: a pastille fills the year its plant goes into the ground.
  const shown = Math.floor(year + 1e-6)

  useEffect(() => {
    if (!instance) return
    whenStyleReady(instance, () => {
      paintPlantNumbers(instance, plantNumbersAt(growth, shown))
      setPlantNumbersVisible(instance, visible)
    })
  }, [instance, growth, shown, visible])

  useEffect(() => () => {
    if (instance?.getStyle()) removePlantNumbers(instance)
  }, [instance])

  return null
}

/** The groups a publication's sectors fall in, the sun first. */
function publicSectorGroups(sectors: PublicSectors): SectorGroup[] {
  const groups = new Set<SectorGroup>()
  if (sectors.sun.length > 0) groups.add('sun')
  sectors.drawn.forEach((s) => groups.add(sectorGroup(s.type)))
  return [...groups]
}

/** The sector analysis around the terrain, as the editor draws it, without the groups the visitor hid. */
function PublicSectorArcs({ sectors, center, bbox, hidden }: { sectors: PublicSectors; center: [number, number]; bbox: PublicMapProps['map']['bbox']; hidden: SectorGroup[] }) {
  const instance = useMapInstance()
  const arcs = useMemo(() => [
    ...(hidden.includes('sun') ? [] : sectors.sun.map((s) => ({ key: s.type, from: s.from_deg, to: s.to_deg, color: SECTOR_COLORS[s.type], label: t(`sectors.sun.${s.type}`), draft: false }))),
    ...sectors.drawn.flatMap((s, i) => {
      const type = isSectorType(s.type) ? s.type : 'other'
      if (hidden.includes(sectorGroup(type))) return []
      return [{ key: `sector-${i}`, from: s.from_deg, to: s.to_deg, color: SECTOR_COLORS[type], label: s.name || t(`drawing.options.sector_type.${type}`), draft: false }]
    }),
  ], [sectors, hidden])

  useEffect(() => {
    if (!instance) return
    whenStyleReady(instance, () => showSectorOverlay(instance, arcs, center, arcRadius(bbox as [number, number, number, number] | null)))
  }, [instance, arcs, center, bbox])
  useEffect(() => () => {
    if (instance?.getStyle()) hideSectorOverlay(instance)
  }, [instance])
  // On arrival, step back until the outermost ring is in view.
  useEffect(() => {
    if (!instance) return
    const [w, s, e, n] = overlayBounds(arcs, center, arcRadius(bbox as [number, number, number, number] | null))
    const view = instance.getBounds()
    if (!view.contains([w, s]) || !view.contains([e, n])) instance.fitBounds([[w, s], [e, n]], { padding: 24, duration: 0 })
  }, [instance]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/**
 * Runs `fn` now, or once the style accepts sources. `isStyleLoaded()` is
 * also false while tiles or crowns load, and `load` fires only once: a
 * change made then would wait forever.
 */
function whenStyleReady(map: MapLibreMap, fn: () => void) {
  const run = () => {
    try {
      fn()
    } catch {
      map.once('idle', run)
    }
  }
  run()
}

function About({ text }: { text: string }) {
  const [open, setOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches)
  return (
    <section className="absolute left-2 top-2 z-10 max-w-[min(22rem,calc(100%-1rem))] rounded-xl bg-white p-3 shadow-lg ring-1 ring-loam-200">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-loam-500">
        {t('public_maps.about')}
        <ChevronDown className={'h-4 w-4 transition ' + (open ? 'rotate-180' : '')} aria-hidden="true" />
      </button>
      {open && <p className="mt-1 whitespace-pre-line text-sm text-loam-700">{text}</p>}
    </section>
  )
}

type DisplayProps = {
  sectorGroups: SectorGroup[]
  hiddenSectorGroups: SectorGroup[]
  onToggleSectorGroup: (group: SectorGroup) => void
  plantGroups: StrataGroup[]
  showNumbers: boolean
  onShowNumbers: (show: boolean) => void
  /** Null when the snapshot holds no project to switch to. */
  situation: Situation | null
  onSituation: (situation: Situation) => void
  /** The project's variants to switch between (empty with one or none). */
  variants: { id: number; name: string }[]
  variantId: number | null
  onVariant: (id: number) => void
}

function Legend({ features, layers, raised, plantGroups, clientView, showNumbers, onShowNumbers, situation, onSituation, variants, variantId, onVariant, sectorGroups, hiddenSectorGroups, onToggleSectorGroup }: Pick<PublicMapProps, 'features' | 'layers'> & { raised: boolean; clientView: boolean } & DisplayProps) {
  const [open, setOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches)
  const counts = useMemo(() => {
    const result = new Map<string, number>()
    features.features.forEach((f) => result.set(f.properties.layer, (result.get(f.properties.layer) ?? 0) + 1))
    return [...result.entries()]
  }, [features])
  const overlays = layers.filter((l) => l.category === 'overlay')
  if (counts.length === 0 && overlays.length === 0 && !situation && sectorGroups.length === 0) return null
  return (
    <section className={(raised ? 'bottom-52 md:bottom-14' : 'bottom-14') + ' absolute left-2 z-10 max-w-[min(18rem,calc(100%-1rem))] rounded-xl bg-white p-3 shadow-lg ring-1 ring-loam-200'} aria-label={t('public_maps.legend')}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-loam-500">
        {t('public_maps.legend')}
        <ChevronDown className={'h-4 w-4 transition ' + (open ? 'rotate-180' : '')} aria-hidden="true" />
      </button>
      {situation && (
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('public_maps.display.situation')}>
          <Toggle on={situation === 'today'} onChange={() => onSituation('today')} label={t('public_maps.display.today')} />
          <Toggle on={situation === 'project'} onChange={() => onSituation('project')} label={t('public_maps.display.project')} />
        </div>
      )}
      {variants.length > 1 && (
        <div className="mt-2" role="group" aria-label={t('public_maps.display.variants')}>
          <p className="mb-1 text-sm text-loam-600">{t('public_maps.display.variants')}</p>
          <div className="flex flex-wrap gap-1.5">
            {variants.map((v) => <Toggle key={v.id} on={variantId === v.id} onChange={() => onVariant(v.id)} label={v.name} />)}
          </div>
        </div>
      )}
      {open && (
        <div className="mt-2 max-h-[min(24rem,50dvh)] space-y-2 overflow-y-auto text-sm text-loam-700">
          {plantGroups.length > 0 && !clientView && (
            <div className="flex flex-wrap gap-1.5">
              <Toggle on={showNumbers} onChange={onShowNumbers} label={t('public_maps.display.numbers')} />
            </div>
          )}
          {plantGroups.length > 0 && <PlantLegend groups={plantGroups} strataOnly={clientView} />}
          {sectorGroups.length > 0 && (
            <div className="border-b border-loam-100 pb-2">
              <p className="mb-1 font-medium">{t('public_maps.display.sectors')}</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('public_maps.display.sectors')}>
                {sectorGroups.map((group) => (
                  <Toggle
                    key={group}
                    on={!hiddenSectorGroups.includes(group)}
                    onChange={() => onToggleSectorGroup(group)}
                    label={t(`sectors.groups.${group}`)}
                    color={GROUP_COLORS[group]}
                  />
                ))}
              </div>
            </div>
          )}
          <ul className="space-y-1">
            {counts.map(([layer, count]) => (
              <li key={layer} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: LAYER_COLORS[layer] ?? '#6e6355' }} />
                {t(`editor.layers.${layer}`)}
                {!clientView && <span className="text-xs text-loam-400">{count}</span>}
              </li>
            ))}
          </ul>
          {overlays.length > 0 && (
            <ul className="space-y-1.5 border-t border-loam-100 pt-2">
              {overlays.map((layer) => (
                <li key={layer.key}>
                  <span className="text-xs text-loam-600">{layer.name}</span>
                  <div className="mt-1">
                    <LayerLegend layer={layer} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

/** A switch written as a pill: on, it is filled. */
function Toggle({ on, onChange, label, color }: { on: boolean; onChange: (on: boolean) => void; label: string; color?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ring-1 transition ' + (on ? 'bg-prune-700 text-white ring-prune-700' : 'bg-white text-loam-600 ring-loam-200 hover:bg-loam-50')}
    >
      {color && <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white" style={{ background: color }} aria-hidden />}
      {label}
    </button>
  )
}

/** The plants by strata, each species with its numbers (« 3, 5–7 »), as a planting plan's key. */
function PlantLegend({ groups, strataOnly = false }: { groups: StrataGroup[]; strataOnly?: boolean }) {
  return (
    <ul className="space-y-1.5 border-b border-loam-100 pb-2" aria-label={t('public_maps.display.plants')}>
      {groups.map((group) => (
        <li key={group.strata}>
          <p className="flex items-center gap-2 font-medium">
            <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white" style={{ background: STRATA_COLORS[group.strata] }} />
            {strataLabel(group.strata)}
            <span className="text-sm font-normal text-loam-400">{group.count}</span>
          </p>
          {!strataOnly && <ul className="ml-5 mt-0.5 space-y-0.5">
            {group.species.map((species) => (
              <li key={species.name} className="text-sm text-loam-600">
                {species.numbers && <span className="mr-1.5 font-medium tabular-nums text-loam-800">{species.numbers}</span>}
                {species.name}
                {!species.numbers && species.count > 1 && <span className="ml-1 text-loam-400">× {species.count}</span>}
              </li>
            ))}
          </ul>}
        </li>
      ))}
    </ul>
  )
}

function FeatureCard({ feature, plant, onClose }: { feature: MapFeature; plant?: NonNullable<PublicMapProps['growth']>['plants'][number]; onClose: () => void }) {
  const p = feature.properties
  const m = measure(displayGeometry(feature))
  const number = plantNumber(plant?.number)
  return (
    <aside className="absolute inset-x-2 bottom-12 z-20 rounded-xl bg-white p-4 shadow-xl ring-1 ring-loam-200 md:inset-x-auto md:bottom-14 md:right-3 md:w-72" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-loam-400">
            <span className="h-2 w-2 rounded-full" style={{ background: LAYER_COLORS[p.layer] ?? '#6e6355' }} />
            {t(`editor.layers.${p.layer}`)} · {t(`editor.kinds.${p.kind}`)}
          </p>
          <h2 className="mt-1 flex items-center gap-2 text-base">
            {number && plant && (
              <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-sm" style={{ background: STRATA_COLORS[plant.strata], color: inkOn(STRATA_COLORS[plant.strata]) }}>{number}</span>
            )}
            {p.name || plant?.name || t(`editor.kinds.${p.kind}`)}
          </h2>
          {plant && (
            <p className="text-sm text-loam-500">{[p.name ? plant.name : null, strataLabel(plant.strata)].filter(Boolean).join(' · ')}</p>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-loam-400 hover:bg-loam-100" aria-label={t('common.close')}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {(m.area != null || m.length != null) && (
        <dl className="mt-2 flex gap-4 text-sm">
          {m.area != null && <div><dt className="text-xs text-loam-500">{t('editor.measure.area')}</dt><dd>{formatArea(m.area)}</dd></div>}
          {m.length != null && <div><dt className="text-xs text-loam-500">{t(m.area != null ? 'editor.measure.perimeter' : 'editor.measure.length')}</dt><dd>{formatLength(m.length)}</dd></div>}
        </dl>
      )}
      {p.notes && <p className="mt-2 whitespace-pre-line text-sm text-loam-700">{p.notes}</p>}
    </aside>
  )
}
