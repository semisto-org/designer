// The guild around the spot one last planted, or the plant one holds, read
// again when something grows there or goes; and for a missing layer, the
// species that suit a place around it, in the light of the year shown. Never
// while a stroke is drawn, always after the page has shown what was planted.

import { useEffect, useMemo, useState } from 'react'
import { currentPlanting } from '@/map/plants/store'
import { linesOf } from '@/relief/arrange'
import { toGrid } from '@/relief/grid'
import { scenePlants, type GrowingPlantsData } from '@/relief/growth'
import { paletteNeeds } from '@/relief/paletteItem'
import type { StrokeHand } from '@/relief/stroke/hand'
import type { StrokeLand } from '@/relief/stroke/land'
import type { PlantInk } from '@/relief/stroke/plantStroke'
import type { MapFeature } from '@/types'
import { fromRing, guildAround, REACH_M, rolesOf, type Guild, type Role } from './guild.ts'
import { metOf, type Offer } from './met.ts'
import { placeFor, type Place, type Support } from './places.ts'
import { offersOf, type Offers } from './offers.ts'

type Spot = { x: number; y: number }
export type Suggestion = { offer: Offer; place: Place }

/** What a climber goes up (ClimbingSupport::KINDS), trees apart: a young one would be smothered. */
const HOLDS = new Set(['climber_support', 'building', 'shed', 'shelter', 'greenhouse', 'wall', 'fence'])
/** So many species of a layer are tried around it, so many are offered. */
const TRIED = 7
const SHOWN = 3
/** Read this long after the last change (ms): the plants are standing by then. */
const SETTLE_MS = 90

/** Whether its sheet says that it feeds the soil with nitrogen. */
export const feeds = (mapId: number) => (speciesId: number): boolean => (currentPlanting(mapId)?.species[speciesId]?.ecoServices ?? metOf(mapId, speciesId, null)?.item.species.ecoServices ?? []).includes('nitrogen')

export function readGuild(mapId: number, land: Pick<StrokeLand, 'meta'>, data: GrowingPlantsData, at: Spot, today: number): Guild | null {
  const { meta } = land
  const close = (p: Spot) => Math.hypot(p.x - at.x, p.y - at.y) <= REACH_M
  // Only what is around: the rest of a large garden has no say here.
  const around: GrowingPlantsData = {
    ...data, hedges: [], plants: data.plants.filter((one) => close(toGrid(meta, [one.lng, one.lat]))),
    patches: data.patches.filter((one) => fromRing(at, one.ring.map((p) => toGrid(meta, p))) <= REACH_M).map((patch) => ({ ...patch, lines: patch.lines.map((line) => ({ ...line, shown: 0 })) })),
  }
  return guildAround(at, meta, around, scenePlants(meta, around), feeds(mapId), today)
}

export function useGuild(mapId: number, hand: StrokeHand, stands: GrowingPlantsData, at: Spot | null, today: number, busy: boolean): Guild | null {
  const [guild, setGuild] = useState<Guild | null>(null)
  useEffect(() => {
    if (!at) return setGuild(null)
    if (busy) return
    const timer = window.setTimeout(() => setGuild(readGuild(mapId, hand.land, stands, at, today)), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [mapId, hand, stands, at, today, busy])
  return guild
}

/** The catalogue's answer, once somebody needs it. `again` asks anew. */
export function useOffers(mapId: number, wanted: boolean): { offers: Offers | null; lost: boolean; again: () => void } {
  const [state, setState] = useState<{ offers: Offers | null; lost: boolean }>({ offers: null, lost: false })
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (!wanted) return
    let here = true
    offersOf(mapId).then((offers) => { if (here) setState({ offers, lost: false }) }, () => { if (here) setState({ offers: null, lost: true }) })
    return () => { here = false }
  }, [mapId, wanted, tries])
  return { ...state, again: () => { setState({ offers: null, lost: false }); setTries((n) => n + 1) } }
}

/** Whether the terrain is read: before that, nothing says how a spot suits a plant. */
function useRead(hand: StrokeHand): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let here = true
    void hand.land.read().then(() => { if (here) setReady(true) })
    return () => { here = false }
  }, [hand])
  return ready
}

const NONE: ReadonlySet<number> = new Set()

/** The species of the layer that find a place there, the best first. Null: the terrain is still being read. */
export function useSuggestions(hand: StrokeHand, guild: Guild | null, role: Role | null, offers: Offers | null, year: number, nameOf: (feature: MapFeature) => string): Suggestion[] | null {
  const ready = useRead(hand)
  return useMemo(() => {
    const fit = ready && guild && role && offers ? hand.land.suits(year, NONE) : null
    if (!guild || !role || !offers || !fit) return null
    const there = new Set([...guild.members.map((one) => one.speciesId), ...guild.carpets.flatMap(({ lines }) => lines.map((line) => line.speciesId))])
    const ground = { fit, supports: role === 'climber' ? supportsOf(hand, nameOf) : [] }
    const rank = { good: 0, fair: 1, unknown: 2, poor: 3 }
    return offers.roles[role].filter(({ item }) => !there.has(item.speciesId)).slice(0, TRIED).flatMap((offer) => {
      const place = placeFor(role, offer.growth.spreadM, paletteNeeds(offer.item), guild, ground)
      return place ? [{ offer, place }] : []
    }).sort((a, b) => rank[a.place.level] - rank[b.place.level]).slice(0, SHOWN)
  }, [hand, guild, role, offers, ready, year, nameOf])
}

/** Where the plant in hand would do well around the guild, whatever the way it was found. */
export function usePlaceOf(mapId: number, hand: StrokeHand, guild: Guild | null, ink: PlantInk | null, year: number, nameOf: (feature: MapFeature) => string): Place | null {
  const ready = useRead(hand)
  return useMemo(() => {
    const fit = ready && guild && ink ? hand.land.suits(year, NONE) : null
    if (!guild || !ink || !fit) return null
    const roles = rolesOf(ink.plant.strata, feeds(mapId)(ink.speciesId))
    // A clover both feeds the soil and covers it: it is sown as a carpet.
    const role = roles.includes('ground') ? 'ground' : roles[0]
    return role ? placeFor(role, ink.plant.spreadM, ink.needs, guild, { fit, supports: role === 'climber' ? supportsOf(hand, nameOf) : [] }) : null
  }, [mapId, hand, guild, ink, ready, year, nameOf])
}

export function supportsOf(hand: Pick<StrokeHand, 'land'>, nameOf: (feature: MapFeature) => string): Support[] {
  const { meta } = hand.land
  return hand.land.features().filter(({ properties: { kind, status } }) => HOLDS.has(kind) && status === 'active').flatMap((feature) => {
    const closed = feature.geometry.type.endsWith('Polygon')
    return linesOf(feature.geometry, (p) => toGrid(meta, p)).slice(0, closed ? 1 : 8).flatMap((line) => (line.length < 2 ? [] : [{ id: feature.properties.id, name: nameOf(feature), closed, line: closed ? line.slice(0, -1) : line }]))
  })
}
