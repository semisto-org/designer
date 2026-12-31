import { useSyncExternalStore } from 'react'
import type { Subscription } from '@rails/actioncable'
import { cable } from '@/lib/cable'

/**
 * Who is on this map right now (MapPresenceChannel), for people working
 * together on a video call: their faces in the header, the element they
 * selected, « Suivre sa vue » and, on demand, their cursor. Nothing is
 * stored on the server: each tab says where it is every few seconds, and a
 * tab we no longer hear from is forgotten.
 */
export interface PresenceUser { id: number; name: string; avatarUrl?: string | null }

export interface MapView { center: [number, number]; zoom: number; bearing: number; pitch: number }

/** When the 3D shows the garden: the year of the plan, the season. */
export interface Moment { year: number; season: 'winter' | 'spring' | 'summer' | 'autumn' }

export interface Peer {
  client: string
  user: PresenceUser
  page: string
  selectedId: number | null
  focus: string | null
  /** « phone » when they are on the phone app, out on the terrain. */
  device: 'phone' | null
  seenAt: number
  view: MapView | null
  moment: Moment | null
  cursor: [number, number] | null
  cursorAt: number
}

interface State {
  mapId: number | null
  page: string | null
  peers: Peer[]
  /** The tab whose view this one follows. */
  following: string | null
  /** The tabs whose cursor this one shows. */
  cursors: string[]
  /** What the others asked of this tab: its view, its cursor. */
  watchers: Record<string, { view: boolean; cursor: boolean }>
  /** The live connection: false while it is cut (Wi-Fi, sleep), null before the first one. */
  online: boolean | null
}

/** Soft tones, one per person (by their id), the same in every tab. */
export const PRESENCE_COLORS = ['#5b7fa6', '#d08b3a', '#9a7fb8', '#4f8f86', '#c48a96', '#8b5e3c', '#c9b03a', '#7fa650']
export const colorFor = (userId: number) => PRESENCE_COLORS[Math.abs(userId) % PRESENCE_COLORS.length]

const HEARTBEAT_MS = 15_000
const FORGET_MS = 45_000

export const clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

let state: State = { mapId: null, page: null, peers: [], following: null, cursors: [], watchers: {}, online: null }
const listeners = new Set<() => void>()
const moveListeners = new Set<(peer: Peer) => void>()
let subscription: Subscription | null = null
let heartbeat: number | undefined
let here: { selectedId: number | null; focus: string | null } = { selectedId: null, focus: null }
let replyTimer: number | undefined
let myUserId: number | null = null
let joins = 0
// The person followed while their tab reloads: their next tab is followed again.
let lost: { userId: number; until: number } | null = null
const LOST_MS = 30_000

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function usePresence(): State {
  return useSyncExternalStore(subscribe, () => state)
}

export function getPresence(): State {
  return state
}

const focusListeners = new Set<(focus: string | null) => void>()

/**
 * « Suivre » off the map: called with what the followed person opened on
 * this same page (a task, a species, a section), so the page opens it too.
 */
export function onFollowFocus(listener: (focus: string | null) => void) {
  focusListeners.add(listener)
  return () => {
    focusListeners.delete(listener)
  }
}

/** Opens the folds an element waits in, so that it can be brought on screen. */
export function unfold(element: Element) {
  for (let fold = element.closest('details'); fold; fold = fold.parentElement?.closest('details') ?? null) fold.open = true
}

/** Tells the page's listeners, then brings the row on screen. */
export function showFollowedFocus(focus: string | null) {
  focusListeners.forEach((listener) => listener(focus))
  if (!focus) return
  window.setTimeout(() => {
    const row = document.querySelector(`[data-presence="${CSS.escape(focus)}"]`)
    if (!row) return
    unfold(row)
    row.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, 150)
}

/** Called with a followed tab's view or cursor as it moves. */
export function onPeerMove(listener: (peer: Peer) => void) {
  moveListeners.add(listener)
  return () => {
    moveListeners.delete(listener)
  }
}

function perform(action: string, data: Record<string, unknown> = {}) {
  subscription?.perform(action, data)
}

function sayHere() {
  perform('here', { page: state.page, selectedId: here.selectedId, focus: here.focus })
}

/**
 * Joins the map's presence from a page (« map », « palette »…); returns how
 * to leave. Several parts of a page may join (the header's faces, the map's
 * overlay): the tab leaves when the last one does.
 */
export function joinPresence(mapId: number, page: string, userId: number): () => void {
  myUserId = userId
  if (state.mapId !== mapId) leave()
  joins += 1
  if (state.page !== page) {
    here = { selectedId: null, focus: null }
    set({ mapId, page })
  }
  if (!subscription) {
    subscription = cable().subscriptions.create(
      { channel: 'MapPresenceChannel', map_id: mapId, client: clientId },
      {
        connected() {
          set({ online: true })
          sayHere()
        },
        disconnected() {
          if (subscription) set({ online: false })
        },
        received,
      },
    )
    window.addEventListener('offline', wentOffline)
    window.addEventListener('online', cameBack)
    heartbeat = window.setInterval(() => {
      sayHere()
      forgetSilent()
    }, HEARTBEAT_MS)
  } else {
    sayHere()
  }
  return () => {
    joins -= 1
    // An Inertia visit to another view of the same map joins again at once:
    // leave only if nothing did.
    window.setTimeout(() => {
      if (joins === 0 && state.mapId === mapId) leave()
    }, 0)
  }
}

function wentOffline() {
  if (subscription) set({ online: false })
}

// The network is back: reconnect now rather than at Action Cable's next try.
function cameBack() {
  const { connection } = cable() as unknown as { connection: { isOpen(): boolean; reopen(): void } }
  if (connection.isOpen()) {
    set({ online: true })
    sayHere()
  } else {
    connection.reopen()
  }
}

function leave() {
  window.removeEventListener('offline', wentOffline)
  window.removeEventListener('online', cameBack)
  subscription?.unsubscribe()
  subscription = null
  window.clearInterval(heartbeat)
  set({ mapId: null, page: null, peers: [], following: null, cursors: [], watchers: {}, online: null })
}

/** Where this tab is: the element it selected, the row it opened. */
export function setHere(next: { selectedId?: number | null; focus?: string | null }) {
  const merged = { ...here, ...next }
  if (merged.selectedId === here.selectedId && merged.focus === here.focus) return
  here = merged
  sayHere()
}

/**
 * « Suivre » : this tab follows that tab (null stops) — its view on the
 * map, the views it goes to, what it opens there (useFollowAlong).
 */
export function follow(client: string | null) {
  if (client === null) lost = null
  const previous = state.following
  if (previous === client) return
  set({ following: client })
  if (previous) askFor(previous)
  if (client) askFor(client)
}

/** « Voir son curseur », on or off. */
export function toggleCursor(client: string) {
  const on = !state.cursors.includes(client)
  set({ cursors: on ? [...state.cursors, client] : state.cursors.filter((c) => c !== client) })
  askFor(client)
}

function askFor(client: string) {
  perform('watch', { target: client, view: state.following === client, cursor: state.cursors.includes(client) })
}

/** Sends this tab's view and cursor, only what someone asked for. */
export function sendMove(move: { view?: MapView; moment?: Moment; cursor?: [number, number] }) {
  const wanted = Object.values(state.watchers)
  const [view, moment] = wanted.some((w) => w.view) ? [move.view, move.moment] : []
  const cursor = wanted.some((w) => w.cursor) ? move.cursor : undefined
  if (view || moment || cursor) perform('move', { view, moment, cursor })
}

export function wants(what: 'view' | 'cursor'): boolean {
  return Object.values(state.watchers).some((w) => w[what])
}

export interface Look { client: string; user: PresenceUser; page: string; point: [number, number] | null; focus: string | null }
const lookListeners = new Set<(look: Look) => void>()

/** « Regarde ici » from someone else: a spot on the map or a row of a view. */
export function onLook(listener: (look: Look) => void) {
  lookListeners.add(listener)
  return () => {
    lookListeners.delete(listener)
  }
}

/** « Regarde ici » : points the others to a spot (`point`) or a row (`focus`) of this page. */
export function sendLook(look: { point?: [number, number]; focus?: string | null }) {
  perform('look', { page: state.page, point: look.point ?? null, focus: look.focus ?? null })
}

interface Message {
  type: 'here' | 'leave' | 'move' | 'watch' | 'look'
  point?: [number, number] | null
  client: string
  user: PresenceUser
  page?: string
  selectedId?: number | null
  focus?: string | null
  device?: 'phone' | null
  view?: MapView | null
  moment?: Moment | null
  cursor?: [number, number] | null
  target?: string
}

function received(message: Message) {
  if (message.client === clientId) return
  const now = Date.now()
  const known = state.peers.find((p) => p.client === message.client)
  switch (message.type) {
    case 'here': {
      const peer: Peer = {
        client: message.client, user: message.user, page: message.page ?? 'map',
        selectedId: message.selectedId ?? null, focus: message.focus ?? null, device: message.device === 'phone' ? 'phone' : null, seenAt: now,
        view: known?.view ?? null, moment: known?.moment ?? null, cursor: known?.cursor ?? null, cursorAt: known?.cursorAt ?? 0,
      }
      set({ peers: [...state.peers.filter((p) => p.client !== message.client), peer] })
      if (!known && lost && lost.userId === peer.user.id && now < lost.until) {
        lost = null
        follow(peer.client)
      }
      // Someone new: tell them we are here too, without everyone answering at once.
      if (!known) {
        window.clearTimeout(replyTimer)
        replyTimer = window.setTimeout(sayHere, 200 + Math.random() * 600)
      }
      break
    }
    case 'leave':
      forget([message.client])
      break
    case 'move': {
      if (!known) break
      const peer = {
        ...known, seenAt: now,
        view: message.view ?? known.view,
        moment: message.moment ?? known.moment,
        cursor: message.cursor ?? known.cursor,
        cursorAt: message.cursor ? now : known.cursorAt,
      }
      set({ peers: state.peers.map((p) => (p.client === peer.client ? peer : p)) })
      moveListeners.forEach((listener) => listener(peer))
      break
    }
    case 'look':
      lookListeners.forEach((listener) => listener({
        client: message.client, user: message.user, page: message.page ?? 'map', point: message.point ?? null, focus: message.focus ?? null,
      }))
      break
    case 'watch': {
      if (message.target !== clientId) break
      const watchers = { ...state.watchers }
      if (message.view || message.cursor) watchers[message.client] = { view: !!message.view, cursor: !!message.cursor }
      else delete watchers[message.client]
      set({ watchers })
      break
    }
  }
}

function forget(clients: string[]) {
  if (clients.length === 0) return
  const followed = state.following && clients.includes(state.following) ? state.peers.find((p) => p.client === state.following) : null
  if (followed) lost = { userId: followed.user.id, until: Date.now() + LOST_MS }
  const watchers = { ...state.watchers }
  clients.forEach((c) => delete watchers[c])
  set({
    peers: state.peers.filter((p) => !clients.includes(p.client)),
    following: state.following && clients.includes(state.following) ? null : state.following,
    cursors: state.cursors.filter((c) => !clients.includes(c)),
    watchers,
  })
}

function forgetSilent() {
  const now = Date.now()
  forget(state.peers.filter((p) => now - p.seenAt > FORGET_MS).map((p) => p.client))
}

/** Pages where the ground itself is seen: people there see each other's cursor and selection. */
export const onTerrain = (page: string) => page === 'map' || page === 'relief'

/** How close someone's page is to ours: the same, the same ground (the map and its 3D), another view. */
const nearness = (theirs: string, ours: string | null) => (theirs === ours ? 2 : ours != null && onTerrain(theirs) && onTerrain(ours) ? 1 : 0)

/**
 * The people to show: one face per person other than oneself (their tab
 * nearest to this page, then the most recent), the ones on the same page first.
 */
export function peopleOf(peers: Peer[], page: string | null): Peer[] {
  const byUser = new Map<number, Peer>()
  for (const peer of peers) {
    if (peer.user.id === myUserId) continue
    const kept = byUser.get(peer.user.id)
    const closer = kept ? nearness(peer.page, page) - nearness(kept.page, page) : 1
    if (!kept || closer > 0 || (kept.page === peer.page && peer.seenAt > kept.seenAt)) byUser.set(peer.user.id, peer)
  }
  return [...byUser.values()].sort((a, b) => Number(b.page === page) - Number(a.page === page) || a.user.name.localeCompare(b.user.name))
}

/** The page this tab was last on, across Inertia visits (see useFollowAlong). */
let lastPage: string | null = null
export function pageChanged(page: string): string | null {
  const previous = lastPage
  lastPage = page
  return previous
}
