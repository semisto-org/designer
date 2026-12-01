export type InternshipStatus = 'interested' | 'contacted' | 'interning' | 'alumni'

export type PublicOpportunity = {
  id: number
  title: string
  period: string | null
  description: string | null
  place: { region?: string; distanceKm?: number } | null
}

export type OwnCandidacy = {
  name: string | null
  city: string
  latitude: number | null
  longitude: number | null
  availability: string | null
  presentation: string | null
  opportunityIds: number[]
  status: InternshipStatus
  createdAt: string
}

export type InternshipPageProps = {
  team: { name: string; slug: string; logoUrl: string | null }
  live: boolean
  intro: string | null
  opportunities: PublicOpportunity[]
  signedIn: boolean
  member: boolean
  candidacy: OwnCandidacy | null
  prefill: { name: string } | null
  limits: { city: number; text: number }
}

export type TeamOpportunity = {
  id: number
  title: string
  period: string | null
  description: string | null
  active: boolean
  mapId: number | null
  mapName: string | null
}

export type TeamCandidacy = {
  id: number
  name: string
  email: string
  avatarUrl: string | null
  hasAccount: boolean
  city: string
  latitude: number | null
  longitude: number | null
  availability: string | null
  presentation: string | null
  opportunityIds: number[]
  status: InternshipStatus
  statusChangedAt: string | null
  source: 'web' | 'my_semisto'
  teamNote: string | null
  createdAt: string
  nearest: { mapId: number; mapName: string; km: number } | null
  projects: { placementId: number; mapId: number; name: string }[]
}

export type TeamInternsProps = {
  team: { id: number; name: string; slug: string; admin: boolean }
  page: { open: boolean; allowed: boolean; live: boolean; intro: string | null; url: string; introMax: number }
  statuses: InternshipStatus[]
  candidacies: TeamCandidacy[]
  opportunities: TeamOpportunity[]
  invitations: { id: number; email: string; sentAt: string | null; by: string | null }[]
  maps: { id: number; name: string }[]
}
