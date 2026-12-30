import { useState } from 'react'
import { formatDecimal } from '@/components/plants/format'
import { PlantSilhouette } from '@/components/plants/PlantSilhouette'
import { Band } from '@/components/plants/sheet/Band'
import { PERSON_M, silhouette } from '@/components/plants/silhouette'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import type { SpeciesGrowth, SpeciesSheet } from '@/types/plants'

/** « Elle grandit »: the plant beside a person, from its first year to its thirtieth. */
export function Growth({ species: s, growth }: { species: SpeciesSheet; growth: SpeciesGrowth }) {
  // An annual, or a perennial grown up in a year or two, has no years to show.
  const grows = growth.maturityYears > 2 && s.lifeCycle !== 'annual'
  const last = growth.maturityYears <= 5 ? 10 : 30
  const [year, setYear] = useState(Math.min(last, Math.max(3, Math.round(growth.maturityYears / 2))))
  const [height, spread] = growth.sizes[year - 1]
  const plant = { strata: s.strata, plantType: s.plantType, heightM: growth.heightM, spreadM: growth.spreadM, crownForm: s.crownForm, rootSystem: s.rootSystem }
  const roots = silhouette(plant)?.roots.shape ?? 'unknown'
  const ticks = last === 30 ? [1, 5, 15, 30] : [1, 3, 5, 10]

  const stage = year >= growth.maturityYears ? t('plant_page.growth.adult', { spread: formatDecimal(growth.spreadM) })
    : growth.fruitsFrom != null && year < growth.fruitsFrom ? t('plant_page.growth.not_yet', { count: growth.fruitsFrom })
      : t(growth.fruitsFrom != null ? 'plant_page.growth.bearing' : 'plant_page.growth.growing', { count: growth.maturityYears })

  return (
    <Band id="taille" title={grows ? t(`plant_page.growth.title.${s.growthRate ?? 'unknown'}`) : t('plant_page.growth.title_adult')}>
      <div className="mt-4 grid items-center gap-8 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] lg:gap-12">
        <div className="text-base leading-relaxed text-loam-700">
          {grows && (
            <>
              <p>{t('plant_page.growth.intro', { person: formatDecimal(PERSON_M) })}</p>
              <output htmlFor="plant-year" className="mt-6 block font-serif text-3xl leading-tight text-prune-700">
                {t('plant_page.growth.at', { count: year, height: formatDecimal(round(height)) })}
                <span className="block text-xl text-loam-600">{t('plant_page.growth.wide', { spread: formatDecimal(round(spread)) })}</span>
              </output>
              <input
                id="plant-year" type="range" min={1} max={last} value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                aria-label={t('plant_page.growth.slider')}
                aria-valuetext={t('plant_page.growth.at', { count: year, height: formatDecimal(round(height)) })}
                className="mt-2 h-11 w-full accent-prune-600"
              />
              <Segmented
                value={ticks.includes(year) ? String(year) : ''}
                onChange={(value) => setYear(Number(value))}
                label={t('plant_page.growth.slider')}
                options={ticks.map((tick) => ({ value: String(tick), label: t('plants.units.years', { count: tick }) }))}
              />
              <p className="mt-5 text-lg text-loam-900">{stage}</p>
            </>
          )}
          <p className="mt-3">
            {roots === 'unknown' ? t('plants.silhouette.roots_unknown') : t('plants.silhouette.roots', { type: t(`plants.silhouette.root_types.${roots}`) })}
          </p>
          <p className="mt-3">{t(growth.indicative ? 'plant_page.growth.indicative' : 'plant_page.growth.estimate')}</p>
          <p className="mt-3">
            {t('plant_page.growth.crown', { value: formatDecimal(s.crownM) })}
            {s.crownIndicative && <> ({t('plants.show.crown_indicative')})</>}
          </p>
        </div>
        <PlantSilhouette plant={plant} now={grows ? { height, spread } : undefined} svgClassName="h-72 w-full sm:h-[26rem]" />
      </div>
    </Band>
  )
}

/** A plant is not known to the centimetre: one decimal above a metre. */
const round = (metres: number) => (metres >= 1 ? Math.round(metres * 10) / 10 : Math.round(metres * 100) / 100)
