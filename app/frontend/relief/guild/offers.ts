// What the server knows of the species that could hold each layer here
// (GET /maps/:id/guild_offers), asked once per visit, and what a word finds.

import { api } from '@/lib/api'
import { meet, type Offer } from './met.ts'
import type { Role } from './guild.ts'

export type Offers = { roles: Record<Role, Offer[]>; poorSoil: boolean }
export type Found = { role: Offer['role']; offers: Offer[] }

let asked: { mapId: number; answer: Promise<Offers> } | null = null

export function offersOf(mapId: number): Promise<Offers> {
  if (asked?.mapId === mapId) return asked.answer
  const answer = api<Offers>(`/maps/${mapId}/guild_offers`).then((offers) => {
    meet(mapId, Object.values(offers.roles).flat())
    return offers
  })
  asked = { mapId, answer }
  // Not reached: the next look asks again.
  answer.catch(() => { if (asked?.answer === answer) asked = null })
  return answer
}

export async function search(mapId: number, text: string, signal: AbortSignal): Promise<Found> {
  const found = await api<Found>(`/maps/${mapId}/guild_offers?q=${encodeURIComponent(text)}`, { signal })
  meet(mapId, found.offers)
  return found
}
