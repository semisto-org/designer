import { Apple, Camera, CheckSquare, Ruler } from 'lucide-react'
import { useRef, useState, type RefObject } from 'react'
import DiscussionSection from '@/collab/DiscussionSection'
import { MONTH_KEYS } from '@/components/plants/format'
import { wintersInGround } from '@/components/plants/specimen'
import { plantedPrecision, todayIso } from '@/components/plants/format'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import HarvestsSection from '@/map/harvests/HarvestsSection'
import PlantMeasures from '@/map/plants/PlantMeasures'
import PlantPhotosSection, { addPlantPhotos } from '@/map/plants/PlantPhotosSection'
import { photoAccept, usePhotos } from '@/map/photos/store'
import FeatureTasksSection from '@/map/tasks/FeatureTasksSection'
import type { MapFeature } from '@/types'
import { survivalOf, type Journal as JournalData, type PlantFacts } from './hooks'
import { Journal } from './Journal'
import { monthAdvice, monthRuns, monthSpans, type YearMonths } from './logic'
import { Part } from './parts'

export type Trace = 'measure' | 'harvest' | 'task' | null

const WOODY = ['canopy', 'sub_canopy', 'shrub', 'vine']
/** A month inside a sentence (the vocabulary writes them alone, with a capital). */
const monthInText = (month: number, form: 'months' | 'months_short' = 'months') => monthName(month, form).toLowerCase()
const monthName = (month: number, form: 'months' | 'months_short' | 'months_initial' = 'months') => t(`plants.vocabulary.${form}.${MONTH_KEYS[month - 1]}`)

/** « Suivi »: what to go and look at now, what was seen, its year, and what one leaves behind. */
export function FollowTab({ feature, facts, journal, months, measurable, trace, onTrace, save, onMeasured, talk }: {
  feature: MapFeature
  facts: PlantFacts
  journal: JournalData
  months: YearMonths
  measurable: boolean
  trace: Trace
  onTrace: (trace: Trace) => void
  save: (patch: Record<string, unknown>) => Promise<boolean>
  onMeasured: (saved: boolean) => void
  talk: RefObject<HTMLDivElement | null>
}) {
  const editor = useEditor()
  const { limits } = usePhotos()
  const [harvestable, setHarvestable] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const planted = facts.plantedOn != null
  const toggle = (which: Trace) => onTrace(trace === which ? null : which)
  const chip = (which: Trace, icon: React.ReactNode, label: string) => (
    <Button variant="ghost" className="min-h-11 bg-white !px-3.5 !text-loam-900 ring-1 ring-inset ring-loam-400" aria-expanded={trace === which} onClick={() => toggle(which)}>{icon}{label}</Button>
  )

  return (
    <div className="space-y-4">
      {planted && <ThisMonth facts={facts} feature={feature} journal={journal} months={months} />}
      {planted ? <Journal key={feature.properties.id} feature={feature} journal={journal} /> : <HandNote tone="leaf">{t('plant_panel.journal.on_paper')}</HandNote>}
      <YearStrip months={months} />
      {editor.canEdit && (
        <Part title={t('plant_panel.trace.title')}>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" className="min-h-11 bg-white !px-3.5 !text-loam-900 ring-1 ring-inset ring-loam-400" onClick={() => files.current?.click()}>
              <Camera className="h-4 w-4" aria-hidden />{t('plant_panel.trace.photo')}
            </Button>
            <input ref={files} type="file" multiple accept={photoAccept(limits.contentTypes)} className="sr-only" tabIndex={-1} aria-hidden
              onChange={(e) => { addPlantPhotos(editor, feature, e.target.files); e.target.value = '' }} />
            {measurable && chip('measure', <Ruler className="h-4 w-4" aria-hidden />, t('plant_panel.trace.measure'))}
            {harvestable && chip('harvest', <Apple className="h-4 w-4" aria-hidden />, t('plant_panel.trace.harvest'))}
            {!facts.draft && chip('task', <CheckSquare className="h-4 w-4" aria-hidden />, t('plant_panel.trace.task'))}
          </div>
          {trace === 'measure' && measurable && facts.grows && (
            <PlantMeasures key={feature.properties.id} feature={feature} strata={facts.grows} save={save} onDone={onMeasured} />
          )}
        </Part>
      )}
      <HarvestsSection feature={feature} adding={trace === 'harvest'} onAdding={(on) => onTrace(on ? 'harvest' : null)} onAvailable={setHarvestable} />
      {!facts.draft && <FeatureTasksSection feature={feature} asked={{ adding: trace === 'task', onAdding: (on) => onTrace(on ? 'task' : null) }} />}
      <PlantPhotosSection feature={feature} />
      <div ref={talk} className="scroll-mt-2"><DiscussionSection feature={feature} /></div>
    </div>
  )
}

/** The slip on top: one or two things to look at outside this month, and when to come back. */
function ThisMonth({ feature, facts, journal, months }: { feature: MapFeature; facts: PlantFacts; journal: JournalData; months: YearMonths }) {
  // Without the last note, the advice could contradict it a moment later.
  if (!journal.entries) return null
  const today = todayIso()
  const woody = facts.grows != null && WOODY.includes(facts.grows)
  const { keys, next } = monthAdvice({
    month: Number(today.slice(5, 7)), survival: survivalOf(journal.latest), woody, months,
    winters: facts.plantedOn ? wintersInGround(facts.plantedOn, plantedPrecision(feature.properties.planted_on_precision), today) : null,
  })
  return (
    <section className="space-y-2 rounded-2xl bg-white p-3.5 text-sm shadow-sm">
      <h3 className="font-semibold text-loam-900">{t('plant_panel.advice.title')}</h3>
      {keys.map((key) => <p key={key} className="leading-relaxed text-loam-900">{t(`plant_panel.advice.${key}`)}</p>)}
      {next && <HandNote>{t(`plant_panel.advice.next.${next.event === 'leafing' && !woody ? 'leafing_low' : next.event}`, { month: monthInText(next.month) })}</HandNote>}
    </section>
  )
}

const BARS = [
  { key: 'flowering', tone: 'bg-leaf-300' },
  { key: 'pruning', tone: 'bg-prune-300' },
  { key: 'harvest', tone: 'bg-humus-400' },
] as const

/** « Son année »: flowers, pruning and harvest over the twelve months, today's month in bold. */
function YearStrip({ months }: { months: YearMonths }) {
  const bars = BARS.filter((bar) => months[bar.key].length > 0)
  if (bars.length === 0) return null
  const now = Number(todayIso().slice(5, 7))
  return (
    <Part title={t('plant_panel.year.title')}>
      <div className="grid grid-cols-12 text-center text-loam-600" aria-hidden>
        {MONTH_KEYS.map((key, i) => <span key={key} className={i + 1 === now ? 'rounded-full bg-loam-200 font-semibold text-loam-900' : undefined}>{monthName(i + 1, 'months_initial')}</span>)}
      </div>
      {bars.map(({ key, tone }) => {
        const spans = monthSpans(months[key])
        const said = monthRuns(months[key]).map(({ from, to }) => (from === to ? monthInText(from, 'months_short') : t('plant_panel.year.span', { from: monthInText(from, 'months_short'), to: monthInText(to, 'months_short') }))).join(', ')
        return (
          <div key={key}>
            <p><span className="font-semibold text-loam-900">{t(`plant_panel.year.${key}`)}</span> <span className="text-loam-700">{said}</span></p>
            <div className="mt-1 grid h-2 grid-cols-12 rounded-full bg-loam-200" aria-hidden>
              {spans.map(({ from, to }) => <span key={from} className={`row-start-1 rounded-full ${tone}`} style={{ gridColumn: `${from} / ${to + 1}` }} />)}
            </div>
          </div>
        )
      })}
    </Part>
  )
}

