import { ArrowLeft, ArrowRight, Camera, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Switch } from '@/components/ui/Switch'
import { tf as t } from '@/lib/content'
import type { WalkStop } from '../types.ts'

const [NAME, SENTENCE] = [80, 400]

/** What one writes on a stop, on a slip of paper under its print. */
export function StopSlip({ stop, number, last, canCompare, locked, style, onEdit, onRetake, onMove, onRemove, onClose }: {
  stop: WalkStop
  number: number
  last: boolean
  canCompare: boolean
  locked: boolean
  style: CSSProperties
  onEdit: (to: Partial<WalkStop>) => void
  onRetake: () => void
  onMove: (by: -1 | 1) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(stop.name)
  const [sentence, setSentence] = useState(stop.sentence)
  // Someone else wrote on it, or « Annuler » did: what is not being written follows.
  useEffect(() => setName(stop.name), [stop.name])
  useEffect(() => setSentence(stop.sentence), [stop.sentence])
  // What was written is kept when one leaves, however one leaves: the field, the slip, the page.
  const written = useRef<() => void>(() => {})
  written.current = () => {
    const to = { ...(name.trim() ? { name: name.trim() } : {}), sentence: sentence.trim() }
    if ((to.name ?? stop.name) !== stop.name) onEdit({ name: to.name })
    if (to.sentence !== stop.sentence) onEdit({ sentence: to.sentence })
  }
  useEffect(() => () => written.current(), [])
  const when = stop.today ? t('relief_walk.slip.as_it_is') : t(`relief_walk.slip.when.${stop.season}`, { year: stop.year })
  return (
    <div className="walk-slip field-page field-turn absolute top-[9.5rem] pb-3 pl-7 pr-4 pt-3" style={style} role="group" aria-label={t('relief_walk.strip.open', { number, name: stop.name })} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <div className="flex items-center gap-1">
        <p className="min-w-0 flex-1 font-hand text-xl leading-none text-prune-600">{number} · {when}</p>
        <IconButton label={t('relief_walk.slip.close')} onClick={onClose} className="-mr-2 -mt-1 size-[44px]!"><X /></IconButton>
      </div>
      <input
        value={name} readOnly={locked} maxLength={NAME} aria-label={t('relief_walk.slip.name')} onChange={(event) => setName(event.target.value)} onBlur={() => { written.current(); if (!name.trim()) setName(stop.name) }}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
        className="walk-field min-h-[44px] border-x-0! border-t-0! px-0! py-1! focus:ring-0! w-full bg-transparent font-serif text-[1.45rem] font-semibold leading-tight text-prune-950 outline-none"
      />
      <textarea
        value={sentence} readOnly={locked} maxLength={SENTENCE} rows={3} aria-label={t('relief_walk.slip.sentence')} placeholder={t('relief_walk.slip.sentence_placeholder')}
        onChange={(event) => setSentence(event.target.value.replace(/\n/g, ' '))} onBlur={() => written.current()} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }}
        className="walk-ruled border-0! p-0! focus:ring-0! mt-1 w-full resize-none bg-transparent font-hand text-[1.4rem] text-prune-900 outline-none placeholder:text-loam-500"
      />
      {!locked && (
        <>
          {canCompare && !stop.today && <div className="text-base"><Switch checked={stop.compare} onChange={(compare) => onEdit({ compare })} label={t('relief_walk.slip.before')} /></div>}
          <div className="mt-1 flex items-center">
            <Button variant="ghost" onClick={onRetake} className="-ml-3 mr-auto min-h-[44px]"><Camera className="h-4 w-4" aria-hidden />{t('relief_walk.slip.retake')}</Button>
            <IconButton label={t('relief_walk.slip.earlier')} disabled={number === 1} onClick={() => onMove(-1)} className="size-[44px]!"><ArrowLeft /></IconButton>
            <IconButton label={t('relief_walk.slip.later')} disabled={last} onClick={() => onMove(1)} className="size-[44px]!"><ArrowRight /></IconButton>
            <IconButton label={t('relief_walk.slip.remove')} tone="danger" onClick={onRemove} className="-mr-2 size-[44px]!"><Trash2 /></IconButton>
          </div>
        </>
      )}
    </div>
  )
}
