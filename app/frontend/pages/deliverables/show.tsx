import { Head, Link } from '@inertiajs/react'
import type { Situation } from '@/public_maps/situation'
import clsx from 'clsx'
import { Box, Camera, Download, ExternalLink, FileText, FlaskConical, Footprints, Leaf, Lock, Map as MapIcon, MapPin, Play, ShoppingBasket } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Logo } from '@/components/Logo'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { Pill } from '@/components/ui/Pill'
import { formatDate } from '@/collab/time'
import { DocumentIcon } from '@/documents/DocumentIcon'
import { PhotoViewer } from '@/deliverables/PhotoViewer'
import { HarvestPage, PalettePage, PlantSheet, type PlantFocus } from '@/deliverables/PlantPages'
import { PointsLayer, flyTo, type PointPick } from '@/deliverables/PointsLayer'
import { track } from '@/lib/analytics'
import { formatArea, t } from '@/lib/i18n'
import { useMapInstance } from '@/map/MapContext'
import SampleReading from '@/map/soil/SampleReading'
import { formatValue } from '@/map/soil/format'
import { PublicMapView } from '@/public_maps/PublicMapView'
import type { DeliverableDocument, DeliverablePhoto, DeliverableProps, DeliverableSoilSample } from '@/types/collab'
import type { DocumentKind } from '@/types/documents'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { localeTag } from '@/lib/locale'

/**
 * The client deliverable (/livrable/:token): the project's whole file, read
 * like the last pages of a field notebook, one page at a time (Michael,
 * 2026-12-01): the plan, full screen; the plant palette and the harvest
 * calendar of the plants it shows; then the documents, photos, videos and
 * soil analyses the team marked for the client, read live. The plan stays
 * mounted under the other pages, so that « Voir sur le plan » flies there at
 * once. A numbered plant opens its sheet (this plant, its variety, its
 * species); so does a line of the palette or the calendar.
 */
const PAGES = ['map', 'palette', 'harvest', 'documents', 'photos', 'soil'] as const
type Page = (typeof PAGES)[number]
// The addresses of the one-page deliverable (#plan, #sol) still open the right page.
const OLD_ANCHORS: Record<string, Page> = { plan: 'map', sol: 'soil' }

function pageOf(hash: string): Page {
  const id = hash.replace(/^#/, '')
  return (PAGES as readonly string[]).includes(id) ? (id as Page) : OLD_ANCHORS[id] ?? 'map'
}

export default function DeliverableShow(props: DeliverableProps) {
  const { map, contents, plants } = props
  const [openPhoto, setOpenPhoto] = useState<number | null>(null)
  const [plan, setPlan] = useState<MapLibreMap | null>(null)
  // The variant the plan is showing, so that the 3D view and the plant pages open on it.
  const [variantId, setVariantId] = useState<number | null>(() => props.variants?.[0]?.id ?? null)
  const [situation, setSituation] = useState<Situation>('project')
  const [focus, setFocus] = useState<PlantFocus | null>(null)
  const [page, setPage] = useState<Page>(() => (typeof window === 'undefined' ? 'map' : pageOf(window.location.hash)))

  useEffect(() => { track('deliverable_view') }, [])
  useEffect(() => {
    const onHash = () => setPage(pageOf(window.location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = useCallback((next: Page) => {
    const hash = next === 'map' ? '' : `#${next}`
    if (window.location.hash !== hash) window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${hash}`)
    setPage(next)
  }, [])

  const showOnPlan = useCallback((lng: number | null, lat: number | null) => {
    go('map')
    flyTo(plan, lng, lat)
  }, [plan, go])

  const onPick = useCallback((pick: PointPick) => {
    if (pick.kind === 'photo') setOpenPhoto(pick.id)
    else {
      go('soil')
      window.setTimeout(() => document.getElementById(`sol-${pick.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    }
  }, [go])

  const onPlant = useCallback((id: number) => {
    const plant = props.growth?.plants.find((p) => p.id === id)
    if (plant) setFocus({ kind: 'plant', plant })
  }, [props.growth])

  const hasPlants = plants != null && plants.groups.length > 0
  const hasHarvest = hasPlants && plants.groups.some((g) => g.rows.some((r) => r.harvestMonths.length > 0))
  const pages = ([
    { id: 'map', label: t('deliverables.page.nav.plan'), icon: MapIcon, shown: true },
    { id: 'palette', label: t('deliverables.page.nav.palette'), icon: Leaf, shown: hasPlants },
    { id: 'harvest', label: t('deliverables.page.nav.harvest'), icon: ShoppingBasket, shown: hasHarvest },
    { id: 'documents', label: t('deliverables.page.nav.documents'), icon: FileText, shown: contents.documents.length > 0 },
    { id: 'photos', label: t('deliverables.page.nav.photos'), icon: Camera, shown: contents.photos.length > 0 },
    { id: 'soil', label: t('deliverables.page.nav.soil'), icon: FlaskConical, shown: contents.soilSamples.length > 0 },
  ] as const).filter((p) => p.shown)
  const current: Page = pages.some((p) => p.id === page) ? page : 'map'
  const located = contents.photos.some((p) => p.lat != null) || contents.soilSamples.some((s) => s.lat != null)
  const outdoors = located && (
    <div className="flex flex-col gap-2 rounded-2xl bg-leaf-50 p-4 md:flex-row md:items-center md:gap-4">
      <Footprints className="h-6 w-6 shrink-0 text-leaf-700" aria-hidden />
      <div className="flex-1">
        <h3 className="font-medium text-leaf-900">{t('deliverables.page.outdoors_title')}</h3>
        <p className="text-sm text-leaf-800">{t('deliverables.page.outdoors')}</p>
      </div>
      <HandNote tone="leaf" className="hidden md:inline-flex">{t('deliverables.page.outdoors_note')}</HandNote>
    </div>
  )

  return (
    <div className="flex h-dvh flex-col bg-loam-50 text-loam-900">
      <Head title={props.title}>
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      <header className="z-20 shrink-0 border-b border-loam-200 bg-white">
        <div className="flex items-center gap-3 px-4 py-2">
          <Logo className="h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <h1 className="truncate font-serif text-xl leading-tight">{props.title}</h1>
            <p className="hidden truncate text-sm text-loam-500 sm:block">
              {[map.locality, map.areaM2 != null ? formatArea(map.areaM2) : null, t('deliverables.page.updated_on', { date: formatDate(props.publishedAt) }), props.madeBy ? t('deliverables.page.made_by', { name: props.madeBy }) : null].filter(Boolean).join(' · ')}
            </p>
          </div>
          <span className="ml-auto" />
          {props.reliefPath && current === 'map' && (
            <Link href={reliefHref(props.reliefPath, situation === 'today' ? 'existant' : variantId)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-prune-700 ring-[1.5px] ring-inset ring-prune-600 hover:bg-prune-600 hover:text-white">
              <Box className="h-4 w-4" aria-hidden />{t('deliverables.page.open_3d')}
            </Link>
          )}
          <span title={t('deliverables.page.private_hint')} className="hidden sm:inline-flex">
            <Pill tone="prune" icon={<Lock aria-hidden />}>{t('deliverables.page.private')}</Pill>
          </span>
        </div>
        {pages.length > 1 && (
          <nav className="flex gap-1 overflow-x-auto px-3" aria-label={t('deliverables.page.kicker')}>
            {pages.map((p) => (
              <a
                key={p.id}
                href={p.id === 'map' ? '#map' : `#${p.id}`}
                onClick={(e) => { e.preventDefault(); go(p.id) }}
                aria-current={current === p.id ? 'page' : undefined}
                className={clsx(
                  '-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium',
                  current === p.id ? 'border-prune-600 text-prune-700' : 'border-transparent text-loam-600 hover:border-loam-300 hover:text-loam-900',
                )}
              >
                <p.icon className="h-4 w-4" aria-hidden />{p.label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main className="relative min-h-0 flex-1">
        {/* Under the other pages the plan stays mounted, out of reach of the keyboard and screen readers. */}
        <div className="absolute inset-0" inert={current !== 'map'}>
        <PublicMapView
          {...props}
          onVariant={setVariantId}
          onSituation={setSituation}
          onPlant={onPlant}
          clientView
          className="absolute inset-0"
        >
          <PointsLayer photos={contents.photos} samples={contents.soilSamples} onPick={onPick} />
          <MapHandle onMap={setPlan} />
        </PublicMapView>
        </div>

        {current !== 'map' && (
          <div className="absolute inset-0 z-30 overflow-y-auto bg-loam-50">
            <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
              {current === 'palette' && plants && <PalettePage plants={plants} variantId={variantId} onOpen={(row) => setFocus({ kind: 'row', row })} />}
              {current === 'harvest' && plants && <HarvestPage plants={plants} variantId={variantId} onOpen={(row) => setFocus({ kind: 'row', row })} />}
              {current === 'documents' && <Documents documents={contents.documents} />}
              {current === 'photos' && (
                <section className="space-y-4">
                  <h2 className="flex items-center gap-2 font-serif text-3xl"><Camera className="h-7 w-7 text-loam-400" aria-hidden />{t('deliverables.page.photos_title')}</h2>
                  {outdoors}
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {contents.photos.map((photo) => (
                      <li key={photo.id}><PhotoTile photo={photo} onOpen={() => setOpenPhoto(photo.id)} /></li>
                    ))}
                  </ul>
                </section>
              )}
              {current === 'soil' && (
                <section className="space-y-4">
                  <h2 className="flex items-center gap-2 font-serif text-3xl"><FlaskConical className="h-7 w-7 text-loam-400" aria-hidden />{t('deliverables.page.soil_title')}</h2>
                  {outdoors}
                  <div className="grid gap-4 md:grid-cols-2">
                    {contents.soilSamples.map((sample) => (
                      <SoilCard key={sample.id} sample={sample} onShow={() => showOnPlan(sample.lng, sample.lat)} onPhoto={setOpenPhoto} />
                    ))}
                  </div>
                </section>
              )}
            </div>
            <footer className="border-t border-loam-200 bg-white">
              <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-sm text-loam-500">
                <span>{t('deliverables.page.private_hint')}</span>
                <a href="/" className="font-medium text-prune-700 hover:underline">{t('deliverables.page.footer')}</a>
              </div>
            </footer>
          </div>
        )}
      </main>

      <PlantSheet focus={focus} plants={plants} onClose={() => setFocus(null)} />
      <PhotoViewer
        photos={allPhotos(contents.photos, contents.soilSamples)}
        openId={openPhoto}
        onOpen={setOpenPhoto}
        onLocate={(photo) => showOnPlan(photo.lng, photo.lat)}
      />
    </div>
  )
}

/** Hands the plan's MapLibre instance to the page, for « Voir sur le plan ». */
function MapHandle({ onMap }: { onMap: (map: MapLibreMap | null) => void }) {
  const map = useMapInstance()
  useEffect(() => { onMap(map) }, [map, onMap])
  return null
}

/** The marked photos first, then those of the soil points, each once. */
function allPhotos(photos: DeliverablePhoto[], samples: DeliverableSoilSample[]) {
  const seen = new Set(photos.map((p) => p.id))
  const extra = samples.flatMap((s) => s.photos).filter((p) => !seen.has(p.id) && (seen.add(p.id), true))
  return [...photos, ...extra]
}

function Documents({ documents }: { documents: DeliverableDocument[] }) {
  // Grouped by their first tag, the shelves of the team's library.
  const shelves = useMemo(() => {
    const groups = new Map<string, DeliverableDocument[]>()
    for (const doc of documents) {
      const key = doc.tags[0] ?? ''
      groups.set(key, [...(groups.get(key) ?? []), doc])
    }
    return [...groups.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, localeTag())))
  }, [documents])

  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 font-serif text-3xl"><FileText className="h-7 w-7 text-loam-400" aria-hidden />{t('deliverables.page.documents_title')}</h2>
      {shelves.map(([tag, docs]) => (
        <div key={tag || 'untagged'} className="space-y-2">
          {shelves.length > 1 && <h3 className="text-sm font-medium text-loam-600">{tag || t('deliverables.page.untagged')}</h3>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {docs.map((doc) => <li key={doc.id}><DocumentCard doc={doc} /></li>)}
          </ul>
        </div>
      ))}
    </section>
  )
}

function DocumentCard({ doc }: { doc: DeliverableDocument }) {
  const [broken, setBroken] = useState(false)
  const href = doc.previewUrl ?? doc.downloadUrl
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-loam-900/10">
      <a href={href} target={doc.previewUrl ? '_blank' : undefined} rel="noopener" className="relative block aspect-[4/3] overflow-hidden border-b border-loam-900/5 bg-loam-100">
        {doc.thumbUrl && !broken ? (
          <img src={doc.thumbUrl} alt="" loading="lazy" onError={() => setBroken(true)}
            className={doc.preview === 'image' ? 'h-full w-full object-cover' : 'h-full w-full object-contain object-top p-3 drop-shadow'} />
        ) : (
          <span className="grid h-full place-items-center"><DocumentIcon kind={doc.kind as DocumentKind} filename={doc.filename} className="h-14 w-14" /></span>
        )}
      </a>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="line-clamp-2 break-words text-sm font-medium text-loam-900">{doc.title}</p>
        {doc.description && <p className="line-clamp-3 text-sm text-loam-600">{doc.description}</p>}
        <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1">
          {doc.previewUrl && (
            <a href={doc.previewUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-medium text-prune-700 hover:underline">
              <ExternalLink className="h-4 w-4" aria-hidden />{t('deliverables.page.open')}
            </a>
          )}
          <a href={doc.downloadUrl} className="inline-flex items-center gap-1 text-sm font-medium text-prune-700 hover:underline">
            <Download className="h-4 w-4" aria-hidden />{t('deliverables.page.download')}
          </a>
        </div>
      </div>
    </div>
  )
}

function PhotoTile({ photo, onOpen }: { photo: DeliverablePhoto; onOpen: () => void }) {
  return (
    <a
      href={photo.largeUrl}
      onClick={(e) => { e.preventDefault(); onOpen() }}
      className="group block overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-loam-900/10 focus-visible:outline-2 focus-visible:outline-prune-500"
    >
      <span className="relative block aspect-[4/3] overflow-hidden bg-loam-100">
        <img src={photo.thumbUrl} alt={photo.caption ?? ''} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
        {photo.kind === 'video' && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="rounded-full bg-black/55 p-3 text-white"><Play className="h-5 w-5" aria-label={t('deliverables.page.video')} /></span>
          </span>
        )}
      </span>
      {(photo.caption || photo.takenAt) && (
        <span className="block p-2.5">
          {photo.caption && <span className="line-clamp-2 block text-sm text-loam-800">{photo.caption}</span>}
          {photo.takenAt && <span className="block text-sm text-loam-500">{formatDate(photo.takenAt)}</span>}
        </span>
      )}
    </a>
  )
}

function SoilCard({ sample, onShow, onPhoto }: { sample: DeliverableSoilSample; onShow: () => void; onPhoto: (id: number) => void }) {
  return (
    <article id={`sol-${sample.id}`} className="scroll-mt-28 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10">
      <header className="space-y-1">
        <h3 className="font-serif text-xl text-loam-900">{sample.label}</h3>
        <p className="text-sm text-loam-600">
          {sample.depthFromCm != null && sample.depthToCm != null && t('deliverables.page.soil_depth', { from: sample.depthFromCm, to: sample.depthToCm })}
          {sample.sampledOn && ` ${t('deliverables.page.soil_sampled_on', { date: formatDate(sample.sampledOn) })}`}
          {sample.lab && <><br />{t('deliverables.page.soil_lab', { lab: sample.lab })}</>}
        </p>
      </header>
      {sample.photos.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto">
          {sample.photos.map((photo) => (
            <li key={photo.id} className="shrink-0">
              <a href={photo.largeUrl} onClick={(e) => { e.preventDefault(); onPhoto(photo.id) }} className="block h-20 w-24 overflow-hidden rounded-lg bg-loam-100">
                <img src={photo.thumbUrl} alt={photo.caption ?? ''} loading="lazy" className="h-full w-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {sample.interpretation ? (
        <SampleReading reading={sample.interpretation} />
      ) : Object.keys(sample.results).length > 0 ? (
        <ul className="space-y-1 text-sm">
          {Object.entries(sample.results).map(([key, value]) => (
            <li key={key}><span className="font-medium">{t(`soil.fields.${key}.name`)}</span> {formatValue(value)}</li>
          ))}
        </ul>
      ) : null}
      {sample.otherResults.length > 0 && (
        <div>
          <h4 className="text-sm font-medium text-loam-700">{t('deliverables.page.soil_other')}</h4>
          <ul className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm text-loam-700">
            {sample.otherResults.map((r, i) => <li key={i}>{r.name} : {r.value}{r.unit ? ` ${r.unit}` : ''}</li>)}
          </ul>
        </div>
      )}
      <footer className="flex flex-wrap gap-2 border-t border-loam-100 pt-3">
        {sample.reports.map((report) => (
          <a key={report.url} href={report.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-prune-700 ring-[1.5px] ring-inset ring-prune-600 hover:bg-prune-600 hover:text-white">
            <FileText className="h-4 w-4" aria-hidden />{t('deliverables.page.soil_report')}
          </a>
        ))}
        {sample.lng != null && sample.lat != null && (
          <Button variant="ghost" size="sm" onClick={onShow}><MapPin className="h-4 w-4" aria-hidden />{t('deliverables.page.soil_on_plan')}</Button>
        )}
      </footer>
    </article>
  )
}

/** The 3D view's address, opening on what the plan is showing: the land today or a variant. */
function reliefHref(path: string, view: number | 'existant' | null) {
  return view == null ? path : `${path}?variante=${view}`
}
