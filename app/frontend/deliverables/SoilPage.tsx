// « Analyses de sol » in the client deliverable (Michael, 2026-12-01): one
// page per sampling point, chosen in a side menu, written for someone who
// knows nothing of chemistry. Each measure is a question in plain words
// (« Acide ou calcaire ? »), a gauge that shows where the value sits between
// « trop peu » and « beaucoup », what it means on this land and why it
// matters; the texture is the jar of earth left to settle. The figures and
// the references behind the limits stay one click away.
import clsx from 'clsx'
import {
  Apple, Archive, Bone, Droplets, FileText, Flower2, Leaf, MapPin, Recycle, Sprout,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Segmented'
import { formatDate } from '@/collab/time'
import { t } from '@/lib/i18n'
import { formatValue } from '@/map/soil/format'
import type { DeliverableSoilSample } from '@/types/collab'
import type { SoilBand, SoilParameterReading, SoilTextureReading } from '@/types/soil_photos'

const ICONS: Record<string, LucideIcon> = {
  ph_water: Droplets, ph_kcl: Droplets, organic_matter_pct: Sprout, c_n_ratio: Recycle,
  p_mg_100g: Flower2, k_mg_100g: Apple, mg_mg_100g: Leaf, ca_mg_100g: Bone, cec_meq_100g: Archive,
}

// The words of the gauge's three zones, by kind of measure.
const ZONES: Record<string, string> = { ph_water: 'ph', ph_kcl: 'ph', c_n_ratio: 'cn', cec_meq_100g: 'cec' }
const zoneWord = (key: string, band: SoilBand) => t(`deliverables.soil.zones.${ZONES[key] ?? 'amount'}.${band}`)
/** The chip's word: « Tout juste » for an amount at the bottom of the right zone. */
const readingWord = (p: SoilParameterReading) => (p.edge === 'low' ? t('deliverables.soil.zones.just_enough') : zoneWord(p.key, p.band))

const ZONE_STYLE: Record<SoilBand, { zone: string; chip: string }> = {
  low: { zone: 'bg-humus-200', chip: 'bg-humus-100 text-humus-800' },
  // (an amount « tout juste »: the ok zone's colour, the low zone's chip)
  ok: { zone: 'bg-leaf-300', chip: 'bg-leaf-100 text-leaf-800' },
  high: { zone: 'bg-prune-200', chip: 'bg-prune-100 text-prune-800' },
}

const withUnit = (value: number, unit: string | null) => `${formatValue(value)}${unit ? ` ${unit}` : ''}`

/**
 * The samples taken at one place (a few metres apart), at one or more depths:
 * one entry of the menu, the depths a switch inside (a soil scientist's review
 * of the Lautenne deliverable, 2026-12-14: five samples, but three places).
 */
export type SoilPlace = { key: string; label: string; samples: DeliverableSoilSample[] }

/** Metres between two samples, or Infinity when one is not placed. */
function metresApart(a: DeliverableSoilSample, b: DeliverableSoilSample) {
  if (a.lng == null || a.lat == null || b.lng == null || b.lat == null) return Infinity
  const dy = (a.lat - b.lat) * 111_320
  const dx = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot(dx, dy)
}

const PLACE_RADIUS_M = 5

/** The samples grouped by place, in the order they come; inside a place, shallowest first. */
export function soilPlaces(samples: DeliverableSoilSample[]): SoilPlace[] {
  const places: SoilPlace[] = []
  for (const sample of samples) {
    const place = places.find((p) => p.samples.some((s) => metresApart(s, sample) <= PLACE_RADIUS_M))
    if (place) place.samples.push(sample)
    else places.push({ key: String(sample.id), label: sample.label, samples: [sample] })
  }
  for (const place of places) {
    place.samples.sort((a, b) => (a.depthFromCm ?? 0) - (b.depthFromCm ?? 0))
    place.label = place.samples[0].label
    place.key = place.samples.map((s) => s.id).join('-')
  }
  return places
}

const depthLabel = (s: DeliverableSoilSample) =>
  s.depthFromCm != null && s.depthToCm != null ? t('deliverables.soil.depth', { from: s.depthFromCm, to: s.depthToCm }) : s.label

/** The side menu (a row of chips on a phone) and the chosen place's page. */
export function SoilPage({ samples, selectedId, onSelect, onShow, onPhoto, outdoors }: {
  samples: DeliverableSoilSample[]
  selectedId: number | null
  onSelect: (id: number) => void
  onShow: (sample: DeliverableSoilSample) => void
  onPhoto: (id: number) => void
  outdoors: React.ReactNode
}) {
  const places = soilPlaces(samples)
  const place = places.find((p) => p.samples.some((s) => s.id === selectedId)) ?? places[0]
  if (!place) return null
  const sample = place.samples.find((s) => s.id === selectedId) ?? place.samples[0]
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h2 className="font-serif text-3xl">{t('deliverables.page.soil_title')}</h2>
        <p className="max-w-2xl text-base text-loam-700">{t('deliverables.soil.intro')}</p>
        {places.length < samples.length && (
          <p className="max-w-2xl text-base text-loam-700">{t('deliverables.soil.places', { samples: samples.length, places: places.length })}</p>
        )}
      </header>
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        {places.length > 1 && (
          <nav aria-label={t('deliverables.soil.menu')} className="md:sticky md:top-4 md:w-56 md:shrink-0">
            <p className="mb-2 hidden text-sm font-medium uppercase tracking-wide text-loam-500 md:block">{t('deliverables.soil.menu')}</p>
            <ul className="flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible">
              {places.map((p) => {
                const on = p.key === place.key
                const bands = p.samples[0].interpretation?.parameters.map((r) => (r.edge === 'low' ? 'low' : r.band)) ?? []
                return (
                  <li key={p.key} className="shrink-0">
                    <a
                      href={`#soil/${p.samples[0].id}`}
                      onClick={(e) => { e.preventDefault(); onSelect(p.samples[0].id) }}
                      aria-current={on ? 'page' : undefined}
                      className={clsx(
                        'flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-base transition-colors',
                        on ? 'bg-white font-medium text-prune-800 shadow-sm ring-1 ring-loam-900/10' : 'text-loam-700 hover:bg-white/70',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{p.label}</span>
                        {p.samples.length > 1 && <span className="block text-sm font-normal text-loam-500">{t('deliverables.soil.depths', { count: p.samples.length })}</span>}
                      </span>
                      {bands.length > 0 && (
                        <span className="flex shrink-0 gap-0.5" aria-hidden>
                          {bands.map((band, i) => <span key={i} className={clsx('h-2 w-2 rounded-full', ZONE_STYLE[band].zone)} />)}
                        </span>
                      )}
                    </a>
                  </li>
                )
              })}
            </ul>
          </nav>
        )}
        <div className="min-w-0 flex-1 space-y-6">
          {place.samples.length > 1 && (
            <div className="overflow-x-auto pb-1">
              <Segmented value={String(sample.id)} onChange={(id) => onSelect(Number(id))} label={t('deliverables.soil.depth_switch')}
                options={place.samples.map((s) => ({ value: String(s.id), label: depthLabel(s) }))} />
            </div>
          )}
          <SamplePage key={sample.id} sample={sample} onShow={() => onShow(sample)} onPhoto={onPhoto} />
          {outdoors}
        </div>
      </div>
    </div>
  )
}

function SamplePage({ sample, onShow, onPhoto }: { sample: DeliverableSoilSample; onShow: () => void; onPhoto: (id: number) => void }) {
  const reading = sample.interpretation
  const parameters = reading?.parameters ?? []
  return (
    <article id={`sol-${sample.id}`} className="space-y-6">
      <header className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-loam-900/10">
        <h3 className="font-serif text-3xl text-loam-900">{sample.label}</h3>
        <p className="text-base text-loam-700">
          {sample.depthFromCm != null && sample.depthToCm != null && t('deliverables.soil.where', { from: sample.depthFromCm, to: sample.depthToCm })}
          {sample.sampledOn && ` ${t('deliverables.page.soil_sampled_on', { date: formatDate(sample.sampledOn) })}`}
          {sample.lab && <><br />{t('deliverables.page.soil_lab', { lab: sample.lab })}</>}
        </p>
        <div className="flex flex-wrap gap-2">
          {sample.lng != null && sample.lat != null && (
            <Button variant="secondary" size="sm" onClick={onShow}><MapPin className="h-4 w-4" aria-hidden />{t('deliverables.page.soil_on_plan')}</Button>
          )}
          {sample.reports.map((report) => (
            <a key={report.url} href={report.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-prune-700 ring-[1.5px] ring-inset ring-prune-600 hover:bg-prune-600 hover:text-white">
              <FileText className="h-4 w-4" aria-hidden />{t('deliverables.page.soil_report')}
            </a>
          ))}
        </div>
        {sample.photos.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto pt-1">
            {sample.photos.map((photo) => (
              <li key={photo.id} className="shrink-0">
                <a href={photo.largeUrl} onClick={(e) => { e.preventDefault(); onPhoto(photo.id) }} className="block h-24 w-32 overflow-hidden rounded-xl bg-loam-100">
                  <img src={photo.thumbUrl} alt={photo.caption ?? ''} loading="lazy" className="h-full w-full object-cover" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </header>

      {parameters.length > 0 && <InShort parameters={parameters} />}
      {reading?.texture && <Jar texture={reading.texture} />}
      {parameters.map((parameter) => <Measure key={parameter.key} parameter={parameter} />)}

      {parameters.length === 0 && Object.keys(sample.results).length > 0 && (
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-loam-900/10">
          <ul className="space-y-1 text-base">
            {Object.entries(sample.results).map(([key, value]) => (
              <li key={key}><span className="font-medium">{t(`soil.fields.${key}.name`)}</span> {formatValue(value)}</li>
            ))}
          </ul>
        </section>
      )}

      {sample.otherResults.length > 0 && (
        <details className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-loam-900/10">
          <summary className="cursor-pointer font-serif text-xl">{t('deliverables.soil.others')}</summary>
          <p className="mt-2 text-base text-loam-600">{t('deliverables.soil.others_hint')}</p>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-base text-loam-800 sm:grid-cols-2">
            {sample.otherResults.map((r, i) => <li key={i}>{r.name} : <span className="font-medium">{r.value}{r.unit ? ` ${r.unit}` : ''}</span></li>)}
          </ul>
        </details>
      )}

      {reading && <p className="text-sm text-loam-500">{t('soil.compare.caveat', { provenance: reading.provenance })}</p>}
    </article>
  )
}

/** « En bref »: how many measures sit in the right zone, and which to look at. */
function InShort({ parameters }: { parameters: SoilParameterReading[] }) {
  const good = parameters.filter((p) => p.band === 'ok' && p.edge !== 'low')
  const watch = parameters.filter((p) => p.band !== 'ok' || p.edge === 'low')
  return (
    <section className="flex gap-4 rounded-2xl bg-leaf-50 p-5 ring-1 ring-leaf-900/10">
      <Sprout className="mt-1 h-7 w-7 shrink-0 text-leaf-700" aria-hidden />
      <div className="space-y-1">
        <h4 className="font-serif text-xl text-leaf-900">{t('deliverables.soil.in_short')}</h4>
        <p className="text-base text-leaf-900">
          {watch.length === 0
            ? t('deliverables.soil.all_good')
            : t('deliverables.soil.good_count', { count: good.length, total: parameters.length })}
        </p>
        {watch.length > 0 && (
          <p className="text-base text-leaf-900">
            {t('deliverables.soil.to_watch', {
              list: watch.map((p) => `${t(`deliverables.soil.names.${p.key}`)} (${readingWord(p).toLocaleLowerCase()})`).join(', '),
            })}
          </p>
        )}
      </div>
    </section>
  )
}

/** One measure: a question, a gauge, what it says here, why it matters, and where the limits come from. */
function Measure({ parameter }: { parameter: SoilParameterReading }) {
  const Icon = ICONS[parameter.key] ?? Leaf
  const { key, band } = parameter
  return (
    <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-loam-900/10">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-loam-100 text-loam-700"><Icon className="h-6 w-6" aria-hidden /></span>
          <div>
            <h4 className="font-serif text-2xl leading-tight text-loam-900">{t(`deliverables.soil.questions.${key}`)}</h4>
            <p className="text-base text-loam-600">{t(`soil.fields.${key}.name`)} : <span className="font-semibold text-loam-900">{withUnit(parameter.value, parameter.unit)}</span></p>
          </div>
        </div>
        <span className={clsx('rounded-full px-3 py-1 text-base font-semibold', ZONE_STYLE[parameter.edge === 'low' ? 'low' : band].chip)}>{readingWord(parameter)}</span>
      </header>

      <Gauge parameter={parameter} />

      <p className="text-base leading-relaxed text-loam-800">{parameter.explanation}</p>

      <details className="text-base text-loam-700">
        <summary className="cursor-pointer text-sm font-medium text-prune-700">{t('deliverables.soil.why')}</summary>
        <p className="mt-2 leading-relaxed text-loam-800">{t(`deliverables.soil.why_${key}`)}</p>
      </details>

      {parameter.sources.length > 0 && (
        <details className="text-sm text-loam-600">
          <summary className="cursor-pointer font-medium text-loam-700">{t('deliverables.soil.sources')}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {parameter.sources.map((source) => (
              <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer" className="hover:underline">{source.label}</a></li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

/**
 * Where the value sits: three zones (too little, right, a lot) on a ruler,
 * the value under a pin. pH gets its own ruler, from acid to chalky, with
 * neutral (7) marked.
 */
function Gauge({ parameter }: { parameter: SoilParameterReading }) {
  const { key, value, lowBelow, highAbove } = parameter
  if (lowBelow == null) return null
  const ph = key === 'ph_water' || key === 'ph_kcl'
  const min = ph ? 4 : 0
  const max = Math.max(ph ? 9 : highAbove != null ? highAbove * 1.5 : lowBelow * 3, value * 1.1)
  const at = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`
  const lowEnd = (lowBelow - min) / (max - min)
  const highStart = highAbove != null ? (highAbove - min) / (max - min) : 1
  return (
    <div className="pt-9" aria-hidden>
      <div className="relative">
        <span className="absolute -top-9 -translate-x-1/2 whitespace-nowrap rounded-full bg-loam-900 px-2.5 py-0.5 text-sm font-semibold text-white" style={{ left: at(value) }}>
          {formatValue(value)}
        </span>
        <span className="absolute -top-2.5 h-0 w-0 -translate-x-1/2 border-x-[7px] border-t-[8px] border-x-transparent border-t-loam-900" style={{ left: at(value) }} />
        <div className="flex h-4 overflow-hidden rounded-full">
          <span className={ZONE_STYLE.low.zone} style={{ width: `${lowEnd * 100}%` }} />
          <span className={ZONE_STYLE.ok.zone} style={{ width: `${(highStart - lowEnd) * 100}%` }} />
          {highAbove != null && <span className={ZONE_STYLE.high.zone} style={{ width: `${(1 - highStart) * 100}%` }} />}
        </div>
        {ph && <span className="absolute top-0 h-4 w-0.5 -translate-x-1/2 bg-white/80" style={{ left: at(7) }} />}
      </div>
      <div className="relative mt-1.5 h-6 text-sm text-loam-600">
        <span className="absolute left-0">{zoneWord(key, 'low')}</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((lowEnd + highStart) / 2) * 100}%` }}>{zoneWord(key, 'ok')}</span>
        {highAbove != null && <span className="absolute right-0">{zoneWord(key, 'high')}</span>}
      </div>
      {ph && <p className="text-sm text-loam-500">{t('deliverables.soil.ph_scale')}</p>}
    </div>
  )
}

/** The texture as the jar test shows it: shake the earth in water, it settles in three layers. */
function Jar({ texture }: { texture: SoilTextureReading }) {
  const total = texture.sand + texture.silt + texture.clay || 1
  const layers = [
    { key: 'clay', share: texture.clay, color: 'bg-lichen-400' },
    { key: 'silt', share: texture.silt, color: 'bg-loam-300' },
    { key: 'sand', share: texture.sand, color: 'bg-humus-200' },
  ]
  return (
    <section className="flex flex-col gap-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-loam-900/10 sm:flex-row">
      <div className="mx-auto flex w-28 shrink-0 flex-col items-center sm:mx-0" aria-hidden>
        <span className="h-3 w-20 rounded-t-md bg-loam-300" />
        <div className="flex h-48 w-28 flex-col overflow-hidden rounded-b-[2rem] rounded-t-lg border-4 border-loam-200 bg-loam-50">
          <span className="flex-[0_0_12%]" />
          {layers.map((layer) => (
            <span key={layer.key} className={clsx(layer.color, 'border-t border-white/40')} style={{ flex: `${(layer.share / total) * 88} 0 0` }} />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <h4 className="font-serif text-2xl leading-tight text-loam-900">{t('deliverables.soil.jar_title')}</h4>
        <p className="text-base text-loam-700">{t('deliverables.soil.jar_intro')}</p>
        <ul className="space-y-1.5 text-base text-loam-800">
          {layers.map((layer) => (
            <li key={layer.key} className="flex items-start gap-2">
              <span className={clsx('mt-1.5 h-3.5 w-3.5 shrink-0 rounded', layer.color)} aria-hidden />
              <span><span className="font-semibold">{formatValue(layer.share)} %</span> {t(`deliverables.soil.jar_${layer.key}`)}</span>
            </li>
          ))}
        </ul>
        <p className="text-base text-loam-800"><span className="font-semibold">{texture.name}.</span> {texture.description}</p>
      </div>
    </section>
  )
}
