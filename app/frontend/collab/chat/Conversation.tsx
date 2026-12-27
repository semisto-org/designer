import { usePage } from '@inertiajs/react'
import { ArrowLeft, ArrowRight, ImagePlus, MessageSquareText } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { useFileDrag } from '@/lib/useFileDrag'
import { useMediaQuery } from '@/lib/useMediaQuery'
import type { SharedProps } from '@/types'
import type { CommentData } from '@/types/collab'
import { ChatComposer, type ChatComposerHandle } from './ChatComposer'
import { ChatMessage } from './ChatMessage'
import { useChatHost } from './host'
import { isNew, mainMessages, threadMessages, threadSummaries, type ThreadSummary } from './threads'
import type { Room } from './useRoom'

/**
 * The messages of a conversation and its message box, wherever it is shown:
 * the dock over a map, « Messages », a team's channel. Its host
 * (ChatHostProvider) says what the messages can point at.
 *
 * A message's thread opens over the discussion, in the same panel; the
 * discussion stays mounted under it, so its scroll and its draft survive.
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
  const me = usePage<SharedProps>().props.currentUser?.id ?? null
  const wide = useMediaQuery('(min-width: 768px)')
  const mainComposer = useRef<ChatComposerHandle>(null)
  const threadComposer = useRef<ChatComposerHandle>(null)
  const open = room.thread?.open !== false
  const { threadId, since, threads, openThread, closeThread } = useOpenThread(room, me, shown, focusId ?? null)
  const composer = threadId ? threadComposer : mainComposer
  const comments = room.thread?.comments
  const main = useMemo(() => mainMessages(comments ?? []), [comments])
  const inThread = useMemo(() => (threadId ? threadMessages(comments ?? [], threadId) : []), [comments, threadId])
  const focusInThread = !!threadId && inThread.some((comment) => comment.id === focusId)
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
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col" inert={!!threadId}>
          <MessageList
            room={room}
            messages={main}
            since={room.thread?.lastReadAt}
            shown={shown}
            focusId={focusInThread ? null : focusId ?? null}
            onFocused={onFocused}
            empty={empty}
            threads={threads}
            onOpenThread={room.thread?.threads ? openThread : undefined}
          />
          <WaitingReplies threads={threads} onOpen={openThread} />
          {box !== null && <div className="border-t border-loam-100 p-3">
            {open && box !== undefined ? box : open
              ? <ChatComposer ref={mainComposer} members={room.thread?.members ?? []} busy={room.busy} onSubmit={(draft) => room.post(draft)} />
              : <Closed>{closedNotice}</Closed>}
          </div>}
        </div>
        {threadId && (
          <section key={threadId} aria-label={t('collab.chat.thread.title')} className="absolute inset-0 z-10 flex flex-col bg-white">
            <header className="flex items-center gap-1 border-b border-loam-100 px-2 py-1.5">
              <IconButton size="sm" label={t('collab.chat.thread.back')} onClick={closeThread}><ArrowLeft /></IconButton>
              <h3 className="mr-1 font-medium text-loam-900">{t('collab.chat.thread.title')}</h3>
              <span className="text-sm text-loam-500">{inThread.length > 1 && t('collab.chat.thread.replies', { count: inThread.length - 1 })}</span>
            </header>
            <MessageList
              room={room}
              messages={inThread}
              since={since}
              shown={shown}
              focusId={focusInThread ? focusId ?? null : null}
              onFocused={onFocused}
              empty={null}
              firstId={threadId}
            />
            {box === undefined && <div className="border-t border-loam-100 p-3">
              {open
                ? <ChatComposer ref={threadComposer} members={room.thread?.members ?? []} busy={room.busy} autoFocus={wide} placeholder={host.threadPlaceholder ?? t('collab.chat.thread.placeholder')} onSubmit={(draft) => room.post(draft, threadId)} />
                : <Closed>{closedNotice}</Closed>}
            </div>}
          </section>
        )}
      </div>
    </div>
  )
}

function Closed({ children }: { children: ReactNode }) {
  return <div className="rounded-xl bg-loam-50 px-3 py-2 text-sm text-loam-600">{children}</div>
}

const latest = (comments: CommentData[]): string | undefined => comments[comments.length - 1]?.createdAt

/** Which thread is open, and what is new in the others since the person last looked. */
function useOpenThread(room: Room, me: number | null, shown: boolean, focusId: number | null) {
  const comments = room.thread?.comments
  const [threadId, setThreadId] = useState<number | null>(null)
  // The answers seen here, by thread: up to when. Before that, the last visit counts.
  const [seen, setSeen] = useState<Record<number, string>>({})
  const [since, setSince] = useState<string | null>(null)
  const start = useRef<string | null>(null)
  // Never read: what is already there is not new, only what comes next.
  if (room.thread && !start.current) start.current = room.thread.lastReadAt ?? latest(room.thread.comments) ?? new Date(0).toISOString()

  const threads = useMemo(() => threadSummaries(comments ?? [], me, (id) => seen[id] ?? start.current), [comments, me, seen])
  const known = !threadId || !!comments?.some((comment) => comment.id === threadId)
  const last = threadId ? latest(threadMessages(comments ?? [], threadId)) : undefined

  const openThread = useCallback((id: number) => {
    setSince(seen[id] ?? start.current)
    setThreadId(id)
  }, [seen])
  const closeThread = useCallback(() => setThreadId(null), [])

  // While it shows, what arrives in the open thread is seen.
  useEffect(() => {
    if (threadId && last && shown) setSeen((current) => (current[threadId] === last ? current : { ...current, [threadId]: last }))
  }, [threadId, last, shown])

  // Its first message is gone for good, and nobody had answered.
  useEffect(() => {
    if (!known) setThreadId(null)
  }, [known])

  // A message to bring into view opens the thread it is in, or leaves the one that hides it.
  useEffect(() => {
    if (!focusId || !comments) return
    const parent = comments.find((comment) => comment.id === focusId)?.parentId
    if (parent && comments.some((comment) => comment.id === parent)) openThread(parent)
    else setThreadId(null)
    // Only when the message to show changes, or once they are loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, !comments])

  return { threadId: known ? threadId : null, since, threads, openThread, closeThread }
}

/** Above the message box: answers arrived in threads, that the end of the discussion does not show. */
function WaitingReplies({ threads, onOpen }: { threads: Map<number, ThreadSummary>; onOpen: (id: number) => void }) {
  const waiting = [...threads].filter(([, thread]) => thread.unread > 0).sort(([, a], [, b]) => Date.parse(a.lastAt) - Date.parse(b.lastAt))
  if (waiting.length === 0) return null
  return (
    <div className="px-3 pb-2">
      <Button variant="ghost" size="sm" className="w-full justify-between bg-prune-50 !text-prune-800" onClick={() => onOpen(waiting[0][0])}>
        <span className="flex min-w-0 items-center gap-2">
          <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{t('collab.chat.thread.waiting', { count: waiting.reduce((sum, [, thread]) => sum + thread.unread, 0) })}</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
      </Button>
    </div>
  )
}

function MessageList({ room, messages, since, shown, focusId, onFocused, empty, threads, onOpenThread, firstId }: {
  room: Room
  messages: CommentData[]
  /** When the person last read them. */
  since: string | null | undefined
  shown: boolean
  focusId: number | null
  onFocused?: () => void
  empty: ReactNode
  threads?: Map<number, ThreadSummary>
  onOpenThread?: (id: number) => void
  /** Inside a thread: the message it answers. */
  firstId?: number
}) {
  const { thread, failed } = room
  const host = useChatHost()
  const me = usePage<SharedProps>().props.currentUser?.id ?? null
  const list = useRef<HTMLOListElement>(null)
  const stick = useRef(true)
  const count = messages.length
  const lastRead = useRef<string | null | undefined>(undefined)
  if (thread && lastRead.current === undefined) lastRead.current = since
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

  const firstNew = messages.find((c) => c.id !== firstId && isNew(c, me, lastRead.current))?.id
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
      {messages.length === 0 && <li className="space-y-2 py-6 text-center text-sm text-loam-600">{empty}</li>}
      {messages.map((comment) => (
        <li key={comment.id} data-message={comment.id} className={comment.id === firstId ? 'border-b border-loam-100 pb-3' : undefined}>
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
            thread={threads?.get(comment.id)}
            onOpenThread={onOpenThread && (open || threads?.has(comment.id)) ? () => onOpenThread(comment.id) : undefined}
            onCheckOnSite={canCheck(comment) ? () => void room.checkOnSite(comment) : undefined}
          />
        </li>
      ))}
    </ol>
  )
}
