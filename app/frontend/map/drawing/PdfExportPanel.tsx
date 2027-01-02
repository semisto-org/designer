import { usePage } from '@inertiajs/react'
import { bbox as turfBbox } from '@turf/turf'
import clsx from 'clsx'
import { FileText, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PlanGate } from '@/components/billing/PlanGate'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { formatLength, formatNumber, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import {
  attributions, bookSheets, exportPdf, fitScale, frameGeometry, groundSize, legendEntries, pageLayout, SCALES,
  type Orientation, type Paper,
} from '@/map/drawing/pdf'
import { PlanSetSection, type AreaChoice, type PlanSetLists } from '@/map/drawing/PlanSetSection'
import { plantsOutside, type PrintView } from '@/map/drawing/planSetRows'
import { exportPlanSet, loadLogo, SEMISTO_COLORS, type PlanSetView } from '@/map/drawing/planSetPdf'
import { hiddenPlantIds } from '@/map/drawing/hidden'
import { useDrawingState } from '@/map/drawing/store'
import { exportMasterPlan, type MasterLook, type GrowthMoment, type MasterPlanData } from '@/map/drawing/masterPlan'
import { masterLayout } from '@/map/drawing/masterPlanLayout'
import { api } from '@/lib/api'
import { useShownVariant } from '@/map/variants/store'
import { inVariant } from '@/map/variants/variants'
import { inTag } from '@/map/tags/tags'
import { showPrintFrame } from '@/map/drawing/style'
import { usePlanting } from '@/map/plants/store'
import { plantStrata } from '@/map/plants/strata'
import { usePlantLabelStyle } from '@/map/plants/labelStyle'
import { plantListRows } from '@/map/drawing/plantList'
import { inMoment } from '@/map/time/moment'
import { notePrint } from '@/lib/prints'
import type { BBox, MapFeature, SharedProps } from '@/types'

type Step = { step: 'map' | 'paint' | 'pdf'; page: number; pages: number } | null
/** One plan, a book of sheets, the « Plan directeur » (numbered, with its legend by theme), or a « Jeu de plans » (framed views, each at its scale). */
export type PdfKind = 'plan' | 'book' | 'master' | 'set'
/** Whose charter signs the set (DocumentTheme#as_json), sent with the views. */
type SetSignature = { name: string | null; logoUrl: string | null; headingColor: string; accentColor: string; textColor: string; footer: string | null }
/** The drawn areas a view can be narrowed to (map/drawing/plantList AREA_KINDS). */
const AREA_KINDS = ['zone', 'bubble', 'patch']
const PAPERS: Paper[] = ['A4', 'A3']
const MASTER_PAPERS: Paper[] = ['A3', 'A2', 'A1', 'A0']

function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string
}) {
  return (
    <div>
      <span className="block text-sm font-medium text-loam-700">{label}</span>
      <div className="mt-1 grid grid-flow-col auto-cols-fr gap-1 rounded-lg bg-loam-100 p-1" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={clsx('rounded-md px-2 py-1 text-sm', value === o.value ? 'bg-white font-medium text-loam-900 shadow-sm' : 'text-loam-600 hover:text-loam-900')}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Side sheet of the PDF at scale: paper, orientation, scale (or fitted to the
 * terrain), title. The printed extent is drawn on the map; at a fixed scale
 * it follows the centre of the map, so the user frames the plan by moving it.
 */
export function PdfExportPanel({ onClose, initialKind = 'plan', initialPlantList = false }: { onClose: () => void; initialKind?: PdfKind; initialPlantList?: boolean }) {
  const editor = useEditor()
  const { currentUser } = usePage().props as unknown as SharedProps
  const hidden = useDrawingState((s) => s.hiddenLayers)
  // What « Calques » hides inside the layers is left out of the plan too.
  const hiddenKinds = useDrawingState((s) => s.hiddenKinds)
  const hiddenStrata = useDrawingState((s) => s.hiddenStrata)
  const { data: planting } = usePlanting(editor.map.id)
  const hiddenIds = planting ? hiddenPlantIds(editor.features, hiddenStrata, (f) => plantStrata(f as MapFeature, planting)) : []
  // Printed plans leave out AI drafts: the plants overlay too, which draws them at future moments.
  const draftIds = editor.features.filter((f) => f.properties.status === 'draft').map((f) => f.properties.id)
  const printHiddenIds = draftIds.length ? [...hiddenIds, ...draftIds] : hiddenIds
  const variant = useShownVariant()
  const tag = useDrawingState((s) => s.shownTag)
  const instance = editor.instance
  // The variant (and tag) shown on the map is the one printed, and named in the title.
  const [title, setTitle] = useState([editor.map.name, variant?.name, tag].filter(Boolean).join(' · '))
  // « Carnet de planches »: the overall plan, then one sheet per design layer; « Plan directeur »: numbered.
  const [kind, setKind] = useState<PdfKind>(initialKind)
  const book = kind === 'book'
  const master = kind === 'master'
  const set = kind === 'set'
  // One plan at scale is for everyone; the book, the set and the master plan come with a paid plan.
  const locked = kind !== 'plan' && !editor.entitlements.planBooks
  // « Jeu de plans »: the views kept on the map, the zone the next one is narrowed to, how the plants are listed, who signs.
  const [views, setViews] = useState<PrintView[]>([])
  const [signature, setSignature] = useState<SetSignature | null>(null)
  const [zoneId, setZoneId] = useState<number | null>(null)
  const [lists, setLists] = useState<PlanSetLists>('each')
  const [signed, setSigned] = useState(true)
  const [setBusy, setSetBusy] = useState(false)
  const [paper, setPaper] = useState<Paper>(initialKind === 'master' ? 'A3' : 'A4')
  const [orientation, setOrientation] = useState<Orientation>('landscape')
  const [scaleChoice, setScaleChoice] = useState<number | 'fit'>('fit')
  const [withNetworks, setWithNetworks] = useState(false)
  const hasBoundary = editor.map.boundary != null
  const [withBoundary, setWithBoundary] = useState(true)
  const showBoundary = hasBoundary && withBoundary
  const [step, setStep] = useState<Step>(null)
  const [look, setLook] = useState<MasterLook>(() => {
    try {
      return window.localStorage.getItem('designer:master-look') === 'watercolor' ? 'watercolor' : 'plan'
    } catch {
      return 'plan'
    }
  })
  const chooseLook = (next: MasterLook) => {
    setLook(next)
    try {
      window.localStorage.setItem('designer:master-look', next)
    } catch {
      // Blocked storage: the choice lasts for this export.
    }
  }
  // « Le jardin qui pousse »: a second sheet with the same garden at year 5 and year 30.
  const [growth, setGrowth] = useState(true)
  // « Numéroter les plantes et joindre leur liste »: numbers on the plan, and the list that reads them on the pages after it.
  const labelStyle = usePlantLabelStyle()
  const [withPlantList, setWithPlantList] = useState(initialPlantList || labelStyle === 'number')
  const [viewCenter, setViewCenter] = useState<[number, number]>(() => instance.getCenter().toArray() as [number, number])

  // The zones and patches a view of the set can be narrowed to: named, drawn as areas, in the variant shown.
  const areas = useMemo<AreaChoice[]>(() => editor.features
    .filter((f) => f.properties.status === 'active' && AREA_KINDS.includes(String(f.properties.kind)) && f.geometry.type.endsWith('Polygon') &&
      typeof f.properties.name === 'string' && f.properties.name.trim() !== '' && inVariant(f.properties, variant?.id ?? null))
    .map((f) => ({ id: f.properties.id, name: String(f.properties.name).trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [editor.features, variant?.id])
  const zone = set && zoneId != null ? editor.features.find((f) => f.properties.id === zoneId) ?? null : null

  // What the plan covers when fitted: the zone of the next view, the terrain, else everything drawn.
  const terrainExtent = useMemo<BBox | null>(() => {
    if (editor.map.bbox) return editor.map.bbox
    const active = editor.features.filter((f) => f.properties.status === 'active')
    if (active.length === 0) return null
    return turfBbox({ type: 'FeatureCollection', features: active }) as BBox
  }, [editor.map.bbox, editor.features])
  const extent = useMemo<BBox | null>(() => (zone ? turfBbox(zone) as BBox : terrainExtent), [zone, terrainExtent])

  const layout = master ? masterLayout(paper, orientation) : pageLayout(paper, orientation)
  const fitted = scaleChoice === 'fit' && extent != null
  const scale = fitted ? fitScale(extent, layout.frame) : scaleChoice === 'fit' ? 500 : scaleChoice
  const center: [number, number] = fitted ? [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2] : viewCenter
  const frame = useMemo(() => frameGeometry(center, scale, layout.frame), [center[0], center[1], scale, paper, orientation, master]) // eslint-disable-line react-hooks/exhaustive-deps
  const ground = groundSize(scale, layout.frame)
  // The master plan never shows the networks: it is the sheet that goes on the wall and to the client.
  const hiddenLayers = [...new Set([...hidden, ...(withNetworks && editor.canEdit && !master ? [] : ['networks'])])]
  const legend = legendEntries(editor.features, hiddenLayers, showBoundary, variant?.id ?? null, { kinds: hiddenKinds, ids: hiddenIds, tag })
  // The plants whose numbered dot the printed map shows: inside the frame, as « Calques », the variant, the étiquette and the time strip leave them.
  const listFor = (printFrame: typeof frame, leftOut: number[]) => {
    if (master || hiddenLayers.includes('plants')) return []
    const left = new Set(leftOut)
    return plantListRows(editor.features, planting ?? null, printFrame, (f) =>
      f.properties.status === 'active' && !left.has(f.properties.id) && inVariant(f.properties, variant?.id ?? null) && inTag(f, tag) &&
      !(f.properties.kind && hiddenKinds.includes(f.properties.kind)) && inMoment(f.properties, editor.moment, editor.timeline.arrival, editor.mode),
    (f) => plantStrata(f, planting ?? null),
    // The zone or patch named in the list: those of the variant printed.
    (f) => f.properties.status === 'active' && inVariant(f.properties, variant?.id ?? null))
  }
  const zoneLeftOut = useMemo(() => plantsOutside(editor.features, zone), [editor.features, zone])
  const plantList = useMemo(
    () => listFor(frame, [...printHiddenIds, ...zoneLeftOut]),
    [master, hiddenLayers.join(','), printHiddenIds.join(','), zoneLeftOut, editor.features, planting, frame, variant?.id, tag, hiddenKinds, editor.moment, editor.timeline.arrival, editor.mode], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const sheets = bookSheets(title.trim() || editor.map.name, legend, editor.features, hiddenLayers, variant?.id ?? null, tag)

  // The sheet takes the inspector's place.
  const select = editor.select
  useEffect(() => select(null), [select])

  // Choose the orientation that suits the terrain, once.
  const oriented = useRef(false)
  useEffect(() => {
    if (oriented.current || !extent) return
    oriented.current = true
    const [w, s, e, n] = extent
    const widthM = (e - w) * Math.cos((((s + n) / 2) * Math.PI) / 180)
    setOrientation(widthM >= n - s ? 'landscape' : 'portrait')
  }, [extent])

  // At a fixed scale the frame follows the map.
  useEffect(() => {
    const onMove = () => setViewCenter(instance.getCenter().toArray() as [number, number])
    instance.on('moveend', onMove)
    return () => {
      instance.off('moveend', onMove)
    }
  }, [instance])

  // The views of the set, loaded once: everyone on the map reads them.
  const mapId = editor.map.id
  useEffect(() => {
    let live = true
    api<{ views: PrintView[]; signature: SetSignature }>(`/maps/${mapId}/print_views`)
      .then((data) => {
        if (!live) return
        setViews(data.views)
        setSignature(data.signature)
      })
      .catch((error) => console.warn(error))
    return () => {
      live = false
    }
  }, [mapId])

  // On a set, the views already in it are outlined beside the frame being set.
  const viewFrames = useMemo(() => views.map((view, i) => ({
    frame: frameGeometry(view.center, view.scale, pageLayout(view.paper, view.orientation).frame), label: `${i + 1}. ${view.title}`,
  })), [views])
  useEffect(() => {
    showPrintFrame(instance, frame, set ? viewFrames : [])
  }, [instance, frame, set, viewFrames])
  useEffect(() => () => showPrintFrame(instance, null), [instance])

  // Show the whole printed extent when the settings change.
  const settings = `${paper}:${orientation}:${scale}:${fitted}`
  useEffect(() => {
    const ring = frame.coordinates[0]
    const lngs = ring.map((p) => p[0])
    const lats = ring.map((p) => p[1])
    instance.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 48, duration: 300 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !step && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, step])

  async function generateMaster() {
    setStep({ step: 'map', page: 1, pages: 1 })
    try {
      const shown = variant?.id ?? null
      const data = await api<MasterPlanData>(`/maps/${editor.map.id}/design/master_plan${shown ? `?variant_id=${shown}` : ''}`)
      // Numbers only what the printed map draws: what « Calques » hides, or an étiquette leaves out, has no number.
      const drawn = new Set(editor.features.filter((f) => !hiddenLayers.includes(f.properties.layer) && inVariant(f.properties, shown) && inTag(f, tag) &&
        !hiddenIds.includes(f.properties.id) && !(f.properties.kind && hiddenKinds.includes(f.properties.kind))).map((f) => f.properties.id))
      let number = 0
      let letter = 0
      const plan = { ...data,
        themes: data.themes
          .map((theme) => ({ ...theme, items: theme.items.filter((item) => drawn.has(item.id)).map((item) => ({ ...item, number: ++number })) }))
          .filter((theme) => theme.items.length > 0),
        plants: data.plants?.filter((plant) => drawn.has(plant.id)),
        // Lettered again after the filter, so the sheet reads A, B, C without gaps.
        existing: data.existing?.filter((item) => drawn.has(item.id)).slice(0, 26).map((item) => ({ ...item, letter: String.fromCharCode(65 + letter++) })),
      }
      await exportMasterPlan(instance, {
        title: title.trim() || editor.map.name,
        paper, orientation, scale, center, hiddenLayers, hiddenKinds, hiddenIds: printHiddenIds, tag,
        hideBoundary: !showBoundary,
        variant: variant?.id ?? null,
        author: currentUser?.name ?? null,
        sources: attributions(instance),
        url: `${window.location.origin}/maps/${editor.map.id}`,
        look,
        atMoment: growth ? showMoment : undefined,
      }, plan, (next, page = 1, pages = 1) => setStep({ step: next, page, pages }))
      editor.notify(t('drawing.pdf.done'))
      notePrint(editor.map.id, 'pdf')
    } catch (error) {
      console.error(error)
      editor.notify(t('drawing.pdf.error'), 'error')
    } finally {
      // The growth sheet moved the time strip: put it back where the person left it.
      if (growth) {
        editor.setMoment(moment)
        // A future moment also switched the view to « Projet »: the person's own view comes back.
        editor.setMode(mode)
      }
      setStep(null)
    }
  }

  // The time strip moment when the export starts, and how the growth sheet moves it.
  const moment = editor.moment
  const mode = editor.mode
  async function showMoment(next: GrowthMoment) {
    editor.setMoment(next)
    // Let React apply the moment and the plants overlay hand MapLibre its new crowns before the copy.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    await new Promise<void>((resolve) => {
      const done = () => { clearTimeout(timer); instance.off('sourcedata', onData); resolve() }
      const onData = (e: { sourceId?: string }) => { if (e.sourceId === 'plant-crowns') setTimeout(done, 150) }
      // Never held: a map that keeps loading tiles still gets copied.
      const timer = setTimeout(done, 1500)
      instance.on('sourcedata', onData)
    })
  }

  async function changeViews(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) {
    setSetBusy(true)
    try {
      const data = await api<{ views: PrintView[] }>(`/maps/${mapId}/print_views${path}`, { method, body })
      setViews(data.views)
    } catch (error) {
      console.error(error)
      editor.notify(t('plan_set.error'), 'error')
    } finally {
      setSetBusy(false)
    }
  }

  async function addView(viewTitle: string) {
    await changeViews('', 'POST', { print_view: { title: viewTitle, scale, paper, orientation, center, zone_id: zoneId } })
  }

  // « Voir sur la carte »: the sheet takes the view's paper, scale and zone, and the map its centre.
  function showView(view: PrintView) {
    setPaper(view.paper)
    setOrientation(view.orientation)
    setZoneId(view.zoneId)
    setScaleChoice(view.scale)
    setViewCenter(view.center)
    instance.easeTo({ center: view.center, duration: 300 })
  }

  async function generateSet() {
    if (views.length === 0) return
    setStep({ step: 'map', page: 0, pages: views.length })
    try {
      const entries: PlanSetView[] = views.map((view) => {
        const viewZone = view.zoneId != null ? editor.features.find((f) => f.properties.id === view.zoneId) ?? null : null
        const outside = plantsOutside(editor.features, viewZone)
        const hiddenForView = [...printHiddenIds, ...outside]
        const viewFrame = frameGeometry(view.center, view.scale, pageLayout(view.paper, view.orientation).frame)
        return {
          view,
          hiddenIds: hiddenForView,
          plantList: listFor(viewFrame, hiddenForView),
          legend: legendEntries(editor.features, hiddenLayers, showBoundary, variant?.id ?? null, { kinds: hiddenKinds, ids: [...hiddenIds, ...outside], tag }),
        }
      })
      const sign = signed && signature?.name ? { name: signature.name, logo: await loadLogo(signature.logoUrl) } : null
      await exportPlanSet(instance, {
        title: title.trim() || editor.map.name,
        author: currentUser?.name ?? null,
        areaM2: editor.map.areaM2,
        views: entries,
        base: {
          hiddenLayers, hiddenKinds, hideBoundary: !showBoundary, variant: variant?.id ?? null, tag,
          author: currentUser?.name ?? null, areaM2: editor.map.areaM2, sources: attributions(instance),
        },
        hiddenIds: printHiddenIds,
        legend,
        numbered: withPlantList,
        lists,
        signature: sign,
        colors: signature ? { heading: signature.headingColor, accent: signature.accentColor, text: signature.textColor } : SEMISTO_COLORS,
        footer: signed ? signature?.footer ?? null : null,
        extent: terrainExtent,
      }, (_next, page, pages) => setStep({ step: 'map', page: Math.max(1, page), pages }))
      editor.notify(t('drawing.pdf.done'))
      notePrint(editor.map.id, 'book')
    } catch (error) {
      console.error(error)
      editor.notify(t('drawing.pdf.error'), 'error')
    } finally {
      setStep(null)
    }
  }

  async function generate() {
    if (master) return generateMaster()
    if (set) return generateSet()
    setStep({ step: 'map', page: 1, pages: book ? sheets.length : 1 })
    try {
      await exportPdf(instance, {
        title: title.trim() || editor.map.name,
        paper,
        orientation,
        scale,
        center,
        hiddenLayers,
        hiddenKinds,
        hiddenIds: printHiddenIds,
        hideBoundary: !showBoundary,
        variant: variant?.id ?? null,
        tag,
        author: currentUser?.name ?? null,
        areaM2: editor.map.areaM2,
        legend,
        sources: attributions(instance),
        sheets: book ? sheets : undefined,
        plantList: withPlantList && plantList.length > 0 ? plantList : undefined,
      }, (next, sheet) => setStep({ step: next, page: sheet?.page ?? 1, pages: sheet?.pages ?? 1 }))
      editor.notify(t('drawing.pdf.done'))
      notePrint(editor.map.id, book ? 'book' : 'pdf')
    } catch (error) {
      console.error(error)
      editor.notify(t('drawing.pdf.error'), 'error')
    } finally {
      setStep(null)
    }
  }

  const sheet = (
    <aside
      role="dialog"
      aria-label={t('drawing.pdf.title')}
      className="fixed inset-x-2 bottom-2 z-40 max-h-[75dvh] overflow-y-auto rounded-xl bg-white p-4 shadow-xl ring-1 ring-loam-200 md:inset-x-auto md:bottom-auto md:right-3 md:top-[3.75rem] md:max-h-[calc(100dvh-4.5rem)] md:w-80"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base"><FileText className="h-4 w-4 text-prune-600" />{t('drawing.pdf.title')}</h2>
        <button type="button" onClick={onClose} className="rounded-md p-1 text-loam-500 hover:bg-loam-100" aria-label={t('drawing.toolbar.close')}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 space-y-3">
        <p className="text-sm text-loam-500">{t('drawing.pdf.intro')}</p>
        <div>
          <Segmented
            label={t('drawing.pdf.content')}
            value={kind}
            onChange={(v) => {
              setKind(v)
              const papers = v === 'master' ? MASTER_PAPERS : PAPERS
              if (!papers.includes(paper)) setPaper(papers[0])
            }}
            options={[{ value: 'plan', label: t('drawing.pdf.single') }, { value: 'book', label: t('drawing.pdf.book') }, { value: 'set', label: t('plan_set.option') }, { value: 'master', label: t('master_plan.option') }]}
          />
          {set && <p className="mt-1 text-sm text-loam-500">{t('plan_set.hint')}</p>}
          {master && <p className="mt-1 text-sm text-loam-500">{t('master_plan.hint')}</p>}
          {master && (
            <div className="mt-2">
              <Segmented
                label={t('master_plan.look')}
                value={look}
                onChange={chooseLook}
                options={[{ value: 'plan', label: t('master_plan.look_plan') }, { value: 'watercolor', label: t('master_plan.look_watercolor') }]}
              />
              {look === 'watercolor' && <p className="mt-1 text-sm text-loam-500">{t('master_plan.look_watercolor_hint')}</p>}
            </div>
          )}
          {book && (
            <p className="mt-1 text-sm text-loam-500">
              {sheets.length > 1
                ? t('drawing.pdf.book_hint', { count: sheets.length, layers: sheets.slice(1).map((s) => t(`editor.layers.${s.theme}`).toLowerCase()).join(', ') })
                : t('drawing.pdf.book_empty')}
            </p>
          )}
        </div>
        {locked ? (
          <PlanGate feature="pdf" place={editor.map} canUpgrade={editor.isOwner} />
        ) : (
          <>
            <Field label={t('drawing.pdf.plan_title')}>
              <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Segmented label={t('drawing.pdf.paper')} value={paper} onChange={setPaper} options={(master ? MASTER_PAPERS : PAPERS).map((p) => ({ value: p, label: p }))} />
            <Segmented
              label={t('drawing.pdf.orientation')}
              value={orientation}
              onChange={setOrientation}
              options={[{ value: 'portrait', label: t('drawing.pdf.portrait') }, { value: 'landscape', label: t('drawing.pdf.landscape') }]}
            />
            <Field label={t('drawing.pdf.scale')} hint={scaleChoice === 'fit' && fitted ? t('drawing.pdf.fit_scale', { scale: formatNumber(scale) }) : t('drawing.pdf.move_hint')}>
              <Select value={String(scaleChoice === 'fit' && !fitted ? scale : scaleChoice)} onChange={(e) => setScaleChoice(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}>
                {extent && <option value="fit">{t('drawing.pdf.fit')}</option>}
                {SCALES.map((s) => <option key={s} value={s}>1:{formatNumber(s)}</option>)}
                {/* A view of the set kept at a fitted scale that is not in the list. */}
                {typeof scaleChoice === 'number' && !SCALES.includes(scaleChoice) && <option value={scaleChoice}>1:{formatNumber(scaleChoice)}</option>}
              </Select>
            </Field>
            <p className="text-xs text-loam-500">
              {t('drawing.pdf.extent', { width: formatLength(ground.width), height: formatLength(ground.height) })}
            </p>
            {hasBoundary && (
              <label className="flex items-start gap-2 text-sm text-loam-700">
                <input
                  type="checkbox"
                  checked={withBoundary}
                  onChange={(e) => setWithBoundary(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
                />
                {t('drawing.pdf.include_boundary')}
              </label>
            )}
            {master && (
              <label className="flex items-start gap-2 text-sm text-loam-700">
                <input
                  type="checkbox"
                  checked={growth}
                  onChange={(e) => setGrowth(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
                />
                <span>
                  {t('master_plan.growth')}
                  <span className="block text-loam-500">{t('master_plan.growth_hint_option')}</span>
                </span>
              </label>
            )}
            {!master && plantList.length > 0 && (
              <label className="flex items-start gap-2 text-sm text-loam-700">
                <input
                  type="checkbox"
                  checked={withPlantList}
                  onChange={(e) => setWithPlantList(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
                />
                <span>
                  {t('drawing.pdf.plant_list.option')}
                  <span className="block text-loam-500">{t('drawing.pdf.plant_list.option_hint', { count: plantList.length })}</span>
                </span>
              </label>
            )}
            {editor.canEdit && !master && (
              <label className="flex items-start gap-2 text-sm text-loam-700">
                <input
                  type="checkbox"
                  checked={withNetworks}
                  onChange={(e) => setWithNetworks(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
                />
                {t('drawing.pdf.include_networks')}
              </label>
            )}
            {set && (
              <PlanSetSection
                views={views}
                canEdit={editor.canEdit}
                areas={areas}
                zoneId={zoneId}
                onZone={setZoneId}
                nextTitle={zone ? String(zone.properties.name ?? '').trim() || t('plan_set.default_title', { number: views.length + 1 }) : t('plan_set.default_title', { number: views.length + 1 })}
                onAdd={addView}
                onShow={showView}
                onMove={(view, to) => void changeViews(`/${view.id}`, 'PATCH', { print_view: { position: to } })}
                onRemove={(view) => void changeViews(`/${view.id}`, 'DELETE')}
                busy={setBusy}
              />
            )}
            {set && views.length > 0 && withPlantList && (
              <Segmented
                label={t('plan_set.lists')}
                value={lists}
                onChange={setLists}
                options={(['each', 'summary', 'none'] as const).map((value) => ({ value, label: t(`plan_set.lists_${value}`) }))}
              />
            )}
            {set && signature?.name && (
              <label className="flex items-start gap-2 text-sm text-loam-700">
                <input
                  type="checkbox"
                  checked={signed}
                  onChange={(e) => setSigned(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
                />
                <span>
                  {t('plan_set.sign', { name: signature.name })}
                  <span className="block text-loam-500">{t('plan_set.sign_hint')}</span>
                </span>
              </label>
            )}
            <Button className="w-full" disabled={step != null || (set && views.length === 0)} onClick={() => void generate()}>
              {step
                ? step.pages > 1
                  ? t('drawing.pdf.rendering_sheet', { page: step.page, pages: step.pages })
                  : t(step.step === 'map' ? 'drawing.pdf.rendering' : step.step === 'paint' ? 'master_plan.painting' : 'drawing.pdf.writing')
                : t(set ? 'plan_set.generate' : 'drawing.pdf.generate')}
            </Button>
          </>
        )}
      </div>
    </aside>
  )
  return createPortal(sheet, document.body)
}
