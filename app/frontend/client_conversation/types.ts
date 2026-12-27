import type { SketchGeometry } from '@/types/myMaps'

/** A message as a project's client sees it (Clients::Conversation). */
export type ClientPageMessage = {
  id: number
  body: string
  author: string
  /** Mine, the team's, or another guest's. */
  side: 'me' | 'team' | 'guest'
  at: string
  edited: boolean
  /** What it answers; without `id` when that was deleted, without `author` when it was mine. */
  replyTo: { id: number | null; author: string | null; excerpt: string } | null
  /** Spoken, in place of the text. */
  voice: { seconds: number; peaks: number[]; url: string } | null
  location: [number, number] | null
  applause: number
  photo: { id: number; video: boolean; thumbUrl: string; url: string } | null
  document: { id: number; name: string; kind: string; byteSize: number | null; url: string } | null
}

/** What the open page asks again every few seconds. */
export type ClientPageMessages = { open: boolean; lastReadAt: string | null; messages: ClientPageMessage[] }

export type ClientPageData = ClientPageMessages & {
  path: string
  name: string
  boundary: SketchGeometry | null
  areaM2: number | null
  me: string
  emails: boolean
  /** Who speaks for the team. */
  host: string
  team: string | null
  others: string[]
  replyByEmail: boolean
  maxFileBytes: number
  deliverablePath: string | null
}
