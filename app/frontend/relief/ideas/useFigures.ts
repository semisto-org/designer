import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReliefController } from '@/relief/controller'
import type { Ask, Day, Told, Year } from './figures.ts'
import type { IdeaLand } from './types.ts'

export type Counted = {
  hours: Partial<Record<Year, Partial<Record<Day, Record<string, number>>>>>
  heldM3: number | null
  /** In the ponds before the storm. */
  beforeM3: number | null
  /** Counting for the first time, counting again over figures no longer sure, done, or unable to. */
  state: 'counting' | 'stale' | 'done' | 'failed'
}
const NOTHING: Counted = { hours: {}, heldM3: null, beforeM3: null, state: 'counting' }
/** The hand rests before one counts: a tree dragged is not counted at every metre. */
const SETTLED_MS = 700

/** One idea's figures, counted by a worker of its own; what changes in it stops the count and starts another. */
export function useFigures(controller: ReliefController | null, ready: boolean, idea: IdeaLand | null, places: Ask['places'], year: Year): Counted & { again: () => void } {
  const [counted, setCounted] = useState<Counted>(NOTHING)
  const [asked, setAsked] = useState(0)
  const first = useRef(year)
  first.current = year
  const outlines = JSON.stringify(places)

  useEffect(() => {
    if (!controller || !ready || !idea) return
    let worker: Worker | null = null
    let over = false
    const failed = () => { if (!over) setCounted((was) => ({ ...was, state: 'failed' })) }
    setCounted((was) => ({ ...was, state: was.state === 'counting' ? 'counting' : 'stale' }))
    const timer = window.setTimeout(() => {
      const [sun, rain] = [controller.sunLand(), controller.rainLand()]
      if (!sun || !rain) return failed()
      const next: Counted = { ...NOTHING, hours: {} }
      try {
        worker = new Worker(new URL('./ideas.worker.ts', import.meta.url), { type: 'module' })
      } catch { return failed() }
      worker.onerror = failed
      worker.onmessage = ({ data }: MessageEvent<Told>) => {
        if (over) return
        if (data.is === 'sun') next.hours = { ...next.hours, [data.year]: { ...next.hours[data.year], [data.day]: data.hours } }
        else if (data.is === 'water') { next.heldM3 = data.heldM3; next.beforeM3 = data.beforeM3 }
        else { next.state = 'done'; worker?.terminate() }
        // A figure already there stays, marked as being counted again, until its new one comes.
        setCounted((was) => (next.state === 'done' ? { ...next } : {
          state: was.state,
          heldM3: next.heldM3 ?? was.heldM3,
          beforeM3: next.beforeM3 ?? was.beforeM3,
          hours: { ...was.hours, ...Object.fromEntries(Object.entries(next.hours).map(([y, days]) => [y, { ...was.hours[Number(y) as Year], ...days }])) },
        }))
      }
      const ask: Ask = { sun, rain, places: JSON.parse(outlines), first: first.current }
      worker.postMessage(ask)
    }, SETTLED_MS)
    return () => {
      over = true
      window.clearTimeout(timer)
      worker?.terminate()
    }
  }, [controller, ready, idea, outlines, asked])

  const again = useCallback(() => setAsked((n) => n + 1), [])
  return { ...counted, again }
}
