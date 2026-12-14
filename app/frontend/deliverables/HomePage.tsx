// The first page of the client deliverable (a client's review of Lautenne,
// 2026-12-14: « impressed, then lost, not knowing what to read, where, or in
// what order »). It says in a few lines what the file holds and leads the way
// through it, one numbered step at a time, each with what one finds there and
// why it comes at that point: the plan to find one's bearings, the plants,
// the year of the garden, then the documents, the photos and the soil. It
// ends by sending the reader outdoors, phone in hand.
import { ArrowRight, Camera, FileText, FlaskConical, Footprints, Leaf, Map as MapIcon, ShoppingBasket, type LucideIcon } from 'lucide-react'
import { HandNote } from '@/components/ui/HandNote'
import { RowButton } from '@/components/ui/RowButton'
import { formatDate } from '@/collab/time'
import { soilPlaces } from '@/deliverables/SoilPage'
import { formatArea, t } from '@/lib/i18n'
import type { DeliverableProps } from '@/types/collab'

export type HomeStep = 'map' | 'palette' | 'harvest' | 'documents' | 'photos' | 'soil'

const ICONS: Record<HomeStep, LucideIcon> = {
  map: MapIcon, palette: Leaf, harvest: ShoppingBasket, documents: FileText, photos: Camera, soil: FlaskConical,
}

export function HomePage({ props, steps, onGo }: { props: DeliverableProps; steps: HomeStep[]; onGo: (step: HomeStep) => void }) {
  const { map, contents, plants } = props
  const facts: Record<HomeStep, string | null> = {
    map: mapFact(props),
    palette: plants ? paletteFact(plants) : null,
    harvest: null,
    documents: t('deliverables.home.facts.documents', { count: contents.documents.length }),
    photos: photosFact(contents.photos),
    soil: contents.soilSamples.length
      ? t('deliverables.home.facts.soil', { samples: t('deliverables.home.facts.samples', { count: contents.soilSamples.length }), places: t('deliverables.home.facts.places', { count: soilPlaces(contents.soilSamples).length }) })
      : null,
  }
  const located = contents.photos.some((p) => p.lat != null) || contents.soilSamples.some((s) => s.lat != null)
  const firstDocument = contents.documents[0]

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-wide text-loam-500">{t('deliverables.home.kicker')}</p>
        <h2 className="font-serif text-4xl leading-tight text-loam-900 md:text-5xl">{props.title}</h2>
        <p className="text-base text-loam-600">
          {[map.locality, map.areaM2 != null ? formatArea(map.areaM2) : null, props.madeBy ? t('deliverables.page.made_by', { name: props.madeBy }) : null, t('deliverables.page.updated_on', { date: formatDate(props.publishedAt) })].filter(Boolean).join(' · ')}
        </p>
        {props.description ? (
          <blockquote className="max-w-3xl whitespace-pre-line rounded-2xl bg-white p-5 text-lg leading-relaxed text-loam-800 shadow-sm ring-1 ring-loam-900/10">
            {props.description}
          </blockquote>
        ) : (
          <p className="max-w-3xl text-lg leading-relaxed text-loam-800">{t('deliverables.home.intro')}</p>
        )}
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 className="font-serif text-2xl text-loam-900">{t('deliverables.home.path_title')}</h3>
          <HandNote tone="prune" arrow="down" className="hidden md:inline-flex">{t('deliverables.home.path_note')}</HandNote>
        </div>
        <ol className="space-y-3">
          {steps.map((step, index) => {
            const Icon = ICONS[step]
            return (
              <li key={step} className="rounded-2xl bg-white shadow-sm ring-1 ring-loam-900/10">
                <RowButton onClick={() => onGo(step)} className="items-start gap-4 p-4 md:p-5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-prune-600 font-serif text-xl text-white" aria-hidden>{index + 1}</span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex items-center gap-2 font-serif text-xl text-loam-900">
                      <Icon className="h-5 w-5 text-loam-400" aria-hidden />{t(`deliverables.page.nav.${step === 'map' ? 'plan' : step}`)}
                    </span>
                    <span className="block text-base text-loam-700">{t(`deliverables.home.steps.${step}`)}</span>
                    {step === 'documents' && firstDocument && (
                      <span className="block text-sm text-loam-600">{t('deliverables.home.start_with', { title: firstDocument.title })}</span>
                    )}
                    {facts[step] && <span className="block text-sm font-medium text-leaf-800">{facts[step]}</span>}
                  </span>
                  <ArrowRight className="mt-2 h-5 w-5 shrink-0 text-prune-600" aria-hidden />
                </RowButton>
              </li>
            )
          })}
        </ol>
      </section>

      {located && (
        <section className="flex flex-col gap-3 rounded-2xl bg-leaf-50 p-5 ring-1 ring-leaf-900/10 md:flex-row md:items-center md:gap-4">
          <Footprints className="h-7 w-7 shrink-0 text-leaf-700" aria-hidden />
          <div className="flex-1 space-y-1">
            <h3 className="font-serif text-xl text-leaf-900">{t('deliverables.page.outdoors_title')}</h3>
            <p className="text-base text-leaf-900">{t('deliverables.home.outdoors')}</p>
          </div>
        </section>
      )}
    </div>
  )
}

/** « Deux propositions : Verger productif et Jardin-forêt. Fais glisser les années… » */
function mapFact(props: DeliverableProps) {
  const variants = props.variants ?? []
  const parts = [
    variants.length > 1 ? t('deliverables.home.facts.variants', { count: variants.length, names: variants.map((v) => v.name).join(', ') }) : null,
    props.showGrowth ? t('deliverables.home.facts.growth') : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' ') : null
}

function paletteFact(plants: NonNullable<DeliverableProps['plants']>) {
  const existing = plants.groups.find((g) => g.key === 'existing')
  const count = existing?.rows.reduce((sum, row) => sum + row.count, 0) ?? 0
  const parts = [
    count > 0 ? t('deliverables.home.facts.existing', { count }) : null,
    plants.speciesToCome ? t('deliverables.home.facts.species_to_come') : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' ') : null
}

function photosFact(photos: DeliverableProps['contents']['photos']) {
  if (photos.length === 0) return null
  const placed = photos.filter((p) => p.lat != null).length
  return t('deliverables.home.facts.photos', { count: photos.length }) + (placed > 0 ? ` ${t('deliverables.home.facts.placed', { count: placed })}` : '')
}
