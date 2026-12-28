import type { CommentData } from '@/types/collab'

/**
 * Threads of a live discussion. The server gives every message in one flat
 * list, answers included (`parentId`); everything here sorts that list, so
 * the live connection, the unread counts and the pins keep working on it.
 */
export type ThreadSummary = {
  count: number
  /** Who answered, each once, the latest first. */
  people: CommentData['author'][]
  /** Answers of others this person has not seen. */
  unread: number
  lastAt: string
}

/** The messages of the discussion itself, without the answers. */
export function mainMessages(comments: CommentData[]): CommentData[] {
  const ids = new Set(comments.map((comment) => comment.id))
  // An answer whose first message is gone for good stands on its own.
  return comments.filter((comment) => !comment.parentId || !ids.has(comment.parentId))
}

/** A thread: its first message, then its answers. */
export function threadMessages(comments: CommentData[], firstId: number): CommentData[] {
  return comments.filter((comment) => comment.id === firstId || comment.parentId === firstId)
}

/** Whether someone else wrote it after `since`; nothing is new to who never came. */
export function isNew(comment: CommentData, me: number | null, since: string | null | undefined): boolean {
  return !!since && comment.author.id !== me && Date.parse(comment.createdAt) > Date.parse(since)
}

/** What each answered message says of its thread. `seenAt` is when the person last looked at it. */
export function threadSummaries(comments: CommentData[], me: number | null, seenAt: (firstId: number) => string | null | undefined): Map<number, ThreadSummary> {
  const threads = new Map<number, ThreadSummary>()
  for (const comment of comments) {
    if (!comment.parentId) continue
    const known = threads.get(comment.parentId)
    threads.set(comment.parentId, {
      count: (known?.count ?? 0) + 1,
      people: [comment.author, ...(known?.people ?? []).filter((person) => person.id !== comment.author.id)],
      unread: (known?.unread ?? 0) + (isNew(comment, me, seenAt(comment.parentId)) ? 1 : 0),
      lastAt: comment.createdAt,
    })
  }
  return threads
}

/** Adds a message, or its new version, where it belongs in time. */
export function placeMessage(comments: CommentData[], message: CommentData): CommentData[] {
  if (comments.some((comment) => comment.id === message.id)) return comments.map((comment) => (comment.id === message.id ? message : comment))
  const after = comments.findIndex((comment) => Date.parse(comment.createdAt) > Date.parse(message.createdAt))
  return after < 0 ? [...comments, message] : [...comments.slice(0, after), message, ...comments.slice(after)]
}

/** Takes a message out, and the empty place of a deleted one it was the last to answer. */
export function removeMessage(comments: CommentData[], id: number): CommentData[] {
  const left = comments.filter((comment) => comment.id !== id)
  return left.filter((comment) => !comment.deleted || left.some((answer) => answer.parentId === comment.id))
}
