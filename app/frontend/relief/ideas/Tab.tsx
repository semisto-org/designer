import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { MenuItem } from '@/components/ui/MenuItem'
import { tf as t } from '@/lib/content'
import { ThrownIdeas } from './ThrownIdeas.tsx'

type Props = {
  starting: boolean
  several: boolean
  /** Those one can take back, when the plan stands alone: with two, the menu under each name has them. */
  thrown: ReadonlyArray<{ id: number; name: string }>
  /** The same, once it has arrived from the server. */
  sure: () => Promise<ReadonlyArray<{ id: number; name: string }>>
  onPull: () => void
  onBack: (idea: { id: number; name: string }) => void
}

/** The sheet of tracing paper itself, at the top of the page. */
export function Tab({ starting, several, thrown, sure, onPull, onBack }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', off, true); window.removeEventListener('keydown', key) }
  }, [open])
  // One thrown away can still be taken back: the sheet asks which, never starts another by haste.
  const asks = thrown.length > 0
  const pull = async () => {
    if (several || starting) return onPull()
    if (asks || (await sure()).length) setOpen(!open)
    else onPull()
  }
  const choose = (what: () => void) => () => { setOpen(false); what() }
  return (
    <div ref={root} className="idea-tab field-hang group absolute! right-[calc(var(--scene-right)+6.75rem)] top-0 z-20 h-20 w-32 max-sm:hidden">
      <Button
        variant="ghost" onClick={() => void pull()} aria-busy={starting} aria-expanded={asks ? open : undefined} title={t(several ? 'relief_ideas.tab.two_hint' : 'relief_ideas.tab.new_hint')}
        className="absolute! inset-0 h-full w-full items-start! p-0! hover:bg-transparent!"
      >
        <span className="idea-sheet idea-sheet-under" aria-hidden />
        <span className="idea-sheet flex items-center justify-center px-2 pt-1 text-center font-hand text-[1.45rem] font-bold leading-[0.95] text-prune-800">
          {t(starting ? 'relief_ideas.tab.starting' : several ? 'relief_ideas.tab.two' : 'relief_ideas.tab.new')}
        </span>
      </Button>
      {open && !starting && (
        <div role="menu" className="field-pop absolute right-0 top-22 w-72 rounded-2xl bg-paper p-2 text-sm shadow-xl ring-1 ring-loam-200">
          <MenuItem onClick={choose(onPull)} className="min-h-[44px]"><Plus />{t('relief_ideas.tab.new_hint')}</MenuItem>
          <ThrownIdeas thrown={thrown} onBack={(idea) => choose(() => onBack(idea))()} />
        </div>
      )}
    </div>
  )
}
