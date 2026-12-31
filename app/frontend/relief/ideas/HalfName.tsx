import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronDown, PencilLine, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { MenuItem } from '@/components/ui/MenuItem'
import { tf as t } from '@/lib/content'
import type { MapVariant } from '@/map/variants/variants'
import { ThrownIdeas } from './ThrownIdeas.tsx'
import type { Half } from './types.ts'

type Props = {
  half: Half
  idea: MapVariant
  /** The ideas that are in neither half. */
  away: MapVariant[]
  /** Whether the hand draws in this half. */
  worked: boolean
  full: boolean
  onWork: () => void
  onKeep: () => void
  onRename: (name: string) => void
  onTake: (id: number) => void
  /** Another idea, copied from this one. */
  onAnother: () => void
  onThrow: () => void
  /** The ideas thrown away that can still be taken back. */
  thrown: ReadonlyArray<{ id: number; name: string }>
  onBack: (idea: { id: number; name: string }) => void
  /** What is only in this idea, when one asks. */
  children?: ReactNode
}

/** The name of an idea on its half of the picture, on a strip of tape: which one the hand draws in, which one is the plan. */
export function HalfName({ half, idea, away, worked, full, onWork, onKeep, onRename, onTake, onAnother, onThrow, thrown, onBack, children }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const [name, setName] = useState(idea.name)
  useEffect(() => { setName(idea.name); setOpen(false) }, [idea.id, idea.name])
  useEffect(() => {
    if (!open) return
    const off = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', off, true); window.removeEventListener('keydown', key) }
  }, [open])

  const rename = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim() && name.trim() !== idea.name) onRename(name.trim())
    setOpen(false)
  }
  const choose = (what: () => void) => () => { setOpen(false); what() }

  return (
    <div ref={root} className="idea-name" data-half={half}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button
          variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('relief_ideas.half.choose', { name: idea.name })}
          className="idea-tape min-h-[44px] max-w-full rounded-none! px-4! py-1! hover:bg-humus-100!"
        >
          <span className="truncate py-1 pr-1.5 font-hand text-2xl font-bold leading-none text-prune-900">{idea.name}</span>
          <ChevronDown className="size-4 shrink-0 text-loam-600" aria-hidden />
        </Button>
        {idea.retained
          ? <span className="idea-stamp font-hand text-xl font-bold leading-none text-leaf-700">{t('relief_ideas.half.kept')}</span>
          : <Button variant="secondary" onClick={onKeep} title={t('relief_ideas.half.keep_title', { name: idea.name })} className="min-h-[44px] shadow-sm">{t('relief_ideas.half.keep')}</Button>}
      </div>
      {worked
        ? <p className="idea-says flex items-center gap-1 font-hand text-xl font-semibold leading-none text-prune-800"><PencilLine className="size-4" aria-hidden />{t('relief_ideas.half.here')}</p>
        : <Button onClick={onWork} className="mt-1.5 min-h-[44px] shadow-md"><PencilLine className="size-4" aria-hidden />{t('relief_ideas.half.draw_here')}</Button>}
      {children}
      {open && (
        <div className="field-pop absolute left-0 top-13 z-30 w-72 rounded-2xl bg-paper p-2 text-sm shadow-xl ring-1 ring-loam-200">
          <form onSubmit={rename} className="flex gap-1.5 p-1.5">
            <Input aria-label={t('relief_ideas.half.rename')} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} onBlur={rename} className="min-h-[44px] font-hand text-xl" />
          </form>
          {away.length > 0 && <p className="px-2.5 pt-1.5 text-loam-600">{t('relief_ideas.half.others')}</p>}
          <div role="menu">
            {away.map((one) => <MenuItem key={one.id} onClick={choose(() => onTake(one.id))} className="min-h-[44px]"><span className="truncate pr-1.5 font-hand text-xl">{one.name}</span></MenuItem>)}
            <MenuItem disabled={full} onClick={choose(onAnother)} className="min-h-[44px] disabled:opacity-50"><Plus />{t(full ? 'relief_ideas.half.too_many' : 'relief_ideas.half.another')}</MenuItem>
            {!idea.retained && <MenuItem danger onClick={choose(onThrow)} className="min-h-[44px]"><Trash2 />{t('relief_ideas.half.throw')}</MenuItem>}
            <ThrownIdeas thrown={thrown} full={full} onBack={(one) => choose(() => onBack(one))()} />
          </div>
        </div>
      )}
    </div>
  )
}
