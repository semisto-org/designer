import { PencilLine } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { useDrawnView } from './DrawnViewOverlay'
import { setDrawnViewEnabled } from './store'

/**
 * At the head of « Couches » while the drawn paper covers the land: a base
 * map or a drone view chosen below would hardly show, so say why and offer
 * to take the paper off.
 */
export function PaperNote() {
  if (!useDrawnView()) return null
  return (
    <div role="status" className="rounded-xl bg-loam-50 p-3 ring-1 ring-inset ring-loam-200">
      <p className="flex items-start gap-2 text-sm leading-snug text-loam-700">
        <PencilLine className="mt-0.5 h-4 w-4 shrink-0 text-prune-600" aria-hidden />
        {t('drawn_view.covering')}
      </p>
      <Button variant="secondary" size="sm" className="mt-2" onClick={() => setDrawnViewEnabled(false)}>
        {t('drawn_view.take_off')}
      </Button>
    </div>
  )
}
