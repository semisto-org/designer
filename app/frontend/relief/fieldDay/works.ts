// The works of a Saturday as the page lists them. Pure, tested in
// test/frontend/relief.

import type { FieldTask, FieldWork } from './types.ts'

export const STEPS = ['water', 'access', 'structures', 'plants'] as const
export type Step = (typeof STEPS)[number]

const stepOf = (layer: string): Step => (layer === 'water' || layer === 'access' || layer === 'plants' ? layer : 'structures')

/** In the order one makes a garden: the water, the ways, what one builds, then what grows. */
export function byLayer(works: readonly FieldWork[]): Array<{ step: Step; works: FieldWork[] }> {
  return STEPS.map((step) => ({ step, works: works.filter((work) => stepOf(work.layer) === step) })).filter(({ works }) => works.length > 0)
}

/** The elements a task is about: none for a line of one's own. */
export const aboutOf = (task: Pick<FieldTask, 'features'>): number[] => (task.features ?? []).map((feature) => feature.id)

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
  const lines = new Map([...groups].map(([key, list]): [FieldWork, FieldWork] => {
    const count = list.reduce((sum, work) => sum + work.count, 0)
    return [list[0], {
      ...list[0], key: `plants-${list[0].phaseId ?? 0}-${key}`, label: list.length === 1 ? list[0].label : label(count, list.length), count,
      done: list.reduce((sum, work) => sum + work.done, 0), featureIds: all(list, (work) => work.featureIds), todoIds: all(list, (work) => work.todoIds),
      each: list.map((work) => ({ name: work.species ?? work.label, count: work.todoIds.length })).filter((one) => one.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      stakeIds: all(list, (work) => work.stakeIds), hours: list.reduce((sum, work) => sum + (work.hours ?? 0), 0),
      ...(list.some((work) => work.nowIds) ? { nowIds: all(list, (work) => work.nowIds ?? work.todoIds) } : {}),
      ...(list[0].waits ? { waits: { ...list[0].waits, count: list.reduce((sum, work) => sum + (work.waits?.count ?? 0), 0) } } : {}),
    }]
  }))
  // Each line stands where the first of its plants stood: the list goes by when.
  return works.flatMap((work) => (plants.includes(work) ? lines.get(work) ?? [] : work))
}

/** As FieldDay::Staking::MOST_IN_ALL: more plants than that are staked in several goes. */
const MOST_AT_ONCE = 240

/** What can be staked from one line of the list: the plants together, several swales one by one, each under its name. */
export function stakings(work: FieldWork): Array<{ ids: number[]; line?: string; rank?: 'first' | 'next' }> {
  if (!work.stakeIds.length) return []
  if (work.layer !== 'plants' || work.kind !== 'plant') return work.lines ? work.lines.map(({ id, label }) => ({ ids: [id], line: label })) : [{ ids: work.stakeIds.slice(0, 1) }]
  const ids = work.nowIds ?? work.stakeIds
  if (ids.length <= MOST_AT_ONCE) return [{ ids }]
  return Array.from({ length: Math.ceil(ids.length / MOST_AT_ONCE) }, (_, i) => ({ ids: ids.slice(i * MOST_AT_ONCE, (i + 1) * MOST_AT_ONCE), rank: i ? 'next' as const : 'first' as const }))
}
