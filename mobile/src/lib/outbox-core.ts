// The outbox: every change made on the terrain is saved here first, shown
// on the map at once, and sent to the server in order when the network is
// there. Pure logic (no phone APIs), so it is unit-tested.
import type { NewStorageReading } from './fruitStore'
import type { NewHarvest } from './harvests'
import type { ObservationKind } from './journal'
import type { FeatureProperties, Geometry, MapBundle, MapFeature, Survival } from './types'

/** A feature drawn on the phone gets a negative id until the server gives it one. */
export type FeatureRef = number

type Base = { id: string; mapId: number; createdAt: string; error?: string }

export type NewFeature = {
  layer: string
  kind: string
  name?: string | null
  notes?: string | null
  properties: Record<string, unknown>
  geometry: Geometry
  /** « Planter »: the plant joins the map's palette, with the cultivar named on its label. */
  palette?: { variety_name?: string; size?: string }
}

export type Op = Base & (
  | { type: 'createFeature'; tempId: number; feature: NewFeature }
  | { type: 'updateFeature'; featureId: FeatureRef; lockVersion: number; changes: FeatureChanges }
  | { type: 'uploadPhoto'; file: string; lng: number | null; lat: number | null; takenAt: string | null; featureId: FeatureRef | null; caption?: string | null; bioindicatorStatus?: 'to_analyze'; heading?: number | null; retakeOf?: number | null; soilSampleId?: number | null }
  | { type: 'createObservation'; featureId: FeatureRef; observedOn: string; kind?: ObservationKind; survival: Survival | null; vigor: number | null; note: string | null; photo: string | null }
  | { type: 'createHarvest'; featureId: FeatureRef; harvest: NewHarvest }
  | { type: 'createStorageReading'; featureId: FeatureRef; reading: NewStorageReading }
  | { type: 'createComment'; featureId: FeatureRef | null; body: string }
  // A message of the map's discussion, maybe pinned where one stood and with a photo taken there; `parentId` when it answers one, in its thread; `voice` when it is spoken.
  | { type: 'chatMessage'; body: string; featureIds: FeatureRef[]; lng: number | null; lat: number | null; photo: string | null; takenAt: string | null; heading?: number | null; parentId?: number | null; voice?: SpokenMessage | null }
  | { type: 'createBioindicator'; observation: NewBioindicator; photo: string }
  | { type: 'closeVisit'; key: string; startedAt: string; endedAt: string; questionIds: FeatureRef[]; track?: [number, number][] }
  // The sound of the walk, filed in the documents; queued just before closeVisit so the report can name it.
  | { type: 'uploadVisitAudio'; key: string; startedAt: string; file: string; seconds: number | null }
  // The hours of a site visit, noted in « Temps et dépenses » (the server picks who they are billed to).
  | { type: 'createTimeEntry'; entry: NewTimeEntry }
)

/** What was said, waiting to leave: the recording, and what is drawn of it meanwhile. */
export type SpokenMessage = { file: string; seconds: number; peaks: number[] }

/** A line of hours noted on the phone, at the end of a site visit. */
export type NewTimeEntry = {
  workedOn: string
  minutes: number
  phase: string
  note: string | null
  tripKm: number | null
  tripFrom: string | null
  tripTo: string | null
}

/** A wild plant noted from its photo (identified by Pl@ntNet, confirmed by the person). */
export type NewBioindicator = {
  speciesName: string
  latinName: string | null
  catalogKey: string | null
  plantSpeciesId: number | null
  abundance: 'rare' | 'present' | 'frequent' | 'dominant'
  /** Share of the patch it covers (0 to 100); absent from notes queued before covers existed. */
  coverPercent?: number | null
  notes: string | null
  lng: number | null
  lat: number | null
  takenAt: string
}

/**
 * What an update changes. `patch` names only the properties it changes (the
 * server merges it), so an edit made offline never overwrites what someone
 * changed on the website meanwhile. `properties` (a full replacement) is only
 * kept for changes queued by older versions of the app.
 */
export type FeatureChanges = {
  name?: string | null
  notes?: string | null
  patch?: Record<string, unknown>
  properties?: Record<string, unknown>
  geometry?: Geometry
  /** The nursery label read again on the land: the plant's (new) cultivar joins the palette. */
  palette?: { variety_name?: string; size?: string }
  /** What to show until the server answers (a cultivar or species the map doesn't know yet); never sent. */
  label?: { species?: string | null; variety?: string | null }
}

export type OutboxState = {
  ops: Op[]
  /** Temporary id → server id, for ops that point to a feature made offline. */
  ids: Record<string, number>
}

export const emptyOutbox = (): OutboxState => ({ ops: [], ids: {} })

// Keys the server merges into properties (MapFeature#as_geojson): they are
// not part of the feature's own `properties` hash and never sent back.
const RESERVED = new Set(['id', 'layer', 'kind', 'name', 'notes', 'status', 'source', 'rationale', 'style', 'lockVersion', 'updatedAt'])

export function ownProperties(properties: FeatureProperties | Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(properties).filter(([key]) => !RESERVED.has(key)))
}

export function resolveId(state: OutboxState, ref: FeatureRef | null): number | null {
  if (ref === null) return null
  return ref < 0 ? (state.ids[String(ref)] ?? ref) : ref
}

export function nextTempId(state: OutboxState): number {
  const used = state.ops.flatMap((op) => (op.type === 'createFeature' ? [op.tempId] : []))
  return Math.min(-1, ...used.map((id) => id - 1), ...Object.keys(state.ids).map((id) => Number(id) - 1))
}

/** The map as the person sees it: the server's copy plus what is waiting to be sent. */
export function applyPending(bundle: MapBundle, state: OutboxState): MapBundle {
  const ops = state.ops.filter((op) => op.mapId === bundle.map.id && !op.error)
  if (ops.length === 0) return bundle
  let features = bundle.features.slice()
  for (const op of ops) {
    if (op.type === 'createFeature') {
      if (features.some((f) => f.id === resolveId(state, op.tempId))) continue
      features.push({
        type: 'Feature', id: op.tempId, geometry: op.feature.geometry,
        properties: {
          ...op.feature.properties, id: op.tempId, layer: op.feature.layer, kind: op.feature.kind,
          name: op.feature.name ?? null, notes: op.feature.notes ?? null, status: 'active', lockVersion: 0, pending: true,
        },
      })
    } else if (op.type === 'updateFeature') {
      const id = resolveId(state, op.featureId)
      features = features.map((f) => (f.id === id || f.id === op.featureId ? applyChanges(f, op.changes) : f))
    }
  }
  return { ...bundle, features }
}

function applyChanges(feature: MapFeature, changes: FeatureChanges): MapFeature {
  const reserved = Object.fromEntries(Object.entries(feature.properties).filter(([key]) => RESERVED.has(key)))
  return {
    ...feature,
    geometry: changes.geometry ?? feature.geometry,
    properties: {
      ...(changes.properties ? { ...reserved, ...changes.properties } : feature.properties),
      ...changes.patch,
      ...(changes.label && 'species' in changes.label ? { species_label: changes.label.species } : {}),
      ...(changes.label && 'variety' in changes.label ? { variety_label: changes.label.variety } : {}),
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.notes !== undefined ? { notes: changes.notes } : {}),
      pending: true,
    } as FeatureProperties,
  }
}

/**
 * What the outbox needs from the server; ApiError-like errors carry a status
 * (0 = offline). `key` is the change's own id, sent as Idempotency-Key: if
 * an answer is lost and the change is sent again, the server does not make
 * a second one.
 */
export type Transport = {
  createFeature(mapId: number, feature: NewFeature, key: string): Promise<MapFeature>
  updateFeature(mapId: number, featureId: number, body: Record<string, unknown>): Promise<MapFeature>
  uploadPhoto(mapId: number, op: Extract<Op, { type: 'uploadPhoto' }>, featureId: number | null, key: string): Promise<void>
  createObservation(mapId: number, featureId: number, op: Extract<Op, { type: 'createObservation' }>, key: string): Promise<void>
  createHarvest(mapId: number, featureId: number, harvest: NewHarvest, key: string): Promise<void>
  createStorageReading(mapId: number, featureId: number, reading: NewStorageReading, key: string): Promise<void>
  createComment(mapId: number, featureId: number | null, body: string, key: string): Promise<void>
  chatMessage(mapId: number, op: Extract<Op, { type: 'chatMessage' }>, featureIds: number[], key: string): Promise<void>
  createBioindicator(mapId: number, op: Extract<Op, { type: 'createBioindicator' }>, key: string): Promise<void>
  closeVisit(mapId: number, op: Extract<Op, { type: 'closeVisit' }>, questionIds: number[], key: string): Promise<void>
  uploadVisitAudio(mapId: number, op: Extract<Op, { type: 'uploadVisitAudio' }>, key: string): Promise<void>
  createTimeEntry(mapId: number, entry: NewTimeEntry, key: string): Promise<void>
}

type HttpError = { status: number; body?: Record<string, unknown> | null; message?: string }
const statusOf = (error: unknown) => (error as HttpError)?.status
const reasonOf = (error: unknown) => String((error as HttpError)?.body?.message ?? (error as HttpError)?.message ?? error)

export type FlushResult = {
  state: OutboxState
  sent: number
  stopped: 'done' | 'offline' | 'server' | 'auth'
  sentFiles: string[]
  /** When a round stops: the change it stopped on, and why (shown in « Envois »). */
  blocked?: { id: string; reason: string }
}

/** Called after each op sent or refused, so a crash mid-round loses nothing and sends nothing twice. */
export type OnStep = (state: OutboxState, sentFiles: string[]) => void
/** Called just before an op goes out, so the screen can say what is being sent. */
export type OnSend = (op: Op) => void

/**
 * Sends the ops in order. Stops at the first network or server failure
 * (to retry later, order kept), and when the session has expired (401):
 * the changes wait for the person to sign in again. An op the server
 * refuses (other 4xx) is kept with its error for the person to see, and
 * the next ones go on.
 */
export async function flush(initial: OutboxState, transport: Transport, onStep?: OnStep, onSend?: OnSend): Promise<FlushResult> {
  let state: OutboxState = { ops: initial.ops.slice(), ids: { ...initial.ids } }
  let sent = 0
  const sentFiles: string[] = []
  // Lock versions the server gave back in this round: a second offline
  // edit of the same feature goes on top of the first one.
  const versions = new Map<number, number>()
  for (const op of initial.ops) {
    if (op.error) continue
    const blocked = dependsOnUnsent(state, op)
    if (blocked) {
      state = replace(state, op, { ...op, error: 'parent_failed' })
      onStep?.(state, [])
      continue
    }
    try {
      onSend?.(op)
      await send(state, op, transport, versions, (tempId, realId) => { state = { ...state, ids: { ...state.ids, [String(tempId)]: realId } } })
      state = { ...state, ops: state.ops.filter((o) => o.id !== op.id) }
      sent += 1
      const files = filesOf(op)
      sentFiles.push(...files)
      onStep?.(state, files)
    } catch (error) {
      const status = statusOf(error)
      const blocked = { id: op.id, reason: reasonOf(error) }
      if (status === 0) return { state, sent, stopped: 'offline', sentFiles, blocked }
      if (status === 401) return { state, sent, stopped: 'auth', sentFiles, blocked }
      if (typeof status === 'number' && (status >= 500 || status === 429)) return { state, sent, stopped: 'server', sentFiles, blocked }
      // A refusal, or a fault in the app itself (no HTTP status): set this
      // change aside with its reason, never hold back the next ones for it.
      state = replace(state, op, { ...op, error: typeof status === 'number' ? blocked.reason : `app: ${blocked.reason}` })
      onStep?.(state, [])
    }
  }
  return { state, sent, stopped: 'done', sentFiles }
}

/**
 * How long to wait before sending again after a round stopped on the network
 * or the server: 30 s, then doubling, at most 10 minutes. A round that stops
 * is not retried by itself otherwise, and the phone can stay « online » the
 * whole time (weak signal on the way home, then wifi), so nothing else would
 * wake the outbox up.
 */
export function retryDelayMs(failures: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, failures - 1), 10 * 60_000)
}

/** The photos an op keeps on the phone until it is sent. */
export function filesOf(op: Op): string[] {
  if (op.type === 'uploadPhoto') return [op.file]
  if (op.type === 'createObservation' && op.photo) return [op.photo]
  if (op.type === 'createBioindicator') return [op.photo]
  if (op.type === 'uploadVisitAudio') return [op.file]
  if (op.type === 'chatMessage') return [op.photo, op.voice?.file].filter((file): file is string => !!file)
  return []
}

/** Gives a refused change another try, with the changes that waited on it. */
export function retry(state: OutboxState, id: string): OutboxState {
  const op = state.ops.find((o) => o.id === id)
  if (!op) return state
  const children = op.type === 'createFeature'
    ? new Set(state.ops.filter((o) => 'featureId' in o && o.featureId === op.tempId && o.error === 'parent_failed').map((o) => o.id))
    : new Set<string>()
  return { ...state, ops: state.ops.map((o) => (o.id === id || children.has(o.id) ? withoutError(o) : o)) }
}

function withoutError(op: Op): Op {
  const { error: _error, ...rest } = op
  return rest as Op
}

function replace(state: OutboxState, op: Op, next: Op): OutboxState {
  return { ...state, ops: state.ops.map((o) => (o.id === op.id ? next : o)) }
}

// An op on a feature drawn offline whose creation the server refused.
function dependsOnUnsent(state: OutboxState, op: Op): boolean {
  const ref = 'featureId' in op ? op.featureId : null
  if (ref === null || ref >= 0 || state.ids[String(ref)]) return false
  return state.ops.some((o) => o.type === 'createFeature' && o.tempId === ref && o.error)
}

async function send(state: OutboxState, op: Op, transport: Transport, versions: Map<number, number>, mapTempId: (tempId: number, realId: number) => void) {
  const id = (ref: number | null) => {
    const resolved = resolveId(state, ref)
    if (resolved !== null && resolved < 0) throw { status: 422, message: 'parent_failed' }
    return resolved
  }
  switch (op.type) {
    case 'createFeature': {
      const created = await transport.createFeature(op.mapId, op.feature, op.id)
      mapTempId(op.tempId, created.id)
      return
    }
    case 'updateFeature': {
      const featureId = id(op.featureId)!
      const { patch, label: _label, ...changes } = op.changes
      const body = { ...changes, ...(patch ? { properties_patch: patch } : {}), lock_version: versions.get(featureId) ?? op.lockVersion }
      let updated: MapFeature
      try {
        updated = await transport.updateFeature(op.mapId, featureId, body)
      } catch (error) {
        // Someone changed it meanwhile: what was changed on the terrain wins,
        // on top of their version (only the keys the terrain changed).
        const server = (error as HttpError).body?.feature as MapFeature | undefined
        if (statusOf(error) !== 409 || !server) throw error
        const properties = changes.properties ? { ...ownProperties(server.properties), ...changes.properties } : undefined
        updated = await transport.updateFeature(op.mapId, featureId, { ...body, ...(properties ? { properties } : {}), lock_version: server.properties.lockVersion })
      }
      if (typeof updated?.properties?.lockVersion === 'number') versions.set(featureId, updated.properties.lockVersion)
      return
    }
    case 'uploadPhoto':
      return transport.uploadPhoto(op.mapId, op, id(op.featureId), op.id)
    case 'createObservation':
      return transport.createObservation(op.mapId, id(op.featureId)!, op, op.id)
    case 'createHarvest':
      return transport.createHarvest(op.mapId, id(op.featureId)!, op.harvest, op.id)
    case 'createStorageReading':
      return transport.createStorageReading(op.mapId, id(op.featureId)!, op.reading, op.id)
    case 'createComment':
      return transport.createComment(op.mapId, id(op.featureId), op.body, op.id)
    case 'chatMessage':
      // An element drawn offline whose creation the server refused is left out, not the message.
      return transport.chatMessage(op.mapId, op, op.featureIds.map((ref) => resolveId(state, ref) ?? -1).filter((id) => id > 0), op.id)
    case 'createBioindicator':
      return transport.createBioindicator(op.mapId, op, op.id)
    case 'closeVisit':
      // A question whose note the server refused is left out, not the whole visit.
      return transport.closeVisit(op.mapId, op, op.questionIds.map((ref) => resolveId(state, ref)!).filter((id) => id > 0), op.id)
    case 'uploadVisitAudio':
      return transport.uploadVisitAudio(op.mapId, op, op.id)
    case 'createTimeEntry':
      return transport.createTimeEntry(op.mapId, op.entry, op.id)
  }
}

/** Ops created offline for a feature carry its temp id; once sent, update calls use the real lock version. */
export function lockVersionFor(bundle: MapBundle, featureId: number): number {
  return bundle.features.find((f) => f.id === featureId)?.properties.lockVersion ?? 0
}
