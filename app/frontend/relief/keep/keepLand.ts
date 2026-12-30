// The keeper of this page's land: its shelf in the browser, its road to the
// server (POST /maps/:id/arrangement), and what the page draws from it.

import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import { areaOf, PATCH_SHOWN } from '@/relief/stroke/planting.ts'
import { toGrid, type GridMeta } from '@/relief/grid'
import { grownAs, type Kin } from './grown.ts'
import { inputsOf } from './inputs.ts'
import { Keeper } from './keeper.ts'
import type { LandPage } from './land.ts'
import type { Answer, Op } from './outbox.ts'
import { Shelf, type Box } from './shelf.ts'

/** A gesture that gets no answer in this long (ms) is sent again later. */
const PATIENCE_MS = 20_000

function browserBox(): Box | null {
  try { return window.localStorage } catch { return null }
}

/** A session to open again, a server that restarts, too many requests: it will pass, the gesture waits. */
const PASSING = new Set([401, 408, 419, 425, 429])

async function send(mapId: number, token: string, changes: Op[]): Promise<Answer> {
  try {
    const done = await api<{ features: MapFeature[]; removed: number[]; keys: Record<string, number> }>(`/maps/${mapId}/arrangement`, {
      method: 'POST', body: { arrangement: { token, changes } }, signal: AbortSignal.timeout(PATIENCE_MS),
    })
    return { is: 'done', ...done }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500 || PASSING.has(error.status)) return { is: 'lost' }
    if (error.status === 409 && Array.isArray(error.data.conflicts)) return { is: 'conflict', conflicts: error.data.conflicts as Extract<Answer, { is: 'conflict' }>['conflicts'] }
    // The page's own key has expired (a tablet left open): the server says so without a word of ours.
    if (error.status === 422 && typeof error.data.message !== 'string') return { is: 'lost' }
    return { is: 'refused', message: typeof error.data.message === 'string' ? error.data.message : '' }
  }
}

export function keepLand(land: LandPage, mapId: number, meta: GridMeta, drawn: () => void): Keeper {
  const keeper: Keeper = new Keeper({
    known: land.known,
    learnt: (features, removed) => { land.learnt(features, removed); drawn() },
    show: () => { land.show(); drawn() },
    send: (token, ops) => send(mapId, token, ops),
    several: (count) => t('relief_repair.steps.several', { count }),
    meant: (changes) => land.apart.current?.(changes, () => keeper.fresh()) ?? changes,
  }, land.history, new Shelf(browserBox(), land.userId, mapId))
  const kin: Kin = {
    of: (id) => keeper.originOf(id), drawnAs: (id) => keeper.drawnAs(id),
    inputs: (species, variety) => inputsOf(mapId, species, variety),
    lines: (feature) => {
      const items = keeper.makingOf(feature.properties.id)?.items
      if (!items || feature.geometry.type !== 'Polygon') return null
      const area = areaOf(feature.geometry.coordinates[0].slice(0, -1).map((p) => toGrid(meta, p)))
      return items.flatMap(({ species_id, variety_id, density }) => {
        const inputs = inputsOf(mapId, species_id, variety_id)
        const quantity = Math.round(density * area)
        return inputs ? [{ ...inputs, quantity, shown: Math.min(PATCH_SHOWN, quantity) }] : []
      })
    },
  }
  land.keeper.current = {
    overlay: (known) => keeper.outbox.overlay(known), grown: (plants, shown) => grownAs(plants, shown, kin),
    do: (label, changes) => keeper.do(label, changes), fresh: () => keeper.fresh(), came: (token) => keeper.outbox.came(token), settled: () => keeper.outbox.settled(),
  }
  // What waited from an earlier visit shows from the start.
  if (keeper.outbox.size) { land.show(); drawn() }
  return keeper
}
