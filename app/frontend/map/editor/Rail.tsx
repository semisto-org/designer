import clsx from 'clsx'
import { router } from '@inertiajs/react'
import { Box, Check, ChevronUp, Ellipsis, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { preload } from '@/map/panels/deferred'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { railPanels } from '@/map/editor/designSteps'
import { GuidePill } from '@/map/editor/GuidePill'
import { STAGES, useGuide } from '@/map/editor/guide'
import { parseExpanded, PHONE_BAR_LEFT_OUT, PHONE_BAR_SIZE, phoneBarItems, railItems } from '@/map/editor/railItems'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { RowButton } from '@/components/ui/RowButton'
import { useMapInstance } from '@/map/MapContext'
import { CurrentPhase } from '@/map/phases/CurrentPhase'
import { getSoilState } from '@/map/soil/store'
import { PRIORITY } from '@/map/layout/zones'
import type { EditorPanel, PanelGroup } from '@/map/panels/registry'
import type { MapStage } from '@/types'

const GROUPS: PanelGroup[] = [...STAGES, 'share']
const COLLAPSED_KEY = 'designer.editor.rail-collapsed'
const EXPANDED_KEY = 'designer.editor.rail-expanded'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

/** The rail's folded state, kept in this browser for every map. */
function useRailCollapsed(): [boolean, (value: boolean) => void] {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const update = useCallback((value: boolean) => {
    setCollapsed(value)
    try {
      window.localStorage.setItem(COLLAPSED_KEY, value ? '1' : '0')
    } catch {
      /* private window: this visit only */
    }
  }, [])
  return [collapsed, update]
}

/** The steps the person unfolded beyond their essential tools, kept in this browser for every map. */
function useExpandedGroups(): [Set<string>, (group: string) => void] {
  const [expanded, setExpanded] = useState(() => {
    try {
      return new Set(parseExpanded(window.localStorage.getItem(EXPANDED_KEY)))
    } catch {
      return new Set<string>()
    }
  })
  const toggle = useCallback((group: string) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(group)) next.delete(group)
      else next.add(group)
      try {
        window.localStorage.setItem(EXPANDED_KEY, JSON.stringify([...next]))
      } catch {
        /* private window: this visit only */
      }
      return next
    })
  }, [])
  return [expanded, toggle]
}

type RailProps = { panels: EditorPanel[] }

/**
 * The rail's steps with the tools they list now: every tool of a step the
 * person unfolded, the essential ones elsewhere (see railItems).
 */
function useRailGroups(all: EditorPanel[]) {
  const editor = useEditor()
  const guide = useGuide()
  const hidesSteps = editor.map.hidesDesignSteps
  const panels = railPanels(all, hidesSteps)
  const [expanded, toggle] = useExpandedGroups()
  // « À faire maintenant » is for whoever can do it: a reader has no dot to chase.
  const todoPanel = editor.canEdit && !hidesSteps && guide.target?.kind === 'item' ? guide.target.panel : null
  const groups = GROUPS.map((group) => {
    const all = panels.filter((p) => p.group === group && !p.hiddenFromRail).sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
    const { shown, hidden } = railItems(all, { expanded: expanded.has(group), pinned: [editor.activePanel, todoPanel] })
    const foldable = expanded.has(group) && all.some((p) => p.essential)
    return { group, items: shown, hidden, foldable }
  }).filter((g) => g.items.length > 0)
  return { groups, toggle, todoPanel }
}

/** Numbered circle of a step in the rail: filled for the step in focus, a check once done. */
function StepDot({ number, active, done }: { number: number; active: boolean; done: boolean }) {
  return (
    <span
      aria-hidden
      className={clsx(
        'grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-[10px] font-semibold',
        active || done ? 'bg-prune-600 text-white' : 'border border-[#9a9a9a] text-loam-500',
      )}
    >
      {done && !active ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : number}
    </span>
  )
}

/**
 * The tools of the editor, grouped by the four steps of the journey, with
 * their names (220 px), or as icons only (56 px). A desktop column beside the
 * map; on a phone, the same tools in a scrolling bar along the bottom.
 * On a Pro or Team map the groups keep their names, without numbers, checks
 * or a step in focus, under the design phase in progress (map/editor/designSteps).
 */
export function EditorRail({ panels }: RailProps) {
  const editor = useEditor()
  const guide = useGuide()
  const [collapsed, setCollapsed] = useRailCollapsed()
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null)
  const root = useRef<HTMLElement>(null)
  const { groups, toggle, todoPanel } = useRailGroups(panels)
  const hidesSteps = editor.map.hidesDesignSteps
  const doneSteps = new Set(guide.data?.steps.filter((s) => s.done).map((s) => s.key) ?? [])

  // A step picked in the header: bring its group into view.
  useEffect(() => {
    if (hidesSteps) return
    root.current?.querySelector(`[data-group="${editor.focusStage}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [editor.focusStage, hidesSteps])

  const showTip = (label: string, target: HTMLElement) => {
    if (!collapsed) return
    const rect = target.getBoundingClientRect()
    setTip({ label, top: rect.top + rect.height / 2, left: rect.right + 8 })
  }

  return (
    <nav
      ref={root}
      aria-label={t('editor.panels_nav')}
      className={clsx(
        'flex h-full shrink-0 flex-col border-r border-loam-900/10 bg-loam-50 transition-[width] duration-200 ease-out',
        collapsed ? 'w-14' : 'w-[220px]',
      )}
    >
      {/* « À faire maintenant » leaves the map while a panel is open, and waits here. */}
      {hidesSteps && (
        <CurrentPhase
          collapsed={collapsed}
          onOpen={() => editor.openPanel(editor.activePanel === 'design-phases' ? null : 'design-phases')}
          className={clsx('shrink-0', collapsed ? 'pt-3' : 'px-2.5 pt-3.5')}
        />
      )}
      {!hidesSteps && editor.activePanel != null && editor.activePanel !== 'journey' && <GuidePill collapsed={collapsed} />}
      <div className={clsx('flex min-h-0 flex-1 flex-col overflow-y-auto', collapsed ? 'items-center gap-1 py-3' : 'gap-3.5 px-2.5 py-3.5')}>
        {groups.map(({ group, items, hidden, foldable }) => {
          const index = STAGES.indexOf(group as never)
          const numbered = index >= 0 && !hidesSteps
          const active = numbered && group === editor.focusStage
          const label = index >= 0 ? t(`maps.stages.${group}`) : t('editor.rail.share')
          return (
            <section key={group} data-group={group} aria-label={label} className={clsx('flex flex-col', collapsed ? 'mt-2 items-center gap-1 first:mt-0' : 'gap-0.5')}>
              {collapsed ? (
                numbered
                  ? <StepDot number={index + 1} active={active} done={doneSteps.has(group as never)} />
                  : <span aria-hidden className="h-px w-6 bg-loam-900/10" />
              ) : (
                <h3 className="mb-1">
                  {/* Picking a step brings its next task forward in « À faire maintenant »
                      (the header's stepper used to do it; Michael, 2026-12-14). */}
                  <RowButton
                    disabled={!numbered}
                    aria-current={active ? 'step' : undefined}
                    onClick={() => numbered && editor.focusStep(group as MapStage)}
                    className={clsx(
                      'items-center gap-2 rounded-lg px-2 py-0.5 font-sans text-[10.5px] font-semibold uppercase tracking-[0.12em] disabled:hover:bg-transparent',
                      active ? 'text-prune-600' : 'text-loam-400 hover:text-loam-700',
                    )}
                  >
                    {numbered && <StepDot number={index + 1} active={active} done={doneSteps.has(group as never)} />}
                    {label}
                  </RowButton>
                </h3>
              )}
              {items.map((p) => {
                const open = editor.activePanel === p.id
                const todo = p.id === todoPanel
                const name = t(p.label)
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={collapsed ? name : undefined}
                    aria-pressed={open}
                    onClick={() => editor.openPanel(open ? null : p.id)}
                    onMouseEnter={(e) => { preload(p.component); showTip(name, e.currentTarget) }}
                    onMouseLeave={() => setTip(null)}
                    onFocus={(e) => { preload(p.component); showTip(name, e.currentTarget) }}
                    onBlur={() => setTip(null)}
                    className={clsx(
                      'relative flex items-center rounded-lg transition-colors active:scale-[0.98]',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
                      collapsed ? 'h-[30px] w-9 justify-center' : clsx('gap-2.5 px-2 text-left text-[13px]', active ? 'py-[7px]' : 'py-[5px]'),
                      open
                        ? clsx('bg-white font-semibold text-prune-600 shadow-[0_1px_3px_rgb(26_26_26/0.08)]', collapsed && 'h-[34px]')
                        : 'text-loam-600 hover:bg-loam-100 hover:text-loam-900',
                    )}
                  >
                    <p.icon className="h-4 w-4 shrink-0" aria-hidden />
                    {!collapsed && <span className="min-w-0 flex-1 truncate">{name}</span>}
                    {todo && (
                      <span
                        className={clsx('rounded-full bg-humus-400', collapsed ? 'absolute right-0.5 top-0.5 h-1.5 w-1.5' : 'h-[7px] w-[7px] shrink-0')}
                        title={t('editor.rail.todo')}
                      >
                        <span className="sr-only">{t('editor.rail.todo')}</span>
                      </span>
                    )}
                  </button>
                )
              })}
              {(hidden > 0 || foldable) && (
                <MoreTools collapsed={collapsed} hidden={hidden} onToggle={() => { setTip(null); toggle(group) }} />
              )}
            </section>
          )
        })}
      </div>
      <div className={clsx('shrink-0 py-2', collapsed ? 'flex justify-center' : 'px-2.5')}>
        <button
          type="button"
          onClick={() => { setTip(null); setCollapsed(!collapsed) }}
          aria-label={collapsed ? t('editor.rail.expand') : undefined}
          title={collapsed ? t('editor.rail.expand') : undefined}
          className={clsx(
            'flex items-center gap-2 rounded-lg text-xs text-loam-400 transition-colors hover:bg-loam-100 hover:text-loam-900',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
            collapsed ? 'h-8 w-9 justify-center' : 'w-full px-2 py-1.5',
          )}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <><PanelLeftClose className="h-[15px] w-[15px]" aria-hidden />{t('editor.rail.collapse')}</>}
        </button>
      </div>
      {tip && (
        <span
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-loam-900 px-2 py-1 text-xs font-medium text-white"
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.label}
        </span>
      )}
    </nav>
  )
}

/**
 * On a phone: five tools with their names along the bottom (the step in
 * focus first, see phoneBarItems) and one « Plus » that lists every tool by
 * step in a sheet. Never a scrolling row, never two « ••• ».
 */
export function EditorBar({ panels }: RailProps) {
  const editor = useEditor()
  const guide = useGuide()
  const [all, setAll] = useState(false)
  const hidesSteps = editor.map.hidesDesignSteps
  const todoPanel = editor.canEdit && !hidesSteps && guide.target?.kind === 'item' ? guide.target.panel : null
  const tools = railPanels(panels, hidesSteps).filter((p) => !p.hiddenFromRail)
  // Four tools, then « 3D » (the relief page) and « Plus ».
  const bar = phoneBarItems(tools.filter((p) => !PHONE_BAR_LEFT_OUT.includes(p.id)), {
    groups: GROUPS, focus: editor.focusStage, pinned: [editor.activePanel, todoPanel], size: PHONE_BAR_SIZE - 1,
  })

  // A panel opened from anywhere closes the list of tools.
  useEffect(() => setAll(false), [editor.activePanel])
  useTapOnMapCloses(all || editor.activePanel != null, () => {
    setAll(false)
    editor.openPanel(null)
  })

  const open = (id: string) => {
    setAll(false)
    editor.openPanel(editor.activePanel === id ? null : id)
  }

  return (
    <>
      <nav
        className="absolute inset-x-0 bottom-0 z-30 flex h-[calc(4.5rem+env(safe-area-inset-bottom,0px))] items-start gap-0.5 border-t border-loam-900/10 bg-white px-1 pb-[env(safe-area-inset-bottom,0px)] pt-1"
        aria-label={t('editor.panels_nav')}
      >
        {bar.map((p) => (
          <BarButton key={p.id} label={t(p.label)} pressed={editor.activePanel === p.id} todo={p.id === todoPanel} onPointerDown={() => preload(p.component)} onClick={() => open(p.id)}>
            <p.icon className="h-5 w-5" aria-hidden />
          </BarButton>
        ))}
        <BarButton label={t('editor.phone.three_d')} pressed={false} onClick={() => router.visit(`/maps/${editor.map.id}/relief`)}>
          <Box className="h-5 w-5" aria-hidden />
        </BarButton>
        <BarButton label={t('editor.phone.more')} pressed={all} onClick={() => setAll(!all)}>
          <Ellipsis className="h-5 w-5" aria-hidden />
        </BarButton>
      </nav>
      {/* « Passer à l'action » has no round button on a phone: it waits in « Plus », with the tools of « Planter ». */}
      {all && <AllTools panels={tools} todoPanel={todoPanel} onOpen={open} onClose={() => setAll(false)} />}
    </>
  )
}

/**
 * On a phone a touch on the map puts the open panel (or « Plus ») away: the
 * map is what the person came for (Michael, 2026-12-13). Except while the map
 * is the tool: a shape being drawn (and the tap that ends it), the parcels
 * picked on « Terrain », a soil point being placed.
 */
function useTapOnMapCloses(open: boolean, close: () => void) {
  const editor = useEditor()
  const instance = useMapInstance()
  const latest = useRef({ close, panel: editor.activePanel, drawing: editor.drawing, drewAt: 0 })
  useEffect(() => {
    const was = latest.current.drawing
    latest.current = { close, panel: editor.activePanel, drawing: editor.drawing, drewAt: was && !editor.drawing ? Date.now() : latest.current.drewAt }
  })
  useEffect(() => {
    if (!instance || !open) return
    const onClick = () => {
      const { close, panel, drawing, drewAt } = latest.current
      if (drawing || Date.now() - drewAt < 600) return
      if (panel && MAP_IS_THE_TOOL.has(panel)) return
      if (panel === 'soil' && getSoilState().placing) return
      close()
    }
    instance.on('click', onClick)
    return () => void instance.off('click', onClick)
  }, [instance, open])
}

/** Panels whose work is a tap on the map. */
const MAP_IS_THE_TOOL = new Set(['terrain'])

function BarButton({ label, pressed, todo = false, onClick, onPointerDown, children }: {
  label: string; pressed: boolean; todo?: boolean; onClick: () => void; onPointerDown?: () => void; children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      aria-pressed={pressed}
      onClick={onClick}
      onPointerDown={onPointerDown}
      className={clsx(
        'relative h-16 min-w-0 flex-1 !flex-col !gap-1 !rounded-xl !px-0.5 !py-1 !font-medium',
        pressed ? '!bg-prune-50 !text-prune-700' : '!text-loam-600',
      )}
    >
      {children}
      <span className="line-clamp-2 max-w-full text-center text-sm leading-[1.1]">{label}</span>
      {todo && <span aria-hidden className="absolute right-2 top-1 h-2 w-2 rounded-full bg-humus-400" />}
    </Button>
  )
}

/** « Plus »: every tool of the map, by step, in the phone's sheet. */
function AllTools({ panels, todoPanel, onOpen, onClose }: { panels: EditorPanel[]; todoPanel: string | null; onOpen: (id: string) => void; onClose: () => void }) {
  const editor = useEditor()
  const groups = GROUPS.map((group) => ({
    group,
    items: panels.filter((p) => p.group === group).sort((a, b) => (a.order ?? 50) - (b.order ?? 50)),
  })).filter((g) => g.items.length > 0)
  return (
    <ZoneCard id="all-tools" zone={{ desktop: 'left', phone: 'sheet' }} priority={PRIORITY.panel} className="max-h-[75%]">
      <section aria-label={t('editor.phone.all_tools')} className="flex min-h-0 flex-col rounded-xl bg-white shadow-xl ring-1 ring-loam-200">
        <header className="flex items-center justify-between gap-2 py-2 pl-4 pr-2">
          <h2 className="text-xl">{t('editor.phone.all_tools')}</h2>
          <IconButton label={t('common.close')} onClick={onClose}><X aria-hidden /></IconButton>
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-4">
          {editor.map.hidesDesignSteps && <CurrentPhase onOpen={() => onOpen('design-phases')} className="pt-0.5" />}
          {groups.map(({ group, items }) => (
            <div key={group}>
              <h3 className="mb-1.5 text-sm font-semibold text-loam-600">
                {STAGES.includes(group as MapStage) ? t(`maps.stages.${group}`) : t('editor.rail.share')}
              </h3>
              <div className="grid grid-cols-3 gap-1.5">
                {items.map((p) => (
                  <Button
                    key={p.id}
                    variant="ghost"
                    aria-pressed={editor.activePanel === p.id}
                    onPointerDown={() => preload(p.component)}
                    onClick={() => onOpen(p.id)}
                    className={clsx(
                      'relative min-h-16 !flex-col !gap-1 !rounded-xl !px-1 !py-2 !font-medium ring-1 ring-loam-100',
                      editor.activePanel === p.id ? '!bg-prune-50 !text-prune-700' : '!text-loam-700',
                    )}
                  >
                    <p.icon className="h-5 w-5" aria-hidden />
                    <span className="line-clamp-2 text-center text-sm leading-tight">{t(p.label)}</span>
                    {p.id === todoPanel && <span aria-hidden className="absolute right-2 top-2 h-2 w-2 rounded-full bg-humus-400" />}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </ZoneCard>
  )
}

/**
 * « 6 autres outils »: unfolds the step's other tools; « Moins d'outils »
 * folds a step the person unfolded back to its essential ones.
 */
function MoreTools({ collapsed, hidden, onToggle }: { collapsed: boolean; hidden: number; onToggle: () => void }) {
  const label = hidden > 0 ? t('editor.rail.more', { count: hidden }) : t('editor.rail.less')
  if (collapsed) {
    return (
      <IconButton size="sm" className="rounded-lg" label={label} onClick={onToggle}>
        {hidden > 0 ? <Ellipsis /> : <ChevronUp />}
      </IconButton>
    )
  }
  return (
    <Button variant="ghost" size="sm" className="mt-0.5 self-start" onClick={onToggle}>
      {hidden > 0 ? <Ellipsis className="h-4 w-4" aria-hidden /> : <ChevronUp className="h-4 w-4" aria-hidden />}
      {label}
    </Button>
  )
}
