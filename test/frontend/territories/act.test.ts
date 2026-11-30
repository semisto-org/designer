import { test } from 'node:test'
import assert from 'node:assert/strict'
import { basinName, basinPlace, basinRows, territoryHeadline } from '../../../app/frontend/territories/act.ts'
import type { NotebookSummary, TerritoryItem } from '../../../app/frontend/types/territories.ts'

const item = (id: number, kind: TerritoryItem['kind'], properties: TerritoryItem['properties'] = {}, title = `#${id}`): TerritoryItem => ({
  id, kind, status: 'active', source: 'human', title, body: null, rationale: null, geometry: null, properties, file: null,
  verification: null, orphan: false, sharp: null, waitingForFarmer: false, pendingUpdate: null, createdAt: '', updatedAt: '', lockVersion: 0,
})

const summary = (over: Partial<NotebookSummary> = {}): NotebookSummary => ({
  areaKm2: 38.6, basins: 3, damage: { count: 0, since: null, basins: 0 }, expectations: { count: 0, validated: 0 }, actors: 0, sources: 0,
  leads: { count: 0, byRank: { soil: 0, slow: 0, structure: 0 } }, priorities: [], basinPriorities: {}, firstSteps: [], budget: null,
  fromAi: null, kept: null, progress: null, ...over,
})

// Keys come back with their options, so the sentence's parts can be read.
const tr = (key: string, options?: Record<string, string | number>) => `${key.replace('territories.act.headline.', '')}${options ? JSON.stringify(options) : ''}`

test('a sub-basin title gives its name and its official code', () => {
  assert.deepEqual(basinName('Nethen, Mille et bas Nodebais – Tourinnes-la-Grosse (DyGe165)'), { name: 'Nethen, Mille et bas Nodebais – Tourinnes-la-Grosse', code: 'DyGe165' })
  assert.deepEqual(basinName('Frange nord-est – vers la Velpe (hors secteurs PARIS)'), { name: 'Frange nord-est – vers la Velpe (hors secteurs PARIS)', code: null })
  assert.equal(basinPlace('Nethen, Mille et bas Nodebais – Tourinnes-la-Grosse (DyGe165)'), 'Tourinnes-la-Grosse')
  assert.equal(basinPlace('Guertechain aval (DyGe168)'), 'Guertechain aval')
})

test('the notebook\'s « où agir d\'abord » comes first, numbered, then the others by priority and damage', () => {
  const items = [
    item(1, 'basin', { order: 1 }), item(2, 'basin', { order: 2 }), item(3, 'basin', { order: 3 }),
    item(10, 'marker', { basin_id: 2, marker_kind: 'flood', occurred_on: '2021-06-29' }),
    item(11, 'marker', { basin_id: 2, marker_kind: 'mudflow', occurred_on: '2016-06-23' }),
    item(12, 'marker', { basin_id: 3, marker_kind: 'flood', occurred_on: '2025-06-21' }),
    item(13, 'marker', { basin_id: 3, marker_kind: 'pond' }),
    item(20, 'lead', { basin_id: 2, magnitude: '380 m' }),
  ]
  const rows = basinRows(items, summary({ priorities: [{ id: 2, title: '', order: 2, level: 'high', set: false, reason: null, damage: 2, events: [], leads: 1 }], basinPriorities: { 2: 'high', 3: 'medium' } }))
  assert.deepEqual(rows.map((row) => [row.item.id, row.rank, row.level]), [[2, 1, 'high'], [3, null, 'medium'], [1, null, null]])
  assert.deepEqual(rows[0].damage.map((d) => d.year), ['2016', '2021'])
  assert.equal(rows[1].damage.length, 1, 'a marker that is not damage does not count')
  assert.deepEqual(rows[0].leads.map((lead) => lead.id), [20])
})

test('the sentence says only what the dossier holds', () => {
  const items = [item(2, 'basin', {}, 'Nethen – Tourinnes-la-Grosse (DyGe165)'), item(10, 'marker', { basin_id: 2, marker_kind: 'flood' }), item(11, 'marker', { basin_id: 2, marker_kind: 'flood' })]
  const s = summary({ damage: { count: 5, since: 2016, basins: 3 }, expectations: { count: 15, validated: 0 } })
  const sentence = territoryHeadline(s, basinRows(items, s), tr)
  assert.match(sentence, /damage_in/)
  assert.match(sentence, /"basin":"Tourinnes-la-Grosse"/)
  assert.match(sentence, /expectations\{"count":15\}/)
  assert.match(sentence, /no_leads$/)
  const quiet = territoryHeadline(summary(), [], tr)
  assert.doesNotMatch(quiet, /damage_|expectations/)
  assert.match(quiet, /^no_damage\{"count":3\} no_leads$/)
})
