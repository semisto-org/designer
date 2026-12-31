// The keeper of this page's land: its shelf in the browser, its road to the
// server (POST /maps/:id/arrangement), and what the page draws from it.

import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { StepRefused } from '@/map/editor/history'
import type { IdeaAct } from '@/map/editor/ideaSteps'
import type { PatchPlant } from '@/map/editor/steps'
import type { MapFeature } from '@/types'
import { areaOf, DENSITY, PATCH_SHOWN } from '@/relief/stroke/planting.ts'
import { toGrid, type GridMeta } from '@/relief/grid'
import type { PlantStrata } from '@/relief/growth'
import { compositionsOf, isComposed } from './compositions.ts'
import { currentPlanting } from '@/map/plants/store'
import { grownAs, type Kin } from './grown.ts'
import { inputsOf } from './inputs.ts'
import { Keeper, NotReached, type IdeaAnswer } from './keeper.ts'
import type { LandPage } from './land.ts'
import type { Answer, Op } from './outbox.ts'
import { ideaStepSaid } from './names.ts'
import { Shelf, type Box } from './shelf.ts'

/** A gesture that gets no answer in this long (ms) is sent again later. */
const PATIENCE_MS = 20_000

function browserBox(): Box | null {
  try { return window.localStorage } catch { return null }
}

/** A session to open again, a server that restarts, too many requests: it will pass, the gesture waits. */
const PASSING = new Set([401, 408, 419, 425, 429])
const passes = (error: unknown): boolean => !(error instanceof ApiError) || error.status >= 500 || PASSING.has(error.status)
  // The page's own key has expired (a tablet left open): the server says so without a word of ours.
  || (error.status === 422 && typeof error.data.message !== 'string')

async function send(mapId: number, token: string, changes: Op[]): Promise<Answer> {
  try {
    const done = await api<{ features: MapFeature[]; removed: number[]; keys: Record<string, number> }>(`/maps/${mapId}/arrangement`, {
      method: 'POST', body: { arrangement: { token, changes } }, signal: AbortSignal.timeout(PATIENCE_MS),
    })
    return { is: 'done', ...done }
  } catch (error) {
    if (passes(error)) return { is: 'lost' }
    const { status, data } = error as ApiError
    if (status === 409 && Array.isArray(data.conflicts)) return { is: 'conflict', conflicts: data.conflicts as Extract<Answer, { is: 'conflict' }>['conflicts'] }
    return { is: 'refused', message: typeof data.message === 'string' ? data.message : '' }
  }
}

async function sendIdea(mapId: number, token: string, act: IdeaAct): Promise<IdeaAnswer> {
  try {
    return await api(`/maps/${mapId}/ideas`, { method: 'POST', body: { step: { token, ...act } }, signal: AbortSignal.timeout(PATIENCE_MS) })
  } catch (error) {
    if (passes(error)) throw new NotReached()
    const { message } = (error as ApiError).data
    throw new StepRefused(typeof message === 'string' ? message : t('relief_ideas.failed'))
  }
}

export function keepLand(land: LandPage, mapId: number, meta: GridMeta, drawn: () => void): Keeper {
  const grows = compositionsOf(mapId)
  const keeper: Keeper = new Keeper({
    known: (id) => grows.with(land.known(id)),
    grows: (feature) => plantsOf(feature),
    learnt: (features, removed) => { land.learnt(grows.hear(features), removed); drawn() },
    show: () => { land.show(); drawn() },
    send: (token, ops) => send(mapId, token, ops),
    several: (count) => t('relief_repair.steps.several', { count }),
    meant: (changes) => land.apart.current?.(changes, () => keeper.fresh()) ?? changes,
    idea: (token, act) => sendIdea(mapId, token, act),
    called: (step) => ideaStepSaid(step, land.ideas.nameOf),
    acted: (done, { variants, features, removed }) => {
      land.ideas.learnt(variants)
      land.learnt(grows.hear(features), removed)
      land.acted.current?.(done)
      drawn()
    },
  }, land.history, new Shelf(browserBox(), land.userId, mapId))
  /** What grows in a patch now: as this page is changing it, as the map has it, or as it was just made. */
  const plantsOf = (feature: MapFeature): PatchPlant[] | undefined => {
    if (!isComposed(feature.properties.kind)) return undefined
    const { id, kind } = feature.properties
    const source = keeper.originOf(id)
    return grows.in(feature) ?? keeper.makingOf(id)?.items ?? (source != null ? grows.of(source) : undefined) ?? (kind === 'patch' ? undefined : [])
  }
  const kin: Kin = {
    of: (id) => keeper.originOf(id), drawnAs: (id) => keeper.drawnAs(id),
    inputs: (species, variety) => inputsOf(mapId, species, variety),
    lines: (feature) => {
      const items = plantsOf(feature)
      if (!items || feature.geometry.type !== 'Polygon') return null
      const area = areaOf(feature.geometry.coordinates[0].slice(0, -1).map((p) => toGrid(meta, p)))
      return items.flatMap(({ species_id, variety_id, density, count, strata }) => {
        const inputs = inputsOf(mapId, species_id, variety_id)
        if (!inputs) return []
        const quantity = count ?? Math.max(1, Math.round((density ?? DENSITY[(strata as PlantStrata) || inputs.strata]) * area))
        return [{ ...inputs, quantity, shown: Math.min(PATCH_SHOWN, quantity) }]
      })
    },
    looks: (feature) => {
      const items = plantsOf(feature)
      const worn = items?.length ? items.map(({ species_id, variety_id }) => ({ speciesId: species_id, varietyId: variety_id })) : (currentPlanting(mapId)?.palette ?? []).filter(({ role, status }) => role === 'hedge' && (status ?? 'active') === 'active').slice(0, 8)
      return worn.flatMap(({ speciesId, varietyId }) => inputsOf(mapId, speciesId, varietyId) ?? [])
    },
    composed: (feature) => !!feature.properties.items || !!grows.changed(feature.properties.id),
  }
  land.keeper.current = {
    overlay: (known) => keeper.outbox.overlay(known), grown: (plants, shown) => grownAs(plants, shown, kin),
    do: (label, changes) => keeper.do(label, changes), fresh: () => keeper.fresh(), came: (token) => keeper.outbox.came(token), settled: () => keeper.outbox.settled(),
    begin: (from) => keeper.begin(from), act: (step) => keeper.act(step), takeBack: (token) => keeper.takeBack(token), twinOf: (id) => keeper.twinOf(id), busy: () => keeper.busy,
  }
  // What waited from an earlier visit shows from the start.
  if (keeper.outbox.size) { land.show(); drawn() }
  return keeper
}
