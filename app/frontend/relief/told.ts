// The list of a map's elements is asked for again after each save, and may
// come back older than what the page has been told since: made or brought back
// after it was read, an element would leave the land, and « Annuler » would
// find nothing to take away. What came or went since a list was asked for
// stands. Pure, no DOM.

type Known = { properties: { id: number; lockVersion?: number } }

const version = (feature: Known) => feature.properties.lockVersion ?? 0

export class Told<F extends Known> {
  private turn = 0
  /** When each element last came, in turns. */
  private readonly came = new Map<number, number>()
  /** What went, with the version it had. */
  private readonly gone = new Map<number, number>()
  /** What was known when a list was asked for. */
  private readonly asked = new WeakMap<object, number>()
  /** The latest of the lists taken: one asked for before it says nothing new. */
  private last = 0

  /** The page's elements change from `was` to `now`: by a save, or by someone else's news. */
  heard(was: readonly F[], now: readonly F[]): { came: number[]; gone: number[] } {
    if (was === now) return { came: [], gone: [] }
    const [before, after] = [was, now].map((list) => new Set(list.map((f) => f.properties.id)))
    const came = now.filter((f) => !before.has(f.properties.id)).map((f) => f.properties.id)
    const gone = was.filter((f) => !after.has(f.properties.id))
    if (came.length || gone.length) this.turn++
    for (const id of came) {
      this.came.set(id, this.turn)
      this.gone.delete(id)
    }
    for (const f of gone) {
      this.gone.set(f.properties.id, version(f))
      this.came.delete(f.properties.id)
    }
    return { came, gone: gone.map((f) => f.properties.id) }
  }

  /** A list is asked for now: the function returned is given it when it comes. */
  ask(): (list: readonly F[] | undefined) => void {
    const turn = this.turn
    return (list) => { if (list) this.asked.set(list, turn) }
  }

  /** The elements once `list` came: it is right about all but what the page learnt since it was asked for. */
  over(list: readonly F[], here: readonly F[]): F[] {
    const asked = this.asked.get(list) ?? this.turn
    if (asked < this.last) return [...here]
    this.last = asked
    const own = new Map(here.map((f) => [f.properties.id, f]))
    const listed = new Set(list.map((f) => f.properties.id))
    return [
      ...list.flatMap((f) => {
        const { id } = f.properties
        const mine = own.get(id)
        if (mine) return [version(mine) > version(f) ? mine : f]
        // Brought back since, it would be a version further.
        return version(f) <= (this.gone.get(id) ?? -1) ? [] : [f]
      }),
      ...here.filter((f) => !listed.has(f.properties.id) && (this.came.get(f.properties.id) ?? -1) > asked),
    ]
  }
}
