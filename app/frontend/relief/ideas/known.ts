// The ideas of the place as this page knows them (map/variants/store), where
// the hand that draws is on: the server's answer to what one does oneself, or
// what someone else did, asked again when the live channel says so. Someone
// else's change never lands in the middle of a gesture, nor over a newer answer.
// Pure, tested in test/frontend/relief.

import type { MapVariant } from '@/map/variants/variants'

export type IdeasHost = {
  get: () => MapVariant[]
  set: (ideas: MapVariant[]) => void
  ask: () => Promise<MapVariant[]>
  /** A gesture or a step of one's own is under way. */
  busy: () => boolean
}

const AGAIN_MS = 300

export class KnownIdeas {
  /** Someone else threw these away. */
  gone: ((ideas: MapVariant[]) => void) | null = null
  private readonly host: IdeasHost
  private readonly names = new Map<number, string>()
  private turn = 0

  constructor(host: IdeasHost) { this.host = host }

  /** The answer to a step of one's own. */
  learnt = (ideas: MapVariant[]) => {
    this.turn++
    this.take(ideas)
  }

  nameOf = (id: number): string => this.host.get().find((idea) => idea.id === id)?.name ?? this.names.get(id) ?? ''

  /** Someone changed an idea: the map says what they are now. */
  async refresh() {
    const mine = ++this.turn
    const ideas = await this.host.ask().catch(() => null)
    while (mine === this.turn && this.host.busy()) await new Promise((resolve) => setTimeout(resolve, AGAIN_MS))
    if (!ideas || mine !== this.turn) return
    const left = this.host.get().filter((idea) => !ideas.some(({ id }) => id === idea.id))
    this.take(ideas)
    if (left.length) this.gone?.(left)
  }

  private take(ideas: MapVariant[]) {
    for (const { id, name } of [...this.host.get(), ...ideas]) this.names.set(id, name)
    this.host.set(ideas)
  }
}
