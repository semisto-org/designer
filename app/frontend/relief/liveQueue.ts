// What teammates change while this tab holds a tool: a shape half drawn or
// a group being moved would lose its place if the scene were redrawn under
// it. Kept here, then given all at once. Pure, no DOM.

type Known = { properties: { id: number; lockVersion?: number } }

export class LiveQueue<F extends Known> {
  private waiting = new Map<number, F | null>()

  get size() { return this.waiting.size }

  changed(features: readonly F[]) {
    for (const f of features) this.waiting.set(f.properties.id, f)
  }

  gone(ids: readonly number[]) {
    for (const id of ids) this.waiting.set(id, null)
  }

  /** These came back since: news of their going away is old. */
  back(ids: readonly number[]) {
    for (const id of ids) if (this.waiting.get(id) === null) this.waiting.delete(id)
  }

  /** What is still news beside `current`: an element saved here meanwhile may already be newer. */
  take(current: readonly F[]): { changed: F[]; gone: number[] } {
    const byId = new Map(current.map((f) => [f.properties.id, f]))
    const changed: F[] = []
    const gone: number[] = []
    for (const [id, feature] of this.waiting) {
      const here = byId.get(id)
      if (!feature) {
        if (here) gone.push(id)
      } else if (!here || (feature.properties.lockVersion ?? 0) > (here.properties.lockVersion ?? 0)) {
        changed.push(feature)
      }
    }
    this.waiting.clear()
    return { changed, gone }
  }
}
