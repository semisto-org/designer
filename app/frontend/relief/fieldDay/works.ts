// The works of a Saturday as the page lists them. Pure, tested in
// test/frontend/relief.

import type { FieldWork } from './types.ts'

export const STEPS = ['water', 'access', 'structures', 'plants'] as const
export type Step = (typeof STEPS)[number]

const stepOf = (layer: string): Step => (layer === 'water' || layer === 'access' || layer === 'plants' ? layer : 'structures')

/** In the order one makes a garden: the water, the ways, what one builds, then what grows. */
export function byLayer(works: readonly FieldWork[]): Array<{ step: Step; works: FieldWork[] }> {
  return STEPS.map((step) => ({ step, works: works.filter((work) => stepOf(work.layer) === step) })).filter(({ works }) => works.length > 0)
}

/** So many lines of plants are read one by one; beyond, by what they wait for. */
const FEW = 4

/** A garden has fifty kinds of plants: those that go in the ground together make one line. */
export function gathered(works: readonly FieldWork[], label: (count: number, species: number) => string): FieldWork[] {
  const plants = works.filter((work) => work.layer === 'plants' && work.kind === 'plant')
  if (plants.length <= FEW) return [...works]
  const groups = new Map<string, FieldWork[]>()
  for (const plant of plants) {
    const key = `${plant.state}|${plant.waits?.reason ?? ''}|${plant.waits?.month ?? plant.waits?.work ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), plant])
  }
  const all = (list: FieldWork[], ids: (work: FieldWork) => number[]) => list.flatMap(ids)
  const lines = [...groups].map(([key, list]): FieldWork => {
    const count = list.reduce((sum, work) => sum + work.count, 0)
    return {
      ...list[0], key: `plants-${list[0].phaseId ?? 0}-${key}`, label: list.length === 1 ? list[0].label : label(count, list.length), count,
      done: list.reduce((sum, work) => sum + work.done, 0), featureIds: all(list, (work) => work.featureIds), todoIds: all(list, (work) => work.todoIds),
      stakeIds: all(list, (work) => work.stakeIds), hours: list.reduce((sum, work) => sum + (work.hours ?? 0), 0),
      ...(list.some((work) => work.nowIds) ? { nowIds: all(list, (work) => work.nowIds ?? work.todoIds) } : {}),
      ...(list[0].waits ? { waits: { ...list[0].waits, count: list.reduce((sum, work) => sum + (work.waits?.count ?? 0), 0) } } : {}),
    }
  })
  return [...works.filter((work) => !plants.includes(work)), ...lines]
}
