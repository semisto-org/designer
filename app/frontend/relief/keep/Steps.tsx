import clsx from 'clsx'
import { CloudOff, History, Hourglass, Redo2, Undo2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { UndoEntry } from '@/map/editor/history'
import type { KeeperState } from './keeper.ts'
import { capital, quoted } from './names.ts'

/** Steps shown at first; the older ones come as one scrolls down. */
const SHOWN = 60
const PAPER = 'bg-paper! text-loam-800! shadow-[0_3px_10px_rgb(26_26_26/0.18)] ring-1 ring-loam-200'

/**
 * « Annuler », « Rétablir », and the thread of what was done on this land:
 * pressing a line goes back to that moment, or forward to it, at once.
 */
export function Steps({ state, onStep, onGo, quiet, onOpen }: {
  state: KeeperState
  onStep: (direction: 'undo' | 'redo') => void
  /** So many steps back (negative) or forward. */
  onGo: (count: number) => void
  quiet: boolean
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const { done, undone, waiting, offline, held, going } = state

  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (root.current?.contains(event.target as Node)) return
      setOpen(false)
      // This press only closes the list: it touches nothing on the land.
      if (event.target instanceof HTMLCanvasElement) event.stopImmediatePropagation()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      setOpen(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const last = done[done.length - 1]
  const next = undone[0]
  return (
    <div ref={root} className="relative flex items-center gap-2">
      <IconButton
        label={last ? t('relief_repair.steps.undo', { label: last.label }) : t('relief_repair.steps.nothing_here_undo')} disabled={!last} onClick={() => onStep('undo')}
        className={clsx('size-12!', PAPER, 'disabled:opacity-100! disabled:[&_svg]:opacity-35', quiet && 'opacity-40!')}
      ><Undo2 /></IconButton>
      <IconButton
        label={next ? t('relief_repair.steps.redo', { label: next.label }) : t('relief_repair.steps.nothing_here_redo')} disabled={!next} onClick={() => onStep('redo')}
        className={clsx('size-12!', PAPER, 'disabled:opacity-100! disabled:[&_svg]:opacity-35', quiet && 'opacity-40!')}
      ><Redo2 /></IconButton>
      {(last || next) && (
        <IconButton
          label={t('relief_repair.steps.open')} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => { if (!open) onOpen?.(); setOpen((was) => !was) }}
          className={clsx('size-12!', PAPER, open && 'ring-2! ring-prune-600!', quiet && 'opacity-40!')}
        ><History /></IconButton>
      )}
      {waiting > 0 && offline && !open && (
        <p role="status" className={clsx('flex h-12 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium text-loam-900', PAPER, quiet && 'opacity-40!')}>
          <CloudOff className="size-5 shrink-0 text-humus-700" aria-hidden />{t('relief_repair.waiting.chip', { count: waiting })}
        </p>
      )}
      {open && (
        <div id={id} data-thread role="group" aria-label={t('relief_repair.steps.title')} className="stroke-ink absolute bottom-full left-0 mb-3 w-88 max-w-[calc(100vw-var(--scene-left)-0.75rem)] rounded-2xl bg-paper shadow-[0_10px_30px_rgb(26_26_26/0.24)] ring-1 ring-loam-200">
          <p className="px-4 pt-3 font-serif text-xl font-semibold leading-tight text-loam-900">{t('relief_repair.steps.title')}</p>
          <p role="status" className="px-4 pb-1.5 text-sm text-loam-700">{going ? t('relief_repair.steps.going', { count: going }) : offline && waiting ? t('relief_repair.waiting.here', { count: waiting }) : t('relief_repair.steps.hint')}</p>
          <Thread done={done} undone={undone} held={held} offline={offline} busy={going > 0} onGo={onGo} />
        </div>
      )}
    </div>
  )
}

function Thread({ done, undone, held, offline, busy, onGo }: Pick<KeeperState, 'done' | 'undone' | 'held' | 'offline'> & { /** A jump is on its way: the next one waits. */ busy: boolean; onGo: (count: number) => void }) {
  const [most, setMost] = useState(SHOWN)
  const here = useRef<HTMLLIElement>(null)
  useEffect(() => { here.current?.scrollIntoView({ block: 'nearest' }) }, [done.length])
  const waits = (step: UndoEntry) => offline && !!step.changes?.some((change) => held.has(change.id))
  const later = undone.slice(0, most)
  return (
    <ol
      className="max-h-[min(24rem,46vh)] overflow-y-auto overscroll-contain px-2 pb-2"
      onScroll={(event) => { const el = event.currentTarget; if (el.scrollTop + el.clientHeight > el.scrollHeight - 80) setMost((m) => (m < done.length ? m + SHOWN : m)) }}
    >
      {later.map((step, i) => ({ step, count: i + 1 })).reverse().map(({ step, count }) => (
        <li key={step.token}><Line step={step} after waits={false} busy={busy} onClick={() => onGo(count)} /></li>
      ))}
      <li ref={here} className="flex items-center gap-2 px-2 py-1 font-hand text-xl font-semibold leading-7 text-prune-700" aria-current="step">
        <span className="size-2.5 rounded-full bg-prune-600" aria-hidden />{t('relief_repair.steps.now')}
      </li>
      {done.slice(-most).map((step, i, list) => ({ step, count: list.length - 1 - i })).reverse().map(({ step, count }) => (
        <li key={step.token}><Line step={step} waits={waits(step)} busy={busy} now={count === 0} onClick={() => onGo(-count)} /></li>
      ))}
      {done.length <= most && (
        <li><RowButton className="min-h-12 items-center! px-2 text-sm text-loam-700" disabled={busy} onClick={() => onGo(-done.length)}>
          <span className="ml-px size-2 rounded-full ring-1 ring-loam-400" aria-hidden />{t('relief_repair.steps.start')}
        </RowButton></li>
      )}
    </ol>
  )
}

function Line({ step, after, now, waits, busy, onClick }: { step: UndoEntry; after?: boolean; now?: boolean; waits: boolean; busy: boolean; onClick: () => void }) {
  return (
    <RowButton className="min-h-12 items-center! px-2 py-1" disabled={busy} onClick={onClick} aria-current={now ? 'true' : undefined}>
      <span className={clsx('ml-px size-2 shrink-0 rounded-full', after ? 'ring-1 ring-loam-400' : 'bg-loam-400')} aria-hidden />
      <span className={clsx('min-w-0 flex-1 text-sm leading-snug', after ? 'text-loam-600' : 'text-loam-900')}>{quoted(capital(step.label))}</span>
      {waits && <Hourglass className="size-4 shrink-0 text-humus-700" aria-label={t('relief_repair.waiting.mark')} />}
      {step.at ? <time className="shrink-0 text-sm tabular-nums text-loam-600">{when(step.at)}</time> : null}
    </RowButton>
  )
}

/** The hour today, the day before that. */
function when(at: number): string {
  const day = new Date(at)
  return day.toDateString() === new Date().toDateString()
    ? day.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' })
    : day.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' })
}
