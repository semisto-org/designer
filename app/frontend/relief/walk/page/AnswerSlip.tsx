import { Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { api, ApiError } from '@/lib/api'
import { tf as t } from '@/lib/content'
import { saidBy } from '../said.ts'
import type { Said } from '../types.ts'

/** As long as the server takes (ClientWalksController::ANSWER_LENGTH). */
const LONGEST = 2000

/** The server's own sentence, or one of ours: a link taken back answers nothing at all, and nobody reads « HTTP 410 ». */
function whyNot(failure: unknown): string {
  if (!(failure instanceof ApiError)) return t('relief_walk.page.errors.network')
  return saidBy(failure, failure.status === 410 ? `${t('relief_walk.page.gone.title')}. ${t('relief_walk.page.gone.body')}` : t('relief_walk.page.errors.refused'))
}

/** What one says of a place one touched. Written once: not sent, it stays there to send again. */
export function AnswerSlip({ at, thing, host, url, unsent, onSent, onClose }: {
  at: [number, number]
  /** What stands there, when something does: « Pommier ». */
  thing: string | null
  host: string
  /** Null where nothing is really sent (the person who composes looks at the page). */
  url: string | null
  /** What was written and not sent, kept when the slip closes. */
  unsent: { current: string }
  onSent: (said: Said) => void
  onClose: () => void
}) {
  const [body, setBody] = useState(unsent.current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.setSelectionRange(field.current.value.length, field.current.value.length)
  }, [at])

  async function send(event: React.FormEvent) {
    event.preventDefault()
    if (!body.trim() || busy) return
    const now = { on: new Date().toISOString(), replies: [] }
    if (!url) return onSent({ id: -Date.now(), body: body.trim(), at, ...now })
    setBusy(true)
    setError(null)
    try {
      const { id, body: kept, location } = await api<{ id: number; body: string; location: [number, number] | null }>(url, { method: 'POST', body: { answer: { body, lng: at[0], lat: at[1] } } })
      onSent({ id, body: kept, at: location, ...now })
    } catch (failure) {
      setError(whyNot(failure))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <h2 className="pt-1 font-serif text-2xl font-semibold leading-tight text-prune-900">{thing ? t('relief_walk.page.answer.about', { thing }) : t('relief_walk.page.answer.here')}</h2>
        <IconButton label={t('relief_walk.page.answer.close')} onClick={onClose} className="-mr-2 size-[44px]!"><X /></IconButton>
      </div>
      <textarea
        ref={field} value={body} onChange={(event) => { unsent.current = event.target.value; setBody(event.target.value) }} maxLength={LONGEST} rows={3} aria-label={t('relief_walk.page.answer.label', { host })}
        placeholder={t('relief_walk.page.answer.placeholder')} className="walk-lines w-full resize-none border-0 bg-transparent p-0 font-hand text-2xl text-prune-900 placeholder:text-loam-400 focus:ring-0"
      />
      {error && <p role="alert" className="text-sm text-clay-700">{error}</p>}
      <Button type="submit" size="lg" disabled={!body.trim() || busy} className="self-start"><Send className="h-5 w-5" aria-hidden />{t(busy ? 'relief_walk.page.answer.sending' : 'relief_walk.page.answer.send', { host })}</Button>
    </form>
  )
}
