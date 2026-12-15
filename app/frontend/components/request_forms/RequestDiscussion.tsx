import { MessagesSquare, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '@/collab/Avatar'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { confirmAction } from '@/components/ui/confirm'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { relativeTime } from '@/lib/relativeTime'
import type { RequestDetail, RequestMessage } from '@/types/request_forms'

/**
 * The team's discussion of a request: the call, the visit, what each one
 * saw. Once « Créer la carte » is done, the thread lives on in the map's own
 * discussion, so this one only reads.
 */
export function RequestDiscussion({ request, initial }: { request: RequestDetail; initial: RequestMessage[] }) {
  const [messages, setMessages] = useState(initial)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const base = `/request_forms/${request.formId}/requests/${request.id}/messages`
  const moved = request.mapId != null

  async function send() {
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    try {
      const data = await api<{ message: RequestMessage }>(base, { method: 'POST', body: { message: { body } } })
      setMessages((list) => [...list, data.message])
      setDraft('')
    } catch (failure) {
      setError((failure as Error).message || t('request_forms.requests.discussion.error'))
    } finally {
      setSending(false)
    }
  }

  async function remove(message: RequestMessage) {
    const ok = await confirmAction({
      title: t('request_forms.requests.discussion.delete_confirm'),
      confirmLabel: t('request_forms.requests.discussion.delete'),
      tone: 'danger',
    })
    if (!ok) return
    try {
      await api(`${base}/${message.id}`, { method: 'DELETE' })
      setMessages((list) => list.filter((m) => m.id !== message.id))
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-prune-800">
          <MessagesSquare className="h-5 w-5" aria-hidden />{t('request_forms.requests.discussion.title')}
        </h2>
        <p className="mt-1 text-sm text-loam-500">{t('request_forms.requests.discussion.help')}</p>
      </div>

      {messages.length === 0 && !moved && <p className="text-sm text-loam-500">{t('request_forms.requests.discussion.empty')}</p>}

      {messages.length > 0 && (
        <ol className="space-y-4">
          {messages.map((message) => (
            <li key={message.id} className="group flex gap-3">
              <Avatar name={message.author?.name ?? t('request_forms.requests.discussion.team_notes')} url={message.author?.avatarUrl} className="mt-0.5 h-8 w-8" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold text-loam-900">
                    {message.author?.name ?? t('request_forms.requests.discussion.team_notes')}
                  </span>
                  <time dateTime={message.createdAt} className="text-sm text-loam-500">{relativeTime(message.createdAt)}</time>
                  {message.mine && !moved && (
                    <IconButton label={t('request_forms.requests.discussion.delete')} tone="danger" size="sm"
                      className="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(message)}>
                      <Trash2 aria-hidden />
                    </IconButton>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-loam-800">{message.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {moved ? (
        <div className="space-y-2 border-t border-loam-100 pt-3">
          <p className="text-sm text-loam-600">{t('request_forms.requests.discussion.moved')}</p>
          <ButtonLink href={`/maps/${request.mapId}?discussion=Map:${request.mapId}`} variant="secondary">
            <MessagesSquare className="h-4 w-4" aria-hidden />{t('request_forms.requests.discussion.open_on_map')}
          </ButtonLink>
        </div>
      ) : (
        <form className="space-y-2 border-t border-loam-100 pt-3" onSubmit={(e) => { e.preventDefault(); void send() }}>
          <Textarea rows={3} value={draft} maxLength={5000} aria-label={t('request_forms.requests.discussion.title')}
            placeholder={t('request_forms.requests.discussion.placeholder')}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } }} />
          <div className="flex items-center justify-between gap-3">
            <span className="hidden text-sm text-loam-400 sm:inline">{t('request_forms.requests.discussion.send_hint')}</span>
            <Button type="submit" disabled={sending || !draft.trim()} className="ml-auto">
              <Send className="h-4 w-4" aria-hidden />{t(sending ? 'request_forms.requests.discussion.sending' : 'request_forms.requests.discussion.send')}
            </Button>
          </div>
          {error && <p role="alert" className="text-sm text-clay-700">{error}</p>}
        </form>
      )}
    </Card>
  )
}
