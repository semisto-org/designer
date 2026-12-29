// « J'en reviens » also ticks what one went to look at, and tasks have no
// « Annuler » of their own: when the plan goes back to what it was before
// the return, by whichever button, the ticks go back too, and come again
// with « Rétablir ». Pure but for `tick`; tested in test/frontend/relief.

import type { MapFeature } from '@/types'

export type Tick = { taskId: number; done: boolean }
type Tell = (tick: Tick) => Promise<unknown>

/** The same whatever the order the keys come in. */
const written = (value: unknown): string => JSON.stringify(value, (_, one: unknown) => (one && typeof one === 'object' && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort(([p], [q]) => (p < q ? -1 : 1))) : one))
const signOf = (feature: MapFeature) => written([feature.geometry, feature.properties.staking ?? null])

export class Return {
  private readonly changed: Array<{ id: number; before: string; after: string }>
  private readonly notes: readonly MapFeature[]
  private readonly ticks: readonly Tick[]
  private readonly tick: Tell
  private made = true

  /** `changed`: each element before and after; `notes`: those pinned at the stakes; `ticks`: what became of the tasks. */
  constructor({ changed, notes, ticks }: { changed: Array<[MapFeature, MapFeature]>; notes: readonly MapFeature[]; ticks: readonly Tick[] }, tick: Tell) {
    this.changed = changed.map(([before, after]) => ({ id: after.properties.id, before: signOf(before), after: signOf(after) })).filter(({ before, after }) => before !== after)
    this.notes = notes
    this.ticks = ticks
    this.tick = tick
  }

  /** Whether it is a step of « Annuler »: ticks alone are not. */
  get steps(): boolean {
    return this.changed.length > 0 || this.notes.length > 0
  }

  /** Looks at the map as it is now. True when tasks were ticked or unticked again. */
  async follow(elements: readonly MapFeature[]): Promise<boolean> {
    if (!this.ticks.length || !this.steps) return false
    const now = this.standsIn(elements)
    if (now === null || now === this.made) return false
    this.made = now
    await this.tell(now)
    return true
  }

  async takeBack(): Promise<void> {
    this.made = false
    await this.tell(false)
  }

  private async tell(made: boolean) {
    await Promise.all(this.ticks.map(({ taskId, done }) => this.tick({ taskId, done: made ? done : !done })))
  }

  /** True as the return left it, false as it was before, null for anything else. */
  private standsIn(elements: readonly MapFeature[]): boolean | null {
    const answers = [
      ...this.changed.map(({ id, before, after }) => {
        const feature = elements.find((one) => one.properties.id === id)
        const sign = feature && signOf(feature)
        return sign === after ? true : sign === before ? false : null
      }),
      ...this.notes.map((note) => elements.some((one) => one.properties.kind === note.properties.kind && one.properties.name === note.properties.name && one.properties.notes === note.properties.notes)),
    ]
    return answers.every((answer) => answer === answers[0]) ? answers[0] : null
  }
}
