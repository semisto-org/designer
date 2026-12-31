import clsx from 'clsx'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { CommentData } from '@/types/collab'
import { VoiceBars } from './VoiceBars'
import { VoiceLights } from './VoiceLights'
import { clock } from './voice'

const SPEEDS = [1, 1.5, 2]
/** What an arrow key moves by, in seconds. */
const STEP = 5
/** One message speaks at a time. */
let speaking: HTMLAudioElement | null = null

/**
 * A spoken message: play it, move in it, listen faster (press the time). Its
 * sound loads on the first play.
 *
 * Its look follows Rare UI's « Voice note » (https://www.rareui.com/components/voicenote).
 * Written from scratch: that component's licence (MIT with the Commons
 * Clause) does not allow its code in an AGPL repository, so never paste it here.
 */
export function VoicePlayer({ voice, onError }: { voice: NonNullable<CommentData['voice']>; onError: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [speed, setSpeed] = useState(1)

  // The sound tells where it is only four times a second: the bars follow more closely.
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const follow = () => {
      if (audio.current) setPosition(audio.current.currentTime)
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [playing])

  function toggle() {
    const el = audio.current
    if (!el) return
    if (playing) return el.pause()
    if (speaking !== el) speaking?.pause()
    speaking = el
    el.playbackRate = speed
    el.play().catch((error: unknown) => {
      // Paused again before it had begun is no failure.
      if ((error as Error).name === 'AbortError') return
      // The link it was given has expired: the next try asks for another.
      el.load()
      onError()
    })
  }

  function move(seconds: number) {
    if (audio.current) audio.current.currentTime = seconds
    setPosition(seconds)
  }

  // The slider moves by tenths of a second under the pointer: too little for a key.
  function stepWithKeys(event: KeyboardEvent) {
    const step = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP }[event.key]
    if (!step) return
    event.preventDefault()
    move(Math.min(voice.seconds, Math.max(0, position + step)))
  }

  function changeSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    if (audio.current) audio.current.playbackRate = next
    setSpeed(next)
  }

  const label = playing ? t('collab.chat.voice.pause') : t('collab.chat.voice.play', { time: clock(voice.seconds) })
  const pace = `${speed.toLocaleString(localeTag())}×`
  const speedLabel = `${t('collab.chat.voice.speed')} (${pace})`
  return (
    <div className="relative isolate mt-1.5 flex w-96 max-w-full items-center gap-3 overflow-hidden rounded-full bg-loam-100 p-1.5 pr-2">
      <VoiceLights on={playing} />
      <audio
        ref={audio}
        src={voice.url}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); move(0) }}
      />
      <IconButton label={label} onClick={toggle} className="bg-white !text-loam-900 shadow-sm hover:bg-white">
        <PlayPause playing={playing} />
      </IconButton>
      <span className="relative min-w-0 flex-1 rounded-sm focus-within:ring-2 focus-within:ring-prune-400">
        <VoiceBars peaks={voice.peaks} played={position / voice.seconds} />
        <input
          type="range"
          min={0}
          max={voice.seconds}
          step={0.1}
          value={Math.min(position, voice.seconds)}
          onChange={(event) => move(Number(event.target.value))}
          onKeyDown={stepWithKeys}
          aria-label={t('collab.chat.voice.position')}
          aria-valuetext={`${clock(position)} / ${clock(voice.seconds)}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </span>
      <ChipButton onClick={changeSpeed} aria-label={speedLabel} title={speedLabel} className="h-10 shrink-0 !gap-1 !bg-transparent !px-1.5 font-medium tabular-nums !ring-0 hover:!bg-white/60">
        <span className="min-w-8 text-right">{clock(Math.ceil(voice.seconds - position))}</span>
        <span className={clsx('min-w-8 text-left', speed === 1 ? 'text-loam-600' : 'text-prune-700')}>{pace}</span>
      </ChipButton>
    </div>
  )
}

/** The play triangle, whose two halves part into the pause bars. */
function PlayPause({ playing }: { playing: boolean }) {
  const half = 'h-full bg-current transition-[clip-path] duration-300 ease-out motion-reduce:transition-none'
  return (
    <span aria-hidden className={clsx('flex h-4 w-3.5 transition-transform duration-300 motion-reduce:transition-none', !playing && 'translate-x-0.5')}>
      <span className={clsx(half, 'w-1/2')} style={{ clipPath: playing ? 'polygon(8% 4%, 78% 4%, 78% 96%, 8% 96%)' : 'polygon(0 0, 100% 25%, 100% 75%, 0 100%)' }} />
      {/* A pixel under the other half, or a seam shows across the triangle. */}
      <span className={clsx(half, '-ml-px w-[calc(50%+1px)]')} style={{ clipPath: playing ? 'polygon(22% 4%, 92% 4%, 92% 96%, 22% 96%)' : 'polygon(0 25%, 100% 50%, 100% 50%, 0 75%)' }} />
    </span>
  )
}
