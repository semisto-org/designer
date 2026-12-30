// What the first hour on a land keeps from one relief to the next: where one
// stands in the notebook, the outline and its keeper, the hand that draws.
// The page holds it, the notebook (StartBook) and the hand (StartGuest) share it.

import type { MultiPolygon, Polygon } from 'geojson'
import { ApiError, api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { LandOutline, UndoHistory } from '@/map/editor/history'
import type { MapData } from '@/types'
import type { Spot } from '../stroke/drain.ts'
import type { GuestHand } from '../stroke/StrokeHand.tsx'
import { OutlineKeeper, Refused, type Kept, type Parcel, type Road } from './keepOutline.ts'
import { StartSession } from './session.ts'
import type { StartHand } from './StartHand.ts'
import type { StartProps } from './types.ts'

type Lent = Pick<GuestHand, 'kept' | 'active' | 'onStep' | 'said' | 'keeper' | 'say'>
/** Circled in pencil on the land, with a word beside it. */
export type Pinned = { at: Spot; words: string; metres: number }

const outlineOf = (map: MapData): LandOutline => ({ boundary: map.boundary, parcels: map.parcels })

/** The server's word when it refuses; anything else is the network, and the keeper waits. */
function refusal(error: unknown): unknown {
  if (!(error instanceof ApiError) || error.status >= 500) return error
  const now = error.status === 409 && error.data.map ? { map: error.data.map as MapData, seal: String(error.data.seal) } : null
  return new Refused<MapData>(error.message, now)
}

function roadTo(mapId: number): Road<MapData> {
  return {
    draw: ({ boundary, parcels }, was) =>
      api<Kept<MapData>>(`/maps/${mapId}/outline`, { method: 'PATCH', body: { outline: { boundary, parcels, was } } }).catch((error) => { throw refusal(error) }),
    // The cadastre must answer: without network there is nothing to keep for later.
    touch: ([lng, lat], was) =>
      api<Kept<MapData> & { parcel: Parcel; added: boolean }>(`/maps/${mapId}/outline/parcel`, { method: 'POST', body: { lng, lat, was } })
        .catch((error) => { const why = refusal(error); throw why instanceof Refused ? why : new Refused(t('relief_start.errors.unreachable')) }),
  }
}

function browser(): Storage | null {
  try { return window.localStorage } catch { return null }
}

export class StartKit {
  readonly session: StartSession
  readonly outline: OutlineKeeper<MapData>
  /** The hand on the land, while one is lent. */
  hand: StartHand | null = null
  /** Sets a tree down where the relief sees none. */
  plant: ((at: Spot) => void) | null = null
  /** Trees and hedges set down before the relief could tell their height. */
  readonly unmeasured = new Set<number>()
  private readonly listeners = new Set<() => void>()
  private lent: Lent | null = null
  /** What the notebook speaks of, circled on the land. */
  pinned: Pinned | null = null

  constructor({ map, start, history, begins, given }: { map: MapData; start: StartProps; history: UndoHistory; begins: boolean; given: (map: MapData) => void }) {
    this.session = new StartSession({ mapId: map.id, box: browser(), begins, tool: start.parcels ? 'parcels' : 'around' })
    this.outline = new OutlineKeeper<MapData>({
      outline: outlineOf(map), seal: start.seal, road: roadTo(map.id), history, outlineOf, given,
      box: { store: browser(), key: `relief.start.outline.${map.id}` },
    })
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  /** The hand's side as it is now: « Annuler », what it last did. Null while the relief changes under it. */
  get = () => this.lent

  lend(lent: Lent | null) {
    this.lent = lent
    for (const listener of this.listeners) listener()
  }

  pin(pinned: Pinned | null) {
    this.pinned = pinned
    for (const listener of this.listeners) listener()
  }

  draw(boundary: Polygon | MultiPolygon | null, label: string, parcels: readonly string[]) { this.outline.draw(boundary, label, parcels) }

  dispose() {
    this.outline.dispose()
    this.listeners.clear()
  }
}
