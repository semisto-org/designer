import { ChevronLeft, ChevronRight, Copy, CopyCheck, Ellipsis, MessageCircle, Move, Trash2, X } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useThreads } from '@/collab/threadsStore'
import { formatDate, strataLabel, todayIso } from '@/components/plants/format'
import { StrataPlate } from '@/components/plants/StrataPlate'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { MenuItem } from '@/components/ui/MenuItem'
import { TabButton } from '@/components/ui/TabButton'
import { t } from '@/lib/i18n'
import { ShortcutKey } from '@/map/drawing/ShapeEditButton'
import { startShapeEdit } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { duplicateFeature } from '@/map/editor/duplicateFeature'
import { STRATA_COLORS } from '@/map/plants/strata'
import { inkOn } from '@/map/plants/strataColors'
import { useVariants } from '@/map/variants/store'
import { variantOf } from '@/map/variants/variants'
import type { MapFeature } from '@/types'
import type { Journal, PlantFacts } from './hooks'
import { survivalOf } from './hooks'
import { PANEL_TABS, plantsAround, tabAfter, type PanelTab } from './logic'
import { SurvivalPill } from './SurvivalPill'
import { usePlantsShown } from './neighbours'

export const tabId = (tab: PanelTab) => `plant-tab-${tab}`
export const PANEL_ID = 'plant-tabpanel'

/**
 * The head of a plant's panel: its number with the plants before and after
 * it, its name, how it was last seen, then the three tabs. It shrinks to one
 * line while the page is read, so the page keeps the height.
 */
export function PlantHeader({ feature, facts, journal, compact: scrolled, brief, frame, tab, onTab, onTalk }: {
  feature: MapFeature
  facts: PlantFacts
  journal: Journal
  /** The page below is scrolled: one line is enough. */
  compact: boolean
  /** The phone's lower height: name and state on one line, so the page has room. */
  brief: boolean
  frame: 'map' | 'page'
  tab: PanelTab
  onTab: (tab: PanelTab) => void
  onTalk: () => void
}) {
  const editor = useEditor()
  const id = feature.properties.id
  const { threads } = useThreads(editor.map.id)
  const messages = threads.find((thread) => thread.key === `MapFeature:${id}`)?.count ?? 0
  const { species, variety, strata, number } = facts
  const name = (species ? species.commonName ?? species.latinName : feature.properties.name) || t('plant_panel.unknown_name')
  const compact = scrolled && !brief
  const loading = facts.speciesId != null && !facts.data
  const latin = species ? (species.latinName !== name ? species.latinName : null) : loading ? null : t('plant_panel.unknown_latin')

  return (
    <header className="shrink-0 bg-loam-50 pl-3 pr-2 pt-2">
      <div className="flex min-h-10 items-center gap-0.5">
        <Stepper feature={feature} show={frame === 'map' && !compact}>
          {number != null && (
            <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-loam-200 px-2.5 text-sm font-semibold tabular-nums text-loam-900"
              style={strata ? { background: STRATA_COLORS[strata], color: inkOn(STRATA_COLORS[strata]) } : undefined}>
              {number}
            </span>
          )}
        </Stepper>
        {compact && <p aria-hidden className="min-w-0 truncate pl-2 font-serif text-xl font-medium text-loam-900">{name}</p>}
        <span className="flex-1" />
        <IconButton label={t('plant_panel.talk', { count: messages })} onClick={onTalk} className={clsx(messages > 0 && '!w-auto gap-1 px-2.5 text-sm font-semibold')}>
          <MessageCircle aria-hidden />{messages > 0 && <span aria-hidden>{messages}</span>}
        </IconButton>
        {editor.canEdit && <PlantMenu feature={feature} frame={frame} />}
        <IconButton label={t('common.close')} onClick={() => editor.select(null)}><X aria-hidden /></IconButton>
      </div>

      {brief ? (
        <div className="flex items-center gap-2 pl-1">
          <h2 className="min-w-0 truncate font-serif text-xl font-medium text-loam-900">{loading ? '…' : name}</h2>
          <PlantState feature={feature} facts={facts} journal={journal} pillOnly />
        </div>
      ) : <div className={clsx('flex items-start gap-2 pl-1 pt-1', compact && 'sr-only')}>
        <div className="min-w-0 flex-1 pb-1">
          <h2 className="break-words font-serif text-[1.75rem] font-medium leading-[1.1] text-loam-900">
            {loading ? '…' : name}{variety && <span className="block text-xl text-loam-700">‘{variety.name}’</span>}
          </h2>
          {(latin || strata) && (
            <p className="mt-0.5 text-sm text-loam-700">
              {species?.slug ? (
                <a href={`/plants/${species.slug}`} target="_blank" rel="noreferrer" title={t('plant_feature.specimen.species_sheet')} className="underline decoration-loam-400 underline-offset-2 hover:decoration-loam-900">
                  {latin ? <i>{latin}</i> : t('plant_feature.specimen.species_sheet')}
                </a>
              ) : latin}
              {strata && <> · {strataLabel(strata)}</>}
            </p>
          )}
          <PlantState feature={feature} facts={facts} journal={journal} />
        </div>
        {strata && <StrataPlate strata={strata} className="-mt-2 h-20 w-24 shrink-0" />}
      </div>}

      <div role="tablist" aria-label={t('plant_panel.tabs.label')} className="mt-1 grid grid-cols-3 border-b border-loam-300">
        {PANEL_TABS.map((each) => (
          <TabButton key={each} id={tabId(each)} role="tab" active={tab === each} aria-selected={tab === each} aria-controls={PANEL_ID} tabIndex={tab === each ? 0 : -1}
            className="min-h-11 justify-center !px-1" onClick={() => onTab(each)}
            onKeyDown={(e) => {
              const next = tabAfter(each, e.key)
              if (!next) return
              e.preventDefault()
              onTab(next)
              document.getElementById(tabId(next))?.focus()
            }}>
            {t(`plant_panel.tabs.${each}`)}
          </TabButton>
        ))}
      </div>
    </header>
  )
}

/** How it is, and since when we know. */
function PlantState({ feature, facts, journal, pillOnly = false }: { feature: MapFeature; facts: PlantFacts; journal: Journal; pillOnly?: boolean }) {
  const variants = useVariants((s) => s.variants)
  const survival = survivalOf(journal.latest)
  const seen = journal.latest ?? journal.entries?.[0]
  const own = variantOf(feature.properties)
  const variant = own != null ? variants.find((v) => v.id === own)?.name : null
  const plain = 'inline-block rounded-full bg-prune-100 px-2.5 py-0.5 text-sm font-semibold text-prune-800'
  return (
    <p className={clsx('flex items-center gap-x-2 gap-y-1 text-sm text-loam-700', pillOnly ? 'shrink-0' : 'mt-1.5 flex-wrap')}>
      {facts.draft ? <span className={plain}>{t(feature.properties.source === 'ai' ? 'plant_panel.state.draft_ai' : 'plant_panel.state.draft')}</span>
        : !facts.plantedOn ? <span className={plain}>{t('plant_panel.state.planned')}</span>
          : survival ? <SurvivalPill survival={survival} />
            : <span className={plain}>{t('plant_panel.state.in_ground')}</span>}
      {pillOnly ? null : facts.plantedOn && !facts.draft ? journal.entries && (
        <span>{!seen ? t('plant_panel.never_seen')
          : seen.observedOn.slice(0, 10) === todayIso() ? t('plant_panel.seen_today')
            : t('plant_panel.seen_on', { date: formatDate(seen.observedOn) })}</span>
      ) : variant && <span>{t('plant_panel.in_variant', { name: variant })}</span>}
    </p>
  )
}

/** « ‹ 53 › »: the plants of the plan one after the other, as one walks along them. */
function Stepper({ feature, show, children }: { feature: MapFeature; show: boolean; children: React.ReactNode }) {
  const plants = usePlantsShown()
  const goTo = useGoToPlant()
  const around = show ? plantsAround(feature.properties.id, plants.map((f) => ({ id: f.properties.id, number: typeof f.properties.number === 'number' ? f.properties.number : null }))) : null
  if (!around) return <>{children}</>
  return (
    <>
      <IconButton label={t('plant_panel.previous')} onClick={() => goTo(around.previous)}><ChevronLeft aria-hidden /></IconButton>
      {children}
      <IconButton label={t('plant_panel.next')} onClick={() => goTo(around.next)}><ChevronRight aria-hidden /></IconButton>
    </>
  )
}

/** Opens another plant's panel; the map follows only when that plant is out of sight. */
export function useGoToPlant() {
  const editor = useEditor()
  return (id: number) => {
    const target = editor.features.find((f) => f.properties.id === id)
    if (!target) return
    editor.select(id)
    const map = editor.instance
    if (!map || target.geometry.type !== 'Point') return
    const at = target.geometry.coordinates as [number, number]
    const box = map.getCanvas().getBoundingClientRect()
    const { x, y } = map.project(at)
    // What the side cards (or the phone's sheet) cover is out of sight too.
    const under = document.elementFromPoint(box.left + x, box.top + y)
    if (x < 0 || y < 0 || x > box.width || y > box.height || under?.closest('[data-zone-card]')) map.easeTo({ center: at })
  }
}

/** « … »: what one does to the plant as a whole. */
function PlantMenu({ feature, frame }: { feature: MapFeature; frame: 'map' | 'page' }) {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = feature.properties.id

  useEffect(() => { setOpen(false) }, [id])
  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  function onKeyDown(e: KeyboardEvent) {
    if (!open) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      setOpen(false)
      button.current?.focus()
      return
    }
    if (e.key === 'Tab') { setOpen(false); return }
    const items = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null
    if (to == null) return
    e.preventDefault()
    items[(to + items.length) % items.length]?.focus()
  }
  const act = (run: () => void) => () => { setOpen(false); run() }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <IconButton ref={button} label={t('plant_panel.more')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis aria-hidden /></IconButton>
      {open && (
        <div role="menu" aria-label={t('plant_panel.more')} className="absolute right-0 top-full z-30 mt-1 w-64 rounded-2xl bg-white p-1.5 text-sm shadow-xl ring-1 ring-loam-200">
          {/* Moving, copying where one clicks and picking several need the map. */}
          {frame === 'map' && (
            <>
              <MenuItem className="min-h-10" disabled={editor.drawing} title={t('drawing.edit.move_title')} onClick={act(() => startShapeEdit(id))}>
                <Move aria-hidden /><span className="flex-1">{t('plant_panel.move')}</span><ShortcutKey />
              </MenuItem>
              {feature.properties.status === 'active' && (
                <MenuItem className="min-h-10" title={t('selection.duplicate.hint')} onClick={act(() => void duplicateFeature(editor, feature))}>
                  <Copy aria-hidden />{t('selection.duplicate.action')}
                </MenuItem>
              )}
              <MenuItem className="min-h-10" title={t('selection.start_hint')} onClick={act(() => {
                editor.select(null)
                editor.setSelection([id])
                editor.setMultiSelect(true)
              })}>
                <CopyCheck aria-hidden />{t('plant_panel.select_several')}
              </MenuItem>
            </>
          )}
          {/* No « are you sure? »: the toast that follows offers « Annuler », and ⌘Z too. */}
          <MenuItem danger className="min-h-10" onClick={act(() => void editor.deleteFeature(id).catch((e: Error) => editor.notify(e.message, 'error')))}>
            <Trash2 aria-hidden />{t('common.delete')}
          </MenuItem>
        </div>
      )}
    </div>
  )
}

/** A wide button of the phone's foot: an icon over its word. */
export function BigAction({ icon, label, onClick, primary }: { icon: React.ReactNode; label: string; onClick: () => void; primary?: boolean }) {
  return (
    <Button variant={primary ? 'primary' : 'ghost'} onClick={onClick} className={clsx('min-h-14 min-w-0 flex-1 !flex-col !gap-0.5 !rounded-2xl !px-2 [&_svg]:h-5 [&_svg]:w-5', !primary && 'bg-white ring-1 ring-inset ring-prune-600')}>
      {icon}{label}
    </Button>
  )
}
