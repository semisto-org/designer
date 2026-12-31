import { Link, router } from '@inertiajs/react'
import clsx from 'clsx'
import { Check, Footprints, MessageCircle, Send, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { tf as t } from '@/lib/content'
import { relativeTime } from '@/lib/relativeTime'
import type { ReliefController } from '@/relief/controller'
import { onImage } from '@/relief/renderLoop'
import { boxOf, flagsInSight, liftsOf, type Flag } from '../near.ts'
import { saidBy } from '../said.ts'
import type { WalkAnswer, WalkDesk } from '../types.ts'

const first = (name: string) => name.split(' ')[0]

/**
 * What a client wrote, on a flag planted where they touched the land: one
 * reads it there, answers there, or puts it among the things to go and see.
 */
export function Answers({ map, controller, answers, elsewhere, open, came, onSeen, onDesk, onGo, reload }: {
  map: { id: number; name: string }
  controller: RefObject<ReliefController | null>
  answers: readonly WalkAnswer[]
  elsewhere: WalkDesk['elsewhere']
  /** The walk is laid out: what was answered already shows too, small. */
  open: boolean
  /** A message that has just come. */
  came: number | null
  onSeen: () => void
  onDesk: (desk: WalkDesk) => void
  onGo: (at: [number, number]) => void
  reload: () => Promise<void>
}) {
  const [read, setRead] = useState<number | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const settled = (answer: WalkAnswer) => answer.answered || !!answer.look
  const shown = answers.filter((answer) => open || !settled(answer) || answer.id === read)
  const items = useRef(new Map<number, HTMLElement>())
  const sizes = useRef(new Map<number, [number, number]>())

  useEffect(() => {
    if (came == null) return
    const answer = answers.find(({ id }) => id === came)
    onSeen()
    if (elsewhere?.id === came) toast(t('relief_walk.answers.came_elsewhere', { name: first(elsewhere.name) }), { action: { label: t('relief_walk.answers.read'), roomy: true, run: () => router.visit(`/messages/maps/${map.id}/client`) } })
    if (!answer || settled(answer)) return
    toast(t('relief_walk.answers.came', { name: first(answer.author) }), { action: { label: t('relief_walk.answers.go'), roomy: true, run: () => { onGo(answer.location); setRead(answer.id) } } })
  }, [came, answers, elsewhere, map.id, onGo, onSeen])

  // Each flag follows the images of the view; at rest nothing is asked.
  const places = useRef(shown)
  places.current = shown
  const lay = useCallback(() => {
    const c = controller.current
    if (!c) return
    const stood: Flag[] = []
    for (const { id, location } of places.current) {
      const item = items.current.get(id)
      if (!item) continue
      const spot = c.spotOf(location)
      const px = spot && c.nameOnScreen(spot)
      item.style.visibility = px ? 'visible' : 'hidden'
      if (px) {
        item.style.transform = `translate3d(${Math.round(px.x)}px, ${Math.round(px.y)}px, 0)`
        const [width, height] = sizes.current.get(id) ?? [0, 0]
        stood.push({ id, x: px.x, y: px.y, width, height })
      }
      if (px && id === read && card.current) {
        // The card stands beside its flag, whole on the land.
        const { offsetWidth: w, offsetHeight: h, offsetParent: page } = card.current
        const [wide, high] = [page?.clientWidth ?? 0, page?.clientHeight ?? 0]
        const x = px.x + 28 + w > wide - 112 ? px.x - 28 - w : px.x + 28
        card.current.style.transform = `translate3d(${Math.round(Math.max(12, x))}px, ${Math.round(Math.max(12, Math.min(high - h - 160, px.y - 90)))}px, 0)`
      }
    }
    const lifts = liftsOf(stood)
    for (const [id, lift] of lifts) items.current.get(id)?.style.setProperty('--lift', `${Math.round(lift)}px`)
    flagsInSight.boxes = stood.map((flag) => boxOf(flag, lifts.get(flag.id)))
    flagsInSight.moved?.()
  }, [controller, read])
  useEffect(() => {
    for (const [id, item] of items.current) { const flag = item.querySelector('button'); if (flag) sizes.current.set(id, [flag.offsetWidth, flag.offsetHeight]) }
    lay()
    return onImage(lay)
  }, [lay, answers, shown.length, open])

  useEffect(() => () => { flagsInSight.boxes = []; flagsInSight.moved?.() }, [])

  const reading = shown.find((answer) => answer.id === read) ?? null
  return (
    <>
      {/* The flags pass behind the tools at the side, the one read stands before them. */}
      <div data-private className="pointer-events-none absolute inset-0 z-[9] overflow-hidden max-sm:hidden">
        {shown.map((answer) => (
          <div key={answer.id} ref={(item) => { if (item) items.current.set(answer.id, item); else items.current.delete(answer.id) }} style={{ visibility: 'hidden' }} className="absolute left-0 top-0" data-answer={answer.id}>
            <span className="walk-stake" aria-hidden />
            <Button
              variant="ghost" onClick={() => setRead(read === answer.id ? null : answer.id)} aria-expanded={read === answer.id} aria-label={t('relief_walk.answers.open', { name: first(answer.author), words: answer.body })}
              className={clsx('walk-answer pointer-events-auto', settled(answer) && 'walk-answer-done', read === answer.id && 'walk-answer-on')}
            >
              {settled(answer) ? <Check className="h-4 w-4" aria-hidden /> : (
                <span className="block text-left"><span className="block text-prune-600">{first(answer.author)}</span><span className="walk-answer-words">{answer.body}</span></span>
              )}
            </Button>
          </div>
        ))}
      </div>
      <div data-private className="pointer-events-none absolute inset-0 z-[18] overflow-hidden max-sm:hidden">
        {reading && <Reading key={reading.id} innerRef={card} map={map} answer={reading} onLaid={lay} onDesk={onDesk} reload={reload} onClose={() => setRead(null)} />}
      </div>
    </>
  )
}

function Reading({ innerRef, map, answer, onLaid, onDesk, reload, onClose }: { innerRef: RefObject<HTMLDivElement | null>; map: { id: number }; answer: WalkAnswer; onLaid: () => void; onDesk: (desk: WalkDesk) => void; reload: () => Promise<void>; onClose: () => void }) {
  const [words, setWords] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = first(answer.author)
  useEffect(onLaid, [onLaid, answer.answered, answer.look, sent])

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    try { await work() } catch (error) { toast(saidBy(error, t('relief_walk.answers.failed')), { tone: 'error' }) } finally { setBusy(false) }
  }
  const reply = () => run(async () => {
    await api(`/maps/${map.id}/client_messages`, { method: 'POST', body: { comment: { body: words.trim(), parent_id: answer.id } } })
    setWords('')
    setSent(true)
    await reload()
  })
  const look = () => run(async () => onDesk((await api<{ walk: WalkDesk }>(`/maps/${map.id}/client_walk/looks`, { method: 'POST', body: { message_id: answer.id } })).walk))

  return (
    <div ref={innerRef} role="group" aria-label={name} className="walk-slip field-page field-pop pointer-events-auto absolute left-0 top-0 w-80 pb-3 pl-7 pr-4 pt-2" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm text-loam-600"><span className="font-semibold text-prune-800">{answer.author}</span> · {relativeTime(answer.at)}</p>
        <IconButton label={t('relief_walk.answers.close')} onClick={onClose} className="-mr-2 size-[44px]!"><X /></IconButton>
      </div>
      <p className="max-h-40 overflow-y-auto whitespace-pre-line font-hand text-[1.5rem] leading-[1.15] text-prune-950">{answer.body}</p>
      {(sent || answer.answered) && (
        <p role="status" className="mt-1 flex items-start gap-1.5 text-sm leading-snug text-leaf-700">
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{sent ? t(answer.reach === 'walk' ? 'relief_walk.answers.sent' : 'relief_walk.answers.sent_conversation', { name }) : t('relief_walk.answers.answered')}
        </p>
      )}
      <textarea
        value={words} rows={2} maxLength={2000} onChange={(event) => setWords(event.target.value)} placeholder={t('relief_walk.answers.placeholder', { name })} aria-label={t('relief_walk.answers.placeholder', { name })}
        className="walk-ruled border-0! p-0! focus:ring-0! mt-2 w-full resize-none bg-transparent text-base text-loam-900 outline-none placeholder:text-loam-500"
      />
      {!(sent && !words.trim()) && <p className={clsx('mt-1 text-sm leading-snug', answer.reach === 'walk' ? 'text-loam-600' : 'text-humus-800')}>{t(`relief_walk.answers.reach.${answer.reach}`, { name })}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Button onClick={() => void reply()} disabled={busy || !words.trim()} className="min-h-[44px]"><Send className="h-4 w-4" aria-hidden />{t('relief_walk.answers.reply')}</Button>
        {answer.look
          ? <p className="flex items-center gap-1.5 px-2 text-sm leading-snug text-leaf-800"><Footprints className="h-4 w-4 shrink-0" aria-hidden />{t('relief_walk.answers.looked')}</p>
          : <Button variant="ghost" onClick={() => void look()} disabled={busy} className="min-h-[44px]"><Footprints className="h-4 w-4" aria-hidden />{t('relief_walk.answers.look')}</Button>}
      </div>
      <Link href={`/messages/maps/${map.id}/client`} className="mt-1 flex min-h-[44px] items-center gap-2 text-sm font-medium text-prune-700 hover:underline"><MessageCircle className="h-4 w-4" aria-hidden />{t('relief_walk.answers.conversation')}</Link>
    </div>
  )
}
