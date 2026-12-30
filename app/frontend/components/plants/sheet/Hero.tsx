import { Link } from '@inertiajs/react'
import { ArrowLeft, Maximize2, Plus, Snowflake, Sprout } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { formatDecimal, strataLabel, vocab } from '@/components/plants/format'
import { photoCredit } from '@/components/plants/SpeciesPhoto'
import { SpeciesTags } from '@/components/plants/SpeciesTags'
import { SuggestCorrection, type CorrectionOptions } from '@/components/plants/SuggestCorrection'
import { leadSentences } from '@/components/plants/sheet/words'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/collab/Avatar'
import { t } from '@/lib/i18n'
import { STRATA_COLORS } from '@/map/plants/strata'
import type { PlantContributor, PlantContributors, SpeciesPhoto, SpeciesSheet } from '@/types/plants'

/** The plant met face to face: its name, what it is in a few sentences, who brought it here, and its photo. */
export function Hero({ species: s, name, country, contributors, correction, onAdd, onPhoto, ref }: {
  species: SpeciesSheet
  name: string
  country?: string | null
  contributors: PlantContributors
  correction: CorrectionOptions | null
  onAdd: () => void
  onPhoto: () => void
  ref?: Ref<HTMLElement>
}) {
  const lead = leadSentences(s)
  const invasive = !!country && s.invasiveCountries.includes(country)
  const { addedBy, reviewedBy } = contributors
  return (
    <header ref={ref} className="flex flex-col-reverse bg-paper lg:grid lg:min-h-[min(42rem,calc(100dvh-3.5rem))] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
      <div className="self-center px-4 pb-10 pt-6 max-lg:w-full lg:py-10 lg:pl-[max(1rem,calc((100vw-72rem)/2+1rem))] lg:pr-10">
        <Link href="/plants" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-loam-600 hover:text-loam-900">
          <ArrowLeft className="h-4 w-4" aria-hidden />{t('plants.show.back')}
        </Link>
        <h1 className="mt-2 text-5xl leading-[0.95] tracking-tight text-balance hyphens-auto [overflow-wrap:anywhere] sm:text-6xl xl:text-7xl">{name}</h1>
        <p className="mt-3 text-xl italic text-loam-600">{s.latinName}</p>
        {s.reviewStatus && s.reviewStatus !== 'reviewed' && (
          <p className="mt-4 rounded-2xl bg-humus-50 px-4 py-3 text-base text-humus-800 ring-1 ring-humus-200">
            {t(s.reviewStatus === 'proposed' ? 'plants.proposal.sheet_notice' : 'plants.proposal.sheet_rejected')}
          </p>
        )}
        {lead && <p className="mt-5 max-w-[34em] text-lg leading-relaxed text-loam-900">{lead}</p>}
        {(invasive || s.toxicFor.length > 0) && (
          <p className="mt-3 font-medium text-clay-700">
            {[
              invasive && t('plant_page.lead.warning_invasive'),
              s.toxicFor.length > 0 && t('plant_page.lead.warning_toxic', { list: s.toxicFor.map((k) => vocab('toxic_for', k).toLowerCase()).join(', ') }),
            ].filter(Boolean).join(' ')}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-loam-800">
          <Fact><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: STRATA_COLORS[s.strata] }} />{strataLabel(s.strata)}</Fact>
          <Fact>
            <Snowflake className="h-4 w-4 text-loam-500" aria-hidden />
            {s.hardinessZone ? t('plants.card.zone', { zone: s.hardinessZone }) : t('plants.card.unknown_zone')}
            {s.minTemperatureC != null && <> · {t('plants.units.celsius', { value: formatDecimal(s.minTemperatureC) })}</>}
          </Fact>
          <SpeciesTags species={s} country={country} large />
        </div>
        {addedBy || reviewedBy ? (
          <div className="mt-7 flex flex-wrap gap-x-7 gap-y-4">
            {addedBy && <Person person={addedBy} did={t('plant_page.people.added_by')} />}
            {reviewedBy && <Person person={reviewedBy} did={t('plant_page.people.reviewed_by')} />}
          </div>
        ) : contributors.fromSemisto && <p className="mt-6 text-base text-loam-600">{t('plant_page.people.from_semisto')}</p>}
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={onAdd}><Plus className="h-5 w-5" aria-hidden />{t('plant_page.add.button')}</Button>
          {correction && <SuggestCorrection species={s} options={correction} prominent />}
        </div>
      </div>
      <Picture photo={s.photo} name={name} strata={s.strata} onOpen={onPhoto} />
    </header>
  )
}

const Fact = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 ring-1 ring-loam-200">{children}</span>
)

/** The way to « Merci à », lower on the page, where the rest of their work is told. */
function Person({ person, did }: { person: PlantContributor; did: string }) {
  return (
    <a href="#merci" className="group flex items-center gap-3 rounded-full pr-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-prune-600">
      <Avatar name={person.firstName} url={person.avatarUrl} className="h-14 w-14 text-2xl!" />
      <span className="leading-tight">
        <span className="block text-base text-loam-600">{did}</span>
        <span className="block text-xl font-semibold text-loam-900 underline-offset-4 group-hover:underline">{person.firstName}</span>
      </span>
    </a>
  )
}

function Picture({ photo, name, strata, onOpen }: { photo?: SpeciesPhoto | null; name: string; strata: SpeciesSheet['strata']; onOpen: () => void }) {
  if (!photo) {
    return (
      <div
        className="flex min-h-48 flex-col items-center justify-center gap-3 text-base text-loam-600"
        style={{ background: `color-mix(in srgb, ${STRATA_COLORS[strata]} 18%, var(--color-loam-50))` }}
      >
        <Sprout className="h-12 w-12 opacity-60" aria-hidden />{t('plants.photo.none')}
      </div>
    )
  }
  return (
    <div className="relative h-[44vh] min-h-64 overflow-hidden bg-leaf-900 lg:h-auto">
      <img src={photo.url} alt={t('plants.photo.alt', { name })} decoding="async" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2 sm:inset-x-4 sm:bottom-4">
        <p className="rounded-full bg-loam-950/70 px-3 py-1 text-sm text-white">{photoCredit(photo)}</p>
        <Button variant="secondary" onClick={onOpen} aria-label={t('plant_page.photo.enlarge')} className="min-h-11">
          <Maximize2 className="h-4 w-4" aria-hidden />{t('plant_page.photo.short')}
        </Button>
      </div>
    </div>
  )
}
