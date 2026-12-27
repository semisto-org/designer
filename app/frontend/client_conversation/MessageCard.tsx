import clsx from 'clsx'
import { CornerDownRight, MapPin, Play } from 'lucide-react'
import { formatDateTime } from '@/collab/time'
import { shortWhen } from '@/collab/messages/when'
import { tokenizeChat } from '@/collab/chat/cite'
import { FormattedText } from '@/collab/chat/FormattedText'
import { VoicePlayer } from '@/collab/chat/VoicePlayer'
import { ChipButton } from '@/components/ui/ChipButton'
import { toast } from '@/components/ui/toast'
import { DocumentIcon } from '@/documents/DocumentIcon'
import { t } from '@/lib/i18n'
import { formatBytes } from '@/map/photos/format'
import type { DocumentKind } from '@/types/documents'
import type { ClientPageMessage } from './types'

/** One message on the client's page: theirs on the right, the others' on the left with a name. */
export function MessageCard({ message, place, highlighted, onShowPlace, onShowReplied, onReply }: {
  message: ClientPageMessage
  /** The number of its spot on the sketch. */
  place: number | null
  highlighted: boolean
  onShowPlace: () => void
  /** Goes to the message it answers. */
  onShowReplied: (id: number) => void
  /** Absent once the conversation is closed. */
  onReply?: () => void
}) {
  const mine = message.side === 'me'
  const replied = message.replyTo
  return (
    <article className={clsx('flex flex-col', mine ? 'items-end' : 'items-start')}>
      <p className="mb-1 px-1 text-sm text-loam-600">
        {!mine && <span className="font-semibold text-loam-900">{message.author} · </span>}
        <time dateTime={message.at} title={formatDateTime(message.at)}>{shortWhen(message.at)}</time>
        {message.edited && ` · ${t('messages.client.page.edited')}`}
      </p>
      <div className={clsx('max-w-[88%] space-y-2.5 rounded-2xl px-4 py-3 ring-1 transition-shadow duration-500', mine ? 'rounded-tr-md bg-leaf-50 ring-leaf-200' : 'rounded-tl-md bg-white ring-loam-200', highlighted && 'ring-4 ring-humus-300')}>
        {replied && (
          // design-lint-ok: the quoted message is the way back to it, drawn as a quote
          <button
            type="button"
            disabled={!replied.id}
            title={replied.id ? t('messages.client.page.reply_show') : undefined}
            onClick={() => { if (replied.id) onShowReplied(replied.id) }}
            className="block w-full border-l-2 border-humus-400 pl-3 text-left text-sm text-loam-600 enabled:hover:text-loam-900"
          >
            {replied.id && <span className="block font-medium">{replied.author ? t('messages.client.page.reply_to', { name: replied.author }) : t('messages.client.page.reply_to_me')}</span>}
            <span className="line-clamp-2 break-words">{replied.excerpt}</span>
          </button>
        )}
        {message.body && (
          <FormattedText className="text-loam-900" body={message.body} render={(text) => (
            tokenizeChat(text, [], []).map((token, i) => (token.kind === 'link'
              ? <a key={i} href={token.value} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-prune-700 underline underline-offset-2">{token.value}</a>
              : token.value))
          )} />
        )}
        {message.voice && <VoicePlayer voice={message.voice} onError={() => toast(t('collab.chat.voice.unplayable'), { tone: 'error' })} />}
        {message.photo && (
          <a
            href={message.photo.url}
            target="_blank"
            rel="noreferrer"
            aria-label={t(message.photo.video ? 'messages.client.page.play_video' : 'messages.client.page.open_photo', { name: message.author })}
            className="relative block w-fit overflow-hidden rounded-xl"
          >
            <img src={message.photo.thumbUrl} alt="" loading="lazy" className="max-h-72 min-h-24 w-auto min-w-32 max-w-full bg-loam-100 object-cover" />
            {message.photo.video && <span className="absolute inset-0 m-auto grid h-12 w-12 place-items-center rounded-full bg-white/90 text-prune-700 shadow"><Play className="h-6 w-6" aria-hidden /></span>}
          </a>
        )}
        {message.document && (
          <a href={message.document.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl bg-loam-50 p-2.5 ring-1 ring-loam-200 hover:bg-loam-100">
            <DocumentIcon kind={message.document.kind as DocumentKind} filename={message.document.name} className="h-10 w-10 shrink-0" />
            <span className="min-w-0">
              <span className="block break-words font-medium text-loam-900">{message.document.name}</span>
              {message.document.byteSize != null && <span className="block text-sm text-loam-600">{formatBytes(message.document.byteSize)}</span>}
            </span>
          </a>
        )}
        {place != null && <ChipButton tone="humus" icon={<MapPin />} onClick={onShowPlace}>{t('messages.client.page.place', { number: place })}</ChipButton>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 px-1 text-sm text-leaf-800">
        {mine && message.applause > 0 && t('messages.client.page.applause')}
        {onReply && <ChipButton icon={<CornerDownRight aria-hidden />} onClick={onReply} className="!bg-transparent !px-1 !text-loam-600 !ring-0 hover:!text-loam-900">{t('messages.client.page.reply')}</ChipButton>}
      </div>
    </article>
  )
}
