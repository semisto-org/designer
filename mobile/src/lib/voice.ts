// Spoken messages of the discussion: the phone's recorder, and the one
// player every message shares, so that only one speaks at a time. A
// recording ends when the app goes to the background; it waits then to be
// sent. A site visit being recorded (lib/visitAudio.ts) keeps the microphone.
import { AudioModule, AudioQuality, IOSOutputFormat, createAudioPlayer, requestRecordingPermissionsAsync, setAudioModeAsync, type AudioPlayer, type AudioRecorder, type RecordingOptions } from 'expo-audio'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import { api, ApiError } from './api'
import { report } from './monitoring'
import type { SpokenMessage } from './outbox-core'
import { deletePhoto, keepAudio } from './storage'
import { visitAudio } from './visitAudio'
import { MAX_SECONDS, MIN_SECONDS, loudness, outline } from './voice-core'

// Speech: mono AAC at 64 kb/s, half a megabyte a minute.
const COMMON = { extension: '.m4a', sampleRate: 44100, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true }
const OPTIONS = (Platform.OS === 'ios'
  ? { ...COMMON, outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM }
  : { ...COMMON, outputFormat: 'mpeg4', audioEncoder: 'aac' }) as unknown as Partial<RecordingOptions>
const TICK = 100

/** `stopped`: recorded, and waiting to be sent or given up. */
export type VoiceState = 'idle' | 'asking' | 'recording' | 'stopped'
export type VoiceRefusal = 'denied' | 'failed' | 'visit'

type Session = { recorder: AudioRecorder; timer: ReturnType<typeof setInterval>; levels: number[]; seconds: number; ended: Promise<void> | null }

/** Records one spoken message; the microphone is let go when it ends, or when the message box goes away. */
export function useVoiceRecorder(onRefused: (reason: VoiceRefusal) => void) {
  const [state, setState] = useState<VoiceState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const session = useRef<Session | null>(null)
  // Each start has its number: given up while the phone asks for the microphone, it must not begin.
  const attempt = useRef(0)

  const end = (current: Session): Promise<void> => {
    clearInterval(current.timer)
    current.ended ??= current.recorder.stop()
      .catch((error) => report(error, { where: 'voice.end' }))
      .then(() => visitAudio.restoreMode())
      .catch(() => undefined)
    return current.ended
  }

  const discard = () => {
    attempt.current += 1
    const current = session.current
    session.current = null
    setState('idle')
    if (current) {
      void end(current).then(() => {
        const file = current.recorder.uri
        current.recorder.release()
        if (file) deletePhoto(file)
      })
    }
  }

  const latest = useRef(discard)
  latest.current = discard
  useEffect(() => () => latest.current(), [])

  // In the background the phone would cut the sound: it ends there.
  useEffect(() => {
    if (state !== 'recording') return
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'background' || !session.current) return
      void end(session.current)
      setState('stopped')
    })
    return () => subscription.remove()
  }, [state])

  const start = async () => {
    if (state !== 'idle') return
    if (visitAudio.state().recording) return onRefused('visit')
    const mine = ++attempt.current
    setState('asking')
    setSeconds(0)
    setLevels([])
    voicePlayer.pause()
    let recorder: AudioRecorder | null = null
    try {
      const permission = await requestRecordingPermissionsAsync()
      if (mine !== attempt.current) return
      if (!permission.granted) {
        setState('idle')
        return onRefused('denied')
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'doNotMix' })
      recorder = new AudioModule.AudioRecorder(OPTIONS)
      await recorder.prepareToRecordAsync()
      if (mine !== attempt.current) {
        recorder.release()
        await visitAudio.restoreMode()
        return
      }
      recorder.record()
      const current: Session = { recorder, timer: setInterval(() => tick(current), TICK), levels: [], seconds: 0, ended: null }
      session.current = current
      setState('recording')
    } catch (error) {
      report(error, { where: 'voice.start' })
      recorder?.release()
      await visitAudio.restoreMode().catch(() => undefined)
      if (mine !== attempt.current) return
      setState('idle')
      onRefused('failed')
    }
  }

  const tick = (current: Session) => {
    const status = current.recorder.getStatus()
    // A phone call pauses it: neither the clock nor the bars move.
    if (!status.isRecording) return
    current.seconds = Math.min(status.durationMillis / 1000, MAX_SECONDS)
    current.levels.push(loudness(status.metering))
    setSeconds(current.seconds)
    setLevels(current.levels.slice(-BARS_SHOWN))
    if (current.seconds < MAX_SECONDS) return
    void end(current)
    setState('stopped')
  }

  /** Ends the recording and keeps it on the phone until it is sent; null when nothing was said. */
  const finish = async (): Promise<SpokenMessage | null> => {
    const current = session.current
    if (!current || current.seconds < MIN_SECONDS) return null
    session.current = null
    await end(current)
    setState('idle')
    try {
      const file = current.recorder.uri
      if (!file) throw new Error('no recording')
      return { file: keepAudio(file), seconds: Math.round(current.seconds) || 1, peaks: outline(current.levels) }
    } catch (error) {
      report(error, { where: 'voice.finish' })
      onRefused('failed')
      return null
    } finally {
      current.recorder.release()
    }
  }

  return { state, seconds, levels, start, finish, discard }
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>
/** Bars shown while recording, the latest last. */
export const BARS_SHOWN = 32

// The player.

export type VoicePlayback = { key: string | null; playing: boolean; loading: boolean; position: number; speed: number }
const SPEEDS = [1, 1.5, 2]
let playback: VoicePlayback = { key: null, playing: false, loading: false, position: 0, speed: 1 }
let player: AudioPlayer | null = null
let asked = 0
const listeners = new Set<() => void>()
function set(patch: Partial<VoicePlayback>) {
  playback = { ...playback, ...patch }
  listeners.forEach((listener) => listener())
}

/** The player is made on the first message played, and lives as long as the app. */
function sharedPlayer(): AudioPlayer {
  if (player) return player
  const made = createAudioPlayer(null, { updateInterval: 100 })
  made.addListener('playbackStatusUpdate', (status) => {
    if (playback.loading || !playback.key) return
    if (status.didJustFinish) {
      made.pause()
      void made.seekTo(0)
      set({ playing: false, position: 0 })
    } else set({ playing: status.playing, position: status.currentTime })
  })
  player = made
  return made
}

export const voicePlayer = {
  /** Plays a message, or pauses it. `key` names it; its sound is on the phone (`file`) or on the server (`url`). */
  async toggle(key: string, sound: { file: string } | { url: string }) {
    if (playback.key === key && playback.loading) return
    if (playback.key === key && playback.playing) return voicePlayer.pause()
    const mine = ++asked
    try {
      if (playback.key !== key) {
        player?.pause()
        set({ key, playing: false, loading: true, position: 0 })
        // The server gives the app a short-lived link: the player carries no token.
        const uri = 'file' in sound ? sound.file : (await api<{ url: string }>('GET', sound.url)).url
        if (mine !== asked) return
        sharedPlayer().replace({ uri })
      }
      if (!visitAudio.state().live) await visitAudio.restoreMode()
      if (mine !== asked) return
      const current = sharedPlayer()
      current.setPlaybackRate(playback.speed)
      current.play()
      set({ playing: true, loading: false })
    } catch (error) {
      if (mine === asked) set({ key: null, playing: false, loading: false, position: 0 })
      if (!(error instanceof ApiError)) report(error, { where: 'voice.play' })
      throw error
    }
  },

  pause() {
    asked += 1
    player?.pause()
    if (playback.loading) set({ key: null, playing: false, loading: false })
    else if (playback.playing) set({ playing: false })
  },

  /** Moves in the message being heard. */
  seek(key: string, seconds: number) {
    if (playback.key !== key || playback.loading) return
    void player?.seekTo(seconds)
    set({ position: seconds })
  },

  changeSpeed() {
    const speed = SPEEDS[(SPEEDS.indexOf(playback.speed) + 1) % SPEEDS.length]
    player?.setPlaybackRate(speed)
    set({ speed })
  },
}

export function useVoicePlayback(): VoicePlayback {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, () => playback)
}
