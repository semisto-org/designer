import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { CommentData } from '@/types/collab'
import { VoiceBars } from './VoiceBars'
import { clock } from './voice'

const SPEEDS = [1, 1.5, 2]
/** One message speaks at a time. */
let speaking: HTMLAudioElement | null = null

/** A spoken message: play it, move in it, listen faster. Its sound loads on the first play. */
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

  function changeSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    if (audio.current) audio.current.playbackRate = next
    setSpeed(next)
  }

  const label = playing ? t('collab.chat.voice.pause') : t('collab.chat.voice.play', { time: clock(voice.seconds) })
  return (
    <div className="mt-1.5 flex w-full max-w-sm items-center gap-3 rounded-xl bg-loam-50 p-2 ring-1 ring-loam-200">
      <audio
        ref={audio}
        src={voice.url}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); move(0) }}
      />
      <IconButton tone="solid" label={label} onClick={toggle}>
        {playing ? <Pause aria-hidden /> : <Play className="translate-x-px" aria-hidden />}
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
          aria-label={t('collab.chat.voice.position')}
          aria-valuetext={`${clock(position)} / ${clock(voice.seconds)}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </span>
      <span className="w-8 shrink-0 text-right text-sm tabular-nums text-loam-600">{clock(position > 0 ? position : voice.seconds)}</span>
      <ChipButton onClick={changeSpeed} title={t('collab.chat.voice.speed')} className="w-12 shrink-0 justify-center tabular-nums">
        {`${speed.toLocaleString(localeTag())}×`}
      </ChipButton>
    </div>
  )
}
