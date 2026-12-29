import { useSyncExternalStore } from 'react'
import { chosenInterface, chosenLevel, type EditorInterface, type StudioLevel } from './interface'
import type { SunSeason } from './sun'

const INTERFACE_KEY = 'designer:interface'
const LEVEL_KEY = 'designer:studio:level'

/** What the hand holds from the crate: a plant to put down, then to name. */
export type PlantInHand = { size: 'tree' | 'shrub'; at: [number, number] | null }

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
}

let state: State = {
  on: false, level: 'simple', drawerOpen: false, finderOpen: false, compartment: null, outsideOpen: false,
  plant: null, sun: null, pinned: null, detailId: null, outings: 0,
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

export const rememberInterface = (value: EditorInterface) => write(INTERFACE_KEY, value)

/** Opens the studio on a map: at rest, at the level this browser remembers. */
export function enterStudio(professional: boolean, workshopAsked: boolean) {
  studioStore.set({
    on: true, level: workshopAsked ? 'workshop' : chosenLevel(read(LEVEL_KEY), professional),
    drawerOpen: false, finderOpen: false, compartment: null, outsideOpen: false, plant: null, sun: null, pinned: null, detailId: null,
  })
}

export const leaveStudio = () => studioStore.set({ on: false, sun: null, plant: null })

export function setLevel(level: StudioLevel) {
  write(LEVEL_KEY, level)
  // The workshop shows what its drawer holds, unless the drawer would hide the land (an upright tablet).
  // Back to simple: the second sheet goes, what was drawn stays.
  studioStore.set({ level, drawerOpen: level === 'workshop' && window.innerWidth >= 1100, compartment: null, finderOpen: false, outsideOpen: false, ...(level === 'simple' ? { pinned: null } : {}) })
}

/** One thing open at a time over the land: opening one closes the others. */
export function openOnly(patch: Partial<Pick<State, 'drawerOpen' | 'finderOpen' | 'compartment' | 'outsideOpen'>>) {
  studioStore.set({ drawerOpen: false, finderOpen: false, compartment: null, outsideOpen: false, ...patch })
}
