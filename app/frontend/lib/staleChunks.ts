// After a deploy, a tab opened on the previous build still asks for the old
// hashed chunks (a panel, a sheet loaded on demand) and the server no longer
// has them: « Failed to fetch dynamically imported module ». Vite announces
// it with a `vite:preloadError` event; reloading the page fetches the new
// build and the person carries on where they were.
const STORAGE_KEY = 'terranova:stale-chunk-reload-at'
// A second failure this soon after a reload is not a stale tab: let it reach
// the error tracker instead of reloading forever.
const GUARD_MS = 10_000

// Set once the page is reloading: cancelling Vite's preload error makes the
// pending import resolve to nothing, so Inertia throws « Page not found »
// on the way out. lib/sentry.ts drops events from that moment on.
let reloading = false

export function reloadingForFreshBuild(): boolean {
  return reloading
}

// How many imports are being made in place. On the window: the page's own
// script (layouts/application.html.erb) reloads on a failed chunk too.
const page = globalThis as { terranovaInPlace?: number }

/**
 * Fetches code in the middle of a work, perhaps at the end of a garden with
 * one bar of signal: when it cannot come, the page stays as it is and the
 * caller says so, instead of a reload that would leave an error page.
 */
export async function importInPlace<T>(load: () => Promise<T>, lingerMs = 4000): Promise<T> {
  page.terranovaInPlace = (page.terranovaInPlace ?? 0) + 1
  const over = () => { page.terranovaInPlace = (page.terranovaInPlace ?? 1) - 1 }
  try {
    const found = await load()
    over()
    return found
  } catch (error) {
    // The links fetched ahead of the code fail a little after it.
    setTimeout(over, lingerMs)
    throw error
  }
}

type Env = {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  reload: () => void
  pendingWrites: () => number
  now: () => number
}

/** Returns true when the page is being reloaded for a fresh build. */
export function handleStaleChunk(event: { preventDefault: () => void }, env: Env): boolean {
  if (page.terranovaInPlace) return false
  // Never throw away a change that is still on its way to the server.
  if (env.pendingWrites() > 0) return false
  let last = 0
  try {
    last = Number(env.storage.getItem(STORAGE_KEY)) || 0
  } catch {
    // Storage refused (private mode, policy): reload without the guard.
  }
  const now = env.now()
  if (last && now - last < GUARD_MS) return false
  try {
    env.storage.setItem(STORAGE_KEY, String(now))
  } catch {
    // ignore
  }
  reloading = true
  event.preventDefault()
  env.reload()
  return true
}

export function installStaleChunkReload(pendingWrites: () => number): void {
  window.addEventListener('vite:preloadError', (event) => {
    handleStaleChunk(event, {
      storage: window.sessionStorage,
      reload: () => window.location.reload(),
      pendingWrites,
      now: () => Date.now(),
    })
  })
}
