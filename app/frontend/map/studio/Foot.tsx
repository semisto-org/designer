import clsx from 'clsx'
import { Footprints, Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { PlainButton } from '@/components/ui/PlainButton'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { Crate } from './Crate'
import type { HandsLayout } from './interface'
import { LevelSwitch } from './LevelSwitch'
import { useOutings } from './outings'
import { openOnly, studioStore, useStudio } from './store'
import { useFoot } from './useFoot'

/** The foot of the page in Simple: go outside, undo, the crate, and the switch to the workshop. */
export function Foot({ layout, width }: { layout: HandsLayout; width: number }) {
  const { canEdit, drawing, map } = useEditor()
  const inHand = useStudio((s) => s.plant)
  const foot = useFoot()
  const small = layout === 'tight'
  // One gesture at a time: while something is being put down, the hands are full.
  const crate = canEdit && map.boundary ? <Crate layout={layout} width={width} dimmed={drawing || inHand != null} /> : <span />
  const left = <div className="flex items-start gap-4"><OutsideButton small={small} />{canEdit && <UndoButton small={small} />}</div>
  return (
    <div ref={foot} className={clsx('absolute inset-x-0 bottom-0', layout === 'row' ? 'px-7 pb-5' : 'px-5 pb-4')}>
      <WhereHint />
      {layout === 'row' ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-4">
          {left}
          {crate}
          <div className="flex justify-end pb-6"><LevelSwitch /></div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          {crate}
          <div className="flex w-full items-center justify-between gap-3">{left}<LevelSwitch /></div>
        </div>
      )}
    </div>
  )
}

/** A plant is in hand: what to do next, and the way out. */
export function WhereHint() {
  const { cancelDraw } = useEditor()
  const inHand = useStudio((s) => s.plant)
  if (!inHand || inHand.at) return null
  return (
    <p role="status" className="studio-hint pointer-events-auto">
      {inHand.size === 'tree' ? t('studio.plant.where_tree') : t('studio.plant.where_shrub')}
      <Button size="sm" variant="secondary" onClick={() => { studioStore.set({ plant: null }); cancelDraw() }}>{t('common.cancel')}</Button>
    </p>
  )
}

export function OutsideButton({ small }: { small?: boolean }) {
  const open = useStudio((s) => s.outsideOpen)
  const { count } = useOutings()
  return (
    <RoundButton
      small={small} tone="leaf" pressed={open} badge={count} label={t('studio.outside.title')}
      hint={count ? t('studio.outside.count', { count }) : t('studio.outside.hint')} onClick={() => openOnly({ outsideOpen: !open })}
    >
      <Footprints aria-hidden />
    </RoundButton>
  )
}

export function UndoButton({ small }: { small?: boolean }) {
  const { undo, drawing, undoDrawStep } = useEditor()
  return (
    <RoundButton small={small} label={t('studio.undo')} onClick={() => (drawing ? undoDrawStep() : undo())}><Undo2 aria-hidden /></RoundButton>
  )
}

function RoundButton({ small, tone, pressed, badge = 0, label, hint, onClick, children }: {
  small?: boolean; tone?: 'leaf'; pressed?: boolean; badge?: number; label: string; hint?: string; onClick: () => void; children: ReactNode
}) {
  return (
    <PlainButton onClick={onClick} aria-expanded={pressed} title={hint} data-small={small || undefined} className="studio-round group pointer-events-auto">
      <span className="disc" data-tone={tone}>
        {children}
        {badge > 0 && <span className="badge">{badge}</span>}
      </span>
      <span className={small ? 'sr-only' : 'name'}>{label}</span>
    </PlainButton>
  )
}
