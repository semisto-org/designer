// « Ajouter » in the 3D view, one place for all of it: a plant of the
// palette or of the whole catalogue, a patch, a work that keeps the water, a silhouette for the scale, or any
// element of the library, by its name or its family.
import clsx from 'clsx'
import { ArrowLeft, ChevronRight, Droplets, PersonStanding, Sprout, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { Segmented } from '@/components/ui/Segmented'
import { typo } from '@/lib/content'
import { t } from '@/lib/i18n'
import { elementFor } from '@/map/drawing/catalog'
import { elementGuide } from '@/map/drawing/ElementGuide'
import { PickerLibrary } from '@/map/drawing/ElementPicker'
import { elementPicture } from '@/map/drawing/pictures'
import { rememberRecent } from '@/map/drawing/recent'
import { useEditor } from '@/map/editor/EditorContext'
import { canBePlanned } from '@/map/scenario'
import type { DesignMode } from '@/map/time/mode'
import type { ElementSpec } from '@/types/drawing'
import type { PaletteItem } from '@/types/plants'
import { FIGURE_KINDS, FIGURE_SIZES, type FigureKind } from '../figures.ts'
import { formatNumber } from '../format.ts'
import type { WaterToolKind } from '../waterTool.ts'

export type AddPage = 'root' | 'plants' | 'water' | 'figures'

// The map's own « Palette » panel: search, catalogue, varieties, suggestions, patches.
const PalettePanel = lazy(() => import('@/map/plants/PalettePanel'))

const WATER_KINDS: WaterToolKind[] = ['swale', 'pond', 'mound']

export function AddSheet({ page, onPage, onPick, onPickFree, onClose, onPlant, onWater, figure, onFigure, modeChosen }: {
  page: AddPage
  onPage: (page: AddPage) => void
  onPick: (spec: ElementSpec, planned: boolean) => void
  onPickFree: (name: string, planned: boolean) => void
  onClose: () => void
  /** A plant taken in hand, to set down on the terrain. */
  onPlant: (item: PaletteItem) => void
  onWater: (kind: WaterToolKind) => void
  figure: FigureKind | null
  onFigure: (kind: FigureKind) => void
  modeChosen: boolean
}) {
  const { mode, setMode } = useEditor()
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A dialog over the sheet (« Un retour ? », the suggestions) keeps its own Escape.
      if (event.key === 'Escape' && !document.querySelector('dialog[open], [aria-modal="true"]')) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const shortcut = (label: string, icon: ReactNode, onClick: () => void) => (
    <RowButton onClick={onClick} className="min-h-19 flex-1 flex-col items-center! justify-center gap-1! bg-prune-100 font-semibold text-prune-800 hover:bg-prune-200 [&_svg]:h-6 [&_svg]:w-6">{icon}{label}</RowButton>
  )
  const tank = elementFor('water_tank')

  return (
    <section
      role="dialog" aria-label={t(`relief_panel.add.titles.${page}`)}
      className="absolute inset-x-0 bottom-0 z-30 flex h-[66dvh] flex-col rounded-t-3xl bg-paper shadow-2xl ring-1 ring-loam-200 sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:h-auto sm:w-92 sm:rounded-2xl"
    >
      <header className="flex shrink-0 items-center gap-1 pb-1.5 pl-4 pr-2 pt-2.5">
        {page !== 'root' && <IconButton className="-ml-2.5" label={t('relief_panel.add.back')} onClick={() => onPage('root')}><ArrowLeft /></IconButton>}
        <h2 className="min-w-0 flex-1 font-serif text-2xl leading-tight text-loam-900">{t(`relief_panel.add.titles.${page}`)}</h2>
        <IconButton label={t('common.close')} onClick={onClose}><X /></IconButton>
      </header>
      <div className={clsx('flex min-h-0 flex-1 flex-col px-4 pb-3', page !== 'root' && 'overflow-y-auto')}>
        {page === 'root' && (
          <>
            {!modeChosen && (
              <Segmented<DesignMode> className="mb-3 w-full" label={t('design_mode.label')} value={mode} onChange={setMode}
                options={[{ value: 'existing', label: t('design_mode.existing'), tone: 'leaf' }, { value: 'project', label: t('design_mode.project') }]} />
            )}
            <PickerLibrary narrow onPick={onPick} onPickFree={onPickFree} between={(
              <div className="mt-3 flex shrink-0 gap-2">
                {shortcut(t('relief_panel.add.plant'), <Sprout aria-hidden />, () => onPage('plants'))}
                {shortcut(t('relief_panel.add.water'), <Droplets aria-hidden />, () => onPage('water'))}
                {shortcut(t('relief_panel.add.figure'), <PersonStanding aria-hidden />, () => onPage('figures'))}
              </div>
            )} />
          </>
        )}
        {page === 'plants' && (
          <Suspense fallback={<p className="text-sm text-loam-600">{t('common.loading')}</p>}>
            <PalettePanel onPlace={onPlant} />
          </Suspense>
        )}
        {page === 'water' && (
          <>
            <HandNote className="mb-2 rotate-0!">{t('relief_panel.add.water_hint')}</HandNote>
            <ul className="divide-y divide-loam-200">
              {WATER_KINDS.map((kind) => (
                <li key={kind}><Line name={t(`relief.water_tool.kinds.${kind}`)} about={elementGuide(elementFor(kind)?.layer ?? 'water', kind)?.what} picture={elementPicture(kind)} onClick={() => onWater(kind)} /></li>
              ))}
              {tank && (
                <li><Line name={t('editor.kinds.water_tank')} about={elementGuide(tank.layer, tank.kind)?.what} picture={elementPicture('water_tank')}
                  onClick={() => { rememberRecent('water_tank'); onPick(tank, mode === 'project' && canBePlanned(tank.layer, tank.kind)) }} /></li>
              )}
            </ul>
          </>
        )}
        {page === 'figures' && (
          <>
            <HandNote className="mb-2 rotate-0!">{t('relief_panel.add.figure_hint')}</HandNote>
            <ul className="divide-y divide-loam-200">
              {FIGURE_KINDS.map((kind) => (
                <li key={kind}>
                  <Line name={t(`relief.page.view.figure_kinds.${kind}`)} pressed={figure === kind} onClick={() => onFigure(kind)}
                    about={kind === 'group' ? t('relief_panel.add.group') : t('relief_panel.add.tall', { height: formatNumber(FIGURE_SIZES[kind].height, 2) })} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

function Line({ name, about, picture, pressed, onClick }: { name: string; about?: string; picture?: string; pressed?: boolean; onClick: () => void }) {
  return (
    <RowButton onClick={onClick} aria-pressed={pressed} className={clsx('min-h-14 items-center! px-1 py-2', pressed && 'bg-prune-100')}>
      {picture && <img src={picture} alt="" width={90} height={60} className="h-10 w-15 shrink-0 rounded-lg object-cover ring-1 ring-loam-900/5" />}
      <span className="min-w-0 flex-1 leading-snug text-loam-900">
        <span className="block font-medium">{name}</span>
        {about && <span className="block text-sm text-loam-600">{typo(about)}</span>}
      </span>
      {picture && <ChevronRight className="h-4 w-4 shrink-0 text-loam-500" aria-hidden />}
    </RowButton>
  )
}
