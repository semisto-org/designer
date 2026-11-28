/**
 * Catching up after a cut: a tab whose live connection dropped (laptop
 * asleep, wifi, a background tab the browser froze during a video call)
 * missed the changes made meanwhile. It reads the map's features again and
 * compares: what the server has newer is applied, what it no longer has is
 * removed. Local changes that are newer than the server's copy (a save on
 * its way) are kept, and so is anything this tab created while the list was
 * on its way (`before` = the ids the tab had when it asked).
 */
export interface Versioned {
  properties: { id: number; lockVersion: number }
}

export function catchUp<F extends Versioned>(local: F[], server: F[], before: Set<number>): { upserts: F[]; removals: number[] } {
  const known = new Map(local.map((f) => [f.properties.id, f]))
  const upserts = server.filter((f) => {
    const mine = known.get(f.properties.id)
    return !mine || mine.properties.lockVersion < f.properties.lockVersion
  })
  const onServer = new Set(server.map((f) => f.properties.id))
  const removals = local.filter((f) => before.has(f.properties.id) && !onServer.has(f.properties.id)).map((f) => f.properties.id)
  return { upserts, removals }
}
