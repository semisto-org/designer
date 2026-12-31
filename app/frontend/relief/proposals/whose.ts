// Whose AI put a proposal on the land: one's own is « ton IA », a
// colleague's has their name, and one nobody can tell stays « une IA ».
// Pure, tested in test/frontend/relief.

/** `drafted`: who asked for each draft that waits. `people`: the first names of those on the map. */
export type Authors = { me: number | null; people: Readonly<Record<number, string>>; drafted: Readonly<Record<number, number>> }
export type Whose = { is: 'mine' } | { is: 'theirs'; name: string } | { is: 'any' }

const NOBODY: Whose = { is: 'any' }

export class WhoseAi {
  private readonly authors: Authors
  private readonly came = new Map<number, number>()

  constructor(authors: Authors) { this.authors = authors }

  /** A draft that has just come while one works: whoever brought it first asked for it. */
  learn(id: number, person: number | null) {
    if (person != null && this.authors.drafted[id] == null && !this.came.has(id)) this.came.set(id, person)
  }

  of(id: number): Whose {
    const person = this.authors.drafted[id] ?? this.came.get(id)
    if (person == null) return NOBODY
    if (person === this.authors.me) return { is: 'mine' }
    const name = this.authors.people[person]
    return name ? { is: 'theirs', name } : NOBODY
  }

  /** Of several together: the one they all come from, else nobody in particular. */
  ofAll(ids: readonly number[]): Whose {
    const [first, ...others] = ids.map((id) => this.of(id))
    const same = (one: Whose) => one.is === first.is && (one.is !== 'theirs' || (first.is === 'theirs' && one.name === first.name))
    return first && others.every(same) ? first : NOBODY
  }
}
