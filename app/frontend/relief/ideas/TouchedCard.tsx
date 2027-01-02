import { Stamp, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { tf as t } from '@/lib/content'

type Props = {
  at: { x: number; y: number }
  name: string
  /** Only in that idea, standing otherwise in the one worked on, or the same in both. */
  is: 'only' | 'otherwise' | 'shared'
  beyond: string
  worked: string
  onTrace: () => void
  onClose: () => void
}

/** What was touched in the idea one only looks at, and the way to have it in one's own. */
export function TouchedCard({ at, name, is, beyond, worked, onTrace, onClose }: Props) {
  return (
    <div
      role="dialog" aria-label={name} className="idea-touched field-pop rounded-2xl bg-paper p-3 pr-1.5 text-sm shadow-xl ring-1 ring-loam-200"
      style={{ left: Math.max(12, Math.min(at.x - 140, window.innerWidth - 292)), top: Math.max(12, at.y - (is === 'shared' ? 110 : 160)) }}
    >
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 font-serif text-xl font-semibold leading-tight text-loam-900">{name}</p>
        <IconButton label={t('relief_repair.held.let_go')} onClick={onClose} className="-mt-2 size-[44px]!"><X /></IconButton>
      </div>
      <p className="pr-2 text-loam-800">{t(`relief_ideas.across.${is}`, { name: beyond })}</p>
      {is !== 'shared' && (
        <Button className="mt-2 min-h-[44px] w-[calc(100%-0.375rem)]" onClick={onTrace}>
          <Stamp className="size-4 shrink-0" aria-hidden /><span className="truncate">{t(is === 'only' ? 'relief_ideas.across.take' : 'relief_ideas.across.like', { name: worked })}</span>
        </Button>
      )}
    </div>
  )
}
