// The species met while designing, from the catalogue: asked for by name or
// offered for a place, not in the palette. They grow on the land like the
// others, and the palette counts them once they are planted
// (PlantingState#onMap): one never has to file a plant away to plant it.

import type { PaletteItem } from '@/types/plants'
import type { GrowthInputs } from '../growth.ts'
import type { Role } from './guild.ts'

/** A species or cultivar as the palette would hold it; `id` null: it does not. */
export type MetItem = Omit<PaletteItem, 'id'> & { id: number | null }

/** What the server says of a species for a role (GuildOffers::Offer). */
export type Offer = {
  item: MetItem
  growth: Pick<GrowthInputs, 'heightM' | 'spreadM' | 'maturityYears' | 'indicative'> & { crownForm?: string | null }
  role: Role | 'mulch' | 'mellifere' | null
  /** What it does there and why it is at home, one line. */
  why: string
  helps: string | null
  home: string | null
  /** Where its role is written. */
  source: { name: string; verified: boolean } | null
  /** Why it is not planted here: shown, never taken. */
  avoid: string | null
  /** Already in the palette. */
  chosen: boolean
}

const met = new Map<string, Offer>()
const keyOf = (mapId: number, speciesId: number, varietyId: number | null) => `${mapId} ${speciesId}:${varietyId ?? ''}`

export function meet(mapId: number, offers: readonly Offer[]) {
  for (const offer of offers) met.set(keyOf(mapId, offer.item.speciesId, offer.item.varietyId), offer)
}

export const metOf = (mapId: number, speciesId: number, varietyId: number | null): Offer | null => met.get(keyOf(mapId, speciesId, varietyId)) ?? null
