// Several elements of the 3D picked together: how many, how to take more,
// and what to do with them. While they move, how to put them down.

import { Check, LassoSelect, Loader2, Move, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'

export function GroupCard({ count, lasso, moving, saving, touch, onLasso, onMove, onDelete, onSave, onCancel, onClose }: {
  count: number
  /** Dragging draws a loop; otherwise it turns the view, and clicks still pick. */
  lasso: boolean
  moving: boolean
  saving: boolean
  touch: boolean
  onLasso: () => void
  onMove: () => void
  onDelete: () => void
  onSave: () => void
  onCancel: () => void
  onClose: () => void
}) {
  return (
    <div
      role="region" aria-label={t('relief.group.title')} aria-live="polite"
      className="absolute inset-x-3 top-3 z-30 space-y-3 rounded-2xl border border-loam-200 bg-white/95 p-3 text-sm text-loam-600 shadow-lg backdrop-blur sm:inset-x-auto sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-loam-900">{count ? t('selection.count', { count }) : t('selection.empty')}</p>
          <p className="mt-0.5">{moving ? t(touch ? 'relief.group.move_hint_touch' : 'relief.group.move_hint') : t(`relief.group.${lasso ? 'lasso' : 'click'}_hint${touch ? '_touch' : ''}`)}</p>
        </div>
        <IconButton size="sm" label={t(moving ? 'selection.cancel' : 'selection.clear')} onClick={moving ? onCancel : onClose}><X /></IconButton>
      </div>
      <div className="flex flex-wrap gap-2">
        {moving ? (
          <>
            <Button size="sm" disabled={saving} onClick={onSave}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}{t('selection.save')}
            </Button>
            <Button size="sm" variant="secondary" disabled={saving} onClick={onCancel}>{t('selection.cancel')}</Button>
          </>
        ) : (
          <>
            <Button size="sm" variant={lasso ? 'primary' : 'secondary'} aria-pressed={lasso} disabled={saving} onClick={onLasso}><LassoSelect className="h-4 w-4" aria-hidden />{t('selection.lasso.tool')}</Button>
            <Button size="sm" variant="secondary" disabled={!count || saving} onClick={onMove}><Move className="h-4 w-4" aria-hidden />{t('selection.move')}</Button>
            <Button size="sm" variant="danger-ghost" disabled={!count || saving} onClick={onDelete}><Trash2 className="h-4 w-4" aria-hidden />{t('relief.group.delete')}</Button>
          </>
        )}
      </div>
    </div>
  )
}
