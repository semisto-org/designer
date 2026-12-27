import { useCallback, useEffect, useRef, useState } from 'react'

/** As long as a spoken message can be (Collab::VoiceRecording::MAX_SECONDS). */
export const MAX_SECONDS = 300
/** Bars shown while recording, the latest last. */
export const LIVE_BARS = 32
const TICK = 100

/** « 1:05 » */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** How loud a stretch of sound is, 0 to 100 (`samples` as an AnalyserNode gives them, 128 being silence). */
export function loudness(samples: ArrayLike<number>): number {
  let peak = 0
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i] - 128))
  // Speech stays far from the loudest a microphone can take.
  return Math.min(100, Math.round((peak / 128) * 250))
}

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** `stopped`: recorded, and waiting to be sent (its longest reached, the microphone cut, a sending that failed). */
export type VoiceState = 'idle' | 'asking' | 'recording' | 'stopped'

type Session = { recorder: MediaRecorder; stream: MediaStream; audio: AudioContext | null; timer: number; sound: Promise<Blob> }

/**
 * Records one spoken message. The microphone is let go as soon as the
 * recording ends, is given up, or the message box goes away.
 */
export function useVoiceRecorder(onError: (reason: 'denied' | 'unsupported') => void) {
  const [state, setState] = useState<VoiceState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const session = useRef<Session | null>(null)
  // Each start has its number: given up while the browser asks for the microphone, it must not begin.
  const attempt = useRef(0)

  const stop = useCallback(() => {
    const current = session.current
    if (!current) return
    window.clearInterval(current.timer)
    if (current.recorder.state !== 'inactive') current.recorder.stop()
    current.stream.getTracks().forEach((track) => track.stop())
    if (current.audio && current.audio.state !== 'closed') void current.audio.close()
  }, [])

  const discard = useCallback(() => {
    attempt.current += 1
    stop()
    session.current = null
    setState('idle')
  }, [stop])

  useEffect(() => () => {
    attempt.current += 1
    stop()
  }, [stop])

  async function start() {
    if (state !== 'idle') return
    const mine = ++attempt.current
    setState('asking')
    setSeconds(0)
    setLevels([])
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      if (mine === attempt.current) {
        setState('idle')
        onError('denied')
      }
      return
    }
    if (mine !== attempt.current) return stream.getTracks().forEach((track) => track.stop())
    try {
      session.current = record(stream)
      setState('recording')
    } catch {
      stream.getTracks().forEach((track) => track.stop())
      setState('idle')
      onError('unsupported')
    }
  }

  function record(stream: MediaStream): Session {
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 64_000 })
    const parts: Blob[] = []
    recorder.ondataavailable = (event) => { if (event.data.size > 0) parts.push(event.data) }
    const sound = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType }))
    })
    const { audio, level } = listen(stream)
    const began = Date.now()
    const end = () => {
      stop()
      setState((current) => (current === 'recording' ? 'stopped' : current))
    }
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - began) / 1000
      setSeconds(Math.min(elapsed, MAX_SECONDS))
      setLevels((current) => [...current, level()].slice(-LIVE_BARS))
      if (elapsed >= MAX_SECONDS) end()
    }, TICK)
    // The microphone unplugged, or taken back by the system.
    stream.getAudioTracks()[0]?.addEventListener('ended', end)
    recorder.start()
    return { recorder, stream, audio, timer, sound }
  }

  /** Ends the recording and gives its sound; it can be asked for again until `discard`. */
  async function finish(): Promise<Blob | null> {
    const current = session.current
    if (!current) return null
    stop()
    setState('stopped')
    return current.sound
  }

  return { state, seconds, levels, start, finish, discard }
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>

/** Follows how loud the microphone is; silent bars when the browser cannot tell. */
function listen(stream: MediaStream): { audio: AudioContext | null; level: () => number } {
  if (typeof AudioContext === 'undefined') return { audio: null, level: () => 0 }
  const audio = new AudioContext()
  const analyser = audio.createAnalyser()
  analyser.fftSize = 2048
  audio.createMediaStreamSource(stream).connect(analyser)
  const samples = new Uint8Array(analyser.fftSize)
  return {
    audio,
    level() {
      analyser.getByteTimeDomainData(samples)
      return loudness(samples)
    },
  }
}
