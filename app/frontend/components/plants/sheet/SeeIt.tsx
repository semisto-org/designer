import { formatDecimal } from '@/components/plants/format'
import { SharedPlantingsSection } from '@/components/plants/SharedPlantingsSection'
import { SpeciesPlantingsMap } from '@/components/plants/SpeciesPlantingsMap'
import { Band } from '@/components/plants/sheet/Band'
import { HandNote } from '@/components/ui/HandNote'
import { t } from '@/lib/i18n'
import type { ObservationStats, SharedPlace, SpeciesPlantings, SpeciesSheet } from '@/types/plants'

/** « Va la voir en vrai »: in one's own gardens, in others', and what the gardens say of it. */
export function SeeIt({ species, name, plantings, sharedPlantings, materials, observations }: {
  species: SpeciesSheet; name: string; plantings: SpeciesPlantings; sharedPlantings: SharedPlace[]; materials: string[]; observations: ObservationStats | null
}) {
  return (
    <Band id="voir" title={t('plant_page.see.title')}>
      <div className="mt-6 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)]">
        <section>
          <h3 className="mb-2 font-serif text-2xl">{t('plant_page.see.others')}</h3>
          <SharedPlantingsSection places={sharedPlantings} plantName={name} speciesId={species.id} materials={materials} />
        </section>
        <section>
          <h3 className="font-serif text-2xl">{t('plant_page.see.gardens')}</h3>
          <Observations stats={observations} />
          <HandNote tone="leaf" className="mt-4 text-2xl!">{t('plant_page.see.note')}</HandNote>
        </section>
        <section className="lg:col-span-2">
          <h3 className="font-serif text-2xl">{t('plant_page.see.mine')}</h3>
          {plantings.points.length > 0 ? (
            <>
              <p className="mb-4 mt-2 max-w-[48em] text-base text-loam-600">{t('plants.show.plantings_intro')}</p>
              <SpeciesPlantingsMap plantings={plantings} />
            </>
          ) : <p className="mt-2 max-w-[48em] text-base text-loam-700">{t('plants.show.plantings_empty')}</p>}
        </section>
      </div>
    </Band>
  )
}

function Observations({ stats }: { stats: ObservationStats | null }) {
  if (!stats) return <p className="mt-2 text-base text-loam-700">{t('plants.show.observations_empty')}</p>
  const parts = [
    { key: 'established', value: stats.established, color: 'var(--color-leaf-600)' },
    { key: 'struggling', value: stats.struggling, color: 'var(--color-humus-300)' },
    { key: 'dead', value: stats.dead, color: 'var(--color-clay-500)' },
  ].filter((part) => part.value > 0)
  return (
    <div className="mt-2 text-base text-loam-700">
      <p className="font-semibold text-loam-900">
        {t('plants.show.observations_counts', { count: stats.plants })} {t('plants.show.observations_gardens', { count: stats.gardens })}
      </p>
      {stats.observed === 0 ? <p className="mt-2">{t('plants.show.observations_none_noted')}</p> : (
        <>
          <p className="mt-1">{t('plants.show.observations_noted', { count: stats.observed })}</p>
          <div aria-hidden className="mt-4 flex h-3.5 gap-0.5">
            {parts.map((part) => <span key={part.key} className="rounded-full" style={{ flex: part.value, background: part.color }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {parts.map((part) => (
              <li key={part.key} className="inline-flex items-center gap-1.5">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: part.color }} />
                {t(`plant_observations.survivals.${part.key}`)} : {part.value}
              </li>
            ))}
          </ul>
          <p className="mt-2">
            {[
              stats.survivalRate != null && `${t('plants.show.survival_rate')} : ${stats.survivalRate} %`,
              stats.averageVigor != null && `${t('plants.show.average_vigor')} : ${formatDecimal(stats.averageVigor)}/5`,
            ].filter(Boolean).join(' · ')}
          </p>
        </>
      )}
      <p className="mt-3">{t('plants.show.observations_intro')}</p>
    </div>
  )
}
