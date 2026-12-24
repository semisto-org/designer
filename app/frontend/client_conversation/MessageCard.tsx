import clsx from 'clsx'
import { MapPin, Play } from 'lucide-react'
import { formatDateTime } from '@/collab/time'
import { shortWhen } from '@/collab/messages/when'
import { tokenizeChat } from '@/collab/chat/cite'
import { ChipButton } from '@/components/ui/ChipButton'
import { DocumentIcon } from '@/documents/DocumentIcon'
import { t } from '@/lib/i18n'
import { formatBytes } from '@/map/photos/format'
import type { DocumentKind } from '@/types/documents'
import type { ClientPageMessage } from './types'

/** One message on the client's page: theirs on the right, the others' on the left with a name. */
export function MessageCard({ message, place, highlighted, onShowPlace }: {
  message: ClientPageMessage
  /** The number of its spot on the sketch. */
  place: number | null
  highlighted: boolean
  onShowPlace: () => void
}) {
  const mine = message.side === 'me'
  return (
    <article className={clsx('flex flex-col', mine ? 'items-end' : 'items-start')}>
      <p className="mb-1 px-1 text-sm text-loam-600">
        {!mine && <span className="font-semibold text-loam-900">{message.author} · </span>}
        <time dateTime={message.at} title={formatDateTime(message.at)}>{shortWhen(message.at)}</time>
        {message.edited && ` · ${t('messages.client.page.edited')}`}
      </p>
      <div className={clsx('max-w-[88%] space-y-2.5 rounded-2xl px-4 py-3 ring-1 transition-shadow duration-500', mine ? 'rounded-tr-md bg-leaf-50 ring-leaf-200' : 'rounded-tl-md bg-white ring-loam-200', highlighted && 'ring-4 ring-humus-300')}>
        {message.body && (
          <p className="whitespace-pre-wrap break-words text-loam-900">
            {tokenizeChat(message.body, [], []).map((token, i) => (token.kind === 'link'
              ? <a key={i} href={token.value} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-prune-700 underline underline-offset-2">{token.value}</a>
              : token.value))}
          </p>
        )}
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
      {mine && message.applause > 0 && <p className="mt-1 px-1 text-sm text-leaf-800">{t('messages.client.page.applause')}</p>}
    </article>
  )
}
