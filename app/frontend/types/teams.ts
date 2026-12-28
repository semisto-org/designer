import type { CurrentUser, MapData, MapStage } from '@/types'
import type { MapSketchData } from '@/types/myMaps'

export type TeamRole = 'admin' | 'member'

/** The shared `currentUser` prop, with the number of teams the user belongs to. */
export type TeamAwareUser = CurrentUser & { teamsCount?: number; newRequests?: number | null; propagation?: { waiting: number } | null; droneMissions?: { waiting: number } | null; territories?: boolean }

/** A team in the "Mes équipes" list. */
export type TeamSummary = {
  id: number
  name: string
  role: TeamRole
  membersCount: number
  mapsCount: number
}

export type TeamMember = {
  /** The membership id (routes: /teams/:team_id/memberships/:id). */
  id: number
  userId: number
  name: string
  avatarUrl: string | null
  /** Only admins see e-mail addresses. */
  email: string | null
  /** When the member last used Terranova (web, phone, AI), null for « jamais ». */
  lastActiveAt: string | null
  role: TeamRole
  you: boolean
  /** Maps of the team owned by this member. */
  mapsCount: number
  /** The only admin: cannot leave, be removed or demoted. */
  lastAdmin: boolean
}

export type TeamInvitation = {
  id: number
  email: string
  role: TeamRole
  expiresAt: string | null
  sentAt: string | null
}

export type TeamMap = {
  id: number
  name: string
  address: string | null
  regionName: string
  ownerName: string
  ownedByYou: boolean
  ownerInTeam: boolean
  areaM2: number | null
  /** Null on a map without the design steps (a Pro or Team plan covers it). */
  stage: MapStage | null
  updatedAt: string
}

/** « Forfait de l'équipe »: whose plan pays for the team's maps, if anyone's. */
export type TeamBilling = {
  billingEnabled: boolean
  payer: { name: string; you: boolean } | null
  planName?: string
  maxMaps?: number
  mapsCount?: number
}

export type TeamWorkType = { id: number; key: string; name: string; archived: boolean; hours: number }

export type TeamPageProps = {
  team: { id: number; name: string; role: TeamRole; createdAt: string; logoUrl: string | null }
  /** « Collègue IA » (TeamAgent), once Semisto opened the module for the team; `name` null until an admin introduced her. */
  colleague?: { name: string | null; avatarUrl?: string | null; ready: boolean } | null
  members: TeamMember[]
  maps: TeamMap[]
  maxNameLength: number
  billing: TeamBilling
  /** « Types de travail » of noted hours: the shared five, then the team's own (archived ones for admins only). */
  workTypes: { base: { key: string; label: string }[]; team: TeamWorkType[] }
  /** Admins only. */
  invitations?: TeamInvitation[]
}

/** A map of the "Mes cartes" list, with its team (maps controller). */
export type ListedMap = MapData & { teamId?: number | null; sketch?: MapSketchData }

