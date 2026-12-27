import { Head } from '@inertiajs/react'
import { Sprout } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnswerBox } from '@/client_conversation/AnswerBox'
import { MessageCard } from '@/client_conversation/MessageCard'
import type { ClientPageData } from '@/client_conversation/types'
import { useConversation } from '@/client_conversation/useConversation'
import { nearOutline, PlacesSketch, type SpokenPlace } from '@/collab/messages/Outline'
import { listNames } from '@/collab/messages/useClientGuests'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { Logo } from '@/components/Logo'
import { buttonClass } from '@/components/ui/Button'
import { Flash } from '@/components/ui/Flash'
import { HandNote } from '@/components/ui/HandNote'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatArea, t } from '@/lib/i18n'

/** More pins than this and the sketch of a garden says nothing any more. */
const MAX_PINS = 9

/**
 * The page of a project's client (/conversation/:token), without an account
 * and with nothing to learn: their place drawn by its outline, what was said
 * about it, and a box to answer. The design is not here; the team shows it
 * when it is ready (the deliverable, linked once published).
 */
export default function ClientConversation({ conversation }: { conversation: ClientPageData }) {
  const { name, boundary, host, team, others } = conversation
  const { messages, open, send } = useConversation(conversation)
  const [location, setLocation] = useState<[number, number] | null>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  const [replyId, setReplyId] = useState<number | null>(null)
  const sketch = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)

  // Every spot keeps its number, in the order they were shown.
  const places = useMemo<SpokenPlace[]>(() => messages.filter((message) => message.location).map((message, i) => ({
    messageId: message.id, location: message.location as [number, number], number: i + 1, label: t('messages.client.page.place_show', { number: i + 1 }),
  })), [messages])

  // On the last word, as one opens a letter on its last page.
  const count = messages.length
  const before = useRef(0)
  useEffect(() => {
    if (count > 1 && count > before.current) end.current?.scrollIntoView({ block: 'end', behavior: before.current ? 'smooth' : 'auto' })
    before.current = count
  }, [count])

  function showMessage(id: number) {
    document.getElementById(`message-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    glow(id)
  }

  function glow(id: number) {
    setHighlight(id)
    window.setTimeout(() => setHighlight(null), 2500)
  }

  return (
    <div className="min-h-dvh bg-loam-50 text-loam-900" data-private>
      <Head title={t('messages.client.page.title', { map: name })}>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Flash />
      <header className="border-b border-loam-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Logo className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-2xl font-semibold leading-tight">{name}</h1>
            <p className="text-sm text-loam-600">
              {team ? t('messages.client.page.reading_team', { host, team }) : t('messages.client.page.reading', { host })}
              {others.length > 0 && ` · ${t('messages.client.page.reading_others', { names: listNames(others) })}`}
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-6 px-4 pt-5 md:grid-cols-[20rem_1fr] md:gap-10">
        <div ref={sketch} className="space-y-3 md:sticky md:top-5 md:self-start">
          {(boundary || places.length > 0) && (
            <>
              <PlacesSketch
                name={name}
                boundary={boundary}
                places={places.slice(-MAX_PINS)}
                chosen={location}
                onPoint={open ? setLocation : undefined}
                onOpen={(place) => showMessage(place.messageId)}
                className="mx-auto max-w-72 !bg-white md:max-w-none"
              />
              <div className="flex items-baseline justify-between gap-3 text-sm text-loam-600">
                <span>{open && t('messages.client.page.place_hint', { host })}</span>
                {conversation.areaM2 != null && <span className="shrink-0">{formatArea(conversation.areaM2)}</span>}
              </div>
            </>
          )}
          {conversation.deliverablePath && (
            <a href={conversation.deliverablePath} className={buttonClass('leaf', 'md', 'w-full')}><Sprout className="h-5 w-5" aria-hidden />{t('messages.client.page.deliverable')}</a>
          )}
          {open && <p className="hidden rounded-2xl bg-leaf-50 px-4 py-3 text-sm text-leaf-900 md:block">{t('messages.client.page.outdoor')}</p>}
        </div>

        <main className="flex min-w-0 flex-col">
          <section aria-label={t('messages.client.page.messages')} className="flex-1 pb-5">
            {count === 0 ? <p className="py-6 text-center text-loam-600">{t('messages.client.page.empty')}</p> : (
              <ol className="space-y-5">
                {messages.map((message) => (
                  <li key={message.id} id={`message-${message.id}`}>
                    <MessageCard
                      message={message}
                      place={places.find((place) => place.messageId === message.id)?.number ?? null}
                      highlighted={highlight === message.id}
                      onShowPlace={() => sketch.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
                      onShowReplied={showMessage}
                      onReply={open ? () => setReplyId(message.id) : undefined}
                    />
                  </li>
                ))}
              </ol>
            )}
          </section>
          {open ? (
            <div className="sticky bottom-0 -mx-4 border-t border-loam-200 bg-white px-4 py-3 md:mx-0 md:rounded-t-2xl md:border md:border-b-0 md:px-5 md:py-4">
              <AnswerBox host={host} maxFileBytes={conversation.maxFileBytes} location={location} onLocation={setLocation} nearby={(spot) => nearOutline(boundary, spot)} replyTo={messages.find((message) => message.id === replyId) ?? null} onCancelReply={() => setReplyId(null)} onSend={send} />
            </div>
          ) : <p className="rounded-2xl bg-loam-100 px-4 py-3 text-loam-700">{t('messages.client.page.closed')}</p>}
          <div ref={end} />
        </main>
      </div>

      <footer className="border-t border-loam-200 bg-white">
        <div className="mx-auto max-w-5xl space-y-3 px-4 py-5 text-sm text-loam-600">
          {open && conversation.replyByEmail && <HandNote tone="leaf">{t('messages.client.page.by_email')}</HandNote>}
          <EmailChoice path={conversation.path} initial={conversation.emails} />
          <p>{t('messages.client.page.secret')}</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a href="/" className="text-prune-700 hover:underline">{t('messages.client.page.made_with')}</a>
            <LanguageSwitch />
          </div>
        </div>
      </footer>
    </div>
  )
}

function EmailChoice({ path, initial }: { path: string; initial: boolean }) {
  const [on, setOn] = useState(initial)
  async function change(next: boolean) {
    setOn(next)
    try {
      await api(path, { method: 'PATCH', body: { emails: next } })
      toast(t(next ? 'messages.client.page.emails_on' : 'messages.client.page.emails_off'), { tone: 'success' })
    } catch {
      setOn(!next)
      toast(t('collab.network_error'), { tone: 'error' })
    }
  }
  return (
    <label className="flex items-center gap-2.5 text-loam-800">
      <input type="checkbox" className="h-5 w-5 shrink-0 rounded border-loam-300 text-prune-600" checked={on} onChange={(event) => void change(event.target.checked)} />
      {t('messages.client.page.emails')}
    </label>
  )
}
