import { MapPin, PencilLine, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { tf as t } from '@/lib/content'
import { localeTag } from '@/lib/locale'
import type { Said } from '../types.ts'

const day = (on: string) => new Date(on).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' })

/** What one wrote on the land, and what came back: read again where it was said. */
export function Words({ said, host, onGo, onMore, onClose }: {
  said: readonly Said[]
  host: string
  /** Null where the eye cannot go (the land is drawn). */
  onGo: ((at: [number, number]) => void) | null
  /** One more word at that place; null once the conversation is closed. */
  onMore: ((at: [number, number]) => void) | null
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={t('relief_walk.page.words.title')} data-words className="walk-write flex flex-col gap-3 outline-none">
      <div className="flex items-start justify-between gap-2">
        <h2 className="pt-1 font-serif text-2xl font-semibold leading-tight text-prune-900">{t('relief_walk.page.words.title')}</h2>
        <IconButton label={t('relief_walk.page.words.close')} onClick={onClose} className="-mr-2 size-[44px]!"><X /></IconButton>
      </div>
      {said.map((one) => (
        <article key={one.id} className="border-t border-dashed border-prune-200 pt-2 first-of-type:border-t-0 first-of-type:pt-0">
          <p className="whitespace-pre-line font-hand text-2xl leading-[1.15] text-prune-900">{one.body}</p>
          <p className="text-sm text-loam-600">{one.at ? day(one.on) : t('relief_walk.page.words.no_place', { date: day(one.on) })}</p>
          {one.replies.map((reply) => (
            <div key={reply.id} className="mt-2 border-l-2 border-leaf-500 pl-3">
              <p className="text-sm font-semibold text-leaf-800">{t('relief_walk.page.words.by', { name: reply.by, date: day(reply.on) })}</p>
              {reply.body && <p className="whitespace-pre-line text-base leading-relaxed text-loam-900">{reply.body}</p>}
              {reply.more && <p className="text-sm text-loam-600">{t('relief_walk.page.words.more')}</p>}
            </div>
          ))}
          {!one.replies.length && <p className="text-sm text-loam-600">{t(one.at ? 'relief_walk.page.words.waiting' : 'relief_walk.page.words.waiting_away', { host })}</p>}
          {one.at && (onGo || onMore) && (
            <div className="-ml-3 flex flex-wrap">
              {onGo && <Button variant="ghost" onClick={() => onGo(one.at!)} className="min-h-[44px]"><MapPin className="h-4 w-4" aria-hidden />{t('relief_walk.page.words.go')}</Button>}
              {onMore && <Button variant="ghost" onClick={() => onMore(one.at!)} className="min-h-[44px]"><PencilLine className="h-4 w-4" aria-hidden />{t('relief_walk.page.words.again')}</Button>}
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
