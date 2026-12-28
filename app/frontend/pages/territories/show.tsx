import { Head, Link, router } from '@inertiajs/react'
import clsx from 'clsx'
import { ArrowLeft, BookOpen, ChevronDown, Footprints, Globe, Layers, ListChecks, Lock, Map as MapIcon, Plus, Sparkles, Sprout, X } from 'lucide-react'
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import type { Geometry } from 'geojson'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { MenuItem } from '@/components/ui/MenuItem'
import { CompanionEmpty } from '@/components/ui/Companion'
import { CopyField } from '@/components/CopyField'
import { Flash } from '@/components/ui/Flash'
import { Select } from '@/components/ui/Field'
import { confirmAction } from '@/components/ui/confirm'
import { Pill } from '@/components/ui/Pill'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { useMapInstance } from '@/map/MapContext'
import { MapView } from '@/map/MapView'
import { installBoundary } from '@/map/layers/boundary'
import { regionSourceId, syncRegionLayers } from '@/map/layers/region'
import { deferred } from '@/map/panels/deferred'
import { DetailedModelCard } from '@/territories/DetailedModelCard'
import { StormCard } from '@/territories/storm/StormCard'
import { formatKm2 } from '@/territories/format'
import { ItemCard } from '@/territories/ItemCard'
import { ItemForm } from '@/territories/ItemForm'
import { TerritoryMapLegend } from '@/territories/MapLegend'
import { AiNote } from '@/territories/Summary'
import { ActPanel } from '@/territories/ActPanel'
import { basinRows, territoryHeadline } from '@/territories/act'
import { tabsOnLine } from '@/lib/tabOverflow'
import { ITEM_LAYER_IDS, installTeamMaps, installTerritoryItems, itemBounds, type MapItem } from '@/territories/layers'
import { MODEL_EXAGGERATION, NEAR_EXAGGERATION, summerPhoto } from '@/territories/modelView'
import type { RegionLayerData } from '@/types'
import type { Planting, Storm, StormWorks, TerritoryItemKind, TerritoryShowProps } from '@/types/territories'
import { localeTag } from '@/lib/locale'

const TABS: TerritoryItemKind[] = ['actor', 'source', 'expectation', 'basin', 'marker', 'lead', 'request']
const TAB_KEYS: Record<TerritoryItemKind, string> = { actor: 'actors', source: 'sources', expectation: 'expectations', basin: 'basins', marker: 'markers', lead: 'leads', request: 'requests' }
// The water and its shaders come when a storm is played.
const StormPlayer = deferred(() => import('@/territories/storm/StormPlayer').then((module) => ({ default: module.StormPlayer })), 'none')
const PlanView = deferred(() => import('@/territories/plan/PlanView').then((module) => ({ default: module.PlanView })), 'none')
/** The landscapes of a storm that come with a plan, each with its address (?plan=). */
const PLANS: Planting[] = ['regenerated', 'neighbours']
/** The dossier's own numbers and outlines step aside for those of a plan. */
const NOTHING: MapItem[] = []
const RANK_ORDER = ['soil', 'slow', 'structure']

type Mode = 'act' | 'dossier' | 'present'
const MODES: Mode[] = ['act', 'dossier', 'present']

/**
 * A territory: the commune read on the map, and beside it three ways in.
 * « Agir » (the default) answers a collège in ten seconds: one sentence,
 * the sub-basins where to act first, the works under each with their
 * quantities, and the way outdoors (the tour of what is left to check).
 * « Le dossier » is the team's background work, kind by kind. « Présenter »
 * gathers what is printed or handed over.
 */
/** Beyond this zoom, the maquette is seen from among its villages. */
const LOW_ZOOM = 14.5

/** On a phone the map's sources cover its legend: shown first, then folded under their « i », as dragging the map does. */
function foldSources(map: MapLibreMap) {
  if (map.getContainer().clientWidth >= 640) return
  setTimeout(() => map.getContainer().querySelector<HTMLElement>('.maplibregl-compact-show .maplibregl-ctrl-attrib-button')?.click(), 5000)
}

export default function TerritoryShow(props: TerritoryShowProps) {
  const { territory, items, canEdit } = props
  const search = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const initialTab = (search.get('tab') ?? 'actor') as TerritoryItemKind
  const initialMode = (search.get('mode') ?? (search.get('tab') ? 'dossier' : 'act')) as Mode
  const [mode, setModeState] = useState<Mode>(MODES.includes(initialMode) ? initialMode : 'act')
  const [tab, setTab] = useState<TerritoryItemKind>(TABS.includes(initialTab) ? initialTab : 'actor')
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [openBasin, setOpenBasin] = useState<number | null>(null)
  const [placing, setPlacing] = useState<((g: Geometry | null) => void) | null>(null)
  const [layersOpen, setLayersOpen] = useState(false)
  // « La maquette »: the commune in relief among its neighbours (?view=model).
  const [model, setModelState] = useState(search.get('view') === 'model' && props.modelTerrain != null)
  // A past storm over it (?storm=2021-07, and &hour=20 to open on that hour, &landscape=planted, regenerated or neighbours, &water=highest or change).
  const [playing, setPlaying] = useState(search.get('storm'))
  const played = props.storms.find((storm) => storm.storm === playing && storm.sheets) ?? null
  const [hour, setHour] = useState(search.get('hour') == null ? null : Math.max(0, Number(search.get('hour')) || 0))
  // What a team that brings landscapes back to life would do here (?plan=regenerated, and &place=3 to open on a stop of its visit).
  const [plan, setPlan] = useState(PLANS.find((name) => name === search.get('plan')) ?? null)
  const planned = plan && !played ? (props.storms.find((storm) => storm[plan]?.drawing) ?? null) : null
  const address = (change: Record<string, string | null>) => {
    const url = new URL(window.location.href)
    for (const [key, value] of Object.entries(change)) value == null ? url.searchParams.delete(key) : url.searchParams.set(key, value)
    window.history.replaceState(window.history.state, '', url)
  }
  const setModel = (next: boolean) => {
    setModelState(next)
    if (!next) { setPlaying(null); setPlan(null) }
    address({ view: next ? 'model' : null, ...(next ? {} : { storm: null, hour: null, landscape: null, water: null, plan: null, place: null, page: null, valley: null }) })
  }
  const mapBox = useRef<HTMLDivElement>(null)
  // From the plan to the rain on it, and back.
  const [landscape, setLandscape] = useState(search.get('landscape'))
  const [water, setWater] = useState((['highest', 'change'] as const).find((shown) => shown === search.get('water')) ?? null)
  const play = (storm: string | null, on: Planting | null = null) => {
    setPlaying(storm)
    setPlan(null)
    setHour(null)
    setLandscape(on)
    setWater(null)
    address({ storm, hour: null, landscape: on, water: null, plan: null, place: null, page: null, valley: null })
    // Asked from the side column, which lies under the map on a phone.
    if (storm) mapBox.current?.scrollIntoView({ block: 'start' })
  }
  const [place, setPlace] = useState(Number(search.get('place')) || null)
  // Or on a page of its story (&page=2).
  const [page, setPage] = useState(Number(search.get('page')) || null)
  // And there, on one of the small valleys where to start (&valley=7).
  const [valley, setValley] = useState(Number(search.get('valley')) || null)
  const showPlan = (name: Planting | null) => {
    panel.current?.scrollTo({ top: 0 })
    setPlaying(null)
    setPlan(name)
    setPlace(null)
    setPage(null)
    setValley(null)
    if (name) setModelState(true)
    address({ ...(name ? { view: 'model' } : {}), plan: name, place: null, page: null, valley: null, storm: null, hour: null, landscape: null, water: null })
    if (name) mapBox.current?.scrollIntoView({ block: 'start' })
  }
  const hasPlan = props.storms.some((storm) => storm.regenerated?.drawing)
  // Down among the houses, the paper's haze lets the distance show.
  const [low, setLow] = useState(false)
  const ready = useCallback((map: MapLibreMap) => {
    foldSources(map)
    map.on('zoom', () => setLow(map.getZoom() > LOW_ZOOM))
  }, [])
  const panel = useRef<HTMLElement>(null)
  // While a plan is shown, the column beside the map is its own.
  const [planPanel, setPlanPanel] = useState<HTMLElement | null>(null)

  const setMode = (next: Mode) => {
    setModeState(next)
    setEditing(null)
    const url = new URL(window.location.href)
    url.searchParams.set('mode', next)
    if (next !== 'dossier') url.searchParams.delete('tab')
    window.history.replaceState(window.history.state, '', url)
    panel.current?.scrollTo({ top: 0 })
  }

  const drafts = items.filter((item) => item.status === 'draft')
  const proposals = items.filter((item) => item.status === 'active' && item.pendingUpdate)
  const byKind = (kind: TerritoryItemKind) => {
    const list = items.filter((item) => item.kind === kind && item.status === 'active')
    if (kind === 'lead') return [...list].sort((a, b) => RANK_ORDER.indexOf(a.properties.rank ?? '') - RANK_ORDER.indexOf(b.properties.rank ?? ''))
    if (kind === 'basin') return [...list].sort((a, b) => (a.properties.order ?? Infinity) - (b.properties.order ?? Infinity))
    return list
  }
  const sources = items.filter((item) => item.kind === 'source' && item.status !== 'rejected')
  const expectations = items.filter((item) => item.kind === 'expectation' && item.status !== 'rejected')
  const basins = items.filter((item) => item.kind === 'basin' && item.status !== 'rejected')
    .sort((a, b) => (a.properties.order ?? Infinity) - (b.properties.order ?? Infinity))
  const actors = items.filter((item) => item.kind === 'actor' && item.status !== 'rejected')
  const titles = useMemo(() => new Map(items.map((item) => [item.id, item.title])), [items])
  const rows = useMemo(() => basinRows(items, props.summary), [items, props.summary])
  const headline = territoryHeadline(props.summary, rows, t)

  const pickPlace = useCallback((done: (g: Geometry | null) => void) => setPlacing(() => done), [])
  const select = (id: number) => {
    const item = items.find((i) => i.id === id)
    if (!item) return
    setSelected(id)
    if (mode === 'act' && item.status === 'active') {
      // On the map, a sub-basin or one of its works opens it in « Agir ».
      const basinId = item.kind === 'basin' ? item.id : item.properties.basin_id
      if (basinId && rows.some((row) => row.item.id === basinId)) {
        setOpenBasin(basinId)
        requestAnimationFrame(() => document.getElementById(`basin-${basinId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
        return
      }
      setModeState('dossier')
    }
    if (item.status === 'active' && item.kind !== tab) setTab(item.kind)
    requestAnimationFrame(() => document.getElementById(`item-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
  }
  const addLead = () => { setMode('dossier'); setTab('lead'); setEditing('new') }

  const archive = async () => {
    if (await confirmAction({ title: t('territories.show.archive_confirm.title', { name: territory.name }), body: t('territories.show.archive_confirm.body'), confirmLabel: t('territories.show.archive') })) {
      router.post(`/territories/${territory.id}/archive`)
    }
  }

  const ranks = useMemo(() => new Map(rows.filter((row) => row.rank != null).map((row) => [row.item.id, row.rank as number])), [rows])
  const list = byKind(tab)
  return (
    <div className="fixed inset-0 flex flex-col overflow-clip overscroll-none bg-loam-100 md:flex-row">
      <Head title={territory.name} />
      <Flash />
      {/* On a phone, the storm's player needs room under the water it shows. */}
      <div ref={mapBox} className={`relative ${!model ? 'h-[45dvh]' : played ? 'h-[82dvh]' : planned ? 'h-[60dvh]' : 'h-[45dvh]'} shrink-0 md:h-auto md:min-w-0 md:flex-1`}>
        <MapView className="absolute inset-0" center={territory.center} bbox={territory.bbox} smooth={props.detailedModel?.tiles != null} onReady={ready}>
          <TerritoryLayers {...props} ranks={ranks} openBasin={mode === 'act' ? openBasin : null} selected={selected} onSelect={select} placing={placing} onPlaced={(g) => { placing?.(g); setPlacing(null) }} layersOpen={layersOpen} model={model} storm={played} hour={hour} landscape={landscape} onStormClose={() => play(null)}
            planned={planned} plan={plan} planPanel={planPanel} place={place} onPlace={(stop) => address({ place: stop == null ? null : String(stop) })} page={page} onPage={(at) => address({ page: at == null ? null : String(at) })} valley={valley} onValley={(at) => address({ valley: at == null ? null : String(at) })} water={water} onShow={(on, shown) => address({ landscape: on, water: shown === 'hour' ? null : shown })} onPlan={showPlan} onRain={play} />
        </MapView>
        <div className="absolute left-2 top-2 z-10 flex gap-2">
          <Link href="/territories" className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 text-base font-medium text-loam-800 shadow ring-1 ring-loam-200">
            <ArrowLeft className="h-4 w-4" aria-hidden /><span className="max-md:sr-only">{t('territories.show.back')}</span>
          </Link>
          <Button size="sm" variant="secondary" className="shadow" onClick={() => setLayersOpen((o) => !o)} aria-expanded={layersOpen}>
            <Layers className="h-4 w-4" aria-hidden />{t('territories.show.map.layers_title')}
          </Button>
          {props.modelTerrain && (
            <Segmented value={model ? 'model' : 'plan'} onChange={(value) => setModel(value === 'model')} label={t('territories.show.model.label')} className="bg-white/95 shadow ring-1 ring-loam-200"
              options={[{ value: 'plan', label: t('territories.show.model.plan') }, { value: 'model', label: t('territories.show.model.model') }]} />
          )}
        </div>
        {/* The far side of the tilted land fades into the paper's haze. */}
        <div aria-hidden className={clsx('pointer-events-none absolute inset-x-0 top-0 z-[1] h-1/4 bg-gradient-to-b from-loam-100 to-transparent transition-opacity duration-700', !model ? 'opacity-0' : low ? 'opacity-25' : 'opacity-80')} />
        {model && !placing && !played && !planned && (
          <div className="absolute bottom-16 right-2 z-10 hidden max-w-sm gap-3 rounded-2xl bg-white/90 px-4 py-3 text-base text-loam-700 shadow ring-1 ring-loam-200 md:grid">
            <p>
              {props.detailedModel?.tiles
                ? t('territories.show.model.note_detailed', { far: MODEL_EXAGGERATION.toLocaleString(localeTag()), near: NEAR_EXAGGERATION.toLocaleString(localeTag()) })
                : t('territories.show.model.note', { factor: MODEL_EXAGGERATION.toLocaleString(localeTag()) })}
            </p>
            {props.detailedModel && <DetailedModelCard territoryId={territory.id} model={props.detailedModel} canEdit={canEdit && !territory.archived} />}
            {props.storms.map((storm) => <StormCard key={storm.storm} territoryId={territory.id} storm={storm} canEdit={canEdit && !territory.archived} onPlay={() => play(storm.storm)} />)}
            {hasPlan && (
              <div className="grid gap-2 border-t border-loam-200 pt-3">
                <p>{t('territories.plan.card')}</p>
                <Button size="sm" variant="leaf" className="justify-self-start" onClick={() => showPlan('regenerated')}><Sprout className="h-4 w-4" aria-hidden />{t('territories.plan.see')}</Button>
              </div>
            )}
          </div>
        )}
        {!placing && !(model && (played || planned)) && (
          <TerritoryMapLegend key={model ? 'model' : 'plan'} model={model} detailed={props.detailedModel?.tiles != null}
            leads={items.some((item) => item.kind === 'lead' && item.geometry)}
            priorities={items.filter((item) => item.kind === 'basin' && item.geometry).map((item) => props.summary.basinPriorities[String(item.id)] ?? 'none')}
          />
        )}
        {placing && (
          <div className="absolute inset-x-2 bottom-8 z-10 mx-auto flex w-fit max-w-full items-center gap-3 rounded-full bg-loam-900/90 px-4 py-1.5 text-base text-white shadow" role="status">
            {t('territories.show.map.place')}
            <Button size="sm" variant="secondary" onClick={() => { placing(null); setPlacing(null) }}>{t('territories.show.map.place_cancel')}</Button>
          </div>
        )}
      </div>

      <aside ref={panel} className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-white md:w-[32rem] md:flex-none md:border-l md:border-loam-200">
        {(planned || played) && model && <div ref={setPlanPanel} className="peer" />}
        {/* Away only once the plan or the storm speaks: where the maquette cannot be drawn, the dossier stays. */}
        <div className="peer-not-empty:hidden">
          <header className="px-5 pb-4 pt-5">
            <p className="text-base text-loam-500">{t('territories.show.area', { area: formatKm2(territory.areaM2), team: territory.teamName })}</p>
            <h1 className="text-4xl">{territory.name}</h1>
            <p className="mt-3 font-serif text-xl leading-snug text-loam-900">{headline}</p>
            <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
              {mode === 'act' && (props.verification.toVisit > 0 || props.verification.waiting > 0) && (
                <ButtonLink href={`/territories/${territory.id}/confirmations?view=tour`} variant="leaf" size="sm">
                  <Footprints className="h-4 w-4" aria-hidden />{t('territories.act.tour', { count: props.verification.toVisit + props.verification.waiting })}
                </ButtonLink>
              )}
              {hasPlan && mode !== 'dossier' && <Button size="sm" variant="secondary" onClick={() => showPlan('regenerated')}><Sprout className="h-4 w-4" aria-hidden />{t('territories.plan.title')}</Button>}
            </div>
            {!canEdit && <Pill className="mt-3" icon={<Lock aria-hidden />}>{t('territories.show.read_only')}</Pill>}
            {territory.archived && (
              <div className="mt-3 rounded-lg bg-loam-50 p-3 text-base text-loam-700">
                <p>{t('territories.show.archived_note')}</p>
                {props.moduleGranted && <Button size="sm" variant="secondary" className="mt-2" onClick={() => router.post(`/territories/${territory.id}/unarchive`)}>{t('territories.show.unarchive')}</Button>}
              </div>
            )}
            {!territory.archived && !props.moduleGranted && <p className="mt-3 rounded-lg bg-humus-50 p-3 text-base text-humus-800">{t('territories.show.module_off_note')}</p>}
          </header>

          <div className="sticky top-0 z-20 border-b border-loam-100 bg-white/95 px-5 py-2 backdrop-blur">
            <Segmented value={mode} onChange={setMode} label={t('territories.show.modes.label')} className="w-full"
              options={MODES.map((value) => ({ value, label: t(`territories.show.modes.${value}`) }))} />
          </div>

          {mode !== 'present' && drafts.length > 0 && (
            <section className="border-b border-loam-100 bg-humus-50/40 px-5 py-4">
              <h2 className="flex items-center gap-2 text-xl"><Sparkles className="h-4 w-4 text-humus-600" aria-hidden />{t('territories.show.drafts.title', { count: drafts.length })}</h2>
              <p className="mt-1 text-base text-loam-600">{t('territories.show.drafts.why')}</p>
              <ul className="mt-3 grid grid-cols-1 gap-3">
                {drafts.map((item) => editing === item.id
                  ? <li key={item.id}><ItemForm territoryId={territory.id} kind={item.kind} item={item} sources={sources} expectations={expectations} basins={basins} actors={actors} place={pickPlace} onDone={() => setEditing(null)} /></li>
                  : <ItemCard key={item.id} item={item} territoryId={territory.id} canEdit={canEdit} selected={selected === item.id} onEdit={() => setEditing(item.id)} onSelect={() => select(item.id)} titles={titles} />)}
              </ul>
            </section>
          )}

          {mode !== 'present' && proposals.length > 0 && (
            <section className="border-b border-loam-100 px-5 py-4">
              <h2 className="flex items-center gap-2 text-xl"><Sparkles className="h-4 w-4 text-humus-600" aria-hidden />{t('territories.show.updates.title', { count: proposals.length })}</h2>
              <p className="mt-1 text-base text-loam-600">{t('territories.show.updates.why')}</p>
              <ul className="mt-3 grid gap-3">
                {proposals.map((item) => (
                  <ItemCard key={item.id} item={item} territoryId={territory.id} canEdit={canEdit} selected={selected === item.id} onEdit={() => setEditing(item.id)} onSelect={() => select(item.id)} titles={titles} review />
                ))}
              </ul>
            </section>
          )}

          {mode === 'act' && (
            <ActPanel territoryId={territory.id} territoryName={territory.name} rows={rows} verification={props.verification} canEdit={canEdit && !territory.archived}
              openBasin={openBasin} onOpenBasin={setOpenBasin} selected={selected} onSelect={select} onAddLead={addLead} />
          )}

          {mode === 'present' && <PresentPanel territoryId={territory.id} verification={props.verification} />}

          {mode === 'dossier' && (
            <>
              <DossierTabs tab={tab} counts={Object.fromEntries(TABS.map((kind) => [kind, byKind(kind).length])) as Record<TerritoryItemKind, number>} onPick={(kind) => { setTab(kind); setEditing(null) }} />
              <section className="px-5 py-4">
                {tab === 'source' && <ResearchGrid {...props} />}
                {canEdit && editing !== 'new' && (
                  <Button size="sm" variant="secondary" className="mb-3" onClick={() => setEditing('new')}><Plus className="h-4 w-4" aria-hidden />{t('territories.show.add')}</Button>
                )}
                {editing === 'new' && (
                  <div className="mb-3"><ItemForm territoryId={territory.id} kind={tab} sources={sources} expectations={expectations} basins={basins} actors={actors} place={pickPlace} onDone={() => setEditing(null)} /></div>
                )}
                {list.length === 0 && editing !== 'new' ? (
                  <CompanionEmpty title={t(`territories.show.empty.${TAB_KEYS[tab]}.title`)} why={t(`territories.show.empty.${TAB_KEYS[tab]}.why`)} />
                ) : (
                  <ul className="grid grid-cols-1 gap-3">
                    {list.map((item) => editing === item.id
                      ? <li key={item.id}><ItemForm territoryId={territory.id} kind={item.kind} item={item} sources={sources} expectations={expectations} basins={basins} actors={actors} place={pickPlace} onDone={() => setEditing(null)} /></li>
                      : <ItemCard key={item.id} item={item} territoryId={territory.id} canEdit={canEdit} selected={selected === item.id} onEdit={() => setEditing(item.id)} onSelect={() => select(item.id)} titles={titles} />)}
                  </ul>
                )}
              </section>
              <footer className="grid gap-2 border-t border-loam-100 px-5 py-4">
                {props.summary.fromAi != null && props.summary.kept != null && props.summary.fromAi > 0 && (
                  <AiNote fromAi={props.summary.fromAi} kept={props.summary.kept} />
                )}
                <ReliefLine relief={props.relief} />
                {canEdit && !territory.archived && <Button size="sm" variant="ghost" className="-mx-3 justify-self-start" onClick={archive}>{t('territories.show.archive')}</Button>}
              </footer>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}

/**
 * « Présenter »: what leaves the screen, for the collège, the farmers met
 * and the public, each with who it is for.
 */
function PresentPanel({ territoryId, verification }: { territoryId: number; verification: TerritoryShowProps['verification'] }) {
  const p = (key: string, options?: Record<string, string | number>) => t(`territories.show.present.${key}`, options)
  const outputs: { key: string; href: string; icon: ReactNode; count?: number }[] = [
    { key: 'works', href: `/territories/${territoryId}/works`, icon: <MapIcon className="h-5 w-5" aria-hidden /> },
    { key: 'notebook', href: `/territories/${territoryId}/notebook`, icon: <BookOpen className="h-5 w-5" aria-hidden /> },
    { key: 'public', href: `/territories/${territoryId}/notebook?version=public`, icon: <Globe className="h-5 w-5" aria-hidden /> },
    { key: 'sheets', href: `/territories/${territoryId}/confirmations`, icon: <ListChecks className="h-5 w-5" aria-hidden />, count: verification.waiting + verification.toVisit },
  ]
  return (
    <ul className="grid gap-3 px-5 py-5">
      {outputs.map((output) => (
        <li key={output.key}>
          <Link href={output.href} className="flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-loam-200 transition hover:bg-loam-50 hover:ring-prune-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600">
            <span className="mt-0.5 text-prune-700">{output.icon}</span>
            <span className="min-w-0">
              <span className="block text-lg font-medium text-loam-900">{p(`${output.key}.title`)}{output.count ? ` · ${output.count}` : ''}</span>
              <span className="block text-base text-loam-600">{p(`${output.key}.why`)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/**
 * The dossier's seven kinds as a row of chips. They never scroll sideways
 * (people do not find what is cut off): those that do not fit go under
 * « Plus ▾ », the current one always staying on the line (lib/tabOverflow).
 */
function DossierTabs({ tab, counts, onPick }: { tab: TerritoryItemKind; counts: Record<TerritoryItemKind, number>; onPick: (kind: TerritoryItemKind) => void }) {
  const nav = useRef<HTMLElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<number[] | null>(null)
  const [open, setOpen] = useState(false)
  const label = (kind: TerritoryItemKind) => `${t(`territories.show.tabs.${TAB_KEYS[kind]}`)}${counts[kind] > 0 ? ` · ${counts[kind]}` : ''}`
  const current = TABS.indexOf(tab)
  const signature = TABS.map(label).join('|')

  useLayoutEffect(() => {
    const box = nav.current
    const measures = ruler.current
    if (!box || !measures) return
    const fit = () => {
      const chips = Array.from(measures.children) as HTMLElement[]
      const gap = 4
      const widths = chips.slice(0, -1).map((el) => el.getBoundingClientRect().width + gap)
      const more = (chips[chips.length - 1]?.getBoundingClientRect().width ?? 0) + gap
      const style = getComputedStyle(box)
      const available = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const next = tabsOnLine(widths, available, more, current)
      setShown((prev) => (prev && prev.join() === next.join() ? prev : next))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    document.fonts?.ready.then(fit).catch(() => {})
    return () => observer.disconnect()
  }, [current, signature])

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !nav.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open])

  const onLine = shown ?? TABS.map((_, i) => i)
  const under = TABS.filter((_, i) => !onLine.includes(i))
  return (
    <nav ref={nav} className="sticky top-0 z-10 border-b border-loam-100 bg-white px-4 py-2" aria-label={t('territories.show.tabs_label')}>
      <div aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden">
        <div ref={ruler} className="flex w-max gap-1">
          {TABS.map((kind) => <ChipButton key={kind} tabIndex={-1} className="shrink-0 whitespace-nowrap">{label(kind)}</ChipButton>)}
          <ChipButton tabIndex={-1} className="shrink-0 whitespace-nowrap">{t('territories.show.tabs_more')}<ChevronDown className="h-4 w-4" aria-hidden /></ChipButton>
        </div>
      </div>
      <div className="flex gap-1">
        {TABS.map((kind, i) => onLine.includes(i) && (
          <ChipButton key={kind} pressed={tab === kind} className="shrink-0 whitespace-nowrap" onClick={() => onPick(kind)}>{label(kind)}</ChipButton>
        ))}
        {under.length > 0 && (
          <div className="relative shrink-0">
            <ChipButton onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="whitespace-nowrap">
              {t('territories.show.tabs_more')}<ChevronDown className={clsx('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden />
            </ChipButton>
            {open && (
              <ul role="menu" className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-xl bg-white p-1 shadow-lg ring-1 ring-loam-900/10">
                {under.map((kind) => (
                  <li key={kind} role="none">
                    <MenuItem role="menuitem" onClick={() => { onPick(kind); setOpen(false) }}>{label(kind)}</MenuItem>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </nav>
  )
}

/** Where the commune's relief stands: the AI's catchments wait for it. */
function ReliefLine({ relief }: { relief: TerritoryShowProps['relief'] }) {
  if (relief.status === 'none') return null
  const retryAt = relief.retry_at ? new Date(relief.retry_at).toLocaleString(localeTag(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''
  const tone = relief.status === 'failed' || relief.status === 'retrying' ? 'text-clay-700' : 'text-loam-500'
  return (
    <p className={`mt-2 text-base ${tone}`}>
      {t(`territories.show.relief.${relief.status}`, { progress: relief.progress ?? 0, error: relief.error ?? '', retry_at: retryAt, attempts: relief.attempts ?? 0, max: relief.max_attempts ?? 0, cell: relief.cell_size_m ?? '' })}
    </p>
  )
}

function ResearchGrid({ territory, researchGrid }: TerritoryShowProps) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-4 rounded-2xl bg-prune-50 p-4 ring-1 ring-prune-100">
      <h3 className="flex items-center gap-2 font-medium text-prune-900"><Sparkles className="h-4 w-4" aria-hidden />{t('territories.show.research.title')}</h3>
      <p className="mt-1 text-base text-loam-700">{t('territories.show.research.why')}</p>
      <p className="mt-3 text-base font-medium text-loam-700">{t('territories.show.research.prompt')}</p>
      <CopyField className="mt-1" value={t('territories.show.research.prompt_text', { name: territory.name })} />
      {researchGrid.length > 0 && (
        <>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}{t('territories.show.research.title')}
          </Button>
          {open && (
            <ul className="mt-2 grid gap-2 text-base">
              {researchGrid.map((topic) => (
                <li key={topic.topic} className="rounded-xl bg-white p-3 ring-1 ring-prune-100">
                  <p className="font-medium text-loam-900">{topic.topic}</p>
                  {topic.why && <p className="mt-0.5 text-loam-600">{topic.why}</p>}
                  {topic.where && topic.where.length > 0 && <p className="mt-1 text-loam-500">{topic.where.join(' · ')}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

/** The commune on the map: the region's layers, its boundary, the team's maps and the dossier. */
function TerritoryLayers({ territory, items, layers, teamMaps, summary, ranks, openBasin, selected, onSelect, placing, onPlaced, layersOpen, model, modelTerrain, detailedModel, storm, hour, landscape, onStormClose, planned, plan, planPanel, place, onPlace, page, onPage, valley, onValley, water, onShow, onPlan, onRain, canEdit }: TerritoryShowProps & {
  ranks: Map<number, number>
  openBasin: number | null
  selected: number | null
  onSelect: (id: number) => void
  placing: ((g: Geometry | null) => void) | null
  onPlaced: (g: Geometry) => void
  layersOpen: boolean
  model: boolean
  storm: Storm | null
  hour: number | null
  landscape: string | null
  onStormClose: () => void
  /** The storm whose landscape `plan` is shown, and the stop of its visit it opens on. */
  planned: Storm | null
  plan: Planting | null
  planPanel: HTMLElement | null
  place: number | null
  onPlace: (place: number | null) => void
  page: number | null
  onPage: (page: number | null) => void
  valley: number | null
  onValley: (valley: number | null) => void
  water: 'highest' | 'change' | null
  onShow: (landscape: Planting | null, shown: 'hour' | 'highest' | 'change') => void
  onPlan: (plan: Planting | null) => void
  onRain: (storm: string, on: Planting) => void
}) {
  const instance = useMapInstance()
  const bases = layers.filter((layer) => layer.category === 'base')
  const overlays = layers.filter((layer) => layer.category === 'overlay')
  const photos = bases.filter((layer) => layer.kind !== 'style')
  const [chosen, setBase] = useState<string | null>(null)
  const usual = useMemo(() => (photos.find((l) => l.options.default === true) ?? photos[photos.length - 1] ?? bases[0])?.key ?? null, [layers]) // eslint-disable-line react-hooks/exhaustive-deps
  // The maquette opens on the woods in leaf, unless someone picked a photo.
  const base = chosen ?? ((model && summerPhoto(photos)) || usual)
  // Under a storm or a plan, the map starts bare: that is what one looks at.
  const [read, setRead] = useState({ usually: overlays.filter((l) => l.options.territory_default === true).map((l) => l.key), storm: [] as string[] })
  const showing = storm || planned ? 'storm' : 'usually'
  const shown = read[showing]
  const setShown = (change: (keys: string[]) => string[]) => setRead((r) => ({ ...r, [showing]: change(r[showing]) }))
  const [showTeamMaps, setShowTeamMaps] = useState(true)

  useEffect(() => {
    if (!instance) return
    syncRegionLayers(instance, layers, { base, overlays: shown, opacity: {}, bounds: territory.region?.bounds ?? null }, () => undefined)
  }, [instance, layers, base, shown, territory.region])

  const framed = useRef(false)
  useEffect(() => {
    if (!instance || framed.current) return
    framed.current = true
    instance.resize()
    instance.fitBounds(territory.bbox, { padding: 40, duration: 0 })
  }, [instance, territory.bbox])

  const mapItems: MapItem[] = useMemo(() => items
    .filter((item) => item.geometry && (item.kind === 'marker' || item.kind === 'lead' || item.kind === 'basin'))
    .map((item) => ({
      id: item.id, kind: item.kind as MapItem['kind'], status: item.status, geometry: item.geometry as Geometry, proof: item.properties.proof, sharp: item.sharp, title: item.title,
      priority: item.kind === 'basin' ? (summary.basinPriorities[String(item.id)] ?? item.properties.priority ?? null) : null,
      rank: item.kind === 'basin' && item.status === 'active' ? (ranks.get(item.id) ?? null) : null,
      year: item.kind === 'marker' ? (item.properties.occurred_on?.slice(0, 4) ?? null) : null,
    })), [items, summary.basinPriorities, ranks])

  useEffect(() => {
    if (!instance) return
    const apply = () => {
      installBoundary(instance, territory.boundary)
      installTeamMaps(instance, teamMaps, showTeamMaps)
      installTerritoryItems(instance, showing === 'storm' ? NOTHING : mapItems, selected, territory.boundary, showing === 'storm' ? null : openBasin)
    }
    // The children mount once the style is loaded; tiles still loading
    // (isStyleLoaded() is then false) do not stop sources from being added.
    apply()
  }, [instance, territory.boundary, teamMaps, showTeamMaps, mapItems, showing, selected, openBasin])

  // The maquette restyles the layers above, so it comes after them; the
  // first time (opened by its address) without a camera flight.
  const photo = base ? regionSourceId(base) : null
  // Opened by its address, the maquette is there at once, without a flight.
  const firstModel = useRef(model)
  // The version it opened with stays: a newer one shows on the next visit.
  const detail = useRef(detailedModel)
  // Its code (contour lines, fonts) is fetched when it is first asked for.
  const [modelUp, setModelUp] = useState(false)
  // The photo under it, once laid: a storm and a plan pale it and draw over it.
  const [laid, setLaid] = useState<string | null>(null)
  useEffect(() => {
    if (!instance || modelUp === model) return
    let cancelled = false
    const animate = !firstModel.current
    firstModel.current = false
    void import('@/territories/model').then(({ setCommuneModel }) => {
      if (cancelled) return
      setCommuneModel(instance, model, modelTerrain, detail.current, territory.boundary, territory.bbox, animate)
      setModelUp(model)
    })
    return () => { cancelled = true }
  }, [instance, model, modelUp, modelTerrain, territory.boundary, territory.bbox])
  // The commune's fine photo, over the paper; again when another one is
  // chosen in « Couches » while the maquette is up.
  useEffect(() => {
    if (!instance || !photo || !modelUp) return
    let lift = () => {}
    let cancelled = false
    void import('@/territories/modelPhoto').then(({ layModelPhoto, liftModelPhoto }) => {
      if (cancelled || !territory.boundary) return
      layModelPhoto(instance, photo, territory.boundary, territory.bbox)
      lift = () => liftModelPhoto(instance)
      setLaid(photo)
    })
    return () => { cancelled = true; lift() }
  }, [instance, photo, modelUp, territory.boundary, territory.bbox])

  // Opening a sub-basin in « Agir » frames it; closing it frames the commune again.
  useEffect(() => {
    if (!instance || !framed.current) return
    const basin = openBasin != null ? items.find((item) => item.id === openBasin && item.geometry) : null
    instance.fitBounds(basin?.geometry ? itemBounds(basin.geometry) : territory.bbox, { padding: 48, duration: 700, maxZoom: 15 })
  }, [instance, openBasin, items, territory.bbox])

  // A click picks an entry, or places the one being edited.
  const placingRef = useRef(placing)
  placingRef.current = placing
  const handlers = useRef({ onSelect, onPlaced })
  handlers.current = { onSelect, onPlaced }
  useEffect(() => {
    if (!instance) return
    const click = (event: MapMouseEvent) => {
      if (placingRef.current) {
        handlers.current.onPlaced({ type: 'Point', coordinates: [event.lngLat.lng, event.lngLat.lat] })
        return
      }
      const ids = ITEM_LAYER_IDS.filter((id) => instance.getLayer(id))
      const hit = instance.queryRenderedFeatures(event.point, { layers: ids })[0]
      const id = hit?.properties?.id
      if (typeof id === 'number') handlers.current.onSelect(id)
    }
    instance.on('click', click)
    return () => { instance.off('click', click) }
  }, [instance])

  useEffect(() => {
    if (!instance) return
    instance.getCanvas().style.cursor = placing ? 'crosshair' : ''
  }, [instance, placing])

  // The storm that is played, or the plan, stays the one the page came with, as the maquette does.
  const up = model && modelUp && !placing && (laid != null || !photo)
  const player = storm && up && detail.current?.tiles
    ? <StormPlayer key={storm.storm} territoryId={territory.id} storm={storm} canEdit={canEdit && !territory.archived} landscape={landscape} detail={detail.current} bbox={territory.bbox} boundary={territory.boundary} panel={planPanel} start={hour} open={water} onShow={onShow} onPlan={onPlan} onClose={onStormClose} />
    : planned && plan && up && detail.current?.tiles
      ? <PlanView key={`${plan}-${laid}`} plan={planned[plan] as StormWorks} storm={planned} detail={detail.current} bbox={territory.bbox} panel={planPanel} start={place} page={page} open={valley} onPlace={onPlace} onPage={onPage} onValley={onValley} onRain={() => onRain(planned.storm, plan)} onClose={() => onPlan(null)} />
      : null
  if (!layersOpen) return player
  const groups = overlays.reduce<Record<string, RegionLayerData[]>>((acc, layer) => {
    const key = layer.group ?? 'other'
    ;(acc[key] ??= []).push(layer)
    return acc
  }, {})
  const groupLabel = (key: string) => {
    const label = t(`territories.show.map.groups.${key}`)
    return label.startsWith('territories.') ? t('territories.show.map.groups.other') : label
  }
  return (
    <>
      {player}
      <div className="absolute left-2 top-14 z-10 max-h-[calc(100%-5rem)] w-72 overflow-y-auto rounded-2xl bg-white/95 p-3 text-base shadow-lg ring-1 ring-loam-200">
        <p className="font-medium text-loam-900">{t('territories.show.map.base')}</p>
        <Select className="mt-1" value={base ?? ''} onChange={(e) => setBase(e.target.value || null)}>
          {bases.map((layer) => <option key={layer.key} value={layer.key}>{layer.name}</option>)}
        </Select>
        {Object.entries(groups).map(([group, list]) => (
          <div key={group} className="mt-3">
            <p className="font-medium text-loam-900">{groupLabel(group)}</p>
            <div className="mt-1 grid gap-1">
              {list.map((layer) => (
                <label key={layer.key} className={clsx('flex items-start gap-2', shown.includes(layer.key) ? 'text-loam-900' : 'text-loam-600')}>
                  <input type="checkbox" className="mt-0.5" checked={shown.includes(layer.key)}
                    onChange={(e) => setShown((s) => e.target.checked ? [...s, layer.key] : s.filter((k) => k !== layer.key))} />
                  {layer.name}
                </label>
              ))}
            </div>
          </div>
        ))}
        {teamMaps.length > 0 && (
          <div className="mt-3">
            <label className="flex items-center gap-2 font-medium text-loam-900">
              <input type="checkbox" checked={showTeamMaps} onChange={(e) => setShowTeamMaps(e.target.checked)} />
              {t('territories.show.map.team_maps')}
            </label>
            <ul className="mt-1 grid gap-0.5 pl-6">
              {teamMaps.map((map) => <li key={map.id}><Link href={`/maps/${map.id}`} className="text-prune-700 hover:underline">{map.name}</Link></li>)}
            </ul>
          </div>
        )}
      </div>
    </>
  )
}
