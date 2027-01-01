// The name of a plant, or of a role (« fixatrice », « couvre-sol »), written
// straight in the ink pot: Enter, and the first one found is the ink.

import clsx from 'clsx'
import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Input } from '@/components/ui/Field'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { Source } from './GuildCard'
import type { MetItem, Offer } from './met.ts'
import { search, type Found } from './offers.ts'

/** Asked this long after the last letter (ms). */
const PAUSE_MS = 160
const ROLES = new Set(['tree', 'nitrogen', 'shrub', 'herb', 'ground', 'climber'])
const nameOfRole = (role: NonNullable<Offer['role']>) => (ROLES.has(role) ? t(`relief_guild.roles.${role}`) : t(`relief_guild.search.asked.${role}`))

export function InkSearch({ mapId, words, focus, plain, glyph, onWords, onTake }: {
  mapId: number
  words: string
  /** The keyboard goes there at once (never on a tablet: its own would cover the land). */
  focus: boolean
  /** On a card that is there already, not a page of its own. */
  plain?: boolean
  glyph: (item: MetItem) => ReactNode
  onWords: (words: string) => void
  onTake: (item: MetItem) => void
}) {
  const [state, setState] = useState<{ of: string; found: Found | null; lost: boolean }>({ of: '', found: null, lost: false })
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const asked = words.trim()
  // Enter pressed before the answer: the first one is taken when it comes.
  const eager = useRef<string | null>(null)
  const take = useRef(onTake)
  take.current = onTake

  useEffect(() => {
    if (focus) field.current?.focus({ preventScroll: true })
  }, [focus])
  useEffect(() => {
    if (asked.length < 2) return setState({ of: '', found: null, lost: false })
    const gone = new AbortController()
    const timer = window.setTimeout(() => {
      search(mapId, asked, gone.signal).then((found) => {
        if (gone.signal.aborted) return
        setState({ of: asked, found, lost: false })
        const first = found.offers.find(({ avoid }) => !avoid)
        if (eager.current === asked && first) take.current(first.item)
        eager.current = null
      }, () => { if (!gone.signal.aborted) setState({ of: asked, found: null, lost: true }) })
    }, PAUSE_MS)
    return () => { gone.abort(); window.clearTimeout(timer) }
  }, [mapId, asked])

  const offers = state.found?.offers ?? []
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault()
      const first = state.of === asked ? offers.find(({ avoid }) => !avoid) : null
      if (first) onTake(first.item)
      else if (asked.length > 1) eager.current = asked
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const rows = [...(list.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
      const at = rows.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'ArrowDown' ? rows[at + 1] : rows[at - 1] ?? field.current
      if (!next) return
      event.preventDefault()
      next.focus()
    }
  }
  return (
    <div onKeyDown={onKey} className={clsx('pointer-events-auto', !plain && 'w-88 max-w-[calc(100vw-var(--scene-left)-0.75rem)]', asked && !plain && 'field-page relative rounded-2xl p-2 shadow-[0_6px_20px_rgb(26_26_26/0.2)] ring-1 ring-loam-200')}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-loam-700" aria-hidden />
        <Input
          ref={field} type="search" value={words} onChange={(event) => { eager.current = null; onWords(event.target.value) }} placeholder={t('relief_guild.search.placeholder')} aria-label={t('relief_guild.search.label')}
          aria-controls={id} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          className={clsx('min-h-12 rounded-full! bg-paper! pl-11! text-base!', !plain && 'shadow-[0_3px_10px_rgb(26_26_26/0.16)]')}
        />
      </div>
      {asked && (
        <div id={id} className={clsx('mt-1.5 max-h-[45vh] touch-pan-y overflow-y-auto overscroll-contain', plain ? 'h-52' : 'h-68')} aria-live="polite">
          {state.found?.role && <p className="px-1.5 font-serif text-lg font-semibold leading-tight text-loam-900">{t('relief_guild.search.role', { role: nameOfRole(state.found.role) })}</p>}
          {state.lost ? <p className="px-1.5 py-2 text-sm text-loam-800">{t('relief_guild.search.lost')}</p>
            : state.found && !offers.length ? <p className="px-1.5 py-2 text-sm text-loam-800">{t('relief_guild.search.none')}</p> : null}
          <ul ref={list}>
            {offers.map((offer) => (
              <li key={`${offer.item.speciesId}:${offer.item.varietyId ?? ''}`}>
                <RowButton className="min-h-12 items-center! px-1.5 py-1 disabled:opacity-100" disabled={!!offer.avoid} onClick={() => onTake(offer.item)}>
                  <span className={clsx('size-10 shrink-0', offer.avoid && 'opacity-40 grayscale')}>{glyph(offer.item)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block truncate text-base font-medium leading-5', offer.avoid ? 'text-loam-700' : 'text-loam-900')}>{offer.item.name}</span>
                    <span className={clsx('block text-sm leading-snug', offer.avoid ? 'text-clay-700' : 'text-loam-700')}>{offer.avoid || offer.why || offer.item.latinName}</span>
                  </span>
                </RowButton>
              </li>
            ))}
          </ul>
          <Source offers={offers.filter(({ avoid }) => !avoid)} />
        </div>
      )}
    </div>
  )
}
