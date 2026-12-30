import clsx from 'clsx'
import { useEffect, useRef } from 'react'

/** How long the lights take to get going, and to wind down. */
const EASE_MS = 900

/**
 * Soft lights circling the inside edge of a voice pill while it speaks or
 * listens; once it stops, they slow down and fade. The pill around them must
 * be `relative isolate overflow-hidden`. Drawn in application.css
 * (`.voice-lights`); they stand still for whoever asked for less motion.
 */
export function VoiceLights({ on, className }: { on: boolean; className?: string }) {
  const lights = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const turns = lights.current?.getAnimations?.({ subtree: true }).filter((a) => a instanceof CSSAnimation) ?? []
    if (turns.length === 0) return
    // Never started: nothing to slow down.
    if (!on && turns.every((turn) => turn.playState === 'paused')) return
    const from = turns[0].playState === 'running' ? turns[0].playbackRate : 0
    const began = performance.now()
    let frame = 0
    const ease = (now: number) => {
      const share = Math.min(1, Math.max(0, (now - began) / EASE_MS))
      const rate = from + ((on ? 1 : 0) - from) * share
      turns.forEach((turn) => { turn.playbackRate = rate })
      if (share < 1) frame = requestAnimationFrame(ease)
      else if (!on) turns.forEach((turn) => turn.pause())
    }
    if (on) turns.forEach((turn) => { turn.playbackRate = from; turn.play() })
    frame = requestAnimationFrame(ease)
    return () => cancelAnimationFrame(frame)
  }, [on])

  return (
    <span ref={lights} aria-hidden className={clsx('voice-lights', on && 'voice-lights-on', className)}>
      <span />
      <span />
    </span>
  )
}
