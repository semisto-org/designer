import { Link, usePage } from '@inertiajs/react'
import { ArrowRight, BookOpen, CalendarDays, Flower2, Leaf, Ruler, ShieldCheck, Sparkles, Sprout, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { StrataPlate } from '@/components/plants/StrataPlate'
import { CtaBand, Eyebrow, Section, SectionHeading } from '@/components/site/Section'
import { ButtonLink } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { content, tf } from '@/lib/content'
import { localeTag } from '@/lib/locale'
import { sitePath } from '@/lib/sitePaths'
import type { SharedProps } from '@/types'
import type { Strata } from '@/types/plants'

type MonthList = { count: number; names: string[] }

type Props = {
  speciesCount: number
  varietyCount: number
  familyCount: number
  strata: Record<Strata, number>
  month: { number: number; harvest: MonthList; flowering: MonthList }
  arrival: { query: string; species: { name: string; latinName: string; path: string } | null } | null
}

type Item = { title: string; body: string }

// The help guide behind each step of « De la fiche à ton terrain », in the copy's order.
const LAND_HELP = [
  'construire-sa-palette-et-ses-patches',
  'la-coupe-dans-le-temps',
  'planter-puis-observer',
  'identifier-une-plante',
  'suivre-ses-recoltes',
  'partager-ses-plantes-et-les-multiplier',
]
const SHEET_ICONS = [Ruler, Sun, CalendarDays, Leaf, Sprout, ShieldCheck]

const number = (value: number) => value.toLocaleString(localeTag())

/**
 * The plant database for visitors (/plant-database): what the catalogue
 * holds, with its real figures, what a sheet says and how a plant goes from
 * the sheet to one's land. plantes.semisto.org (Semisto's former database,
 * on Notion) leads here; a visitor arriving from one of its pages is told
 * where that plant now lives.
 */
export default function Plants({ speciesCount, varietyCount, familyCount, strata, month, arrival }: Props) {
  const { currentUser } = usePage().props as unknown as SharedProps
  const moved = content<string[]>('site.plants.moved.items')
  const sheet = content<Item[]>('site.plants.sheet.items')
  const steps = content<Item[]>('site.plants.land.steps')
  const monthName = new Date(2000, month.number - 1, 1).toLocaleString(localeTag(), { month: 'long' })
  const actions = (
    <>
      <ButtonLink href="/plants" size="lg">{tf('site.plants.hero.open')}</ButtonLink>
      {!currentUser && <ButtonLink href="/session/new" size="lg" variant="secondary">{tf('site.plants.hero.account')}</ButtonLink>}
    </>
  )

  return (
    <>
      <header className="border-b border-loam-200/70 bg-gradient-to-b from-leaf-50 to-loam-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-12 pt-14 sm:pb-16 sm:pt-20 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div>
            <Eyebrow>{tf('site.plants.hero.eyebrow')}</Eyebrow>
            <h1 className="mt-2 text-balance text-3xl leading-tight tracking-tight sm:text-5xl">{tf('site.plants.hero.title')}</h1>
            <p className="mt-4 text-pretty text-lg leading-relaxed text-loam-600">{tf('site.plants.hero.lead')}</p>
            {arrival && <Arrival arrival={arrival} />}
            <div className="mt-7 flex flex-wrap gap-3">{actions}</div>
            {!currentUser && <p className="mt-3 text-sm text-loam-500">{tf('site.plants.hero.free_note')}</p>}
          </div>
          <Figures speciesCount={speciesCount} varietyCount={varietyCount} familyCount={familyCount} />
        </div>
      </header>

      <Section>
        <div className="max-w-3xl rounded-2xl bg-white p-6 shadow-sm ring-1 ring-loam-200/70 sm:p-8">
          <h2 className="text-xl">{tf('site.plants.moved.title')}</h2>
          <ul className="mt-4 space-y-3">
            {moved.map((item) => (
              <li key={item} className="flex gap-3 text-pretty leading-relaxed text-loam-700">
                <Sprout className="mt-1 h-4 w-4 shrink-0 text-leaf-600" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section tone="white">
        <SectionHeading title={tf('site.plants.strata.title')} intro={tf('site.plants.strata.intro')} />
        <ul className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {(Object.keys(strata) as Strata[]).map((key, index) => (
            <li key={key} className={`rounded-2xl bg-loam-50 p-4 ring-1 ring-loam-200/70 ${index % 2 ? 'sm:translate-y-3' : ''}`}>
              <StrataPlate strata={key} className="mx-auto h-24 w-24" />
              <h3 className="mt-3 font-serif text-lg text-loam-900">{tf(`plants.strata.${key}`)}</h3>
              <p className="mt-1 text-pretty text-sm leading-snug text-loam-500">{tf(`plants.strata_hints.${key}`)}</p>
              <p className="mt-2 text-sm font-medium text-leaf-700">{tf('site.plants.strata.count', { count: strata[key] })}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="leaf">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <SectionHeading eyebrow={tf('site.plants.month.eyebrow')} title={tf('site.plants.month.title', { month: monthName })} />
            <p className="mt-4 max-w-md text-pretty leading-relaxed text-loam-700">{tf('site.plants.month.outside')}</p>
            <HandNote arrow="right" tone="leaf" className="mt-5">{tf('site.plants.month.hand')}</HandNote>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <MonthCard icon={<Sprout className="h-5 w-5" aria-hidden="true" />} title={tf('site.plants.month.harvest')} list={month.harvest} />
            <MonthCard icon={<Flower2 className="h-5 w-5" aria-hidden="true" />} title={tf('site.plants.month.flowering')} list={month.flowering} />
          </div>
        </div>
      </Section>

      <Section>
        <SectionHeading title={tf('site.plants.sheet.title')} intro={tf('site.plants.sheet.intro')} />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sheet.map((item, index) => {
            const Icon = SHEET_ICONS[index] ?? Leaf
            return (
              <li key={item.title} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-loam-200/70">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-prune-100 text-prune-700"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <h3 className="mt-4 text-lg">{item.title}</h3>
                <p className="mt-2 text-pretty text-sm leading-relaxed text-loam-500">{item.body}</p>
              </li>
            )
          })}
        </ul>
        <div className="mt-8 flex flex-col gap-4 rounded-2xl bg-humus-50 p-6 ring-1 ring-humus-100 sm:flex-row sm:items-start sm:p-8">
          <BookOpen className="mt-1 h-6 w-6 shrink-0 text-humus-700" aria-hidden="true" />
          <div className="max-w-3xl">
            <h3 className="text-xl">{tf('site.plants.sources.title')}</h3>
            <p className="mt-2 text-pretty leading-relaxed text-loam-700">{tf('site.plants.sources.body')}</p>
            <Link href={`${sitePath('open_source')}#donnees`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-prune-700 underline decoration-prune-300 underline-offset-4 hover:text-prune-900">
              {tf('site.plants.sources.cta')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Section>

      <Section tone="white">
        <SectionHeading title={tf('site.plants.land.title')} intro={tf('site.plants.land.intro')} />
        <ol className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex flex-col rounded-2xl bg-loam-50 p-6 ring-1 ring-loam-200/70">
              <span className="font-hand text-3xl leading-none text-prune-600">{index + 1}</span>
              <h3 className="mt-3 text-lg">{step.title}</h3>
              <p className="mt-2 flex-1 text-pretty text-sm leading-relaxed text-loam-500">{step.body}</p>
              {LAND_HELP[index] && (
                <Link href={`/help/${LAND_HELP[index]}`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-prune-700 hover:text-prune-900">
                  {tf('site.plants.land.help')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-8 rounded-2xl bg-prune-50 p-6 ring-1 ring-prune-100 sm:p-10 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div>
            <Eyebrow>{tf('site.plants.ai.eyebrow')}</Eyebrow>
            <h2 className="mt-2 text-balance text-2xl leading-tight sm:text-3xl">{tf('site.plants.ai.title')}</h2>
            <p className="mt-3 text-pretty leading-relaxed text-loam-700">{tf('site.plants.ai.body')}</p>
            <ButtonLink href="/help/connecter-son-ia" variant="secondary" className="mt-6">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {tf('site.plants.ai.cta')}
            </ButtonLink>
          </div>
          <blockquote className="-rotate-1 rounded-2xl bg-white p-6 font-hand text-2xl leading-snug text-prune-800 shadow-sm ring-1 ring-prune-100">
            {tf('site.plants.ai.example')}
          </blockquote>
        </div>
      </Section>

      <CtaBand title={tf('site.plants.cta.title')} body={tf('site.plants.cta.body')}>
        <ButtonLink href="/plants" size="lg" variant="leaf">{tf('site.plants.hero.open')}</ButtonLink>
        {!currentUser && <ButtonLink href="/session/new" size="lg" variant="secondary">{tf('site.plants.hero.account')}</ButtonLink>}
      </CtaBand>
    </>
  )
}

/** The catalogue's real figures, as a plate pinned in the notebook. */
function Figures({ speciesCount, varietyCount, familyCount }: { speciesCount: number; varietyCount: number; familyCount: number }) {
  const rows = [
    { value: speciesCount, label: tf('site.plants.hero.species', { count: speciesCount }) },
    { value: varietyCount, label: tf('site.plants.hero.varieties', { count: varietyCount }) },
    { value: familyCount, label: tf('site.plants.hero.families', { count: familyCount }) },
  ].filter((row) => row.value > 0)
  return (
    <figure className="relative mx-auto w-full max-w-sm rotate-1 rounded-2xl bg-white p-6 shadow-md ring-1 ring-loam-200/70">
      <div className="flex items-end justify-center gap-1" aria-hidden="true">
        <StrataPlate strata="canopy" className="h-24 w-24" />
        <StrataPlate strata="shrub" className="h-16 w-16" />
        <StrataPlate strata="herbaceous" className="h-12 w-12" />
      </div>
      <figcaption className="mt-3 text-center text-sm font-semibold lowercase tracking-[0.12em] text-prune-600">{tf('site.plants.hero.plate_label')}</figcaption>
      <dl className="mt-4 divide-y divide-loam-100">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-loam-600">{row.label}</dt>
            <dd className="font-serif text-3xl text-loam-900">{number(row.value)}</dd>
          </div>
        ))}
      </dl>
      <HandNote tone="leaf" className="mt-3">{tf('site.plants.hero.hand')}</HandNote>
    </figure>
  )
}

/** For a visitor coming from a page of plantes.semisto.org: where that plant lives now. */
function Arrival({ arrival }: { arrival: NonNullable<Props['arrival']> }) {
  const { query, species } = arrival
  return (
    <div className="mt-6 rounded-2xl bg-humus-50 p-5 ring-1 ring-humus-100">
      <p className="text-pretty text-loam-800">{tf(species ? 'site.plants.arrival.found' : 'site.plants.arrival.missing', { query })}</p>
      <Link
        href={species ? species.path : `/plants?q=${encodeURIComponent(query)}`}
        className="mt-3 inline-flex items-center gap-1.5 font-medium text-prune-700 underline decoration-prune-300 underline-offset-4 hover:text-prune-900"
      >
        {species ? tf('site.plants.arrival.open', { name: species.name }) : tf('site.plants.arrival.search', { query })}
        {species && species.name !== species.latinName && <span className="font-normal text-loam-500">({species.latinName})</span>}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  )
}

function MonthCard({ icon, title, list }: { icon: ReactNode; title: string; list: MonthList }) {
  const rest = list.count - list.names.length
  return (
    <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-leaf-100">
      <div className="flex items-center gap-2 text-leaf-700">
        {icon}
        <h3 className="font-sans text-base font-semibold">{title}</h3>
      </div>
      <p className="mt-1 text-sm text-loam-500">{tf('site.plants.month.count', { count: list.count })}</p>
      {list.names.length > 0 ? (
        <ul className="mt-4 space-y-1.5 text-loam-800">
          {list.names.map((name) => <li key={name} className="first-letter:uppercase">{name}</li>)}
          {rest > 0 && <li className="text-sm text-loam-500">{tf('site.plants.month.more', { count: rest })}</li>}
        </ul>
      ) : (
        <p className="mt-4 text-pretty text-sm text-loam-500">{tf('site.plants.month.empty')}</p>
      )}
    </div>
  )
}
