/**
 * Messages move in several places at once: the bell, « Messages », the
 * discussion's dock. The bell holds the one live subscription to « someone
 * wrote to me » and passes it on here, so the others need not open a second
 * one (Action Cable confirms a channel only once per connection).
 */
export type MessageSignal = 'arrived' | 'read'

const listeners = new Set<(signal: MessageSignal) => void>()

export function signalMessages(signal: MessageSignal) {
  listeners.forEach((listener) => listener(signal))
}

export function onMessages(listener: (signal: MessageSignal) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The conversations being read right now (« map:12 », « channel:3 »): their messages do not toast. */
const front = new Set<string>()

export function holdFront(key: string): () => void {
  front.add(key)
  return () => { front.delete(key) }
}

export const isInFront = (key: string) => front.has(key) && document.visibilityState === 'visible'
