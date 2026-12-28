// Spoken messages (« Message vocal »), the part with no phone in it: how
// loud the microphone is, and the bars drawn for what was said. The server
// draws its own once it has the sound (Collab::VoiceRecording).

/** As long as a spoken message can be. */
export const MAX_SECONDS = 300
/** Bars of a message, as many as the server gives. */
export const BARS = 48
/** Shorter than this, nothing was said: a slip of the finger. */
export const MIN_SECONDS = 0.6

/** 0 to 100 from the recorder's level in dB (0 at the loudest, silence far below). */
export function loudness(decibels: number | undefined): number {
  if (decibels === undefined || Number.isNaN(decibels)) return 0
  return Math.round(Math.min(100, Math.max(0, (decibels + 50) * 2.2)))
}

/** The whole recording in at most `bars` bars, each the loudest of its stretch. */
export function outline(levels: number[], bars = BARS): number[] {
  const count = Math.min(bars, levels.length)
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * levels.length) / count)
    return Math.max(...levels.slice(from, Math.max(from + 1, Math.floor(((i + 1) * levels.length) / count))))
  })
}
