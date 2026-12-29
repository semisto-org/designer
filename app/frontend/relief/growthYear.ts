// The year and the season of the plants on the 3D pages, kept apart from the
// bar that shows them (GrowthControls.tsx). The scene follows every image of a
// change; the page around it is told only when it has something else to write:
// another whole year, another season.
import { useCallback, useEffect, useRef, useState } from 'react'
import { GROWTH_YEARS, SEASON_MONTH, seasonOfMonth, type Season } from './growth.ts'

/** How long « Laisser pousser » takes for one year (ms). */
const YEAR_MS = 900

/**
 * The year on the slider and the year shown: moving the slider lets the
 * plants grow (or shrink back) over a moment instead of jumping, and
 * « Laisser pousser » runs the years one after the other up to the last one.
 * `apply` receives the year at every image, fractional while it moves;
 * `shown` is the whole year it has reached.
 */
export function useGrowthYear(initial: number, apply: (year: number) => void) {
  const [target, setTarget] = useState(initial)
  const [playing, setPlaying] = useState(false)
  const [shown, setShown] = useState(initial)
  const current = useRef(initial)
  const applyRef = useRef(apply)
  applyRef.current = apply
  const followers = useRef(new Set<(year: number) => void>())

  /** Calls `listener` with the year at every image where it moves; returns how to stop. */
  const follow = useCallback((listener: (year: number) => void) => {
    followers.current.add(listener)
    return () => { followers.current.delete(listener) }
  }, [])

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      let next: number
      if (playing) {
        next = Math.min(GROWTH_YEARS, current.current + (dt * 1000) / YEAR_MS)
      } else {
        const gap = target - current.current
        next = reduce || Math.abs(gap) < 0.01 ? target : current.current + gap * (1 - Math.pow(0.004, dt))
      }
      if (next !== current.current) {
        current.current = next
        applyRef.current(next)
        for (const follower of followers.current) follower(next)
        setShown(wholeYear(next, playing))
      }
      if (playing && next >= GROWTH_YEARS) {
        setPlaying(false)
        setTarget(GROWTH_YEARS)
        return
      }
      if (playing || next !== target) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, playing])

  const set = useCallback((year: number) => {
    setPlaying(false)
    setTarget(year)
  }, [])

  const toggle = useCallback(() => {
    if (playing) {
      setPlaying(false)
      setTarget(Math.round(current.current))
      return
    }
    if (current.current >= GROWTH_YEARS - 0.01) {
      current.current = 0
      applyRef.current(0)
      setShown(0)
    }
    setPlaying(true)
  }, [playing])

  return { target: playing ? shown : target, shown, playing, set, toggle, follow }
}

/** The year written while the plants stand at `year`: the one it is in while they run, the nearest otherwise. */
export function wholeYear(year: number, running: boolean): number {
  return running ? Math.floor(year + 0.001) : Math.round(year)
}

/** The month at a moment of a year that runs: every year goes through its twelve months, from winter to winter. */
export function runningMonth(year: number): number {
  return 1 + (year % 1) * 12
}

/**
 * The season the plants are dressed for: today's at first, then the one
 * chosen. While « Laisser pousser » runs, the year's own seasons go by.
 */
export function useSeason({ playing, follow }: Pick<ReturnType<typeof useGrowthYear>, 'playing' | 'follow'>, apply: (month: number) => void) {
  const [season, setSeason] = useState<Season>(() => seasonOfMonth(new Date().getMonth() + 1))
  const [passing, setPassing] = useState<Season | null>(null)
  const applyRef = useRef(apply)
  applyRef.current = apply
  useEffect(() => {
    if (!playing) {
      setPassing(null)
      applyRef.current(SEASON_MONTH[season])
      return
    }
    return follow((year) => {
      const month = runningMonth(year)
      applyRef.current(month)
      setPassing(seasonOfMonth(month))
    })
  }, [playing, season, follow])
  return { season: passing ?? season, setSeason }
}
