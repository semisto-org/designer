import { useSyncExternalStore } from 'react'
import { chosenInterface, chosenLevel, type EditorInterface, type StudioLevel } from './interface'
import type { SunSeason } from './sun'

const INTERFACE_KEY = 'designer:interface'
const LEVEL_KEY = 'designer:studio:level'
const PIN_KEY = 'designer:studio:pin'
const SHEETS_KEY = 'designer:studio:sheets'
const DRAWER_KEY = 'designer:studio:drawer-seen'

/** What the hand holds from the crate: a plant to put down, then to name (`featureId`: one already down, to name or to change). */
export type PlantInHand = { size: 'tree' | 'shrub'; at: [number, number] | null; featureId?: number }

type State = {
  /** True while the studio dresses this editor (map/studio/Studio mounted). */
  on: boolean
  level: StudioLevel
  /** The drawer of the workshop, with every sheet. */
  drawerOpen: boolean
  /** « Autre chose… »: the finder. */
  finderOpen: boolean
  /** The crate's compartment that is open (water, corner), or null. */
  compartment: 'water' | 'corner' | null
  /** « Dehors »: what to go and see. */
  outsideOpen: boolean
  plant: PlantInHand | null
  /** The sun held at an hour of a season, or null while it rests. */
  sun: { minutes: number; season: SunSeason } | null
  /** A sheet kept open on the left while another one opens on the right (workshop). */
  pinned: string | null
  /** The element whose full sheet was asked for (« Tout savoir »). */
  detailId: number | null
  /** Bumped each time a place to go and see is noted: « Dehors » reads its list again. */
  outings: number
  /** The sheets opened last, the most recent first: one click away on the bench. */
  recent: string[]
}

let state: State = {
  on: false, level: 'simple', drawerOpen: false, finderOpen: false, compartment: null, outsideOpen: false,
  plant: null, sun: null, pinned: null, detailId: null, outings: 0, recent: [],
}
const listeners = new Set<() => void>()

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Private mode or blocked storage: the choice lasts for this visit only.
  }
}

export const studioStore = {
  get: () => state,
  set(patch: Partial<State>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}

export function useStudio<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(studioStore.subscribe, () => pick(state), () => pick(state))
}

/** The studio dresses the editor; `simple` and `workshop` tell its level apart (null in the classic interface). */
export const useStudioLevel = (): StudioLevel | null => useStudio((s) => (s.on ? s.level : null))

/** The interface to open the editor with; `?interface=` in the address is remembered, then leaves it. */
export function initInterface(admin: boolean): EditorInterface {
  if (typeof window === 'undefined') return 'classic'
  const url = new URL(window.location.href)
  const asked = url.searchParams.get('interface')
  const chosen = chosenInterface(asked, read(INTERFACE_KEY), admin)
  if (asked != null) {
    if (asked === chosen) write(INTERFACE_KEY, chosen)
    url.searchParams.delete('interface')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }
  return chosen
}

/** Someone who has worn the studio on this browser finds the way back to it, whoever they are. */
export const knowsStudio = () => read(INTERFACE_KEY) != null

export const rememberInterface = (value: EditorInterface) => write(INTERFACE_KEY, value)

/** Opens the studio on a map: at rest, at the level this browser remembers. */
export function enterStudio(professional: boolean, workshopAsked: boolean) {
  studioStore.set({
    on: true, level: workshopAsked ? 'workshop' : chosenLevel(read(LEVEL_KEY), professional),
    drawerOpen: false, finderOpen: false, compartment: null, outsideOpen: false, plant: null, sun: null, pinned: read(PIN_KEY) || null, detailId: null,
    recent: (read(SHEETS_KEY) ?? '').split(',').filter(Boolean),
  })
}

/** Keeps a sheet open on the left, also the next time (workshop); null lets it go. */
export function pin(id: string | null) {
  write(PIN_KEY, id ?? '')
  studioStore.set({ pinned: id })
}

export function opened(id: string) {
  if (state.recent[0] === id) return
  // One already on the bench keeps its place: buttons do not move under the hand.
  const recent = state.recent.includes(id) ? state.recent : [id, ...state.recent].slice(0, 5)
  write(SHEETS_KEY, recent.join())
  studioStore.set({ recent })
}

export const leaveStudio = () => studioStore.set({ on: false, sun: null, plant: null })

export function setLevel(level: StudioLevel) {
  write(LEVEL_KEY, level)
  // The first time, the workshop shows what its drawer holds, unless that would hide the land (an upright tablet).
  const drawerOpen = level === 'workshop' && window.innerWidth >= 1100 && read(DRAWER_KEY) == null
  if (drawerOpen) write(DRAWER_KEY, '1')
  studioStore.set({ level, drawerOpen, compartment: null, finderOpen: false, outsideOpen: false })
}

/** One thing open at a time over the land: opening one closes the others. */
export function openOnly(patch: Partial<Pick<State, 'drawerOpen' | 'finderOpen' | 'compartment' | 'outsideOpen'>>) {
  studioStore.set({ drawerOpen: false, finderOpen: false, compartment: null, outsideOpen: false, ...patch })
}
