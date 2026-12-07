import type { CommentData, Mentionable } from '@/types/collab'

/** A box on a page, as fractions of its width and height from the top left. */
export type NoteRect = { x: number; y: number; w: number; h: number }

/** A note pinned on a page of a document, with its discussion (DocumentAnnotation). */
export type DocumentNote = {
  id: number
  key: string
  page: number
  rect: NoteRect
  quote?: string | null
  authorName: string
  authorId: number
  createdAt: string
  resolvedAt?: string | null
  resolvedBy?: string | null
  /** The version of the document that answered it, when one did. */
  resolvedInVersion?: number | null
  /** Written on the file the document holds now, not on an earlier version. */
  onCurrentFile: boolean
  body?: string | null
  replies: number
  comments?: CommentData[]
  canResolve?: boolean
  canDelete?: boolean
}

export type NotesPayload = { annotations: DocumentNote[]; members: Mentionable[]; notified: string[] }

/** The box being drawn, before its first message is written. */
export type NoteDraft = { page: number; rect: NoteRect; quote: string | null }
