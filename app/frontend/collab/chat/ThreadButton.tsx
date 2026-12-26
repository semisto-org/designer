import { MessageSquareText } from 'lucide-react'
import { ChipButton } from '@/components/ui/ChipButton'
import { t } from '@/lib/i18n'
import { Avatar } from '../Avatar'
import { timeAgo } from '../time'
import type { ThreadSummary } from './threads'

const FACES = 2

/** Under a message that was answered: who answered, how many times, and what is new there. */
export function ThreadButton({ thread, onOpen }: { thread: ThreadSummary; onOpen: () => void }) {
  return (
    <ChipButton tone="prune" onClick={onOpen} title={`${t('collab.chat.thread.open')} · ${timeAgo(thread.lastAt)}`} className="!py-0.5 !pl-1 font-medium">
      <span className="flex -space-x-1.5" aria-hidden>
        {thread.people.slice(0, FACES).map((person) => (
          <Avatar key={person.id} name={person.name} url={person.avatarUrl} className="h-6 w-6 text-sm ring-2 ring-prune-50" />
        ))}
      </span>
      <MessageSquareText aria-hidden />
      {t('collab.chat.thread.replies', { count: thread.count })}
      {thread.unread > 0 && <span className="rounded-full bg-prune-600 px-1.5 text-white">{t('collab.chat.thread.new', { count: thread.unread })}</span>}
    </ChipButton>
  )
}
