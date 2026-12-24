import type { BBox } from '@/types'
import type { SketchGeometry } from '@/types/myMaps'

/** The last message of a conversation, as its line shows it. */
export type LastMessage = { author: string | null; mine: boolean; body: string; at: string }

type RoomBase = {
  /** « map:12 » or « channel:3 ». */
  key: string
  id: number
  name: string
  unread: number
  mentions: number
  last: LastMessage | null
  /** False once nobody can write there (the plan, an archived channel). */
  open: boolean
  url: string
  teamId: number | null
  teamName: string | null
}

/** A project: the live discussion of its map. */
export type ProjectRoom = RoomBase & { type: 'map'; address: string | null; boundary: SketchGeometry | null; bbox: BBox | null }

/** A channel of a team. */
export type ChannelRoom = RoomBase & {
  type: 'channel'
  /** « Général »: every member, always. */
  general: boolean
  /** Only some people of the team read it. */
  restricted: boolean
  archived: boolean
  memberIds: number[] | null
  manageable: boolean
}

export type RoomSummary = ProjectRoom | ChannelRoom

export type TeamRooms = {
  id: number
  name: string
  admin: boolean
  channelsAllowed: boolean
  members: { id: number; name: string; avatarUrl: string | null }[]
  channels: ChannelRoom[]
}

/** A request that is not a map yet: its thread lives on its own page. */
export type RequestRoom = { id: number; name: string; address: string | null; teamName: string; last: LastMessage | null; url: string }

export type RoomsData = { teams: TeamRooms[]; projects: ProjectRoom[]; requests: RequestRoom[]; total: number }

/** A task of the map, as « Messages » lists it. */
export type ContextTask = { id: number; title: string; dueOn?: string; completedAt?: string }

/** What stands beside a project's conversation (GET /messages/maps/:id/context). */
export type ProjectContextData = {
  map: { id: number; name: string; address: string | null; areaM2: number | null; canEdit: boolean }
  fieldChecks: (ContextTask & { commentId: number | null })[]
  nextTasks: ContextTask[]
  citables: { id: number; layer: string; label: string }[]
}
