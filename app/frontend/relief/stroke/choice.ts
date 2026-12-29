// Which hand draws in the 3D view: today's tools, or the new one that draws
// on the land (`?hand=stroke`, `?hand=classic` to go back). Remembered by the
// browser. Who may ask for it is the server's word (the page's `strokeHand`).
// Read by the page before anything of relief/stroke is fetched: no import.

const KEY = 'relief.hand'

type Memory = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function strokeHandAsked(search: string, memory: Memory | null): boolean {
  const asked = new URLSearchParams(search).get('hand')
  try {
    if (asked === 'stroke') memory?.setItem(KEY, 'stroke')
    if (asked === 'classic') memory?.removeItem(KEY)
    return asked === 'stroke' || (asked !== 'classic' && memory?.getItem(KEY) === 'stroke')
  } catch {
    // Private mode: the address decides alone.
    return asked === 'stroke'
  }
}

/** The browser's own memory, or null where it is refused. */
export function browserMemory(): Memory | null {
  try { return window.localStorage } catch { return null }
}
