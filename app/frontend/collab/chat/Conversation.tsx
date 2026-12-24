import { usePage } from '@inertiajs/react'
import { ImagePlus } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '@/lib/i18n'
import { useFileDrag } from '@/lib/useFileDrag'
import type { SharedProps } from '@/types'
import type { CommentData } from '@/types/collab'
import { ChatComposer, type ChatComposerHandle } from './ChatComposer'
import { ChatMessage } from './ChatMessage'
import { useChatHost } from './host'
import type { Room } from './useRoom'

/**
 * The messages of a conversation and its message box, wherever it is shown:
 * the dock over a map, « Messages », a team's channel. Its host
 * (ChatHostProvider) says what the messages can point at.
 */
export function Conversation({ room, header, shown = true, focusId, onFocused, closedNotice, empty, box }: {
  room: Room
  header?: ReactNode
  shown?: boolean
  /** A message to bring into view (a pin clicked on the map, a link). */
  focusId?: number | null
  onFocused?: () => void
  /** Said in place of the message box when nobody can write any more. */
  closedNotice: ReactNode
  empty: ReactNode
  /** Stands in place of the message box; null leaves nothing there. */
  box?: ReactNode
}) {
  const host = useChatHost()
  const composer = useRef<ChatComposerHandle>(null)
  const open = room.thread?.open !== false
  // A picture or any file dragged from the computer can be dropped anywhere on it.
  const fileDrag = useFileDrag(shown && open && box === undefined && host.mapId != null && host.canEdit)

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      data-private
      onDragOver={(e) => {
        if (!fileDrag || !composer.current?.canAttach) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={(e) => {
        if (!fileDrag) return
        e.preventDefault()
        if (!composer.current?.attachFiles(e.dataTransfer.files)) host.notify(t('collab.chat.drop_busy'), 'error')
      }}
    >
      {fileDrag && composer.current?.canAttach && (
        <div aria-hidden className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-prune-400 bg-prune-50/90 p-6 text-center text-sm font-medium text-prune-800">
          <ImagePlus className="h-6 w-6" />
          {t('collab.chat.drop')}
        </div>
      )}
      {header}
      {room.offline && <p role="status" className="bg-humus-50 px-4 py-2 text-sm text-humus-800">{t('collab.chat.offline')}</p>}
      <MessageList room={room} shown={shown} focusId={focusId ?? null} onFocused={onFocused} empty={empty} />
      {box !== null && <div className="border-t border-loam-100 p-3">
        {open && box !== undefined ? box : open
          ? <ChatComposer ref={composer} members={room.thread?.members ?? []} busy={room.busy} onSubmit={room.post} />
          : <div className="rounded-xl bg-loam-50 px-3 py-2 text-sm text-loam-600">{closedNotice}</div>}
      </div>}
    </div>
  )
}

function MessageList({ room, shown, focusId, onFocused, empty }: {
  room: Room
  shown: boolean
  focusId: number | null
  onFocused?: () => void
  empty: ReactNode
}) {
  const { thread, failed } = room
  const host = useChatHost()
  const me = usePage<SharedProps>().props.currentUser?.id ?? null
  const list = useRef<HTMLOListElement>(null)
  const stick = useRef(true)
  const count = thread?.comments.length ?? 0
  const lastRead = useRef<string | null | undefined>(undefined)
  if (thread && lastRead.current === undefined) lastRead.current = thread.lastReadAt
  const [highlight, setHighlight] = useState<number | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const open = thread?.open !== false

  // Follows the conversation while the person is at its bottom.
  useLayoutEffect(() => {
    const el = list.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [count, shown])

  useEffect(() => {
    if (!focusId || !thread || !shown) return
    const el = list.current?.querySelector(`[data-message="${focusId}"]`)
    if (el) {
      stick.current = false
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      setHighlight(focusId)
      window.setTimeout(() => setHighlight(null), 2500)
    }
    onFocused?.()
  }, [focusId, thread, shown, onFocused])

  if (failed && !thread) return <p className="flex-1 p-4 text-sm text-clay-700">{t('collab.comments.load_error')}</p>
  if (!thread) return <p className="flex-1 p-4 text-sm text-loam-500">{t('common.loading')}</p>

  const firstNew = thread.comments.find((c) => c.author.id !== me && lastRead.current && new Date(c.createdAt) > new Date(lastRead.current))?.id
  const canCheck = (comment: CommentData) => open && host.mapId != null && host.canEdit && !host.withClient && !comment.fieldCheck
  return (
    <ol
      ref={list}
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
      }}
      className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3"
    >
      {thread.comments.length === 0 && <li className="space-y-2 py-6 text-center text-sm text-loam-600">{empty}</li>}
      {thread.comments.map((comment) => (
        <li key={comment.id} data-message={comment.id}>
          {comment.id === firstNew && (
            <p className="mb-2 flex items-center gap-2 text-sm font-medium text-prune-700">
              <span className="h-px flex-1 bg-prune-200" />{t('collab.chat.new_below')}<span className="h-px flex-1 bg-prune-200" />
            </p>
          )}
          <ChatMessage
            comment={open ? comment : { ...comment, canEdit: false }}
            members={thread.members}
            highlighted={highlight === comment.id}
            editing={editing === comment.id}
            busy={room.busy}
            onEdit={() => setEditing(comment.id)}
            onCancelEdit={() => setEditing(null)}
            onSave={async (draft) => { if (await room.save(comment, draft)) setEditing(null) }}
            onRemove={() => void room.remove(comment)}
            onApplaud={() => void room.applaud(comment)}
            onCheckOnSite={canCheck(comment) ? () => void room.checkOnSite(comment) : undefined}
          />
        </li>
      ))}
    </ol>
  )
}
