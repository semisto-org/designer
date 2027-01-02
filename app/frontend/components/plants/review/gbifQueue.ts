import { api } from '@/lib/api'
import type { GbifAnswer } from './types'

// A lot asks GBIF about all its names as it opens: a few at a time, in the
// order of the queue, rather than all at once.
const CONCURRENCY = 4
let running = 0
const waiting: (() => void)[] = []

function next() {
  if (running >= CONCURRENCY) return
  const job = waiting.shift()
  if (!job) return
  running += 1
  job()
}

export function gbifNames(speciesId: number): Promise<GbifAnswer> {
  return new Promise((resolve) => {
    waiting.push(() => {
      api<GbifAnswer>(`/plants/review/${speciesId}/gbif`, { method: 'POST' })
        .catch((): GbifAnswer => ({ unavailable: true }))
        .then(resolve)
        .finally(() => { running -= 1; next() })
    })
    next()
  })
}
