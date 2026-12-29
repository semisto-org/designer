import { Head, Link } from '@inertiajs/react'
import type { Geometry } from 'geojson'
import { ArrowLeft, X } from 'lucide-react'
import { area, polygon, bbox as turfBbox } from '@turf/turf'
import type { MapMouseEvent, Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MapViewMenu } from '@/components/map_views/MapViews'
import { Dialog } from '@/components/ui/Dialog'
import { Flash } from '@/components/ui/Flash'
import { IconButton } from '@/components/ui/IconButton'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { keepViewForReload, parseCamera, readReloadView, type MapCamera } from '@/lib/reloadView'
import { rebasePatch } from '@/map/editor/rebasePatch'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { MapView } from '@/map/MapView'
import { boxSelect } from '@/map/boxSelect'
import { clickClaimed, featureAt, hitsAt, hitsIn } from '@/map/featurePick'
import { useMapInstance } from '@/map/MapContext'
import { listenFingerTaps } from '@/map/editor/fingerTaps'
import { Drawer, type DrawOptions, type DrawShape, type PointTool } from '@/map/editor/draw'
import { EditorContext, type Editor, type FeaturePatch, type NewFeature, type NotifyAction, type SavedFeature } from '@/map/editor/EditorContext'
import { featureHistory, UndoRefused } from '@/map/editor/featureHistory'
import { historyShortcut, isTextTarget, UndoHistory } from '@/map/editor/history'
import { Inspector } from '@/map/editor/Inspector'
import { SaveIndicator } from '@/map/editor/SaveIndicator'
import { RecenterControl } from '@/map/editor/controls'
import { EditorBar, EditorRail } from '@/map/editor/Rail'
import EditorPresence from '@/collab/presence/EditorPresence'
import { ZoneCard, ZoneLayer } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import { installBoundary } from '@/map/layers/boundary'
import { FEATURES_SOURCE, installFeatureLayers } from '@/map/layers/features'
import { HEADER_ACTIONS, OVERLAYS, PANELS } from '@/map/panels'
import { MODAL_PANEL_QUERY } from '@/map/panels/registry'
import { featureName } from '@/map/earthworks/model'
import { plantPeek } from '@/map/plants/peek'
import { isPlant } from '@/map/plants/properties'
import { idsWithin, selectionMove, toggled } from '@/map/selection/move'
import { DEFAULT_MOMENT, shownMoment, timeline as timelineOf } from '@/map/time/moment'
import { initTime, setMode, setMoment, setSeason, timeStore, useTime } from '@/map/time/store'
import { modeForStage } from '@/map/time/mode'
import { DrawnViewControl } from '@/map/drawn/DrawnViewControl'
import { liftSheetFor } from '@/map/tracing/store'
import { ModeSwitch } from '@/map/time/ModeSwitch'
import { isPlanned } from '@/map/scenario'
import type { EntitlementsData, MapData, MapFeature, MapStage, RegionLayerData } from '@/types'
import { panelToOpen } from '@/map/editor/designSteps'
import { OPEN_EDITOR_PANEL } from '@/components/help/actions'
import { usePresentation } from '@/map/presentation/store'
import { initVariants, shownVariantId } from '@/map/variants/store'
import type { MapVariant } from '@/map/variants/variants'
import { alignStore } from '@/drone/align'
import { Button } from '@/components/ui/Button'
import { deferred } from '@/map/panels/deferred'
import { framing, STUDIO_QUERY, type EditorInterface } from '@/map/studio/interface'
import { enterStudio, initInterface, leaveStudio, rememberInterface, studioStore, useStudioLevel } from '@/map/studio/store'
import type { StudioProps } from '@/map/studio/Studio'
import { usePage } from '@inertiajs/react'
import type { SharedProps } from '@/types'

/** The field-notebook interface (map/studio), its code fetched only for whoever uses it. */
const Studio = deferred<StudioProps>(() => import('@/map/studio/Studio'), 'none')

type Props = {
  map: MapData
  layers: RegionLayerData[]
  features: MapFeature[]
  mapEntitlements: EntitlementsData
  /** The project variants (map/variants); one is retained. */
  variants?: MapVariant[]
  /** The « Offre » view in « Carte ▾ »: for teams and professional accounts only. */
  offerBuilder?: boolean; timeEntries?: boolean
}

/** What a reload brings back: the framing, the open panel and the selected element. */
type EditorView = { camera: MapCamera; panel: string | null; featureId: number | null }
const editorViewName = (mapId: number) => `map:${mapId}`
// These panels frame their own rings as they open: brought back, they would move the map again.
const REFRAMING_PANELS = new Set(['sectors', 'zones'])

/** The map editor: full-screen map, panel rail, inspector of the selection. */
export default function MapShow(props: Props) {
  const [map, setMap] = useState(props.map)
  const [kept] = useState(() => readReloadView<EditorView>(editorViewName(props.map.id)))
  const admin = usePage<SharedProps>().props.currentUser?.admin === true
  const [look, setLook] = useState<EditorInterface>(() => initInterface(admin))
  const wide = useMediaQuery(STUDIO_QUERY)
  const studio = look === 'studio' && wide
  const choose = (next: EditorInterface) => {
    rememberInterface(next)
    setLook(next)
  }
  useLayoutEffect(() => {
    if (!studio) return
    enterStudio(props.map.hidesDesignSteps === true, false)
    return leaveStudio
  }, [studio, props.map.hidesDesignSteps])
  const level = useStudioLevel()
  // Pinned to the viewport and clipped, never scrollable: a find in page (Ctrl+F),
  // a focus or a scrollIntoView inside a panel used to scroll the whole page,
  // lifting the editor and leaving an empty band at the bottom.
  return (
    <div className="fixed inset-0 flex flex-col overflow-clip overscroll-none bg-loam-100">
      <Head title={map.name} />
      <Flash />
      {!studio && <header className="flex h-[52px] shrink-0 items-center gap-1.5 border-b border-loam-900/10 bg-white px-2 sm:gap-3.5 sm:px-3 md:px-4">
        <Link href="/maps" className="rounded-md p-1.5 text-loam-600 hover:bg-loam-100" aria-label={t('maps.show.back')}>
          <ArrowLeft className="h-[18px] w-[18px]" />
        </Link>
        <MapViewMenu mapId={map.id} teamId={map.teamId} offerBuilder={props.offerBuilder} timeEntries={props.timeEntries} role={map.role} />
        {(map.role === 'owner' || map.role === 'editor') && !map.readOnlyByPlan && !map.archived && <SaveIndicator />}
        {/* Who else is here, on the left: when the header runs out of room it is
            the right end that gets cut, and these faces must never be. */}
        <div id="editor-header-presence" className="flex shrink-0 items-center" />
        <div className="flex-1" />
        <div id="editor-header-mode" className="hidden shrink-0 md:block" />
        <div className="hidden flex-1 md:block" />
        {/* While the new interface is tried out, only Semisto's admins are offered it. */}
        {admin && wide && <Button size="sm" variant="ghost" className="shrink-0" onClick={() => choose('studio')}>{t('studio.try')}</Button>}
        <div id="editor-header-actions" className="flex shrink-0 items-center gap-0.5 sm:gap-2" />
      </header>}
      <div className="flex min-h-0 flex-1">
        <div id="editor-rail" className={studio ? 'hidden' : 'hidden md:block'} />
        <div className="relative min-w-0 flex-1" data-studio={studio ? level ?? 'simple' : undefined}>
          <MapView
            className="editor-map absolute inset-0"
            center={map.center ?? map.region.center}
            zoom={map.zoom ?? (map.center ? 17 : map.region.defaultZoom)}
            bbox={map.bbox}
            camera={parseCamera(kept?.camera)}
            scalePosition="bottom-right"
          >
            <EditorShell {...props} map={map} setMap={setMap} kept={kept} studio={studio} onClassic={() => choose('classic')} />
          </MapView>
        </div>
      </div>
    </div>
  )
}

function panelFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const id = url.searchParams.get('panel')
  if (!id) return null
  url.searchParams.delete('panel')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  return PANELS.some((p) => p.id === id) ? id : null
}

/** Today in the viewer's time zone (ISO day). */
function localDay(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** `?feature=12` (a plant from the catalogue's map) selects that element on arrival. */
function featureFromUrl(features: MapFeature[]): MapFeature | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const id = Number(url.searchParams.get('feature'))
  if (!url.searchParams.has('feature')) return null
  url.searchParams.delete('feature')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  return features.find((f) => f.properties.id === id) ?? null
}

function EditorShell({ map, setMap, layers, features: initial, mapEntitlements, variants = [], offerBuilder = false, timeEntries = false, kept, studio, onClassic }: Props & { setMap: (m: MapData) => void; kept: Partial<EditorView> | null; studio: boolean; onClassic: () => void }) {
  const instance = useMapInstance() as MapLibreMap
  const [features, setFeatures] = useState<MapFeature[]>(initial)
  const [arrival] = useState(() => featureFromUrl(initial))
  const [selectedId, setSelectedId] = useState<number | null>(() => (arrival ?? initial.find((f) => f.properties.id === kept?.featureId))?.properties.id ?? null)
  const [selection, setSelection] = useState<number[]>([])
  const [multiSelect, setMultiSelect] = useState(false)
  // The time strip (map/time): the moment is remembered per map and read by
  // the layers through the editor; a moment already behind the garden falls back to today.
  useLayoutEffect(() => initTime(map.id, map.stage), [map.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => initVariants(map.id, variants), [map.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const time = useTime()
  const [today] = useState(localDay)
  const timeline = useMemo(() => timelineOf(features.map((f) => f.properties), today, map.createdAt ?? today), [features, today, map.createdAt])
  const moment = time.mapId === map.id ? shownMoment(time.moment, timeline) : DEFAULT_MOMENT
  const shade = time.mapId === map.id ? time.season : null
  // « Existant » or « Projet » (map/time/mode): what the map shows today and what one draws.
  const mode = time.mapId === map.id ? time.mode : modeForStage(map.stage)
  // `?panel=palette` opens a panel on arrival (links from the « Tâches » view).
  const [activePanel, setActivePanel] = useState<string | null>(() => (
    panelToOpen(panelFromUrl(), map.hidesDesignSteps)
      ?? (kept ? panelToOpen(kept.panel ?? null, map.hidesDesignSteps) : map.boundary || studio ? null : 'terrain')
  ))
  // A reload (a new version, F5) comes back to this framing, panel and element.
  const lookedAt = useRef({ panel: activePanel, featureId: selectedId })
  lookedAt.current = { panel: activePanel, featureId: selectedId }
  useEffect(() => keepViewForReload<EditorView>(editorViewName(map.id), () => {
    const { panel, featureId } = lookedAt.current
    return {
      camera: { center: instance.getCenter().toArray(), zoom: instance.getZoom(), bearing: instance.getBearing(), pitch: instance.getPitch() },
      panel: panel && REFRAMING_PANELS.has(panel) ? null : panel,
      featureId,
    }
  }), [instance, map.id])
  // A guide's « Ouvrir le panneau… » button asks for a panel (components/help/actions).
  useEffect(() => {
    const onOpen = (event: Event) => {
      const panel = (event as CustomEvent<{ panel: string }>).detail?.panel
      if (panel) setActivePanel(panelToOpen(panel, map.hidesDesignSteps))
    }
    window.addEventListener(OPEN_EDITOR_PANEL, onOpen)
    return () => window.removeEventListener(OPEN_EDITOR_PANEL, onOpen)
  }, [map.hidesDesignSteps])
  const [pickedStage, setPickedStage] = useState<MapStage | null>(null)
  const focusStage = pickedStage ?? map.stage
  const [drawingShape, setDrawingShape] = useState<DrawShape | 'edit' | null>(null)
  const drawing = drawingShape != null
  const drawEndedAt = useRef(0)
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error'; action?: NotifyAction } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const drawer = useRef<Drawer | null>(null)
  const mayEdit = (map.role === 'owner' || map.role === 'editor') && !map.readOnlyByPlan && !map.archived
  // While presenting, the map and the element cards are read-only: a click shows, never moves or edits.
  const presenting = usePresentation((s) => s.presenting)
  const canEdit = mayEdit && !presenting

  useEffect(() => {
    drawer.current = new Drawer(instance)
    return () => drawer.current?.destroy()
  }, [instance])

  useEffect(() => installBoundary(instance, map.boundary), [instance, map.boundary])

  // A step declared on the map takes the focus back.
  useEffect(() => setPickedStage(null), [map.stage])

  // "Recentrer sur la parcelle", under the zoom (above the "locate me" button).
  const bbox = map.bbox
  useEffect(() => {
    if (!bbox) return
    const control = new RecenterControl(t('editor.controls.recenter'), () => {
      const { clientWidth, clientHeight } = instance.getContainer()
      const padding = studioStore.get().on ? framing(clientWidth, clientHeight) : 60
      instance.fitBounds(bbox as [number, number, number, number], { padding, maxZoom: 19, duration: 600 })
    })
    instance.addControl(control, 'top-right')
    const element = instance.getContainer().querySelector('.editor-recenter-fit')
    const locate = element?.parentElement?.querySelector('.maplibregl-ctrl-geolocate')?.closest('.maplibregl-ctrl')
    if (element && locate) element.parentElement?.insertBefore(element, locate)
    return () => void instance.removeControl(control)
  }, [instance, bbox])

  // The studio frames the parcel between its sky and its crate, unless one comes back to a framing of one's own.
  useEffect(() => {
    if (!studio || !bbox || kept?.camera || arrival) return
    const { clientWidth, clientHeight } = instance.getContainer()
    instance.fitBounds(bbox as [number, number, number, number], { padding: framing(clientWidth, clientHeight), maxZoom: 19, duration: 0 })
  }, [instance, studio]) // eslint-disable-line react-hooks/exhaustive-deps

  // The attribution folds to a « Sources de la carte » button (CSS shows data-label).
  useEffect(() => {
    const fold = () => {
      const attribution = instance.getContainer().querySelector('.maplibregl-ctrl-attrib')
      attribution?.querySelector('.maplibregl-ctrl-attrib-button')?.setAttribute('data-label', t('editor.controls.sources'))
      if (attribution?.classList.contains('maplibregl-compact')) attribution.classList.remove('maplibregl-compact-show')
    }
    fold()
    instance.once('idle', fold)
    // MapLibre opens the sources the moment they first turn compact, which
    // can come after the first idle (the bottom corner then covers the map):
    // fold that one opening too, never the person's own click.
    const attribution = instance.getContainer().querySelector('.maplibregl-ctrl-attrib')
    let compact = attribution?.classList.contains('maplibregl-compact') ?? false
    const observer = new MutationObserver(() => {
      const now = attribution?.classList.contains('maplibregl-compact') ?? false
      if (now && !compact) fold()
      compact = now
    })
    if (attribution) observer.observe(attribution, { attributes: true, attributeFilter: ['class'] })
    return () => {
      instance.off('idle', fold)
      observer.disconnect()
    }
  }, [instance])
  useEffect(() => installFeatureLayers(instance, { type: 'FeatureCollection', features }), [instance, features])

  // Frame the element opened from a link (after the map's own framing).
  useEffect(() => {
    if (!arrival) return
    const [minX, minY, maxX, maxY] = turfBbox(arrival)
    instance.fitBounds([[minX, minY], [maxX, maxY]], { padding: 120, maxZoom: 19, duration: 0 })
  }, [instance, arrival])

  // Selection highlight (one element, or several picked together) and click-to-select.
  useEffect(() => {
    const ids = selection.length ? selection : selectedId != null ? [selectedId] : []
    ids.forEach((id) => instance.setFeatureState({ source: FEATURES_SOURCE, id }, { selected: true }))
    return () => {
      if (!instance.getSource(FEATURES_SOURCE)) return
      ids.forEach((id) => instance.setFeatureState({ source: FEATURES_SOURCE, id }, { selected: false }))
    }
  }, [instance, selectedId, selection])

  // One listener for the whole map: the most precise element under the
  // cursor wins (a plant over the zone it sits in), see `featurePick`.
  const featuresRef = useRef(features)
  featuresRef.current = features
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const multiSelectRef = useRef(multiSelect)
  multiSelectRef.current = multiSelect
  useEffect(() => {
    const areaOf = (id: number) => {
      const feature = featuresRef.current.find((f) => f.properties.id === id)
      return feature ? area(feature) : Infinity
    }
    // The click that ends a drawing (double-click) must not select what lies under it.
    // « Recaler la vue » takes the clicks for its landmarks.
    const busy = () => drawer.current?.active || selectionMove.active || performance.now() - drawEndedAt.current < 400 || alignStore.get().viewId != null
    // Shift+click (or a tap while « Sélectionner plusieurs » is on) adds the
    // element to the selection, or takes it out, to move them together.
    const toggleAt = (point: { x: number; y: number }) => {
      const id = featureAt(instance, point, areaOf)
      if (id == null) return
      plantPeek.close()
      const already = selectedIdRef.current
      setSelection((current) => toggled(current, id, already))
      setSelectedId(null)
    }
    const onClick = (e: MapMouseEvent) => {
      if (busy() || clickClaimed(e.point)) return
      if (canEdit && (e.originalEvent.shiftKey || multiSelectRef.current)) return toggleAt(e.point)
      const id = featureAt(instance, e.point, areaOf)
      if (id == null) return plantPeek.close()
      setSelection([])
      setMultiSelect(false)
      // A plant opens its card first; the card opens the inspector. An AI
      // draft goes straight to the inspector, where it is reviewed.
      const feature = featuresRef.current.find((f) => f.properties.id === id)
      // With a plant's panel already open, the next plant takes its place:
      // one walks along a row without a card in between.
      const current = featuresRef.current.find((f) => f.properties.id === selectedIdRef.current)
      if (feature && isPlant(feature) && feature.properties.status !== 'draft' && !(current && isPlant(current))) {
        setSelectedId(null)
        plantPeek.open(id)
        return
      }
      plantPeek.close()
      setSelectedId(id)
    }
    // MapLibre's box zoom swallows a Shift+click: it comes back as a box cancelled on the spot.
    const onBoxCancel = (e: { originalEvent?: Event }) => {
      const original = e.originalEvent
      if (!canEdit || !(original instanceof MouseEvent) || busy()) return
      const rect = instance.getCanvas().getBoundingClientRect()
      toggleAt({ x: original.clientX - rect.left, y: original.clientY - rect.top })
    }
    // Shift+drag selects every element drawn entirely inside the box.
    if (canEdit) {
      boxSelect.handler = (from, to) => {
        if (busy()) return
        const corners = [[from.x, from.y], [to.x, from.y], [to.x, to.y], [from.x, to.y], [from.x, from.y]]
          .map(([x, y]) => instance.unproject([x, y]).toArray())
        const box = polygon([corners])
        const ids = idsWithin(featuresRef.current, hitsIn(instance, from, to), box)
        if (!ids.length) return
        plantPeek.close()
        const already = selectedIdRef.current
        setSelection((current) => [...new Set([...(current.length || already == null ? current : [already]), ...ids])])
        setSelectedId(null)
      }
    }
    // Like mouseenter/mouseleave: the cursor only changes when it crosses an
    // element's edge, so other tools' cursors (crosshair) are left alone.
    let over = false
    const onMove = (e: MapMouseEvent) => {
      const now = hitsAt(instance, e.point).some((hit) => hit.id != null)
      if (now === over) return
      over = now
      instance.getCanvas().style.cursor = now ? 'pointer' : ''
    }
    instance.on('click', onClick)
    instance.on('boxzoomcancel', onBoxCancel)
    instance.on('mousemove', onMove)
    return () => {
      instance.off('click', onClick)
      instance.off('boxzoomcancel', onBoxCancel)
      instance.off('mousemove', onMove)
      boxSelect.handler = null
    }
  }, [instance, canEdit])

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info', action?: NotifyAction) => {
    setToast({ message, tone, action })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), action ? 7000 : 4000)
  }, [])

  const upsertFeatures = useCallback((incoming: MapFeature[]) => {
    setFeatures((current) => {
      const byId = new Map(current.map((f) => [f.properties.id, f]))
      incoming.forEach((f) => byId.set(f.properties.id, f))
      return [...byId.values()]
    })
  }, [])
  const removeFeatures = useCallback((ids: number[]) => {
    setFeatures((current) => current.filter((f) => !ids.includes(f.properties.id)))
    setSelectedId((id) => (id != null && ids.includes(id) ? null : id))
    setSelection((current) => (current.some((id) => ids.includes(id)) ? current.filter((id) => !ids.includes(id)) : current))
  }, [])

  // « Annuler » / « Rétablir » (⌘Z, ⌘⇧Z): one history per open map.
  const [history] = useState(() => new UndoHistory())
  const tracked = useMemo(() => featureHistory({
    base: `/maps/${map.id}/features`,
    history,
    current: (id) => featuresRef.current.find((f) => f.properties.id === id),
    upsert: upsertFeatures,
    remove: removeFeatures,
  }), [map.id, history, upsertFeatures, removeFeatures])
  const step = useCallback(async (direction: 'undo' | 'redo') => {
    if (history.running) return
    if (!(direction === 'undo' ? history.canUndo : history.canRedo)) return notify(t(`undo.nothing_to_${direction}`))
    try {
      const entry = await history[direction]()
      if (entry) notify(t(direction === 'undo' ? 'undo.undone' : 'undo.redone', { label: entry.label }))
    } catch (error) {
      notify(error instanceof UndoRefused ? error.message : t('undo.failed', { message: (error as Error).message }), 'error')
    }
  }, [history, notify])

  // While a shape is drawn or edited, the steps are its points and drags.
  const shapeStep = useCallback((direction: 'undo' | 'redo') => {
    const shape = drawer.current
    if (shape && !(direction === 'undo' ? shape.undo() : shape.redo())) notify(t(`undo.shape_nothing_to_${direction}`))
  }, [notify])

  useEffect(() => {
    if (!canEdit) return
    const onKey = (event: KeyboardEvent) => {
      const direction = historyShortcut(event)
      if (!direction || event.defaultPrevented || isTextTarget(event.target)) return
      // A dialog over the map (photo viewer, settings…) keeps the keys.
      if (document.querySelector('[aria-modal="true"]')) return
      event.preventDefault()
      if (drawer.current?.active) return shapeStep(direction)
      void step(direction)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canEdit, step, shapeStep])

  // On a tablet, a tap with two fingers undoes and a tap with three redoes, like ⌘Z and ⇧⌘Z.
  useEffect(() => {
    if (!canEdit || !instance) return
    return listenFingerTaps(instance.getContainer(), instance.getCanvasContainer(), (direction) => {
      if (document.querySelector('[aria-modal="true"]')) return
      if (drawer.current?.active) return shapeStep(direction)
      void step(direction)
    })
  }, [canEdit, instance, step, shapeStep])

  const editor: Editor = useMemo(() => {
    const base = `/maps/${map.id}/features`
    return {
      map, setMap, instance, regionLayers: layers, entitlements: mapEntitlements, canEdit,
      isOwner: map.role === 'owner',
      offerBuilder,
      features, selectedId,
      selected: features.find((f) => f.properties.id === selectedId) ?? null,
      select(id: number | null) {
        setSelectedId(id)
        if (id == null) return
        setSelection([])
        setMultiSelect(false)
      },
      selection,
      setSelection,
      multiSelect,
      setMultiSelect,
      async createFeature(input: NewFeature) {
        // Drawn in « Projet » while variants exist: it belongs to the variant shown (the server keeps it common once on the ground).
        const variant = timeStore.get().mode === 'project' && input.variant_id === undefined ? shownVariantId() : null
        const body = variant != null ? { ...input, variant_id: variant } : input
        const feature = await api<MapFeature>(base, { method: 'POST', body: { feature: body } })
        upsertFeatures([feature])
        tracked.create(feature)
        // A project placed while looking at the land alone (a plant from the palette…): show the project, or it would vanish.
        if (timeStore.get().mode === 'existing' && feature.properties.status === 'active' && isPlanned(feature.properties)) {
          setMode('project')
          notify(t('design_mode.switched'))
        }
        // Drawn on a tracing sheet above the one on the table: lay that sheet, or it would vanish (map/tracing).
        const lifted = timeStore.get().mode === 'project' ? liftSheetFor(feature.properties) : null
        if (lifted) notify(t('tracing.raised_drawn', { sheet: t(`tracing.sheets.${lifted}`) }))
        return feature
      },
      async updateFeature(id: number, patch: FeaturePatch) {
        const current = features.find((f) => f.properties.id === id)
        const send = (body: FeaturePatch, lockVersion: number | undefined) =>
          api<SavedFeature>(`${base}/${id}`, { method: 'PATCH', body: { feature: { ...body, lock_version: lockVersion } } })
        let feature: SavedFeature
        let before = current
        let sent = patch
        try {
          feature = await send(patch, current?.properties.lockVersion)
        } catch (error) {
          // Someone changed this element meanwhile: keep both changes and save again once.
          const conflict = error instanceof ApiError && error.status === 409 ? error.data : null
          const theirs = conflict?.feature as MapFeature | undefined
          if (!current || !conflict || !theirs) throw error
          upsertFeatures([theirs])
          const rebased = rebasePatch(current, patch, theirs)
          feature = await send(rebased.patch, theirs.properties.lockVersion)
          before = theirs
          sent = rebased.patch
          if (rebased.clashes.length > 0) {
            const who = typeof conflict.updatedBy === 'string' ? conflict.updatedBy : t('drawing.live.someone')
            notify(t('drawing.live.clash', { name: who }), 'info')
          }
        }
        const { swapped, ...saved } = feature
        upsertFeatures(swapped ? [saved, swapped] : [saved])
        if (before) tracked.update(before, sent, saved)
        return feature
      },
      async deleteFeature(id: number) {
        const current = features.find((f) => f.properties.id === id)
        await api(`${base}/${id}`, { method: 'DELETE' })
        removeFeatures([id])
        if (!current) return
        tracked.remove(current)
        // No keyboard on a phone: the toast offers the undo too.
        notify(t('undo.deleted', { name: featureName(current) }), 'info', { label: t('undo.action'), run: () => void step('undo') })
      },
      recordDraftReview: tracked.reviewed,
      recordRemoval: tracked.remove,
      undoGroup: (label, run) => history.group(label, run),
      undo: () => void step('undo'),
      upsertFeatures,
      removeFeatures,
      async reloadFeatures() {
        const data = await api<{ features: MapFeature[] }>(base)
        setFeatures(data.features)
      },
      async draw(shape: DrawShape, options?: DrawOptions) {
        setDrawingShape(shape)
        try {
          return (await drawer.current?.draw(shape, options)) ?? null
        } finally {
          drawEndedAt.current = performance.now()
          setDrawingShape(null)
        }
      },
      async editGeometry(geometry: Geometry, options?: DrawOptions) {
        setDrawingShape('edit')
        try {
          return (await drawer.current?.edit(geometry, options)) ?? null
        } finally {
          drawEndedAt.current = performance.now()
          setDrawingShape(null)
        }
      },
      setPointTool: (tool: PointTool) => drawer.current?.setPointTool(tool),
      finishDraw: () => drawer.current?.commit(),
      undoDrawStep: () => shapeStep('undo'),
      cancelDraw: () => drawer.current?.cancel(),
      drawing,
      drawingShape,
      activePanel,
      openPanel: setActivePanel,
      focusStage,
      focusStep: (stage: MapStage | null) => {
        setPickedStage(stage)
        // Observing and mapping read the land as it is; designing and planting work on the project.
        if (stage) setMode(modeForStage(stage))
      },
      notify,
      moment,
      timeline,
      setMoment,
      mode,
      setMode,
      shade,
      setShade: setSeason,
    }
  }, [map, setMap, instance, layers, mapEntitlements, canEdit, offerBuilder, features, selectedId, selection, multiSelect, drawing, drawingShape, activePanel, focusStage, notify, upsertFeatures, removeFeatures, tracked, history, step, shapeStep, moment, timeline, shade, mode])

  const offerEditor = mayEdit && offerBuilder
  const visiblePanels = PANELS.filter((p) => !p.requires || (
    p.requires === 'editor' ? mayEdit
      : p.requires === 'offers' ? offerEditor
        : p.requires === 'publish' ? map.role === 'owner' || offerEditor
          : map.role === 'owner'))
  const panel = visiblePanels.find((p) => p.id === activePanel)
  const wideScreen = useMediaQuery(MODAL_PANEL_QUERY)
  const wideRail = useMediaQuery('(min-width: 768px)')

  return (
    <EditorContext.Provider value={editor}>
      <ZoneLayer>
      {/* The rail beside the map from md up; a bar along the bottom on a phone. */}
      {studio ? <Studio panels={visiblePanels} offerBuilder={offerBuilder} timeEntries={timeEntries} onClassic={onClassic} />
        : wideRail ? <RailPortal panels={visiblePanels} /> : <EditorBar panels={visiblePanels} />}
      {studio ? null : panel && panel.modal && wideScreen ? (
        <Dialog open size="wide" title={t(panel.label)} onClose={() => setActivePanel(null)}>
          <div data-editor-panel={panel.id}><panel.component /></div>
        </Dialog>
      ) : panel && (
        // The left zone from md up; on a phone, the one sheet above the tool bar (map/layout/zones).
        <ZoneCard id="panel" zone={{ desktop: 'left', phone: 'sheet' }} priority={PRIORITY.panel} className="max-h-[55%] md:max-h-full">
          <section data-editor-panel={panel.id} className="flex min-h-0 flex-col rounded-xl bg-white shadow-xl ring-1 ring-loam-200 md:w-80">
            {/* The cross stays in place while the panel scrolls (Cathy, December 2026: « Comment on ferme la fenêtre ? »). */}
            <header className="flex items-center justify-between gap-2 py-2 pl-4 pr-2">
              <h2 className="min-w-0 text-base">{t(panel.label)}</h2>
              <IconButton label={t('common.close')} onClick={() => setActivePanel(null)}><X aria-hidden /></IconButton>
            </header>
            <div className="min-h-0 overflow-y-auto px-4 pb-4"><panel.component /></div>
          </section>
        </ZoneCard>
      )}
      {!studio && editor.selected && <Inspector feature={editor.selected} />}
      {[...OVERLAYS].sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).map((o) => <o.component key={o.id} />)}
      {!studio && <><HeaderActions /><HeaderPresence /><HeaderMode /></>}
      {/* On the body and above every overlay: a message sent from the photo viewer (z-[60]) or one of its dialogs must show over it. */}
      {/* Above the foot of the map (time strip, legend), centred on the part no side card covers (ZoneLayer). */}
      {toast && createPortal(
        <div role="status" className={'fixed left-[var(--editor-toast-center,50%)] z-[90] flex max-w-[calc(100vw-1rem)] items-center gap-3 -translate-x-1/2 rounded-lg px-4 py-2 text-sm text-white shadow-lg ' + (studio ? 'bottom-[calc(var(--studio-foot,11rem)+0.75rem)] ' : 'bottom-[var(--editor-toast-bottom,4rem)] ') + (toast.tone === 'error' ? 'bg-clay-500' : 'bg-loam-900')}>
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="shrink-0 rounded-full px-3 py-1 font-medium text-white ring-1 ring-white/40 hover:bg-white/10"
              onClick={() => {
                const action = toast.action
                setToast(null)
                action?.run()
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>,
        document.body,
      )}
      </ZoneLayer>
    </EditorContext.Provider>
  )
}

function HeaderActions() {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => setTarget(document.getElementById('editor-header-actions')), [])
  if (!target || HEADER_ACTIONS.length === 0) return null
  return createPortal(
    <>{[...HEADER_ACTIONS].sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).map((a) => <a.component key={a.id} />)}</>,
    target,
  )
}

/** The faces of the people on this map, in their own place in the header. */
function HeaderPresence() {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => setTarget(document.getElementById('editor-header-presence')), [])
  return target ? createPortal(<EditorPresence />, target) : null
}

function HeaderMode() {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => setTarget(document.getElementById('editor-header-mode')), [])
  return target ? createPortal(<div className="flex items-center gap-1.5"><ModeSwitch /><DrawnViewControl /></div>, target) : null
}

function RailPortal({ panels }: { panels: Parameters<typeof EditorRail>[0]['panels'] }) {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => setTarget(document.getElementById('editor-rail')), [])
  return target ? createPortal(<EditorRail panels={panels} />, target) : null
}
