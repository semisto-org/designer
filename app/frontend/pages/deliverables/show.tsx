import { Head, Link } from '@inertiajs/react'
import type { Situation } from '@/public_maps/situation'
import clsx from 'clsx'
import { Box, Camera, Download, ExternalLink, FileText, FlaskConical, Footprints, House, Leaf, Lock, Map as MapIcon, Play, ShoppingBasket } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Logo } from '@/components/Logo'
import { HandNote } from '@/components/ui/HandNote'
import { Pill } from '@/components/ui/Pill'
import { formatDate } from '@/collab/time'
import { DocumentIcon } from '@/documents/DocumentIcon'
import { HomePage, type HomeStep } from '@/deliverables/HomePage'
import { PhotoViewer } from '@/deliverables/PhotoViewer'
import { SoilPage } from '@/deliverables/SoilPage'
import { HarvestPage, PalettePage, PlantSheet, type PlantFocus } from '@/deliverables/PlantPages'
import { PointsLayer, flyTo, type PointPick } from '@/deliverables/PointsLayer'
import { track } from '@/lib/analytics'
import { formatArea, t } from '@/lib/i18n'
import { useMapInstance } from '@/map/MapContext'
import { PublicMapView } from '@/public_maps/PublicMapView'
import type { DeliverableDocument, DeliverablePhoto, DeliverableProps, DeliverableSoilSample } from '@/types/collab'
import type { DocumentKind } from '@/types/documents'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { localeTag } from '@/lib/locale'

/**
 * The client deliverable (/livrable/:token): the project's whole file, read
 * like the last pages of a field notebook, one page at a time (Michael,
 * 2026-12-01). It opens on « Bienvenue », which says what the file holds and
 * in what order to read it (a client's review, 2026-12-14); then the plan,
 * full screen; the plant palette and the harvest
 * calendar of the plants it shows; then the documents, photos, videos and
 * soil analyses the team marked for the client, read live. The plan stays
 * mounted under the other pages, so that « Voir sur le plan » flies there at
 * once. A numbered plant opens its sheet (this plant, its variety, its
 * species); so does a line of the palette or the calendar.
 */
const PAGES = ['home', 'map', 'palette', 'harvest', 'documents', 'photos', 'soil'] as const
type Page = (typeof PAGES)[number]
// The addresses of the one-page deliverable (#plan, #sol) still open the right page.
const OLD_ANCHORS: Record<string, Page> = { plan: 'map', sol: 'soil' }

function pageOf(hash: string): Page {
  const id = hash.replace(/^#/, '').split('/')[0]
  return (PAGES as readonly string[]).includes(id) ? (id as Page) : OLD_ANCHORS[id] ?? 'home'
}

/** The soil point a page address names (#soil/12), or null. */
function soilOf(hash: string): number | null {
  const match = hash.match(/^#soil\/(\d+)$/)
  return match ? Number(match[1]) : null
}

export default function DeliverableShow(props: DeliverableProps) {
  const { map, contents, plants } = props
  const [openPhoto, setOpenPhoto] = useState<number | null>(null)
  // The photo left pinned at its dot on the plan by « Voir sur le plan ».
  const [pinnedPhoto, setPinnedPhoto] = useState<number | null>(null)
  const unpin = useCallback(() => setPinnedPhoto(null), [])
  const [plan, setPlan] = useState<MapLibreMap | null>(null)
  // The variant the plan is showing, so that the 3D view and the plant pages open on it.
  const [variantId, setVariantId] = useState<number | null>(() => props.variants?.[0]?.id ?? null)
  const [situation, setSituation] = useState<Situation>('project')
  const [focus, setFocus] = useState<PlantFocus | null>(null)
  const [page, setPage] = useState<Page>(() => (typeof window === 'undefined' ? 'home' : pageOf(window.location.hash)))
  const [soilId, setSoilId] = useState<number | null>(() => (typeof window === 'undefined' ? null : soilOf(window.location.hash)))

  useEffect(() => { track('deliverable_view') }, [])
  useEffect(() => {
    const onHash = () => {
      setPage(pageOf(window.location.hash))
      setSoilId(soilOf(window.location.hash))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = useCallback((next: Page, soil: number | null = null) => {
    const hash = next === 'home' ? '' : soil != null ? `#${next}/${soil}` : `#${next}`
    if (window.location.hash !== hash) window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${hash}`)
    setPage(next)
    setSoilId(soil)
    document.getElementById('deliverable-page')?.scrollTo({ top: 0 })
  }, [])

  const showOnPlan = useCallback((lng: number | null, lat: number | null) => {
    go('map')
    flyTo(plan, lng, lat)
  }, [plan, go])

  const onPick = useCallback((pick: PointPick) => {
    if (pick.kind === 'photo') setOpenPhoto(pick.id)
    else {
      go('soil', pick.id)
    }
  }, [go])

  const onPlant = useCallback((id: number) => {
    const plant = props.growth?.plants.find((p) => p.id === id)
    if (!plant) return
    const feature = props.features?.features.find((f) => f.properties?.id === id)
    setFocus({ kind: 'plant', plant, ownName: ownPlantName(feature?.properties?.name, plant.number, plant.name) })
  }, [props.growth, props.features])

  const hasPlants = plants != null && plants.groups.length > 0
  const hasHarvest = hasPlants && plants.groups.some((g) => g.rows.some((r) => r.harvestMonths.length > 0))
  const pages = ([
    { id: 'home', label: t('deliverables.page.nav.home'), icon: House, shown: true },
    { id: 'map', label: t('deliverables.page.nav.plan'), icon: MapIcon, shown: true },
    { id: 'palette', label: t('deliverables.page.nav.palette'), icon: Leaf, shown: hasPlants },
    { id: 'harvest', label: t('deliverables.page.nav.harvest'), icon: ShoppingBasket, shown: hasHarvest },
    { id: 'documents', label: t('deliverables.page.nav.documents'), icon: FileText, shown: contents.documents.length > 0 },
    { id: 'photos', label: t('deliverables.page.nav.photos'), icon: Camera, shown: contents.photos.length > 0 },
    { id: 'soil', label: t('deliverables.page.nav.soil'), icon: FlaskConical, shown: contents.soilSamples.length > 0 },
  ] as const).filter((p) => p.shown)
  const current: Page = pages.some((p) => p.id === page) ? page : 'home'
  const steps = pages.map((p) => p.id).filter((id): id is HomeStep => id !== 'home')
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
                href={p.id === 'home' ? '#' : `#${p.id}`}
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
          <PointsLayer photos={contents.photos} samples={contents.soilSamples} onPick={onPick} pinnedPhotoId={pinnedPhoto} onUnpin={unpin} />
          <MapHandle onMap={setPlan} />
        </PublicMapView>
        </div>

        {current !== 'map' && (
          <div id="deliverable-page" className="absolute inset-0 z-30 overflow-y-auto bg-loam-50">
            <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
              {current === 'home' && <HomePage props={props} steps={steps} onGo={(step) => go(step)} />}
              {current === 'palette' && plants && <PalettePage plants={plants} variantId={variantId} onOpen={(row) => setFocus({ kind: 'row', row })} />}
              {current === 'harvest' && plants && <HarvestPage plants={plants} variantId={variantId} onOpen={(row) => setFocus({ kind: 'row', row })} path={props.path} title={props.title} tasks={props.tasks ?? { canCreate: false }} />}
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
                <SoilPage
                  samples={contents.soilSamples}
                  selectedId={soilId}
                  onSelect={(id) => go('soil', id)}
                  onShow={(sample) => showOnPlan(sample.lng, sample.lat)}
                  onPhoto={setOpenPhoto}
                  outdoors={outdoors}
                />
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
        onLocate={(photo) => { setPinnedPhoto(photo.id); showOnPlan(photo.lng, photo.lat) }}
      />
    </div>
  )
}

/**
 * The name the team gave a plant on the plan, without the number it repeats
 * (« 5 Cerisier Tardif de Schneider » → « Cerisier Tardif de Schneider »);
 * null when it only says its species again. Twin of Deliverable::Plants#own_name.
 */
function ownPlantName(raw: unknown, number: string | number | null | undefined, speciesName: string | null) {
  let name = typeof raw === 'string' ? raw.trim() : ''
  if (number != null && String(number) !== '') {
    const n = String(number).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    name = name.replace(new RegExp(`^${n}(?:\\s*[-–—·.:]\\s*|\\s+)`), '')
  }
  const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!name || (speciesName && plain(name) === plain(speciesName))) return null
  return name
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

/** The 3D view's address, opening on what the plan is showing: the land today or a variant. */
function reliefHref(path: string, view: number | 'existant' | null) {
  return view == null ? path : `${path}?variante=${view}`
}
