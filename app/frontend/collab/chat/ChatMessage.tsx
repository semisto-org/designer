import clsx from 'clsx'
import { Camera, Check, CornerDownRight, Download, Eye, Footprints, FolderPlus, MapPin, Pencil, Trash2 } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { Pill } from '@/components/ui/Pill'
import { DocumentIcon } from '@/documents/DocumentIcon'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { formatBytes } from '@/map/photos/format'
import { LAYER_COLORS } from '@/map/layers/features'
import { photoUrl } from '@/map/photos/format'
import type { ChatDocument, CommentData, Mentionable } from '@/types/collab'
import { AgentByline, AgentWorking } from '../AgentMarks'
import { ApplauseButton } from '../ApplauseButton'
import { Avatar } from '../Avatar'
import { ownActionsClass, revealOnTap } from '../ownActions'
import { timeAgo } from '../time'
import { ThreadButton } from './ThreadButton'
import type { ThreadSummary } from './threads'
import { ChatComposer, type ChatDraft } from './ChatComposer'
import { tokenizeChat } from './cite'
import { FormattedText } from './FormattedText'
import { useChatHost } from './host'
import { VoicePlayer } from './VoicePlayer'
import { localeTag } from '@/lib/locale'

export function ChatMessage({ comment, members, highlighted, editing, busy, onEdit, onCancelEdit, onSave, onRemove, onApplaud, onCheckOnSite, thread, onOpenThread }: {
  comment: CommentData
  members: Mentionable[]
  highlighted: boolean
  editing: boolean
  busy: boolean
  onEdit: () => void
  onCancelEdit: () => void
  onSave: (draft: ChatDraft) => Promise<void>
  onRemove: () => void
  onApplaud: () => void
  /** « À voir sur place »: absent when it cannot, or already is, one. */
  onCheckOnSite?: () => void
  /** Its answers, when it has some. */
  thread?: ThreadSummary
  /** Opens its thread, to read or to answer; absent inside a thread. */
  onOpenThread?: () => void
}) {
  const host = useChatHost()
  const features = comment.features ?? []
  const handles = comment.mentions.map((m) => m.handle)
  const inline = new Set(tokenizeChat(comment.body, handles, features).flatMap((token) => (token.kind === 'feature' ? [token.id] : [])))
  const others = features.filter((f) => !inline.has(f.id))
  const ownActions = comment.canEdit || comment.canDelete
  const [revealed, setRevealed] = useState(false)

  if (comment.deleted) {
    return (
      <article className={clsx('flex gap-2 rounded-lg transition-colors duration-700', highlighted && 'bg-humus-50 ring-4 ring-humus-50')}>
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-loam-100 text-loam-500"><Trash2 className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1 pt-1">
          <p className="text-sm text-loam-500">{comment.body}</p>
          {thread && onOpenThread && <div className="mt-1"><ThreadButton thread={thread} onOpen={onOpenThread} /></div>}
        </div>
      </article>
    )
  }

  return (
    <article
      className={clsx('group relative flex gap-2 rounded-lg transition-colors duration-700', highlighted && 'bg-humus-50 ring-4 ring-humus-50')}
      onClick={ownActions ? (event) => revealOnTap(event, setRevealed) : undefined}
    >
      <Avatar name={comment.author.name} url={comment.author.avatarUrl} agent={!!comment.agent} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-loam-500">
          <span className="font-medium text-loam-900">{comment.author.name}</span>
          {comment.client && <Pill tone="humus">{t('messages.client.people.client')}</Pill>}
          {comment.agent && <AgentByline agent={comment.agent} />}
          <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString(localeTag())}>{timeAgo(comment.createdAt)}</time>
          {comment.editedAt && <span>{t('collab.comments.edited')}</span>}
        </p>
        {editing ? (
          <div className="mt-1">
            <ChatComposer
              members={members}
              initial={comment.body}
              initialFeatures={features}
              autoFocus
              busy={busy}
              submitLabel={t('common.save')}
              editOnly
              onSubmit={onSave}
              onCancel={onCancelEdit}
            />
          </div>
        ) : comment.body && (
          <FormattedText body={comment.body} render={(text) => tokenizeChat(text, handles, features).map((token, i) => (
            <Fragment key={i}>
              {token.kind === 'mention' && <span className="rounded bg-prune-50 px-0.5 font-medium text-prune-700">{token.value}</span>}
              {token.kind === 'feature' && (
                <ChipButton inline tone="leaf" onClick={() => host.showFeature(token.id)} title={t('collab.chat.show_feature', { name: token.value.slice(1) })}>
                  {token.value}
                </ChipButton>
              )}
              {token.kind === 'link' && (
                <a href={token.value} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-prune-600 underline underline-offset-2">{token.value}</a>
              )}
              {token.kind === 'text' && token.value}
            </Fragment>
          ))} />
        )}

        {comment.voice && !editing && <VoicePlayer voice={comment.voice} onError={() => host.notify(t('collab.chat.voice.unplayable'), 'error')} />}
        {(others.length > 0 || comment.location || comment.photo) && !editing && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {others.map((feature) => (
              <ChipButton
                key={feature.id}
                onClick={() => host.showFeature(feature.id)}
                title={t('collab.chat.show_feature', { name: feature.name })}
                icon={<span className="h-2.5 w-2.5 rounded-full" style={{ background: LAYER_COLORS[feature.layer] ?? 'var(--color-loam-500)' }} />}
              >
                {feature.name}
              </ChipButton>
            ))}
            {comment.location && (
              <ChipButton tone="prune" icon={<MapPin />} onClick={() => host.showPlace(comment.location as [number, number], comment.id)}>
                {t('collab.chat.show_place')}
              </ChipButton>
            )}
          </div>
        )}
        {comment.photo && !editing && (
          <a
            href={photoUrl(host.mapId ?? 0, comment.photo.id, 'large')}
            onClick={(event) => { event.preventDefault(); host.openPhoto(comment.photo!.id) }}
            className="mt-2 block w-fit overflow-hidden rounded-lg ring-1 ring-loam-200 hover:ring-prune-300"
            aria-label={comment.photo.caption ?? t('collab.chat.photo')}
          >
            {comment.photo.video ? (
              <span className="flex h-24 w-40 items-center justify-center bg-loam-100 text-loam-500"><Camera className="h-6 w-6" /></span>
            ) : (
              <img src={photoUrl(host.mapId ?? 0, comment.photo.id, 'thumb')} alt={comment.photo.caption ?? ''} className="h-32 w-auto max-w-full object-cover" loading="lazy" />
            )}
          </a>
        )}

        {comment.document && !editing && <ChatDocumentCard document={comment.document} />}
        {!editing && <AgentWorking run={comment.agentRun} />}

        {!editing && (
          <div className="mt-1 flex flex-wrap items-center gap-1 text-sm text-loam-500">
            <ApplauseButton applause={comment.applause} onApplaud={onApplaud} />
            {onOpenThread && (thread ? <ThreadButton thread={thread} onOpen={onOpenThread} /> : (
              <ChipButton icon={<CornerDownRight aria-hidden />} onClick={onOpenThread} className="!bg-transparent !px-1.5 !py-0.5 !text-loam-400 !ring-0 hover:!text-loam-700">
                {t('collab.chat.thread.reply')}
              </ChipButton>
            ))}
            {comment.fieldCheck && host.mapId != null && (
              <a
                href={`/maps/${host.mapId}/tasks`}
                className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium', comment.fieldCheck.done ? 'bg-leaf-50 text-leaf-800' : 'bg-humus-50 text-humus-800')}
              >
                {comment.fieldCheck.done ? <Check className="h-4 w-4" aria-hidden /> : <Footprints className="h-4 w-4" aria-hidden />}
                {t(comment.fieldCheck.done ? 'messages.field.seen' : 'messages.field.marked')}
              </a>
            )}
            {/* On a computer, what only shows on hover sits in the corner: it never leaves an empty line under the message. */}
            {(onCheckOnSite || ownActions) && <span className="flex flex-wrap items-center gap-1 md:absolute md:-top-3 md:right-0 md:rounded-full md:bg-white md:opacity-0 md:shadow-sm md:ring-1 md:ring-loam-200 md:transition-opacity md:focus-within:opacity-100 md:group-hover:opacity-100">
              {onCheckOnSite && (
                <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 !font-medium !text-loam-600 max-md:!px-1.5" title={t('messages.field.add_title')} onClick={onCheckOnSite}>
                  <Footprints className="h-4 w-4" aria-hidden />
                  {t('messages.field.add')}
                </Button>
              )}
              {ownActions && (
                <span className={clsx('flex items-center gap-1', !revealed && 'max-md:hidden', ownActionsClass(revealed))}>
                  {/* What was said cannot be rewritten. */}
                  {comment.canEdit && !comment.voice && <IconButton size="sm" label={t('common.edit')} onClick={onEdit}><Pencil /></IconButton>}
                  {comment.canDelete && <IconButton size="sm" tone="danger" label={t('common.delete')} onClick={onRemove}><Trash2 /></IconButton>}
                </span>
              )}
            </span>}
          </div>
        )}
      </div>
    </article>
  )
}

/**
 * A document joined to a message: open it (or download it), and, for an
 * editor, file it in the map's library in one click. Once there, the card
 * says so and leads to it.
 */
function ChatDocumentCard({ document }: { document: ChatDocument }) {
  const host = useChatHost()
  const [inLibrary, setInLibrary] = useState(document.inLibrary)
  const [adding, setAdding] = useState(false)
  const libraryUrl = `/maps/${host.mapId}/documents?open=${document.id}`

  async function addToLibrary() {
    setAdding(true)
    try {
      await api(`/maps/${host.mapId}/documents/${document.id}`, { method: 'PATCH', body: { document: { in_library: true } } })
      setInLibrary(true)
      host.notify(t('collab.chat.document_added'))
    } catch (error) {
      host.notify(error instanceof Error ? error.message : t('collab.chat.error'), 'error')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="mt-2 flex w-full max-w-sm items-center gap-3 rounded-xl bg-loam-50 p-2 ring-1 ring-loam-200">
      <DocumentIcon kind={document.kind} filename={document.filename} className="h-10 w-10 shrink-0" />
      <div className="min-w-0 flex-1">
        <a
          href={document.previewUrl ?? document.downloadUrl}
          target={document.previewUrl ? '_blank' : undefined}
          rel="noopener noreferrer"
          className="block truncate text-sm font-medium text-loam-900 hover:text-prune-700 hover:underline"
        >
          {document.filename ?? document.title}
        </a>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-loam-500">
          {document.byteSize != null && <span>{formatBytes(document.byteSize)}</span>}
          {host.withClient && <span className="inline-flex items-center gap-1 text-humus-800"><Eye className="h-4 w-4" aria-hidden />{t('messages.client.visible')}</span>}
          {inLibrary ? (
            <a href={libraryUrl} className="inline-flex items-center gap-1 text-leaf-700 hover:underline">
              <Check className="h-4 w-4" aria-hidden />{t('collab.chat.document_in_library')}
            </a>
          ) : host.canEdit && (
            <ChipButton tone="prune" icon={<FolderPlus />} onClick={() => void addToLibrary()} disabled={adding} className="!py-0.5">
              {t('collab.chat.document_add')}
            </ChipButton>
          )}
        </p>
      </div>
      <a href={document.downloadUrl} aria-label={t('collab.chat.document_download')} title={t('collab.chat.document_download')} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-loam-500 hover:bg-loam-100 hover:text-loam-900">
        <Download className="h-4 w-4" aria-hidden />
      </a>
    </div>
  )
}
