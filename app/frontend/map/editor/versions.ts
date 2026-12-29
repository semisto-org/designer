// An undo saves the element again, so its lock number grows although its
// content is back to what it was. These numbers say which saved versions are
// the same state: a step older than the one just undone then still knows its
// element, and « someone else changed it » is only said when someone did.
// Pure, tested in test/frontend/map.

export class SameState {
  private readonly states = new Map<string, number>()

  /** The state a version holds: the first version that held it. */
  of(id: number, version: number): number {
    return this.states.get(`${id}:${version}`) ?? version
  }

  /** `version` was just saved with the content `as` had. */
  back(id: number, version: number, as: number) {
    const state = this.of(id, as)
    if (state !== version) this.states.set(`${id}:${version}`, state)
  }
}
