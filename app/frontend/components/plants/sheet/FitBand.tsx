import { router } from '@inertiajs/react'
import { Footprints } from 'lucide-react'
import { vocab } from '@/components/plants/format'
import { Band } from '@/components/plants/sheet/Band'
import { ButtonLink } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { Pill, type PillTone } from '@/components/ui/Pill'
import { t } from '@/lib/i18n'
import type { FitCriterion, FitCriterionKey, FitStatus, SpeciesOnMyMap, SpeciesSheet } from '@/types/plants'

const TONES: Record<FitStatus, PillTone> = { fits: 'leaf', partial: 'humus', misfit: 'clay', unknown: 'neutral' }
const FACETS: Record<Exclude<FitCriterionKey, 'hardiness'>, string> = { exposure: 'exposures', moisture: 'soil_moisture', soil_type: 'soil_types', ph: 'soil_ph' }

function heading(fit: SpeciesOnMyMap): string {
  if (fit.excludedBy) return 'excluded'
  if (fit.criteria.length === 0) return 'silent'
  if (fit.tier === 'fits') return 'good'
  return fit.tier === 'unknowns' ? 'unsure' : 'hard'
}

function said(key: FitCriterionKey, values: (string | number)[]): string {
  return values.map((v) => (key === 'hardiness' ? t('plants.units.zone', { zone: v }) : vocab(FACETS[key], String(v)))).join(', ').toLowerCase()
}

function plantValues(s: SpeciesSheet, key: FitCriterionKey): (string | number)[] {
  switch (key) {
    case 'hardiness': return s.hardinessZone ? [s.hardinessZone] : []
    case 'exposure': return s.exposures
    case 'moisture': return s.soilMoisture
    case 'soil_type': return s.soilTypes
    case 'ph': return s.soilPh
  }
}

/** « Chez toi »: the plant against one of the person's own maps, one verdict per criterion, never a score. */
export function FitBand({ species, fit }: { species: SpeciesSheet; fit: SpeciesOnMyMap | null }) {
  const title = t(`plant_page.fit.title.${fit ? heading(fit) : 'no_map'}`)
  return (
    <Band
      id="jardin"
      title={title}
      className="mt-16 bg-humus-100 py-14 sm:mt-20"
      aside={fit && fit.maps.length > 1 && (
        <Field label={t('plant_page.fit.choose')} className="w-full sm:w-72">
          <Select
            value={fit.map.id}
            className="min-h-11 text-base!"
            onChange={(e) => router.get(`/plants/${species.id}`, { map: e.target.value }, { only: ['fit'], preserveState: true, preserveScroll: true, replace: true })}
          >
            {fit.maps.map((map) => <option key={map.id} value={map.id}>{map.name}</option>)}
          </Select>
        </Field>
      )}
    >
      {!fit ? (
        <div className="mt-3 text-lg text-humus-900">
          <p className="max-w-[40em]">{t('plant_page.fit.no_map')}</p>
          <ButtonLink href="/maps/new" size="lg" className="mt-5">{t('plant_page.add.new_map')}</ButtonLink>
        </div>
      ) : (
        <div className="text-humus-900">
          {fit.excludedBy && <p className="mt-3 max-w-[40em] text-lg font-medium">{t(`plant_page.fit.excluded.${fit.excludedBy}`)}</p>}
          {fit.criteria.length === 0 ? (
            <>
              <p className="mt-3 max-w-[40em] text-lg">{t('plant_page.fit.silent', { map: fit.map.name })}</p>
              <ButtonLink href={`/maps/${fit.map.id}/project`} variant="secondary" size="lg" className="mt-5">{t('plant_page.fit.sheet')}</ButtonLink>
            </>
          ) : (
            <>
              <p className="mt-3 text-lg">{t('plant_page.fit.compared', { map: fit.map.name })}</p>
              <ul className="mt-7 grid gap-x-7 gap-y-6 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
                {fit.criteria.map((criterion) => <Criterion key={criterion.key} species={species} criterion={criterion} />)}
              </ul>
              <p className="mt-8 flex max-w-[44em] items-start gap-3 text-lg">
                <Footprints className="mt-1 h-5 w-5 shrink-0" aria-hidden />{t('plant_page.fit.go_outside')}
              </p>
            </>
          )}
        </div>
      )}
    </Band>
  )
}

function Criterion({ species, criterion: c }: { species: SpeciesSheet; criterion: FitCriterion }) {
  const own = plantValues(species, c.key)
  return (
    <li className="border-t-2 border-humus-700 pt-3">
      <p className="font-serif text-2xl leading-tight">{t(`palette.fit.criteria.${c.key}`)}</p>
      <Pill tone={TONES[c.status]} className="mt-2 whitespace-normal!">{t(`palette.fit.status.${c.status}`)}</Pill>
      {own.length > 0 && <p className="mt-2.5 text-base leading-snug">{t('plant_page.fit.plant', { values: said(c.key, own) })}</p>}
      <p className="mt-1 text-base leading-snug">{t('plant_page.fit.site', { values: said(c.key, c.site) })}</p>
      {c.status !== 'unknown' && !c.verified && <p className="mt-1.5 text-sm text-humus-800">{t('plant_page.fit.unverified')}</p>}
    </li>
  )
}
