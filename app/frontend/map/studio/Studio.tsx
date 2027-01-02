import { useEffect, useRef, useState } from 'react'
import { SaveIndicator } from '@/map/editor/SaveIndicator'
import { Inspector } from '@/map/editor/Inspector'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import { useDrawingState } from '@/map/drawing/store'
import { isPlant } from '@/map/plants/properties'
import type { EditorPanel } from '@/map/panels/registry'
import { usePresentation } from '@/map/presentation/store'
import { availableMoments } from '@/map/time/moment'
import { setMode, setMoment } from '@/map/time/store'
import { PencilFilters } from './art'
import { Bench } from './Bench'
import { Corner } from './Corner'
import { ElementTag } from './ElementTag'
import { Finder } from './Finder'
import { Foot } from './Foot'
import { Garden } from './Garden'
import { useFraming } from './frame'
import { handsLayout, type HandsLayout } from './interface'
import { Notebook } from './Notebook'
import { Outline } from './Outline'
import { Outside } from './Outside'
import { PlantFirst } from './PlantFirst'
import { Sheets } from './Sheets'
import { Sky } from './Sky'
import { Stem } from './Stem'
import { stopRain } from './rain'
import { opened, openOnly, studioStore, useStudio } from './store'
import './studio.css'

/** What the parts of the page share: every sheet this person may open, and the way back to the classic interface. */
export type StudioProps = { panels: EditorPanel[]; offerBuilder: boolean; timeEntries: boolean; onClassic: () => void; keepCamera?: boolean }

/** With less than this between two sheets, the stem of years keeps only its marks. */
const STEM_WIDTH = 1140
/** The sky needs this much between the name of the place and the actions, else it takes a line of its own. */
const SKY_WIDTH = 400

/**
 * The editor as a page of the field notebook (docs/point-of-view.md): the
 * land in the middle, a crate of things to put on it at the foot, the sun
 * and a cloud above, the stem of years on the right. Two levels: « Simple »,
 * and « Atelier », which adds the tools and every sheet. All the work stays
 * the editor's own (useEditor, the panels, the overlays): the studio only
 * lays it out otherwise.
 */
export default function Studio(props: StudioProps) {
  const editor = useEditor()
  const simple = useStudio((s) => s.level === 'simple')
  const presenting = usePresentation((s) => s.presenting)
  const [free, freeWidth] = useWidth()
  const [middle, middleWidth] = useWidth()
  useOneAtATime(editor, simple)
  const [page, pageWidth] = useWidth()
  const layout: HandsLayout = handsLayout(pageWidth || 1140, window.innerHeight)
  const tool = useDrawingState((s) => s.tool != null)
  const left = usePx(free, freeWidth)
  useFraming({ left, width: pageWidth || freeWidth, level: simple ? 'simple' : 'workshop', keep: props.keepCamera === true })
  useKeyboard()
  useStopRain()
  // The tools lay their cards at the top of the page: the sky leaves them the place.
  const busy = editor.drawing || tool || editor.selection.length > 0
  const latest = useRef(editor)
  latest.current = editor

  useEffect(() => {
    if (!simple) return
    setMode('project')
    // A sheet that fills the page does not come back by itself over the land.
    const { activePanel, openPanel } = latest.current
    if (props.panels.find((p) => p.id === activePanel)?.modal && !new URLSearchParams(window.location.search).has('panel')) openPanel(null)
    // The garden is shown grown first: that is what one designs for.
    const { features, moment, timeline } = latest.current
    if (moment === 'today' && features.some(isPlant) && availableMoments(timeline).includes('year15')) setMoment('year15')
  }, [simple]) // eslint-disable-line react-hooks/exhaustive-deps
  useEscape()

  if (presenting) return <Garden />
  // A sheet, a card or the discussion takes part of the page.
  const covered = freeWidth < window.innerWidth - 24
  const ownLine = middleWidth > 0 && middleWidth < SKY_WIDTH
  const drawer = useStudio((s) => s.drawerOpen) && !simple
  return (
    <>
      <Garden />
      <PencilFilters />
      <div aria-hidden className="studio-veil pointer-events-none absolute inset-0 z-[5]" data-level={simple ? 'simple' : 'workshop'} />

      {/* Above the sheets: what is always there, and what unfolds from it. */}
      <div className="studio pointer-events-none absolute inset-0 z-30">
        <div className="absolute inset-x-0 top-0 flex items-start gap-4 px-5 pt-4">
          <Notebook {...props} save={editor.canEdit ? <SaveIndicator /> : null} />
          <div ref={middle} className="studio-sky flex h-0 min-w-0 flex-1 justify-center" data-level={simple ? 'simple' : 'workshop'}>
            {!busy && !ownLine && middleWidth > 0 && <Sky width={Math.min(620, middleWidth)} />}
          </div>
          <Corner simple={simple} />
        </div>
        <div className="absolute inset-y-0" style={{ left: 'var(--zone-left, 0px)', right: 'var(--zone-right, 0px)' }}>
          <Finder panels={props.panels} />
          <Outside />
        </div>
      </div>

      <div className="studio pointer-events-none absolute inset-0 z-10">
        <div ref={free} className="absolute inset-y-0" style={{ left: 'var(--zone-left, 0px)', right: 'var(--zone-right, 0px)' }}>
          {!busy && ownLine && !covered && !drawer && (
            <div className="absolute inset-x-0 top-28 flex justify-center"><Sky width={Math.min(560, freeWidth - 170)} /></div>
          )}
          {<Stem compact={freeWidth > 0 && covered && freeWidth < STEM_WIDTH} />}
        </div>
        {/* The hands stay where they are whatever opens: only the workshop's bench changes them. */}
        {simple && <div ref={page} className="absolute inset-0"><Foot layout={layout} width={pageWidth} /></div>}
        {!simple && <Bench panels={props.panels} />}
      </div>

      <Sheets panels={props.panels} simple={simple} />
      {editor.selected && (simple && editor.selected.properties.status !== 'draft'
        ? <Selected />
        : <Inspector feature={editor.selected} />)}
      <PlantFirst />
      {!editor.map.boundary && editor.canEdit && <Outline />}
    </>
  )
}

/** An element in Simple: its label first, its full sheet on demand. */
function Selected() {
  const { selected } = useEditor()
  const detailId = useStudio((s) => s.detailId)
  if (!selected) return null
  return detailId === selected.properties.id ? <Inspector feature={selected} /> : <ElementTag key={selected.properties.id} feature={selected} />
}

/**
 * One thing beside the land at a time in Simple: opening a sheet puts the
 * element down, and the other way round. In the workshop, only a third one
 * (a sheet kept open on the left, another one on the right) does so.
 */
function useOneAtATime(editor: Editor, simple: boolean) {
  const { activePanel, selectedId, select, openPanel } = editor
  const pinned = useStudio((s) => s.pinned)
  const last = useRef({ activePanel, selectedId })
  useEffect(() => {
    const before = last.current
    last.current = { activePanel, selectedId }
    if (before.selectedId !== selectedId) studioStore.set({ detailId: null })
    if (activePanel && activePanel !== before.activePanel) opened(activePanel)
    if (!simple && (!pinned || activePanel === pinned)) return
    if (activePanel && activePanel !== before.activePanel && selectedId != null) select(null)
    else if (selectedId != null && selectedId !== before.selectedId && activePanel) openPanel(null)
  }, [activePanel, selectedId, select, openPanel, simple, pinned])
}

/** Where the free part of the page starts: the width of what is open on the left. */
function usePx(ref: unknown, width: number): number {
  const { instance } = useEditor()
  const [left, setLeft] = useState(0)
  useEffect(() => { setLeft(parseFloat(getComputedStyle(instance.getContainer()).getPropertyValue('--zone-left')) || 0) }, [instance, width, ref])
  return left
}

/** The keyboard of a tablet is up: the hands step aside for what one types (studio.css reads `data-typing`). */
function useKeyboard() {
  useEffect(() => {
    const root = document.documentElement
    const view = window.visualViewport
    const read = () => {
      const typing = document.activeElement?.matches('input:not([type=range], [type=checkbox], [type=radio]), textarea, select') ?? false
      const keyboard = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0
      root.toggleAttribute('data-typing', typing && (keyboard > 150 || window.innerHeight < 560))
      root.style.setProperty('--keyboard', `${Math.round(keyboard)}px`)
    }
    const later = () => window.setTimeout(read, 0)
    view?.addEventListener('resize', read)
    window.addEventListener('resize', read)
    document.addEventListener('focusin', read)
    document.addEventListener('focusout', later)
    return () => {
      view?.removeEventListener('resize', read)
      window.removeEventListener('resize', read)
      document.removeEventListener('focusin', read)
      document.removeEventListener('focusout', later)
      root.removeAttribute('data-typing')
      root.style.removeProperty('--keyboard')
    }
  }, [])
}

/** The rain falls only while the studio is on: the classic interface has its own « Eau et relief ». */
function useStopRain() {
  const { instance, map } = useEditor()
  useEffect(() => () => stopRain(instance, map.id), [instance, map.id])
}

/** Escape folds whatever is unfolded, unless something else already took the key. */
function useEscape() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const { finderOpen, outsideOpen, compartment } = studioStore.get()
      if (finderOpen || outsideOpen || compartment) openOnly({})
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** The width of an element, kept up to date; 0 until it is measured. */
export function useWidth(): [(element: HTMLDivElement | null) => void, number] {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!element) return
    const read = () => setWidth(element.clientWidth)
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [setElement, width]
}
