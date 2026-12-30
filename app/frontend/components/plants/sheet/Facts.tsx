import type { ReactNode } from 'react'
import { countryNames, formatDecimal, strataLabel, vocab } from '@/components/plants/format'
import { ProvenanceBadge, sourceLabel } from '@/components/plants/ProvenanceBadge'
import { Band } from '@/components/plants/sheet/Band'
import { metresRange } from '@/components/plants/sheet/words'
import { Button } from '@/components/ui/Button'
import { formatNumber, t } from '@/lib/i18n'
import { AUTUMN_COLORS, BARK_COLORS, FLOWER_COLORS, FOLIAGE_TONES, FRUIT_COLORS } from '@/relief/plantLook'
import type { LookTrait, Provenance, SpeciesSheet } from '@/types/plants'

/** The look the 3D gives the plant, with the swatch it paints (relief/plantLook.ts). */
const LOOK_ROWS: { trait: LookTrait; field: string; swatches?: Record<string, string> }[] = [
  { trait: 'foliageTone', field: 'foliage_tone', swatches: FOLIAGE_TONES },
  { trait: 'leafTexture', field: 'leaf_texture' },
  { trait: 'crownDensity', field: 'crown_density' },
  { trait: 'flowerColor', field: 'flower_color', swatches: FLOWER_COLORS },
  { trait: 'fruitColor', field: 'fruit_color', swatches: FRUIT_COLORS },
  { trait: 'barkColor', field: 'bark_color', swatches: BARK_COLORS },
  { trait: 'autumnColor', field: 'autumn_color', swatches: AUTUMN_COLORS },
]

type Fact = { label: string; value: ReactNode | null; provenance?: Provenance; warning?: boolean; /** Its name in « Pas encore renseigné ». */ missing?: string }

const camel = (field: string) => field.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

/** Every value of the sheet, in the words of someone meeting the plant; what is not known is named, not hidden. */
export function Facts({ species: s, sources, onSources }: { species: SpeciesSheet; sources: boolean; onSources: (shown: boolean) => void }) {
  const p = (field: string): Provenance | undefined => s.provenance[camel(field)]
  const one = (facet: string, key: string | null) => (key ? vocab(facet, key) : null)
  const list = (facet: string, keys: string[]) => (keys.length ? keys.map((k) => vocab(facet, k)).join(', ') : null)
  const fact = (field: string, value: ReactNode | null, options: Partial<Fact> = {}): Fact => ({ label: t(`plants.fields.${field}`), value, provenance: p(field), ...options })
  const rating = (v: number | null) => (v == null ? null : <Rating value={v} />)

  const gives = [
    fact('edible_rating', rating(s.edibleRating)),
    fact('edible_parts', list('edible_parts', s.edibleParts)),
    fact('medicinal_rating', rating(s.medicinalRating)),
    fact('eco_services', list('eco_services', s.ecoServices)),
    ...(s.toxicFor.length ? [fact('toxic_for', list('toxic_for', s.toxicFor), { warning: true })] : []),
  ]
  const wants = [
    fact('exposures', list('exposures', s.exposures)),
    fact('soil_moisture', list('soil_moisture', s.soilMoisture)),
    fact('soil_types', list('soil_types', s.soilTypes)),
    fact('soil_ph', list('soil_ph', s.soilPh)),
    fact('soil_richness', one('soil_richness', s.soilRichness)),
    fact('watering_need', rating(s.wateringNeed)),
    fact('hardiness_zone', s.hardinessZone && t('plants.units.zone', { zone: s.hardinessZone })),
    fact('min_temperature_c', s.minTemperatureC == null ? null : t('plants.units.celsius', { value: formatDecimal(s.minTemperatureC) })),
    fact('chill_hours', s.chillHours == null ? null : t('plants.units.chill_hours', { value: formatNumber(s.chillHours) })),
    fact('growing_degree_days', s.growingDegreeDays == null ? null : t('plants.units.degree_days', { value: formatNumber(s.growingDegreeDays) })),
  ]
  // Said once when nothing of its look is its own yet.
  const looks = Object.values(s.look ?? {})
  const lookOfGenus = looks.length > 0 && looks.every((l) => l.indicative)
  const look = LOOK_ROWS.map(({ trait, field, swatches }) => {
    const known = s.look?.[trait]
    const label = known && vocab(field, known.value)
    const swatch = known && swatches?.[known.value]
    return fact(field, label ? (
      <span className="inline-flex items-center gap-2">
        {swatch && <span aria-hidden className="inline-block h-4 w-4 shrink-0 rounded-full ring-1 ring-loam-300" style={{ backgroundColor: swatch }} />}
        {known.indicative && !lookOfGenus ? t('plants.show.look_indicative', { value: label }) : label}
      </span>
    ) : null, known?.indicative ? { provenance: undefined } : {})
  })
  const life = [
    fact('plant_type', one('plant_type', s.plantType)),
    fact('strata', strataLabel(s.strata)),
    fact('height', metresRange(s.heightMinM, s.heightMaxM), { provenance: p('height_max_m') }),
    fact('spread', metresRange(s.spreadMinM, s.spreadMaxM), { provenance: p('spread_max_m') }),
    fact('crown_form', s.crownForm && (s.crownFormIndicative ? t('plants.show.crown_form_indicative', { form: vocab('crown_form', s.crownForm) }) : vocab('crown_form', s.crownForm)),
      s.crownFormIndicative ? { provenance: undefined } : {}),
    fact('foliage_type', one('foliage_type', s.foliageType)),
    fact('life_cycle', one('life_cycle', s.lifeCycle)),
    fact('growth_rate', one('growth_rate', s.growthRate)),
    fact('root_system', one('root_system', s.rootSystem)),
    fact('maturity_years', s.maturityYears == null ? null : t('plants.units.years', { count: s.maturityYears })),
    fact('production_start_year', s.productionStartYear == null ? null : t('plants.units.after_years', { count: s.productionStartYear })),
    fact('fertility', one('fertility', s.fertility)),
  ]
  const origin = [
    { label: t('plant_page.facts.genus'), value: s.genus },
    { label: t('plant_page.facts.other_names'), value: s.commonNames.length > 1 ? s.commonNames.slice(1).join(', ') : null, provenance: p('common_names') },
    fact('native_countries', s.nativeCountries.length ? countryNames(s.nativeCountries) : null, { missing: t('plant_page.facts.native') }),
    ...(s.invasiveCountries.length ? [fact('invasive_countries', countryNames(s.invasiveCountries), { warning: true })] : []),
  ]

  return (
    <Band
      id="fiche"
      title={t('plant_page.facts.title')}
      aside={
        <Button variant="secondary" size="lg" aria-pressed={sources} onClick={() => onSources(!sources)}>
          {t(sources ? 'plant_page.facts.hide_sources' : 'plant_page.facts.show_sources')}
        </Button>
      }
    >
      <SourcesSummary species={s} full={sources} />
      <div className="mt-4 grid gap-x-14 lg:grid-cols-2">
        <div>
          <Group title={t('plant_page.facts.gives')} facts={gives} sources={sources} />
          <Group title={t('plant_page.facts.wants')} facts={wants} sources={sources} />
          <Group title={t('plant_page.facts.look')} facts={look} sources={sources} note={lookOfGenus ? t('plant_page.facts.look_of_genus') : undefined} />
        </div>
        <div>
          <Group title={t('plant_page.facts.life')} facts={life} sources={sources} />
          <Group title={t('plant_page.facts.origin')} facts={origin} sources={sources} />
        </div>
      </div>
    </Band>
  )
}

function Group({ title, facts, sources, note }: { title: string; facts: Fact[]; sources: boolean; note?: string }) {
  const known = facts.filter((f) => f.value != null && f.value !== '')
  const missing = facts.filter((f) => !known.includes(f))
  return (
    <section className="pt-8">
      <h3 className="font-serif text-2xl">{title}</h3>
      {known.length > 0 && (
        <dl className="mt-2">
          {known.map((f) => (
            <div key={f.label} className="grid grid-cols-[minmax(7rem,42%)_1fr] items-baseline gap-3 border-t border-loam-200 py-2.5 text-base">
              <dt lang={document.documentElement.lang} className="min-w-0 break-words text-loam-600 hyphens-auto">{f.label}</dt>
              <dd className={f.warning ? 'font-medium text-clay-700' : 'font-medium text-loam-900'}>
                {f.value}
                {sources && f.provenance && <span className="mt-1 block font-normal"><ProvenanceBadge provenance={f.provenance} large /></span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {note && <p className="border-t border-loam-200 py-2.5 text-base text-loam-600">{note}</p>}
      {missing.length > 0 && (
        <p className="border-t border-loam-200 py-2.5 text-base text-loam-500">{t('plant_page.facts.missing', { list: missing.map((f) => f.missing ?? f.label.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase())).join(', ') })}</p>
      )}
    </section>
  )
}

export function Rating({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span aria-hidden className="inline-flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-3 w-3 rounded-full ${i <= value ? 'bg-leaf-600' : 'bg-loam-200'}`} />)}
      </span>
      {t('plant_page.facts.out_of_five', { value })}
    </span>
  )
}

/** How much of the sheet was checked, always said; where it comes from, on demand. */
function SourcesSummary({ species, full }: { species: SpeciesSheet; full: boolean }) {
  const rows = Object.values(species.provenance)
  const count = (status: string) => rows.filter((r) => r.status === status).length
  const sources = [...new Set(rows.filter((r) => r.status !== 'empty').map((r) => r.source))]
  return (
    <div className="mt-3 text-base text-loam-600">
      <p>{t('plant_page.facts.checked', { sourced: count('sourced'), to_verify: count('to_verify') })}</p>
      {full && (
        <>
          <p className="mt-2 max-w-[48em]">{t('plants.show.sources_intro')}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {sources.map((source) => {
              const license = rows.find((r) => r.source === source)?.license
              return (
                <li key={source} className="rounded-full bg-white px-3 py-1 text-sm text-loam-800 ring-1 ring-loam-200">
                  {t('plants.provenance.source', { source: sourceLabel(source) })}{license && <span className="text-loam-600"> · {license}</span>}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
