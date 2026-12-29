import clsx from 'clsx'
import { ArrowRight, ChevronDown, ChevronUp, Footprints } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { openHelp } from '@/components/help/openHelp'
import { Button } from '@/components/ui/Button'
import { itemLabel, stageLabel } from '@/components/journey/JourneyParts'
import { JOURNEY_REFRESH, useGuideCollapsed, useSeen } from '@/lib/journeyFlags'
import { isLayersPanel } from '@/lib/journeyPanels'
import { refreshJourney } from '@/lib/journeyStore'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useEditor } from '@/map/editor/EditorContext'
import { STAGES, useGuide, type GuideTarget } from '@/map/editor/guide'
import { SEASONS, seasonToObserve } from '@/map/editor/guideTarget'
import { useStageSetter } from '@/map/panels/JourneyPanel'
import { useStudioLevel } from '@/map/studio/store'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import { openFirstHour } from '@/map/first_hour/FirstHourOverlay'
import { MissionList, missionsDone } from '@/map/first_hour/Missions'
import type { FirstHourMissions, JourneySeason, Season } from '@/types/journey'

/**
 * Always mounted in the editor: keeps the journey fresh (recomputed when
 * the map changes), notes which browser-only items were seen, and shows the
 * "À faire maintenant" card: the next thing to do in the step in focus.
 * The card folds to one line but never closes, so the guidance is never lost.
 * Nothing of it on a Pro or Team map (map/editor/designSteps).
 */
export default function JourneyOverlay() {
  return useEditor().map.hidesDesignSteps ? null : <Journey />
}

function Journey() {
  const editor = useEditor()
  const mapId = editor.map.id
  const studio = useStudioLevel()
  const [seen, setSeenFlag] = useSeen(mapId)
  const [tick, setTick] = useState(0)

  // Opening the data layers panel counts as having looked at the layers.
  const activePanel = editor.activePanel
  useEffect(() => {
    if (activePanel && isLayersPanel(activePanel)) setSeenFlag('layers_seen', true)
  }, [activePanel, setSeenFlag])

  useEffect(() => {
    const onRefresh = () => setTick((n) => n + 1)
    window.addEventListener(JOURNEY_REFRESH, onRefresh)
    return () => window.removeEventListener(JOURNEY_REFRESH, onRefresh)
  }, [])

  // What the checklists depend on, as a cheap signature of the map's state.
  const signature = useMemo(() => {
    const counts = new Map<string, number>()
    for (const f of editor.features) {
      const k = `${f.properties.layer}:${f.properties.status}`
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    return [...counts.entries()].sort().join('|')
  }, [editor.features])

  const seenKey = seen.join(',')
  useEffect(() => {
    const timer = window.setTimeout(() => void refreshJourney(mapId, seenKey ? seenKey.split(',') : []), 350)
    return () => window.clearTimeout(timer)
  }, [mapId, editor.map.stage, Boolean(editor.map.boundary), signature, seenKey, tick])

  // In the studio, the next step is a line under the name of the place (map/studio/Notebook).
  if (!editor.canEdit || editor.activePanel === 'journey' || studio) return null
  return <GuideCard />
}

function GuideCard() {
  const editor = useEditor()
  const desktop = useMediaQuery('(min-width: 768px)')
  const guide = useGuide()
  const [stored, setStored] = useGuideCollapsed(editor.map.id)
  // An open panel takes the left of the map: from md up the card becomes a
  // pill in the rail (map/editor/Rail), which opens it on demand. On a phone
  // the map keeps its room (Michael, 2026-12-13): the task to do shows as a
  // dot on its tool in the bar.
  if (!desktop || !guide.data || !guide.target || editor.activePanel != null) return null
  const collapsed = stored ?? false
  return (
    // The start of the foot of the map from md up; on a phone, a message under the toolbar that waits behind an AI's drafts (map/layout/zones).
    <ZoneCard id="journey" zone={{ desktop: 'bottom', phone: 'top' }} priority={PRIORITY.guide} order={0} className="w-full md:w-[300px] md:shrink-0">
      <GuideCardBody collapsed={collapsed} setCollapsed={setStored} />
    </ZoneCard>
  )
}

/**
 * The card itself, folded to one line or unfolded: in the foot of the map,
 * or opened from the rail's pill (`setCollapsed(true)` then closes it).
 */
export function GuideCardBody({ collapsed, setCollapsed, onAction }: { collapsed: boolean; setCollapsed: (value: boolean) => void; onAction?: () => void }) {
  const editor = useEditor()
  const guide = useGuide()
  const setStage = useStageSetter()
  if (!guide.data || !guide.target) return null

  const target = guide.target
  const focus = guide.focus
  const season = seasonToObserve(guide.data)
  const action = actionFor(target, focus, editor.map.stage, editor.canEdit)
  const run = () => {
    onAction?.()
    if (target.kind === 'item' && target.panel) editor.openPanel(target.panel)
    else if (target.kind === 'advance') void setStage(target.stage)
    else if (target.kind === 'step_done' && focus !== editor.map.stage) void setStage(focus)
  }

  return (
    <section aria-label={t('editor.guide.title')}>
      {collapsed ? (
        <div className="flex items-center gap-1 rounded-2xl bg-white py-1.5 pl-3 pr-1.5 shadow-[0_6px_16px_rgb(26_26_26/0.18)]">
          <button
            type="button" onClick={action ? run : () => setCollapsed(false)}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg py-1 text-left text-sm font-medium text-prune-700 hover:text-prune-900"
          >
            <span className="truncate">{t('editor.guide.collapsed', { action: action ?? t('editor.guide.step_title.' + focus) })}</span>
            {action && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />}
          </button>
          <button
            type="button" onClick={() => setCollapsed(false)}
            aria-label={t('editor.guide.expand')} title={t('editor.guide.expand')} aria-expanded={false}
            className="shrink-0 rounded-lg p-1.5 text-loam-500 hover:bg-[#f4f1ea] hover:text-loam-900"
          >
            <ChevronUp className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-[0_6px_16px_rgb(26_26_26/0.18)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg leading-none">{t('editor.guide.title')}</h2>
            <button
              type="button" onClick={() => setCollapsed(true)}
              aria-label={t('editor.guide.collapse')} title={t('editor.guide.collapse')} aria-expanded
              className="-mr-1.5 rounded-lg p-1.5 text-loam-500 hover:bg-[#f4f1ea] hover:text-loam-900"
            >
              <ChevronDown className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <div
            role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={guide.percent}
            aria-label={t('editor.guide.progress', { percent: guide.percent })} title={t('editor.guide.progress', { percent: guide.percent })}
            className="h-1 overflow-hidden rounded-full bg-prune-100"
          >
            <div className="h-full rounded-full bg-prune-600 transition-[width] duration-200 ease-out" style={{ width: `${Math.max(guide.percent, 3)}%` }} />
          </div>
          <div className="flex flex-col gap-2 rounded-[10px] bg-prune-50 px-3 py-2.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-prune-600">
              <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-prune-600 text-[10px] text-white">{STAGES.indexOf(focus) + 1}</span>
              {t(`editor.guide.step_title.${focus}`)}
            </p>
            <p className="text-sm leading-[1.45] text-loam-600">{bodyFor(target, guide.data.steps.find((s) => s.key === focus)?.items.find((i) => target.kind === 'item' && i.key === target.item)?.target)}</p>
            {action && (
              <button
                type="button" onClick={run}
                className="inline-flex items-center gap-1.5 self-start rounded-full bg-prune-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-prune-800 active:scale-[0.98]"
              >
                {action}<ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          {guide.data.firstHour
            ? <MissionsInvite data={guide.data.firstHour} onOpen={() => { onAction?.(); openFirstHour() }} />
            : season && guide.data.season && <SeasonInvite season={season} year={guide.data.season} />}
          <button type="button" onClick={() => { onAction?.(); editor.openPanel('journey') }} className="self-start text-sm font-medium text-prune-700 hover:underline">
            {t('editor.guide.all_steps')}
          </button>
        </div>
      )}
    </section>
  )
}

/**
 * « Ta première heure », during its first weeks: the three missions outside,
 * ticked as the observations come in (they include today's season, so the
 * season invitation waits behind them).
 */
function MissionsInvite({ data, onOpen }: { data: FirstHourMissions; onOpen: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-dashed border-leaf-300 bg-leaf-50 px-3 py-2.5">
      <p className="flex items-center justify-between gap-2 text-sm font-semibold text-leaf-800">
        <span className="flex items-center gap-2">
          <Footprints className="h-4 w-4 shrink-0" aria-hidden />
          {t(data.done ? 'place_reading.missions.done_title' : 'place_reading.missions.title')}
        </span>
        {!data.done && <span className="font-normal text-loam-500">{t('place_reading.missions.progress', { done: missionsDone(data.missions) })}</span>}
      </p>
      {data.done
        ? <p className="text-sm leading-[1.45] text-loam-600">{t('place_reading.missions.done_body')}</p>
        : <MissionList data={data} compact />}
      {!data.done && (
        <Button variant="leaf" size="sm" onClick={onOpen} className="self-start">
          {t('place_reading.missions.open')}
        </Button>
      )}
    </div>
  )
}

/**
 * Today's season, never observed yet: an invitation to go out, beside the
 * next action and never instead of it. The four seasons show the year of
 * observation; the signs themselves are noted from the phone.
 */
function SeasonInvite({ season, year }: { season: Season; year: JourneySeason }) {
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-dashed border-leaf-300 bg-leaf-50 px-3 py-2.5">
      <p className="flex items-center gap-2 text-sm font-semibold text-leaf-800">
        <Footprints className="h-4 w-4 shrink-0" aria-hidden />
        {t(`journey.season.title.${season}`)}
      </p>
      <p className="text-sm leading-[1.45] text-loam-600">{t(`journey.season.body.${season}`)}</p>
      <ol className="flex gap-1" aria-label={t('journey.season.observed', { count: year.observed })} title={t('journey.season.observed', { count: year.observed })}>
        {SEASONS.map((s) => {
          const seen = !year.missing.includes(s)
          return (
            <li
              key={s}
              aria-label={`${t(`journey.season.names.${s}`)} : ${t(seen ? 'journey.season.seen' : 'journey.season.unseen')}`}
              className={clsx(
                'flex-1 rounded-full px-1.5 py-0.5 text-center text-sm',
                seen ? 'bg-leaf-600 text-white' : 'border border-leaf-300 text-leaf-800',
                s === season && 'font-semibold',
              )}
            >
              {t(`journey.season.names.${s}`)}
            </li>
          )
        })}
      </ol>
      <Button variant="leaf" size="sm" onClick={() => openHelp('le-carnet-des-saisons')} className="self-start">
        {t('journey.season.how')}
      </Button>
    </div>
  )
}

/** The button of the card, or null when there is nothing to click. */
export function actionFor(target: GuideTarget, focus: string, stage: string, canEdit: boolean): string | null {
  if (target.kind === 'item') return target.panel ? itemLabel(target.item) : null
  if (target.kind === 'advance') return canEdit ? t('journey.panel.advance_cta', { stage: stageLabel(target.stage) }) : null
  if (target.kind === 'step_done') return canEdit && focus !== stage ? t('editor.guide.mark_stage') : null
  return null
}

function bodyFor(target: GuideTarget, itemTarget: number | undefined): string {
  if (target.kind === 'item') return t(`journey.items.${target.item}.now`, { target: itemTarget ?? 0 })
  if (target.kind === 'advance') return t('journey.panel.advance_body', { stage: stageLabel(target.stage) })
  if (target.kind === 'step_done') return t('editor.guide.step_done')
  return t('journey.panel.complete_body')
}
