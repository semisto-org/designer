// Who is on this map right now, the part with no phone in it, so it is
// tested: the messages of MapPresenceChannel folded into the people seen,
// forgetting a tab that went silent, and one face per person. Mirrors the
// website's app/frontend/collab/presence/presence.ts.
import type { Position } from './types'

export type PresenceUser = { id: number; name: string; avatarUrl?: string | null }

export type Peer = {
  client: string
  user: PresenceUser
  /** The view they are on: « map », « tasks », « palette »… */
  page: string
  selectedId: number | null
  device: 'phone' | null
  seenAt: number
}

export type MapView = { center: Position; zoom: number; bearing: number; pitch: number }

export type PresenceMessage = {
  type: 'here' | 'leave' | 'move' | 'watch' | 'look'
  client: string
  user: PresenceUser
  page?: string
  selectedId?: number | null
  device?: string | null
  point?: Position | null
  focus?: string | null
  target?: string
  view?: boolean | MapView | null
  cursor?: boolean | Position | null
}

export type Look = { user: PresenceUser; page: string; point: Position | null }

export type PresenceState = {
  peers: Peer[]
  /** The tabs that asked to follow this phone's view (« Suivre sa vue »). */
  watchers: string[]
}

export const HEARTBEAT_MS = 15_000
export const FORGET_MS = 45_000

/** The same soft tones as the website, one per person (by their id). */
export const PRESENCE_COLORS = ['#5b7fa6', '#d08b3a', '#9a7fb8', '#4f8f86', '#c48a96', '#8b5e3c', '#c9b03a', '#7fa650']
export const colorFor = (userId: number) => PRESENCE_COLORS[Math.abs(userId) % PRESENCE_COLORS.length]

/**
 * Folds one message into what is known. `look` is what someone points this
 * phone to (« Regarde ici »); `isNew`: a tab not heard before, to answer
 * with one's own `here`.
 */
export function receive(state: PresenceState, message: PresenceMessage, me: string, now: number): { state: PresenceState; look: Look | null; isNew: boolean } {
  if (message.client === me) return { state, look: null, isNew: false }
  const known = state.peers.find((p) => p.client === message.client)
  switch (message.type) {
    case 'here': {
      const peer: Peer = {
        client: message.client, user: message.user, page: message.page ?? 'map',
        selectedId: message.selectedId ?? null, device: message.device === 'phone' ? 'phone' : null, seenAt: now,
      }
      return { state: { ...state, peers: [...state.peers.filter((p) => p.client !== message.client), peer] }, look: null, isNew: !known }
    }
    case 'leave':
      return { state: forget(state, [message.client]), look: null, isNew: false }
    case 'move':
      return { state: known ? { ...state, peers: state.peers.map((p) => (p === known ? { ...p, seenAt: now } : p)) } : state, look: null, isNew: false }
    case 'watch': {
      if (message.target !== me) return { state, look: null, isNew: false }
      const others = state.watchers.filter((c) => c !== message.client)
      return { state: { ...state, watchers: message.view === true ? [...others, message.client] : others }, look: null, isNew: false }
    }
    case 'look':
      return { state, look: { user: message.user, page: message.page ?? 'map', point: Array.isArray(message.point) ? message.point : null }, isNew: false }
  }
  return { state, look: null, isNew: false }
}

export function forget(state: PresenceState, clients: string[]): PresenceState {
  if (clients.length === 0) return state
  return { peers: state.peers.filter((p) => !clients.includes(p.client)), watchers: state.watchers.filter((c) => !clients.includes(c)) }
}

/** Forgets the tabs not heard from for a while (closed without a word). */
export function forgetSilent(state: PresenceState, now: number): PresenceState {
  return forget(state, state.peers.filter((p) => now - p.seenAt > FORGET_MS).map((p) => p.client))
}

/** One face per person other than oneself (their latest tab), the ones on the map first. */
export function peopleOf(peers: Peer[], myUserId: number | null): Peer[] {
  const byUser = new Map<number, Peer>()
  for (const peer of peers) {
    if (peer.user.id === myUserId) continue
    const kept = byUser.get(peer.user.id)
    if (!kept || (kept.page !== 'map' && peer.page === 'map') || (kept.page === peer.page && peer.seenAt > kept.seenAt)) byUser.set(peer.user.id, peer)
  }
  return [...byUser.values()].sort((a, b) => Number(b.page === 'map') - Number(a.page === 'map') || a.user.name.localeCompare(b.user.name))
}

/** « Chris Dupont » → « CD », for a face without a picture. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() || '?'
}

/** Rounds the view before sending it: no need to stream every pixel of a pan. */
export function viewOf(center: Position, zoom: number, bearing: number, pitch: number): MapView {
  const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits
  return { center: [round(center[0], 6), round(center[1], 6)], zoom: round(zoom, 2), bearing: round(bearing, 1), pitch: round(pitch, 1) }
}
