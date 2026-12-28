import clsx from 'clsx'
import { CarFront, Footprints, LassoSelect, LocateFixed, Plane, Ruler } from 'lucide-react'
import type { ReactNode } from 'react'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'

/** The ways to move in the scene, from above or standing in it, and to arrange and measure what is there. */
export function Dock({ walking, driving, onReset, onTop, onWalk, onDrive, onGroup, onMeasure, className }: {
  walking: boolean
  driving: boolean
  onReset: () => void
  onTop: () => void
  onWalk: () => void
  onDrive: () => void
  /** Undefined for who can only look. */
  onGroup?: () => void
  onMeasure: () => void
  className?: string
}) {
  const item = (label: string, icon: ReactNode, onClick: () => void, pressed?: boolean) => (
    <RowButton onClick={onClick} aria-pressed={pressed}
      className={clsx('min-h-14 flex-col items-center! justify-center gap-0.5! px-1! text-center! text-sm leading-tight font-medium [&_svg]:h-[22px] [&_svg]:w-[22px] [&_svg]:text-prune-700', pressed ? 'bg-prune-100 text-prune-800' : 'text-loam-700')}>
      {icon}{label}
    </RowButton>
  )
  return (
    <div role="toolbar" aria-label={t('relief_panel.dock.label')} className={clsx('w-21 rounded-2xl bg-paper p-1 shadow-lg ring-1 ring-loam-200', className)}>
      {item(t('relief_panel.dock.reset'), <LocateFixed aria-hidden />, onReset)}
      {item(t('relief_panel.dock.top'), <Plane className="-rotate-45" aria-hidden />, onTop)}
      <span className="mx-2 my-1 block h-px bg-loam-200" aria-hidden />
      {item(t('relief_panel.dock.walk'), <Footprints aria-hidden />, onWalk, walking)}
      {item(t('relief_panel.dock.drive'), <CarFront aria-hidden />, onDrive, driving)}
      <span className="mx-2 my-1 block h-px bg-loam-200" aria-hidden />
      {onGroup && item(t('relief_panel.dock.group'), <LassoSelect aria-hidden />, onGroup)}
      {item(t('relief_panel.dock.measure'), <Ruler aria-hidden />, onMeasure)}
    </div>
  )
}
