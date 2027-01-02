import clsx from 'clsx'
import { Brush, ChevronDown, ChevronUp, Lasso, PencilRuler, Ruler, Search, Shapes, LandPlot, Circle, type LucideIcon } from 'lucide-react'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import { drawingStore, useDrawingState, type DrawingTool } from '@/map/drawing/store'
import { DrawnViewControl } from '@/map/drawn/DrawnViewControl'
import { useEditor } from '@/map/editor/EditorContext'
import { preload } from '@/map/panels/deferred'
import type { EditorPanel, PanelGroup } from '@/map/panels/registry'
import { ModeSwitch } from '@/map/time/ModeSwitch'
import { useSheet } from '@/map/tracing/store'
import { MiniCrate } from './Crate'
import { OutsideButton, UndoButton, WhereHint } from './Foot'
import { emptyHands } from './hands'
import { LevelSwitch } from './LevelSwitch'
import { openOnly, studioStore, useStudio } from './store'
import { useWidth } from './Studio'
import { useFoot } from './useFoot'

const TOOLS: { tool: NonNullable<DrawingTool>; icon: LucideIcon }[] = [
  { tool: 'draw', icon: Shapes }, { tool: 'measure', icon: Ruler }, { tool: 'zone', icon: LandPlot }, { tool: 'lasso', icon: Lasso }, { tool: 'sketch', icon: Brush },
]
const toolName = (tool: NonNullable<DrawingTool>) => ({
  draw: t('studio.bench.draw'), measure: t('studio.bench.measure'), zone: t('studio.bench.zone'), lasso: t('studio.bench.lasso'), sketch: t('studio.bench.sketch'), bubble: t('studio.bench.bubble'),
} as Record<string, string>)[tool]

/** The foot of the page in « Atelier »: the same crate, smaller, on a workbench with its tools and its drawer of sheets. */
export function Bench({ panels }: { panels: EditorPanel[] }) {
  const editor = useEditor()
  const tool = useDrawingState((s) => s.tool)
  const sheet = useSheet()
  const open = useStudio((s) => s.drawerOpen)
  const foot = useFoot()
  const [box, width] = useWidth()
  const named = width >= 1880
  const crowded = width > 0 && width < 1240
  // Someone who only reads the map can still measure on it.
  const all = sheet === 'bubbles' && editor.mode === 'project' ? [...TOOLS, { tool: 'bubble' as const, icon: Circle }] : TOOLS
  const tools = editor.canEdit ? all : TOOLS.filter((one) => one.tool === 'measure')
  const take = (next: NonNullable<DrawingTool>) => {
    const same = drawingStore.get().tool === next
    emptyHands(editor)
    if (!same) window.setTimeout(() => drawingStore.set({ tool: next }), 0)
  }
  return (
    <div ref={foot} data-tight={(!crowded && width > 0 && width < 1420) || undefined} className="studio-bench pointer-events-auto absolute inset-x-0 bottom-0">
      <div className="absolute inset-x-0 bottom-full"><WhereHint /></div>
      <div ref={box} className={clsx('flex items-center gap-x-3 gap-y-2 px-5 py-2.5', crowded && 'flex-wrap justify-between')}>
        <div className="flex items-center gap-2"><OutsideButton small />{editor.canEdit && <UndoButton small />}</div>
        {editor.canEdit && <MiniCrate size={!crowded && width < 1420 ? 42 : 48} />}
        <div role="toolbar" aria-label={t('studio.bench.tools')} className="flex items-center gap-0.5">
          {tools.map(({ tool: key, icon: Icon }) => (
            <PlainButton key={key} aria-pressed={tool === key} title={toolName(key)} onClick={() => take(key)} className="studio-tool">
              <Icon aria-hidden /><span className={named ? undefined : 'sr-only'}>{toolName(key)}</span>
            </PlainButton>
          ))}
          <PlainButton title={t('studio.crate.more')} onClick={() => openOnly({ finderOpen: !studioStore.get().finderOpen })} className="studio-tool">
            <Search aria-hidden /><span className="sr-only">{t('studio.crate.more')}</span>
          </PlainButton>
        </div>
        <div className="flex flex-1 items-center justify-end gap-3">
          <span className="studio-mode flex items-center gap-1.5"><ModeSwitch /><DrawnViewControl popoverUp className={crowded || width >= 1420 ? undefined : 'studio-tight'} /></span>
          {width >= 1640 && <Recent panels={panels} />}
          <PlainButton aria-expanded={open} title={t('studio.bench.drawer')} onClick={() => openOnly({ drawerOpen: !open })} className="studio-tool" data-drawer>
            <PencilRuler aria-hidden /><span>{t('studio.bench.sheets')}</span>{open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
          </PlainButton>
          <LevelSwitch />
        </div>
      </div>
      {open && <Drawer panels={panels} />}
    </div>
  )
}

/** The sheets opened last, one click away. */
function Recent({ panels }: { panels: EditorPanel[] }) {
  const { activePanel, openPanel } = useEditor()
  const recent = useStudio((s) => s.recent)
  return (
    <div role="group" aria-label={t('studio.bench.recent')} className="flex items-center gap-0.5">
      {recent.flatMap((id) => panels.find((p) => p.id === id) ?? []).slice(0, 4).map((p) => (
        <PlainButton key={p.id} aria-pressed={p.id === activePanel} title={t(p.label)} onClick={() => openPanel(p.id === activePanel ? null : p.id)} className="studio-tool">
          <p.icon aria-hidden /><span className="sr-only">{t(p.label)}</span>
        </PlainButton>
      ))}
    </div>
  )
}

const GROUPS: PanelGroup[] = ['observe', 'map', 'design', 'plant', 'share']
const groupName = (group: PanelGroup) => ({
  observe: t('studio.drawer.observe'), map: t('studio.drawer.map'), design: t('studio.drawer.design'), plant: t('studio.drawer.plant'), share: t('studio.drawer.share'),
})[group]

/** Every sheet of the workshop at once, by step, as the compartments of a drawer: no list behind another list. */
function Drawer({ panels }: { panels: EditorPanel[] }) {
  const { activePanel, openPanel, map } = useEditor()
  const pinned = useStudio((s) => s.pinned)
  const listed = panels.filter((p) => !p.hiddenFromRail || (p.id === 'journey' && !map.hidesDesignSteps))
  return (
    <nav aria-label={t('studio.bench.drawer')} className="studio-drawer">
      {GROUPS.map((group) => {
        const sheets = listed.filter((p) => p.group === group).sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
        return sheets.length > 0 && (
          <section key={group} style={{ flexGrow: Math.ceil(sheets.length / 4) }}>
            <h2>{groupName(group)}</h2>
            <ul>
              {sheets.map((p) => (
                <li key={p.id}>
                  <PlainButton
                    aria-pressed={p.id === activePanel || p.id === pinned} onPointerEnter={() => preload(p.component)}
                    onClick={() => { studioStore.set({ drawerOpen: false }); if (p.id !== pinned) openPanel(p.id === activePanel ? null : p.id) }}
                  >
                    <p.icon aria-hidden /><span>{t(p.label)}</span>
                  </PlainButton>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </nav>
  )
}
