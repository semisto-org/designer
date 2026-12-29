import { Link } from '@inertiajs/react'
import { ArrowRight, BookOpen, Box, FolderOpen, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { itemLabel } from '@/components/journey/JourneyParts'
import { viewsFor } from '@/components/map_views/MapViews'
import { PlainButton } from '@/components/ui/PlainButton'
import { formatArea, t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { useGuide } from '@/map/editor/guide'
import { actionFor } from '@/map/panels/JourneyOverlay'
import { useStageSetter } from '@/map/panels/JourneyPanel'
import type { StudioProps } from './Studio'
import { useStudio } from './store'

/** The pages of the notebook a first visit needs; the workshop lists them all. */
const SIMPLE_VIEWS = ['project', 'palette', 'tasks', 'photos', 'documents', 'info']

/** Top left: the notebook of the place (its other pages), its name, and the next step written by hand. */
export function Notebook({ offerBuilder, timeEntries, onClassic, save }: StudioProps & { save: ReactNode }) {
  const editor = useEditor()
  const { map } = editor
  const simple = useStudio((s) => s.level === 'simple')
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', close)
    }
  }, [open])
  const views = viewsFor({ teamId: map.teamId, offerBuilder, timeEntries, role: map.role }).filter((v) => v.key !== 'map' && (!simple || SIMPLE_VIEWS.includes(v.key)))
  const today = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long' }).format(new Date())

  return (
    <div ref={box} className="relative max-w-[21rem] shrink-0">
      <div className="flex items-start gap-3.5">
        <PlainButton onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('studio.notebook.open')} title={t('studio.notebook.open')} className="studio-notebook pointer-events-auto">
          <BookOpen aria-hidden />
        </PlainButton>
        <div className="min-w-0">
          <h1 className="truncate font-serif text-[1.9375rem] leading-[1.15] text-prune-800" title={map.name}>{map.name}</h1>
          <div className="flex items-center gap-1.5 text-sm text-loam-700">
            <span className="truncate">{map.areaM2 ? t('studio.notebook.line', { date: today, area: formatArea(map.areaM2) }) : today}</span>
            {save && <span className="studio-save pointer-events-auto">{save}</span>}
          </div>
          {!map.hidesDesignSteps && <NextStep />}
        </div>
      </div>
      {open && (
        <nav aria-label={t('studio.notebook.pages')} className="studio-card studio-menu pointer-events-auto absolute left-0 top-[4.5rem] w-72">
          <p className="px-3 pb-1 pt-2 font-serif text-xl text-prune-800">{t('studio.notebook.pages')}</p>
          {views.map((v) => <Link key={v.key} href={`/maps/${map.id}${v.path}`}><v.icon aria-hidden />{t(`map_views.views.${v.key}`)}</Link>)}
          <Link href={`/maps/${map.id}/relief`}><Box aria-hidden />{t('studio.notebook.in_3d')}</Link>
          <hr />
          <Link href="/maps"><FolderOpen aria-hidden />{t('studio.notebook.all_maps')}</Link>
          <PlainButton onClick={onClassic}><Undo2 aria-hidden />{t('studio.notebook.classic')}</PlainButton>
        </nav>
      )}
    </div>
  )
}

/** « Et maintenant ? »: the next open thing of the journey, one line written by hand. */
function NextStep() {
  const editor = useEditor()
  const guide = useGuide()
  const setStage = useStageSetter()
  const tool = useDrawingState((s) => s.tool != null)
  const { target } = guide
  if (!editor.canEdit || !editor.map.boundary || !target || editor.activePanel != null || editor.drawing || tool) return null
  const action = actionFor(target, guide.focus, editor.map.stage, editor.canEdit)
  if (!action) return null
  const run = () => {
    if (target.kind === 'item' && target.panel) editor.openPanel(target.panel)
    else if (target.kind === 'advance') void setStage(target.stage)
    else if (target.kind === 'step_done') void setStage(guide.focus)
  }
  return (
    <PlainButton onClick={run} title={t('studio.notebook.next')} className="studio-next pointer-events-auto">
      <span>{target.kind === 'item' ? itemLabel(target.item) : action}</span><ArrowRight aria-hidden />
    </PlainButton>
  )
}
