import { applyPending, emptyOutbox, filesOf, flush, nextTempId, ownProperties, retry, retryDelayMs, type Op, type OutboxState, type Transport } from '../outbox-core'
import type { MapBundle, MapFeature } from '../types'

const at = '2026-10-04T10:00:00Z'
const plant = (id: number, extra: Record<string, unknown> = {}): MapFeature => ({
  type: 'Feature', id, geometry: { type: 'Point', coordinates: [4.95, 50.32] },
  properties: { id, layer: 'plants', kind: 'plant', name: null, notes: null, status: 'active', lockVersion: 2, species_id: 7, ...extra },
})
const bundle = (features: MapFeature[]): MapBundle => ({
  map: { id: 1 } as MapBundle['map'], mapEntitlements: {}, layers: [], features, photos: [],
  planting: { species: {}, varieties: {}, palette: [] }, syncedAt: at,
})
const state = (ops: Op[], ids: Record<string, number> = {}): OutboxState => ({ ops, ids })
const create = (id: string, tempId: number): Op => ({
  id, mapId: 1, createdAt: at, type: 'createFeature', tempId,
  feature: { layer: 'plants', kind: 'plant', properties: { species_id: 3 }, geometry: { type: 'Point', coordinates: [4.9, 50.3] } },
})

function transport(overrides: Partial<Transport> = {}) {
  const calls: string[] = []
  let next = 100
  const t: Transport = {
    createFeature: async () => { calls.push('create'); return plant(next++) },
    updateFeature: async (_m, id, body) => { calls.push(`update ${id} v${body.lock_version}`); return plant(id) },
    uploadPhoto: async (_m, _op, featureId) => { calls.push(`photo ${featureId}`) },
    createObservation: async (_m, featureId) => { calls.push(`observation ${featureId}`) },
    createComment: async (_m, featureId) => { calls.push(`comment ${featureId}`) },
    chatMessage: async (_m, op, featureIds) => { calls.push(`chat ${op.body} [${featureIds.join(',')}]`) },
    createHarvest: async (_m, featureId, harvest) => { calls.push(`harvest ${featureId} ${harvest.stage}`) },
    createStorageReading: async (_m, featureId, reading) => { calls.push(`storage ${featureId} ${reading.humidityPct}`) },
    createBioindicator: async (_m, op) => { calls.push(`bioindicator ${op.observation.speciesName}`) },
    closeVisit: async (_m, op, questionIds) => { calls.push(`visit ${op.key} [${questionIds.join(',')}]`) },
    uploadVisitAudio: async (_m, op) => { calls.push(`audio ${op.key}`) },
    createTimeEntry: async (_m, entry) => { calls.push(`time ${entry.minutes} ${entry.phase} ${entry.tripKm ?? '-'}`) },
    ...overrides,
  }
  return { t, calls }
}

describe('ownProperties', () => {
  it('drops the keys the server merges in', () => {
    expect(ownProperties(plant(1).properties)).toEqual({ species_id: 7 })
  })
})

describe('nextTempId', () => {
  it('counts down below every temp id in use', () => {
    expect(nextTempId(emptyOutbox())).toBe(-1)
    expect(nextTempId(state([create('a', -1), create('b', -2)]))).toBe(-3)
    expect(nextTempId(state([], { '-4': 12 }))).toBe(-5)
  })
})

describe('the label read again on the land', () => {
  it('shows the new cultivar and species at once, and sends the palette without the label', async () => {
    const op: Op = {
      id: 'l', mapId: 1, createdAt: at, type: 'updateFeature', featureId: 5, lockVersion: 2,
      changes: { patch: { species_id: 9, variety_id: null }, palette: { variety_name: 'Gris de Bruxelles' }, label: { species: 'Poirier', variety: 'Gris de Bruxelles' } },
    }
    const shown = applyPending(bundle([plant(5)]), state([op])).features[0]
    expect(shown.properties).toMatchObject({ species_id: 9, variety_id: null, species_label: 'Poirier', variety_label: 'Gris de Bruxelles' })
    const bodies: Record<string, unknown>[] = []
    const { t } = transport({ updateFeature: async (_m, id, body) => { bodies.push(body); return plant(id) } })
    await flush(state([op]), t)
    expect(bodies[0]).toEqual({ palette: { variety_name: 'Gris de Bruxelles' }, properties_patch: { species_id: 9, variety_id: null }, lock_version: 2 })
  })
})

describe('applyPending', () => {
  it('shows new features and changes before they are sent', () => {
    const ops: Op[] = [
      create('a', -1),
      { id: 'b', mapId: 1, createdAt: at, type: 'updateFeature', featureId: 5, lockVersion: 2, changes: { properties: { species_id: 7, planted_on: '2026-10-04' } } },
    ]
    const shown = applyPending(bundle([plant(5)]), state(ops))
    expect(shown.features.map((f) => f.id)).toEqual([5, -1])
    expect(shown.features[0].properties).toMatchObject({ planted_on: '2026-10-04', kind: 'plant', lockVersion: 2, pending: true })
    expect(shown.features[1].properties).toMatchObject({ species_id: 3, pending: true })
  })

  it('ignores refused ops, other maps and creations already on the server', () => {
    const ops: Op[] = [{ ...create('a', -1), error: 'nope' }, { ...create('b', -2), mapId: 2 }, create('c', -3)]
    const shown = applyPending(bundle([plant(9)]), state(ops, { '-3': 9 }))
    expect(shown.features.map((f) => f.id)).toEqual([9])
  })
})

describe('flush', () => {
  it('sends in order and points follow-ups at the id the server gave', async () => {
    const { t, calls } = transport()
    const ops: Op[] = [
      create('a', -1),
      { id: 'b', mapId: 1, createdAt: at, type: 'createObservation', featureId: -1, observedOn: '2026-10-04', survival: 'established', vigor: 4, note: null, photo: 'file:///obs.jpg' },
      { id: 'c', mapId: 1, createdAt: at, type: 'uploadPhoto', featureId: -1, file: 'file:///p.jpg', lng: 4.9, lat: 50.3, takenAt: at },
      { id: 'd', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Belle reprise' },
      { id: 'e', mapId: 1, createdAt: at, type: 'createHarvest', featureId: -1, harvest: { notedOn: '2026-10-12', stage: 'picked', amount: null, uses: ['juice'], quantityKg: null, note: null } },
      { id: 'f', mapId: 1, createdAt: at, type: 'createStorageReading', featureId: -1, reading: { measuredOn: '2026-10-12', temperatureC: 18, temperatureMinC: null, temperatureMaxC: null, humidityPct: 70, note: null } },
    ]
    const result = await flush(state(ops), t)
    expect(calls).toEqual(['create', 'observation 100', 'photo 100', 'comment null', 'harvest 100 picked', 'storage 100 70'])
    expect(result).toMatchObject({ sent: 6, stopped: 'done', state: { ops: [], ids: { '-1': 100 } } })
    expect(result.sentFiles).toEqual(['file:///obs.jpg', 'file:///p.jpg'])
  })

  it('says which change goes out before sending it, so the screen can show n of N', async () => {
    const order: string[] = []
    const { t } = transport({ createComment: async () => { order.push('sent comment') } })
    const ops: Op[] = [
      create('a', -1),
      { id: 'b', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Belle reprise' },
      { id: 'c', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Refusé', error: 'nope' },
    ]
    await flush(state(ops), t, undefined, (op) => order.push(`sending ${op.id}`))
    expect(order).toEqual(['sending a', 'sending b', 'sent comment'])
  })

  it('sends a bio-indicator plant with its photo, then lets the photo go', async () => {
    const { t, calls } = transport()
    const observation = {
      speciesName: 'Ortie dioïque', latinName: 'Urtica dioica', catalogKey: 'ortie', plantSpeciesId: null,
      abundance: 'frequent' as const, notes: null, lng: 4.9, lat: 50.3, takenAt: at,
    }
    const result = await flush(state([{ id: 'a', mapId: 1, createdAt: at, type: 'createBioindicator', observation, photo: 'file:///ortie.jpg' }]), t)
    expect(calls).toEqual(['bioindicator Ortie dioïque'])
    expect(result.sentFiles).toEqual(['file:///ortie.jpg'])
  })

  it('stops offline and keeps the rest in order', async () => {
    const { t } = transport({ uploadPhoto: async () => { throw { status: 0 } } })
    const ops: Op[] = [
      { id: 'a', mapId: 1, createdAt: at, type: 'createComment', featureId: 5, body: 'x' },
      { id: 'b', mapId: 1, createdAt: at, type: 'uploadPhoto', featureId: null, file: 'f', lng: null, lat: null, takenAt: at },
      { id: 'c', mapId: 1, createdAt: at, type: 'createComment', featureId: 5, body: 'y' },
    ]
    const result = await flush(state(ops), t)
    expect(result.stopped).toBe('offline')
    expect(result.state.ops.map((o) => o.id)).toEqual(['b', 'c'])
  })

  it('says on which change and why a round stopped', async () => {
    const { t } = transport({ uploadPhoto: async () => { throw { status: 0, message: 'Network request failed' } } })
    const ops: Op[] = [{ id: 'b', mapId: 1, createdAt: at, type: 'uploadPhoto', featureId: null, file: 'f', lng: null, lat: null, takenAt: at }]
    const result = await flush(state(ops), t)
    expect(result.blocked).toEqual({ id: 'b', reason: 'Network request failed' })
  })

  it('sets aside a change the app itself fails on, and sends the next ones', async () => {
    const { t, calls } = transport({ uploadPhoto: async () => { throw new TypeError('undefined is not an object') } })
    const ops: Op[] = [
      { id: 'b', mapId: 1, createdAt: at, type: 'uploadPhoto', featureId: null, file: 'f', lng: null, lat: null, takenAt: at },
      { id: 'c', mapId: 1, createdAt: at, type: 'createComment', featureId: 5, body: 'y' },
    ]
    const result = await flush(state(ops), t)
    expect(result.stopped).toBe('done')
    expect(result.state.ops.map((o) => [o.id, o.error])).toEqual([['b', 'app: undefined is not an object']])
    expect(calls).toEqual(['comment 5'])
  })

  it('stops on a server error, to retry later', async () => {
    const { t } = transport({ createComment: async () => { throw { status: 503 } } })
    const result = await flush(state([{ id: 'a', mapId: 1, createdAt: at, type: 'createComment', featureId: 5, body: 'x' }]), t)
    expect(result.stopped).toBe('server')
    expect(result.state.ops[0].error).toBeUndefined()
  })

  it('keeps a refused op with its reason, marks what depends on it and goes on', async () => {
    const { t, calls } = transport({ createFeature: async () => { throw { status: 422, body: { message: 'Géométrie invalide' } } } })
    const ops: Op[] = [
      create('a', -1),
      { id: 'b', mapId: 1, createdAt: at, type: 'createComment', featureId: -1, body: 'x' },
      { id: 'c', mapId: 1, createdAt: at, type: 'createComment', featureId: 5, body: 'y' },
    ]
    const result = await flush(state(ops), t)
    expect(calls).toEqual(['comment 5'])
    expect(result.state.ops.map((o) => [o.id, o.error])).toEqual([['a', 'Géométrie invalide'], ['b', 'parent_failed']])
  })

  it('on a conflict, applies the change on top of the newer version', async () => {
    const bodies: Record<string, unknown>[] = []
    const { t } = transport({
      updateFeature: async (_m, id, body) => {
        bodies.push(body)
        if (bodies.length === 1) throw { status: 409, body: { feature: plant(id, { lockVersion: 5, variety_id: 2 }) } }
        return plant(id)
      },
    })
    const op: Op = { id: 'a', mapId: 1, createdAt: at, type: 'updateFeature', featureId: 5, lockVersion: 2, changes: { properties: { species_id: 7, planted_on: '2026-10-04' } } }
    const result = await flush(state([op]), t)
    expect(result.sent).toBe(1)
    expect(bodies[1]).toEqual({ properties: { species_id: 7, variety_id: 2, planted_on: '2026-10-04' }, lock_version: 5 })
  })
})

describe('flush, field-safe', () => {
  const patch = (id: string, featureId: number, lockVersion: number, changes: Record<string, unknown>): Op => ({
    id, mapId: 1, createdAt: at, type: 'updateFeature', featureId, lockVersion, changes: { patch: changes },
  })

  it('sends only the changed properties, as a patch', async () => {
    const bodies: Record<string, unknown>[] = []
    const { t } = transport({ updateFeature: async (_m, id, body) => { bodies.push(body); return plant(id) } })
    await flush(state([patch('a', 5, 2, { planted_on: '2026-10-17' })]), t)
    expect(bodies).toEqual([{ properties_patch: { planted_on: '2026-10-17' }, lock_version: 2 }])
  })

  it('puts a second offline edit of a feature on top of the first', async () => {
    const versions: unknown[] = []
    const { t } = transport({
      updateFeature: async (_m, id, body) => { versions.push(body.lock_version); return plant(id, { lockVersion: Number(body.lock_version) + 1 }) },
    })
    await flush(state([patch('a', 5, 2, { planted_on: '2026-10-17' }), patch('b', 5, 2, { species_id: 9 })]), t)
    expect(versions).toEqual([2, 3])
  })

  it('on a conflict, sends the patch again on the newer version, without the old snapshot', async () => {
    const bodies: Record<string, unknown>[] = []
    const { t } = transport({
      updateFeature: async (_m, id, body) => {
        bodies.push(body)
        if (bodies.length === 1) throw { status: 409, body: { feature: plant(id, { lockVersion: 4, name_from_web: 'x' }) } }
        return plant(id, { lockVersion: 5 })
      },
    })
    const result = await flush(state([patch('a', 5, 2, { planted_on: '2026-10-17' })]), t)
    expect(result.sent).toBe(1)
    expect(bodies[1]).toEqual({ properties_patch: { planted_on: '2026-10-17' }, lock_version: 4 })
  })

  it('pauses on an expired session instead of refusing every change', async () => {
    const { t } = transport({ createComment: async () => { throw { status: 401 } } })
    const ops: Op[] = [
      { id: 'a', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Bonjour' },
      { id: 'b', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Encore' },
    ]
    const result = await flush(state(ops), t)
    expect(result.stopped).toBe('auth')
    expect(result.state.ops.map((o) => o.error)).toEqual([undefined, undefined])
  })

  it('reports each step and sends each change with its own key', async () => {
    const keys: string[] = []
    const steps: number[] = []
    const { t } = transport({ createComment: async (_m, _f, _b, key) => { keys.push(key) } })
    const ops: Op[] = [
      { id: 'a', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Un' },
      { id: 'b', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'Deux' },
    ]
    await flush(state(ops), t, (progress) => steps.push(progress.ops.length))
    expect(keys).toEqual(['a', 'b'])
    expect(steps).toEqual([1, 0])
  })
})

describe('retry', () => {
  it('gives a refused change, and what waited on it, another try', () => {
    const ops: Op[] = [
      { ...create('a', -1), error: 'Refusé' },
      { id: 'b', mapId: 1, createdAt: at, type: 'createComment', featureId: -1, body: 'x', error: 'parent_failed' },
      { id: 'c', mapId: 1, createdAt: at, type: 'createComment', featureId: null, body: 'y', error: 'Autre' },
    ]
    expect(retry(state(ops), 'a').ops.map((o) => o.error)).toEqual([undefined, undefined, 'Autre'])
  })
})

describe('retryDelayMs', () => {
  it('waits 30 s, then doubles, up to 10 minutes', () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(retryDelayMs)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000, 600_000, 600_000])
  })
})

describe('closeVisit', () => {
  it('sends the questions taken offline with their server ids, leaving out a refused one', async () => {
    const { t, calls } = transport({
      createFeature: async (_m, feature) => {
        if (feature.name === 'refused') throw { status: 422, body: { message: 'non' } }
        return plant(feature.name === 'one' ? 501 : 502)
      },
    })
    const note = (id: string, tempId: number, name: string): Op => ({ ...create(id, tempId), feature: { layer: 'notes', kind: 'note_point', name, properties: {}, geometry: { type: 'Point', coordinates: [4.9, 50.3] } } } as Op)
    const close: Op = { id: 'c', mapId: 1, createdAt: at, type: 'closeVisit', key: 'visit-1234abcd', startedAt: at, endedAt: at, questionIds: [-1, -2, 77] }
    const result = await flush(state([note('a', -1, 'one'), note('b', -2, 'refused'), close]), t)
    expect(calls).toContain('visit visit-1234abcd [501,77]')
    expect(result.state.ops.map((op) => op.id)).toEqual(['b'])
  })
})

describe('uploadVisitAudio', () => {
  it('sends the sound of the walk before the visit closes, then lets its file go', async () => {
    const { t, calls } = transport()
    const audio: Op = { id: 'a', mapId: 1, createdAt: at, type: 'uploadVisitAudio', key: 'visit-1234abcd', startedAt: at, file: 'file:///visit.m4a', seconds: 60 }
    const close: Op = { id: 'c', mapId: 1, createdAt: at, type: 'closeVisit', key: 'visit-1234abcd', startedAt: at, endedAt: at, questionIds: [], track: [[4.9, 50.3], [4.91, 50.3]] }
    const sent: string[] = []
    const result = await flush(state([audio, close]), t, (_state, files) => sent.push(...files))
    expect(calls).toEqual(['audio visit-1234abcd', 'visit visit-1234abcd []'])
    expect(sent).toEqual(['file:///visit.m4a'])
    expect(result.state.ops).toEqual([])
    expect(filesOf(audio)).toEqual(['file:///visit.m4a'])
  })
})

describe('createTimeEntry', () => {
  it('notes the hours of the visit after its report', async () => {
    const { t, calls } = transport()
    const close: Op = { id: 'c', mapId: 1, createdAt: at, type: 'closeVisit', key: 'visit-1234abcd', startedAt: at, endedAt: at, questionIds: [] }
    const time: Op = { id: 't', mapId: 1, createdAt: at, type: 'createTimeEntry', entry: { workedOn: '2026-10-04', minutes: 105, phase: 'design', note: 'Visite de terrain', tripKm: 64, tripFrom: 'Yvoir', tripTo: 'Erpent' } }
    const result = await flush(state([close, time]), t)
    expect(calls).toEqual(['visit visit-1234abcd []', 'time 105 design 64'])
    expect(result.state.ops).toEqual([])
  })
})

describe('a message of the map\'s discussion', () => {
  const message = (extra: Partial<Extract<Op, { type: 'chatMessage' }>> = {}): Op => ({
    id: 'm', mapId: 1, createdAt: at, type: 'chatMessage', body: 'Regarde ici', featureIds: [5, -1],
    lng: 4.95, lat: 50.32, photo: null, takenAt: null, ...extra,
  })

  it('cites an element drawn offline by its real id once it exists', async () => {
    const { t, calls } = transport()
    await flush(state([create('a', -1), message()]), t)
    expect(calls).toEqual(['create', 'chat Regarde ici [5,100]'])
  })

  it('leaves out an element whose creation was refused, not the message', async () => {
    const { t, calls } = transport()
    await flush(state([{ ...create('a', -1), error: 'refused' }, message()]), t)
    expect(calls).toEqual(['chat Regarde ici [5]'])
  })

  it('keeps the thread it answers until it leaves', async () => {
    const parents: (number | null | undefined)[] = []
    const { t } = transport({ chatMessage: async (_m, op) => { parents.push(op.parentId) } })
    await flush(state([message({ parentId: 12 }), { ...message(), id: 'n' }]), t)
    expect(parents).toEqual([12, undefined])
  })

  it('keeps its photo on the phone until it is sent', () => {
    expect(filesOf(message({ photo: 'file:///photos/a.jpg' }))).toEqual(['file:///photos/a.jpg'])
    expect(filesOf(message())).toEqual([])
    expect(filesOf(message({ photo: 'file:///photos/a.jpg', voice: { file: 'file:///photos/b.m4a', seconds: 4, peaks: [] } }))).toEqual(['file:///photos/a.jpg', 'file:///photos/b.m4a'])
  })
})
