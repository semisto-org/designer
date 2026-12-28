import { ArrowDownToLine, CalendarPlus, Leaf, Ruler, ShieldAlert, Sun, Target, Trees, Wind } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatDate, formatDecimal } from '@/components/plants/format'
import { PlantSilhouette } from '@/components/plants/PlantSilhouette'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Segmented } from '@/components/ui/Segmented'
import { formatLength, t } from '@/lib/i18n'
import { useDrawingState } from '@/map/drawing/store'
import ShapeEditButton from '@/map/drawing/ShapeEditButton'
import { featureName } from '@/map/earthworks/model'
import { useEditor } from '@/map/editor/EditorContext'
import { entryFor, useElementFunctions, appliesToFunctions } from '@/map/functions/store'
import FunctionsSection from '@/map/functions/FunctionsSection'
import GpsAccuracySection from '@/map/gps/GpsAccuracySection'
import { appliesToGpsPoint } from '@/map/panels/applies'
import ClimbsOnSection from '@/map/plants/ClimbsOnSection'
import PlantMeasures from '@/map/plants/PlantMeasures'
import { measuresProperty } from '@/map/plants/properties'
import { RiskCard } from '@/map/risks/RisksPanel'
import { risksActions, risksOf, useRisks } from '@/map/risks/store'
import { isPermacultureZone } from '@/map/zones/permaculture'
import ZoneSection from '@/map/zones/ZoneSection'
import type { MapFeature } from '@/types'
import type { SpeciesSheet } from '@/types/plants'
import type { PlantFacts } from './hooks'
import { windSummary, type YearMonths } from './logic'
import { plantSize, useCrownsMeeting } from './neighbours'
import { Answer, NESTED } from './parts'
import { useGoToPlant } from './PlantHeader'
import { sunAt, SunDetails, sunSummary, usePlantSun } from './sun'
import { useWindShelter, WindDetails } from './wind'

const YEARS = ['1', '5', '15', '30'] as const
/** The months when a cold wind burns flowers. */
const COLD_MONTHS = [3, 4, 5]
/** Neighbours named before « et 3 autres ». */
const NAMED = 5

/**
 * « Sa place »: whether it stands where it should. Its light and what to
 * check outside, its size beside a person (year by year while on paper),
 * then the questions of the place, one line each.
 */
export function PlaceTab({ feature, facts, sheet, months, fall, measurable, measuring, onMeasuring, save, onMeasured, onDate }: {
  feature: MapFeature
  facts: PlantFacts
  sheet: SpeciesSheet | null
  months: YearMonths
  /** Its height today and once adult when it could fall on something (the circle is drawn on the map). */
  fall: { today: number | null; adult: number | null } | null
  measurable: boolean
  measuring: boolean
  onMeasuring: (on: boolean) => void
  save: (patch: Record<string, unknown>) => Promise<boolean>
  onMeasured: (saved: boolean) => void
  onDate: () => void
}) {
  const editor = useEditor()
  const goTo = useGoToPlant()
  const planted = facts.plantedOn != null && !facts.draft
  const [chosen, setChosen] = useState<(typeof YEARS)[number]>('15')
  const year = planted ? null : Number(chosen)

  const sun = usePlantSun(feature)
  const winds = useWindShelter(feature)
  const size = plantSize(feature, facts.data, year, editor.timeline)
  const crowns = useCrownsMeeting(feature, year)
  const { data: functions } = useElementFunctions()
  const roles = Array.isArray(feature.properties.functions) ? (feature.properties.functions as string[]) : entryFor(functions, feature.properties.id)?.functions ?? null

  // Risks that name this plant (« Risques extrêmes »).
  const risks = useRisks()
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const networks = editor.canEdit && !hidden.includes('networks')
  useEffect(() => { void risksActions.load(editor.map.id, networks) }, [editor.map.id, networks])
  const risky = risksOf(risks.data, feature.properties.id)

  const known = sun !== 'none' && sun ? sun : null
  const fit = known?.fit ?? 'unknown'
  const coldFlowers = Array.isArray(winds) && winds.some((w) => w.type === 'cold_wind' && !w.shelter) && months.flowering.some((m) => COLD_MONTHS.includes(m))
  const measures = measuresProperty(feature)
  const measured = measures != null && (measures.height != null || measures.crown != null)
  const zoned = editor.features.some((f) => f.properties.status === 'active' && isPermacultureZone(f))
  const falling = fall && (planted ? fall.today ?? fall.adult : size?.height ?? null)

  return (
    <div className="space-y-4">
      {appliesToGpsPoint(feature) && <GpsAccuracySection feature={feature} />}
      <section className="space-y-1.5 text-sm">
        <h3 className="font-serif text-xl font-medium leading-tight text-loam-900">
          {t(`plant_panel.place.fit.${fit === 'good' && !planted ? 'good_planned' : fit}`)}
        </h3>
        {coldFlowers && <p className="leading-relaxed text-loam-900">{t('plant_panel.place.cold_flowers')}</p>}
        <p className="leading-relaxed text-loam-900">
          {t(`plant_panel.place.${facts.grows === 'aquatic' ? 'check_water' : planted ? 'check_ground' : 'check_before'}`)}
        </p>
      </section>

      {facts.species && size !== undefined && (
        <section className="space-y-2.5 text-sm">
          {!planted && (
            <Segmented label={t('plant_panel.place.year')} value={chosen} onChange={setChosen} className="!grid w-full !bg-loam-200 [&>button]:min-h-9 [&>button]:!px-1"
              options={YEARS.map((value) => ({ value, label: t('plant_panel.place.at_year', { year: value }) }))} />
          )}
          {size && facts.grows ? (
            <>
              <PlantSilhouette
                plant={{
                  strata: facts.grows, plantType: facts.species.plantType ?? null, heightM: sheet?.heightMaxM ?? facts.species.heightMaxM ?? size.height,
                  spreadM: sheet?.spreadMaxM ?? sheet?.crownM ?? facts.species.crownM, crownForm: sheet?.crownForm ?? null, rootSystem: sheet?.rootSystem ?? null,
                }}
                now={size}
              />
              <p className="text-loam-700">
                <span className="block text-base font-semibold text-loam-900">{t('plant_panel.place.size', { height: rounded(size.height), width: rounded(size.spread) })}</span>
                {planted ? (measured && measures.on ? t('plant_panel.place.size_measured', { date: formatDate(measures.on) })
                  : t(feature.properties.planted_on_precision === 'unknown' ? 'plant_panel.place.size_catalogue' : 'plant_panel.place.size_age')) : null}
                {planted && ' '}{t('plant_panel.place.dotted')}
              </p>
            </>
          ) : <p className="text-loam-700">{t('plant_panel.place.gone')}</p>}
          {planted && editor.canEdit && (
            <div className="space-y-2">
              {measurable && !measuring && (
                <Button variant="secondary" className="min-h-11 w-full" onClick={() => onMeasuring(true)}>
                  <Ruler className="h-4 w-4" aria-hidden />{t(measured ? 'plant_panel.measure.again' : 'plant_panel.measure.first')}
                </Button>
              )}
              {measurable && measuring && facts.grows && <PlantMeasures key={feature.properties.id} feature={feature} strata={facts.grows} save={save} onDone={onMeasured} />}
              {feature.properties.planted_on_precision === 'unknown' && (
                <Button variant="ghost" size="sm" onClick={onDate}><CalendarPlus className="h-4 w-4" aria-hidden />{t('plant_panel.place.give_date')}</Button>
              )}
            </div>
          )}
        </section>
      )}

      <div className="border-b border-loam-200">
        {sun !== 'none' && (
          <Answer icon={<Sun className="text-humus-600" />} title={t('plant_panel.place.sun')} summary={known ? sunSummary(known, year) : t('plant_panel.place.sun_loading')}>
            {known && sunAt(known, year) && <SunDetails sun={known} />}
          </Answer>
        )}
        {winds !== 'none' && winds && (
          <Answer icon={<Wind className="text-leaf-700" />} title={t('plant_panel.place.wind')}
            summary={t(`plant_panel.place.wind_summary.${windSummary(winds.map((w) => ({ type: w.type, sheltered: w.shelter != null })))}`)}>
            {winds.length > 0 ? <WindDetails winds={winds} /> : <p>{t('wind.shelter.none')}</p>}
          </Answer>
        )}
        {size && (
          <Answer icon={<Trees className="text-prune-700" />} title={t('plant_panel.place.neighbours')}
            summary={crowns.length === 0 ? t(planted ? 'plant_panel.place.alone' : 'plant_panel.place.alone_year') : (
              <span className="flex flex-wrap items-center gap-1.5">
                {t(planted ? 'plant_panel.place.touching' : 'plant_panel.place.touching_year')}
                {crowns.slice(0, NAMED).map((f) => {
                  const name = nameOf(f, facts)
                  const number = typeof f.properties.number === 'number' ? String(f.properties.number) : null
                  return (
                    <ChipButton key={f.properties.id} className="min-h-8 tabular-nums" title={name} aria-label={t('plant_panel.place.go_to', { name: number ? `${number}, ${name}` : name })} onClick={() => goTo(f.properties.id)}>
                      {number ?? name}
                    </ChipButton>
                  )
                })}
                {crowns.length > NAMED && t('plant_panel.place.and_more', { count: crowns.length - NAMED })}
              </span>
            )} />
        )}
        {(falling || risky.length > 0) && (
          <Answer icon={falling ? <ArrowDownToLine className="text-loam-600" /> : <ShieldAlert className="text-humus-600" />}
            title={t(falling ? 'plant_panel.place.fall' : 'risks.section.title')}
            summary={[falling && t('plant_panel.place.fall_size', { value: formatLength(falling) }), risky.length > 0 && t('plant_panel.place.fall_risks', { count: risky.length })].filter(Boolean).join(' ')}>
            {fall && (
              <p>{fall.adult != null
                ? t('risks.section.fall_growing', { today: planted && fall.today != null ? formatLength(fall.today) : t('risks.section.not_planted'), adult: formatLength(fall.adult) })
                : t('risks.section.fall', { value: formatLength(fall.today!) })}</p>
            )}
            {risky.length > 0 && <ul className="space-y-2">{risky.map((item) => <RiskCard key={item.key} item={item} />)}</ul>}
          </Answer>
        )}
        {appliesToFunctions(feature) && roles && (editor.canEdit || roles.length > 0) && (
          <Answer icon={<Leaf className="text-leaf-600" />} title={t('plant_panel.place.role')}
            summary={roles.length ? sentence(roles.map((fn) => t(`element_functions.names.${fn}`))) : t('plant_panel.place.role_none')}>
            <div className={NESTED}><FunctionsSection feature={feature} /></div>
          </Answer>
        )}
        {zoned && !facts.draft && (
          <div className="flex gap-3 border-t border-loam-200 py-3 text-sm">
            <Target className="mt-0.5 h-5 w-5 shrink-0 text-loam-600" aria-hidden />
            <div className="min-w-0 flex-1"><p className="font-semibold text-loam-900">{t('plant_panel.place.zone')}</p><ZoneSection feature={feature} /></div>
          </div>
        )}
      </div>

      <ClimbsOnSection feature={feature} />
      <ShapeEditButton feature={feature} />
    </div>
  )
}

const rounded = (metres: number) => formatDecimal(metres >= 1 ? Math.round(metres * 10) / 10 : Math.round(metres * 100) / 100)

/** « Nourrir, faire de l'ombre. »: names in a row, read as a sentence. */
const sentence = (names: string[]) => `${names.map((name, i) => (i === 0 ? name : name.charAt(0).toLowerCase() + name.slice(1))).join(', ')}.`

function nameOf(f: MapFeature, facts: PlantFacts): string {
  const speciesId = f.properties.species_id
  const species = typeof speciesId === 'number' ? facts.data?.species[String(speciesId)] : undefined
  return species ? species.commonName ?? species.latinName : featureName(f)
}
