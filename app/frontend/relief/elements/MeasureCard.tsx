// « Mesurer » on the 3D terrain: a distance as the ground goes, with its
// height and slope, or a surface. Once drawn, its points can still be
// dragged and the figures follow. Nothing is saved unless one asks.

import { Check, RotateCcw, Save, Undo2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { formatArea, formatLength, t } from '@/lib/i18n'
import type { ShapeState } from '@/relief/controller'
import { formatNumber } from '../format.ts'

export type MeasureMode = 'distance' | 'area'

export function MeasureCard({ mode, state, onMode, onAgain, onBack, onFinish, onSave, onClose }: {
  mode: MeasureMode
  state: ShapeState | null
  onMode: (mode: MeasureMode) => void
  onAgain: () => void
  onBack: () => void
  onFinish: () => void
  /** Null for who can only look. */
  onSave: (() => void) | null
  onClose: () => void
}) {
  const done = state?.mode === 'edit'
  const ground = state?.ground
  const flat = state?.lengthM ?? 0
  const rise = ground?.riseM ?? 0
  const figure = (label: string, value: ReactNode) => (
    <div>
      <dt>{label}</dt>
      <dd className="text-lg font-semibold tabular-nums text-loam-900">{value}</dd>
    </div>
  )
  return (
    <div
      role="region" aria-label={t('drawing.toolbar.measure')} aria-live="polite"
      className="absolute inset-x-3 top-3 z-30 space-y-3 rounded-2xl border border-loam-200 bg-white/95 p-3 text-sm text-loam-600 shadow-lg backdrop-blur sm:inset-x-auto sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2"
    >
      <div className="flex items-center justify-between gap-2">
        <Segmented label={t('drawing.toolbar.measure')} value={mode} onChange={onMode} options={(['distance', 'area'] as const).map((value) => ({ value, label: t(`drawing.measure.${value}`) }))} />
        <IconButton size="sm" label={t('drawing.measure.close')} onClick={onClose}><X /></IconButton>
      </div>
      {mode === 'area' && state?.areaM2 != null && <dl>{figure(t('drawing.measure.surface'), formatArea(state.areaM2))}</dl>}
      {mode === 'distance' && ground && flat > 0 && (
        <dl className="grid grid-cols-3 gap-2">
          {figure(t('relief.measure.flat'), formatLength(flat))}
          {figure(t('relief.measure.along'), formatLength(ground.alongM))}
          {figure(t('relief.measure.rise'), `${rise > 0 ? '+' : ''}${formatNumber(rise, 1)} m`)}
        </dl>
      )}
      {mode === 'distance' && ground && flat > 0 && (
        <p>{t('relief.measure.slope', { slope: formatNumber((Math.abs(rise) / flat) * 100) })}</p>
      )}
      <p>{t(done ? 'relief.measure.done' : `relief.measure.hint_${mode}`)}</p>
      <div className="flex flex-wrap gap-2">
        {state?.canUndo && (
          <Button size="sm" variant="secondary" onClick={onBack}><Undo2 className="h-4 w-4" aria-hidden />{t(done ? 'relief.elements.back_change' : 'relief.elements.back_point')}</Button>
        )}
        {!done && <Button size="sm" disabled={!state?.canFinish} onClick={onFinish}><Check className="h-4 w-4" aria-hidden />{t('relief.elements.finish')}</Button>}
        {done && <Button size="sm" variant="secondary" onClick={onAgain}><RotateCcw className="h-4 w-4" aria-hidden />{t('drawing.measure.again')}</Button>}
        {done && onSave && <Button size="sm" onClick={onSave}><Save className="h-4 w-4" aria-hidden />{t('drawing.measure.save')}</Button>}
      </div>
    </div>
  )
}
