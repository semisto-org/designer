// A stroke as a step of the history: the elements it makes, with their first
// numbers, and what « Annuler » will call it.

import type { Geometry, Position } from 'geojson'
import { t } from '@/lib/i18n'
import type { Change, ElementState } from '@/map/editor/steps'
import { elementOf } from './element.ts'
import type { Made, Work } from './hand.ts'
import { DENSITY } from './planting.ts'
import { lineOf } from '../guild/compose.ts'
import { madeLines } from './words.ts'

export type Setting = {
  /** The variant of the project one draws in. */
  variant: number | null
  /** Whether an element of this kind drawn now belongs to the project. */
  planned: (layer: string, kind: string) => boolean
  fresh: () => number
  /** What a climber planted there goes up: its number. */
  climbs?: (at: Position) => number | null
}

export type Step = { label: string; changes: Change[]; readsEnds: boolean }

export function stepOf(work: Work, made: Pick<Made, 'note' | 'ink'>, { variant, planned, fresh, climbs }: Setting): Step {
  const state = (layer: string, kind: string, geometry: Geometry, properties: Record<string, unknown>): ElementState => ({
    geometry, layer, kind, name: null, notes: null, status: 'active', variant_id: variant, style: {}, tags: [],
    properties: { ...properties, ...(planned(layer, kind) ? { planned: true } : {}) },
  })
  if (work.kind === 'plants') {
    const { ink, positions } = work
    const upon = (at: Position) => (ink.plant.strata === 'vine' ? climbs?.(at) ?? null : null)
    const properties = (at: Position) => ({ species_id: ink.speciesId, ...(ink.varietyId ? { variety_id: ink.varietyId } : {}), ...(upon(at) != null ? { climbs_on: upon(at) } : {}) })
    return {
      label: positions.length > 1 ? t('relief_stroke.undo.row', { name: ink.name }) : t('undo.labels.create', { name: ink.name }), readsEnds: false,
      // The state of a plant (in the ground, planned) is its own date's: a stroke never says it.
      changes: positions.map((coordinates) => ({ is: 'made', id: fresh(), state: { ...state('plants', 'plant', { type: 'Point', coordinates }, {}), properties: properties(coordinates) } })),
    }
  }
  if (work.kind === 'patch') {
    const { ink, geometry } = work
    return {
      label: t('undo.labels.create', { name: t('relief_stroke.made.patch', { name: ink.name }) }), readsEnds: false,
      changes: [{
        is: 'made', id: fresh(), state: { ...state('plants', 'patch', geometry, {}), items: [lineOf(ink.speciesId, ink.varietyId, DENSITY[ink.plant.strata])] },
      }],
    }
  }
  const { layer, kind, geometry, properties } = elementOf(work)
  // A ditch that leaves a pond, or reaches one, is tied to it by the server.
  return { label: t('undo.labels.create', { name: madeLines(made).title }), readsEnds: true, changes: [{ is: 'made', id: fresh(), state: state(layer, kind, geometry, properties) }] }
}
