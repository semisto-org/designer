// Who is on this map right now, on the phone (MapPresenceChannel, as on the
// website): the phone says it is on the map, from the terrain, and which
// element it opened, every few seconds; it sees the faces of the others,
// on the map or on another view of the project. Nothing is stored.
//
// Someone at the office may follow this phone's view (« Suivre sa vue »):
// only then does the phone send where its map is looking, once a gesture
// ends, never a stream. Its GPS position is never sent. « Regarde ici »
// from the website arrives here as a spot to go and see.
import { useSyncExternalStore } from 'react'
import { perform, subscribe } from './cable'
import { forgetSilent, HEARTBEAT_MS, peopleOf, receive, viewOf, type Look, type Peer, type PresenceMessage, type PresenceState } from './presence-core'
import type { Position } from './types'

export type PresenceSnapshot = PresenceState & { mapId: number | null; live: boolean; people: Peer[] }

const clientId = `phone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const empty: PresenceSnapshot = { mapId: null, live: false, peers: [], watchers: [], people: [] }

let state: PresenceSnapshot = empty
let myUserId: number | null = null
let selectedId: number | null = null
let lastView: ReturnType<typeof viewOf> | null = null
let params: Record<string, unknown> | null = null
let leaveChannel: (() => void) | null = null
let heartbeat: ReturnType<typeof setInterval> | null = null
let replyTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
const lookListeners = new Set<(look: Look) => void>()

function set(patch: Partial<PresenceSnapshot>) {
  const next = { ...state, ...patch }
  state = { ...next, people: peopleOf(next.peers, myUserId) }
  listeners.forEach((l) => l())
}

function sayHere() {
  if (params) perform(params, 'here', { page: 'map', selectedId, device: 'phone' })
}

function received(raw: unknown) {
  const message = raw as PresenceMessage
  if (!message || typeof message !== 'object' || typeof message.client !== 'string') return
  // Our own `here`, echoed: who we are, as the server says it.
  if (message.client === clientId) {
    if (message.user?.id && myUserId !== message.user.id) { myUserId = message.user.id; set({}) }
    return
  }
  const result = receive(state, message, clientId, Date.now())
  const newWatcher = result.state.watchers.some((c) => !state.watchers.includes(c))
  if (result.state !== state) set({ peers: result.state.peers, watchers: result.state.watchers })
  // Someone starts following: where the map looks now, without waiting for a gesture.
  if (newWatcher && params && lastView) perform(params, 'move', { view: lastView })
  if (result.look) lookListeners.forEach((l) => l(result.look!))
  if (result.isNew) {
    // Someone new: tell them we are here too, without everyone answering at once.
    if (replyTimer) clearTimeout(replyTimer)
    replyTimer = setTimeout(sayHere, 200 + Math.random() * 600)
  }
}

export const presence = {
  /** Joins the map's presence while the terrain screen is open; returns how to leave. */
  attach(mapId: number): () => void {
    if (state.mapId !== mapId) presence.detach()
    if (params) return presence.detach
    params = { channel: 'MapPresenceChannel', map_id: mapId, client: clientId }
    set({ ...empty, mapId })
    leaveChannel = subscribe(params, {
      received,
      connected: () => { set({ live: true }); sayHere() },
      disconnected: () => set({ live: false }),
      rejected: () => presence.detach(),
    })
    heartbeat = setInterval(() => {
      sayHere()
      const kept = forgetSilent(state, Date.now())
      if (kept !== state) set({ peers: kept.peers, watchers: kept.watchers })
    }, HEARTBEAT_MS)
    return presence.detach
  },

  detach() {
    leaveChannel?.()
    leaveChannel = null
    params = null
    if (heartbeat) clearInterval(heartbeat)
    if (replyTimer) clearTimeout(replyTimer)
    heartbeat = replyTimer = null
    selectedId = null
    lastView = null
    set(empty)
  },

  /** The element opened on the phone: the website rings it with this person's colour. */
  select(id: number | null) {
    if (id === selectedId) return
    selectedId = id
    sayHere()
  },

  /** Where the map looks, once a gesture ends; sent only when someone follows. */
  moved(center: Position, zoom: number, bearing: number, pitch: number) {
    lastView = viewOf(center, zoom, bearing, pitch)
    if (params && state.watchers.length > 0) perform(params, 'move', { view: lastView })
  },

  /** « Regarde ici » from someone on the website. */
  onLook(listener: (look: Look) => void) {
    lookListeners.add(listener)
    return () => { lookListeners.delete(listener) }
  },
}

export function usePresence(): PresenceSnapshot {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => state)
}
