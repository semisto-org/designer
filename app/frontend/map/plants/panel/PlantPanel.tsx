import { Camera, Check, ChevronDown, ChevronUp, MessageCircle, PenLine, Ruler, Shovel, X } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { plantedPrecision } from '@/components/plants/format'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { acceptDraft, rejectDraft } from '@/map/drafts/actions'
import { useEditor } from '@/map/editor/EditorContext'
import { useFeatureUpdates } from '@/map/feature_updates/store'
import { HistoryList, PendingUpdate, useUpdateHistory } from '@/map/feature_updates/UpdateReviewSection'
import { DESKTOP_QUERY, ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import type { InspectorSection } from '@/map/panels/registry'
import { photoAccept, usePhotos } from '@/map/photos/store'
import { MEASURED_STRATA } from '@/map/plants/PlantMeasures'
import { addPlantPhotos } from '@/map/plants/PlantPhotosSection'
import { useFallCircle } from '@/map/risks/useFallCircle'
import type { MapFeature } from '@/types'
import { FollowTab, type Trace } from './FollowTab'
import { useJournal, usePlantFacts, useSaveProperties, useSpeciesSheet } from './hooks'
import { compactAfter, defaultTab, type PanelTab, type YearMonths } from './logic'
import { NoteSheet } from './NoteSheet'
import { PlaceTab } from './PlaceTab'
import { PlantedSheet } from './PlantedSheet'
import { revealFirmly } from './parts'
import { BigAction, PANEL_ID, PlantHeader, tabId } from './PlantHeader'
import { SheetTab } from './SheetTab'

/**
 * A plant's panel, the whole height of the map: three tabs, one question
 * each (« Suivi »: how is it doing; « Sa place »: is it where it should be;
 * « Fiche »: what do we know of it), and one thing to do at the foot,
 * according to where the plant is in its life. The next plant clicked takes
 * its place and keeps the tab, so one walks along a row with one question.
 */
export default function PlantPanel({ feature, frame, lead, extra }: {
  feature: MapFeature
  /** `page`: in a side sheet away from the map (the « Palette végétale »). */
  frame: 'map' | 'page'
  lead?: ReactNode
  /** The editor's sections for any element that this panel does not place itself. */
  extra: InspectorSection[]
}) {
  const editor = useEditor()
  const id = feature.properties.id
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const phone = !desktop
  const facts = usePlantFacts(feature)
  const save = useSaveProperties(feature)
  const planted = facts.plantedOn != null && !facts.draft
  const journal = useJournal(feature, planted)
  const sheet = useSpeciesSheet(facts.species?.slug)
  // Drawn whatever the tab, as long as the plant is selected.
  const fall = useFallCircle(feature)

  // The tab the person chose holds from one plant to the next.
  const [picked, setPicked] = useState<PanelTab | null>(null)
  const tab = picked ?? defaultTab({ draft: facts.draft, planted, known: facts.speciesId != null })
  const [compact, setCompact] = useState(false)
  const [tall, setTall] = useState(false)
  const [slip, setSlip] = useState<'note' | 'planted' | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [trace, setTrace] = useState<Trace>(null)
  const [goal, setGoal] = useState<'talk' | 'measure' | null>(null)
  const [busy, setBusy] = useState(false)
  const [foot, setFoot] = useState<HTMLDivElement | null>(null)
  const page = useRef<HTMLDivElement>(null)
  const talk = useRef<HTMLDivElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const { limits } = usePhotos()

  // Another plant: nothing half-typed for the last one follows it.
  const [shown, setShown] = useState(id)
  if (shown !== id) {
    setShown(id)
    setSlip(null)
    setLine(null)
    setTrace(null)
    setBusy(false)
  }

  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0
    setCompact(false)
  }, [id, tab])

  // « Discussion » and « Mesurer » lead to a place in the page, once it is there.
  useEffect(() => {
    if (!goal) return
    const target = goal === 'talk' ? talk.current : page.current?.querySelector<HTMLElement>('form')
    revealFirmly(target)
    target?.querySelector<HTMLElement>(goal === 'measure' ? 'input' : 'textarea')?.focus({ preventScroll: true })
    setGoal(null)
  }, [goal])

  const { updates } = useFeatureUpdates()
  const pending = facts.draft ? undefined : updates.find((u) => u.featureId === id)
  const history = useUpdateHistory(id, pending?.id)

  const months: YearMonths = useMemo(() => {
    const cultivar = sheet?.varieties.find((v) => v.id === facts.varietyId)
    // « C'est le mois de sa récolte » is never said of a fruit nobody should eat.
    const fruitEaten = sheet?.edibleParts.some((part) => part === 'fruit' || part === 'seed')
    return {
      flowering: sheet?.floweringMonths ?? [], pruning: sheet?.pruningMonths ?? [],
      harvest: cultivar?.pickingMonth ? [cultivar.pickingMonth] : fruitEaten ? sheet?.fruitingMonths ?? [] : [],
    }
  }, [sheet, facts.varietyId])
  const measurable = planted && facts.grows != null && MEASURED_STRATA.includes(facts.grows)

  function openTalk() {
    setPicked('follow')
    if (phone) setTall(true)
    setGoal('talk')
  }
  function measure() {
    if (tab === 'sheet') setPicked('follow')
    setTrace('measure')
    if (phone) setTall(true)
    setGoal('measure')
  }
  function measured(saved: boolean) {
    setTrace(null)
    if (!saved) return
    editor.notify(t('plant_panel.measure.saved'))
    // The drawing beside the person is where the new size shows.
    setPicked('place')
    if (page.current) page.current.scrollTop = 0
  }
  async function review(action: 'accept' | 'reject') {
    setBusy(true)
    try {
      if (action === 'accept') await acceptDraft(editor, id)
      else await rejectDraft(editor, id)
      editor.notify(t(action === 'accept' ? 'drafts.accepted' : 'drafts.rejected'))
    } catch (error) {
      editor.notify((error as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const actions = !editor.canEdit ? (
    <Button className="min-h-11 w-full" onClick={openTalk}><MessageCircle className="h-4 w-4" aria-hidden />{t('plant_panel.foot.write')}</Button>
  ) : facts.draft ? (
    <div className="flex gap-2">
      <Button variant="secondary" className="min-h-11 flex-1" disabled={busy} onClick={() => void review('reject')}><X className="h-4 w-4" aria-hidden />{t('plant_panel.foot.refuse')}</Button>
      <Button variant="leaf" className="min-h-11 flex-1" disabled={busy} onClick={() => void review('accept')}><Check className="h-4 w-4" aria-hidden />{t('plant_panel.foot.accept')}</Button>
    </div>
  ) : pending ? <div ref={setFoot} className="[&_button]:min-h-11" />
    : planted && phone ? (
      <div className="flex gap-2">
        <BigAction primary icon={<PenLine aria-hidden />} label={t('plant_panel.foot.note_short')} onClick={() => setSlip('note')} />
        <BigAction icon={<Camera aria-hidden />} label={t('plant_panel.foot.photo')} onClick={() => camera.current?.click()} />
        {measurable && <BigAction icon={<Ruler aria-hidden />} label={t('plant_panel.foot.measure')} onClick={measure} />}
        <input ref={camera} type="file" multiple accept={photoAccept(limits.contentTypes)} className="sr-only" tabIndex={-1} aria-hidden
          onChange={(e) => { addPlantPhotos(editor, feature, e.target.files); e.target.value = '' }} />
      </div>
    ) : planted ? (
      <Button className="min-h-11 w-full" onClick={() => setSlip('note')}><PenLine className="h-4 w-4" aria-hidden />{t('plant_panel.foot.note')}</Button>
    ) : facts.speciesId != null ? (
      <Button variant="leaf" className="min-h-11 w-full" onClick={() => setSlip('planted')}><Shovel className="h-4 w-4" aria-hidden />{t('plant_feature.mark_planted')}</Button>
    ) : null

  const body = (
    <aside aria-label={t('plant_feature.title')} className={clsx('relative flex min-h-0 flex-col overflow-clip bg-loam-50', frame === 'map'
      ? 'flex-1 rounded-xl shadow-xl ring-1 ring-loam-200 md:w-90'
      : 'h-full w-full')}>
      {phone && frame === 'map' && (
        <Button variant="ghost" aria-expanded={tall} aria-label={t(tall ? 'plant_panel.shorter' : 'plant_panel.taller')} onClick={() => setTall(!tall)}
          className="h-7 w-full shrink-0 !rounded-none !py-0 !text-loam-600">
          {tall ? <ChevronDown className="h-5 w-5" aria-hidden /> : <ChevronUp className="h-5 w-5" aria-hidden />}
        </Button>
      )}
      <PlantHeader feature={feature} facts={facts} journal={journal} compact={compact} brief={phone && frame === 'map' && !tall && !slip} frame={frame} tab={tab} onTab={setPicked} onTalk={openTalk} />
      <div
        ref={page}
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={tabId(tab)}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-6 pt-3.5"
        onScroll={(e) => {
          const el = e.currentTarget
          setCompact((was) => compactAfter(was, el.scrollTop, el.scrollHeight - el.clientHeight))
        }}
      >
        {lead}
        {pending && <PendingUpdate key={pending.id} update={pending} actionsIn={foot} />}
        {feature.properties.rationale && (
          <section className="space-y-1 rounded-2xl bg-prune-50 p-3.5 text-sm text-prune-900">
            <h3 className="font-semibold">{t('plant_panel.draft_reason')}</h3>
            <p className="whitespace-pre-line leading-relaxed">{feature.properties.rationale}</p>
          </section>
        )}
        {tab === 'follow' && (
          <FollowTab feature={feature} facts={facts} journal={journal} months={months} measurable={measurable} trace={trace} onTrace={setTrace} save={save} onMeasured={measured} talk={talk} />
        )}
        {tab === 'place' && (
          <PlaceTab key={id} feature={feature} facts={facts} sheet={sheet} months={months} fall={fall} measurable={measurable} measuring={trace === 'measure'}
            onMeasuring={(on) => (on ? measure() : setTrace(null))} save={save} onMeasured={measured}
            onDate={() => { setPicked('sheet'); setLine('date') }} />
        )}
        {tab === 'sheet' && (
          <SheetTab key={id} feature={feature} facts={facts} save={save} open={line} onOpen={setLine} end={(
            <>
              {history.length > 0 && <HistoryList entries={history} />}
              {extra.map((s) => <s.component key={s.id} feature={feature} />)}
            </>
          )} />
        )}
      </div>
      {actions && <footer className="shrink-0 border-t border-loam-200 bg-loam-50 px-4 py-3">{actions}</footer>}
      {slip === 'note' && (
        <NoteSheet journal={journal} plantedOn={plantedPrecision(feature.properties.planted_on_precision) == null ? facts.plantedOn?.slice(0, 10) : undefined}
          onClose={() => setSlip(null)} onSaved={() => { setSlip(null); setPicked('follow'); if (page.current) page.current.scrollTop = 0 }} />
      )}
      {slip === 'planted' && <PlantedSheet feature={feature} onClose={() => setSlip(null)} />}
    </aside>
  )
  if (frame !== 'map') return body
  // Two thirds of the phone, so the plant stays in sight on the map; all of it to read, or to write a note.
  return (
    <ZoneCard id="inspector" zone={{ desktop: 'right', phone: 'sheet' }} priority={PRIORITY.inspector} className={clsx('md:h-full', tall || slip ? 'h-full' : 'h-[68%]')}>
      {body}
    </ZoneCard>
  )
}
