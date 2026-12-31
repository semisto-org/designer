import { RotateCcw } from 'lucide-react'
import { MenuItem } from '@/components/ui/MenuItem'
import { tf as t } from '@/lib/content'

/** The ideas thrown away, in the menu of those one has: each comes back with one press. */
export function ThrownIdeas({ thrown, full, onBack }: { thrown: ReadonlyArray<{ id: number; name: string }>; full?: boolean; onBack: (idea: { id: number; name: string }) => void }) {
  if (!thrown.length) return null
  return (
    <>
      <p className="px-2.5 pt-1.5 text-loam-600">{t('relief_ideas.thrown.title')}</p>
      <div className="max-h-44 overflow-y-auto overscroll-contain">
        {thrown.map((idea) => (
          <MenuItem key={idea.id} disabled={full} onClick={() => onBack(idea)} className="min-h-[44px] disabled:opacity-50">
            <RotateCcw /><span className="sr-only">{t('relief_ideas.thrown.back', { name: idea.name })}</span><span className="truncate pr-1.5 font-hand text-xl" aria-hidden>{idea.name}</span>
          </MenuItem>
        ))}
      </div>
    </>
  )
}
