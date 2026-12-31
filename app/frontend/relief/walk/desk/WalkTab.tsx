import { Button } from '@/components/ui/Button'
import { tf as t } from '@/lib/content'
import type { WalkStop } from '../types.ts'

/** Beside the ribbon and the tracing paper: two prints pegged to a bit of string. */
export function WalkTab({ stops, answers, onPull }: { stops: readonly WalkStop[]; answers: number; onPull: () => void }) {
  const [first, second] = stops
  return (
    <div className="walk-tab field-hang group absolute! right-[calc(var(--scene-right)+15.75rem)] top-0 z-20 h-24 w-32 max-sm:hidden">
      <Button variant="ghost" onClick={onPull} title={t('relief_walk.tab.open')} aria-label={answers ? `${t('relief_walk.tab.open')} ${t('relief_walk.tab.answers', { count: answers })}` : t('relief_walk.tab.open')} className="absolute! inset-0 h-full w-full items-start! p-0! hover:bg-transparent!">
        <span className="walk-string" aria-hidden />
        <span className="walk-print walk-print-back" aria-hidden>{second?.picture && <img src={second.picture} alt="" />}</span>
        <span className="walk-print walk-print-front">
          {first?.picture ? <img src={first.picture} alt="" /> : <span className="walk-print-land" aria-hidden />}
          <span className="block px-1 text-center font-hand text-[1.35rem] font-bold leading-[1.25rem] text-prune-800">{t('relief_walk.tab.name')}</span>
        </span>
        {answers > 0 && <span className="walk-tab-answers font-hand text-lg font-bold leading-none text-prune-900" aria-hidden>{answers}</span>}
      </Button>
    </div>
  )
}
