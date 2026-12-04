import { useSyncExternalStore } from 'react'
import { api } from '@/lib/api'
import { BRUSH_KEYS, INKS, type Brush } from './stroke.ts'

/**
 * « Calques de croquis »: the named sheets of ink of the open map, and the
 * pen as this person left it (brush, ink, width, sheet in use). Names,
 * order and opacity are shared by everyone on the map (SketchLayer on the
 * server); which sheets are hidden is this viewer's own, in their browser,
 * like the other « Calques ».
 */
export type SketchLayer = { id: number; name: string; position: number; opacity: number; createdById: number | null; sketches: number }

type Pen = { brush: Brush; ink: string; size: number }

type State = {
  mapId: number | null
  layers: SketchLayer[]
  loaded: boolean
  /** The sheet the next stroke goes on. */
  activeId: number | null
  hidden: number[]
  pen: Pen
  /** Fingers draw too (no pencil, or a phone); otherwise they move the map. */
  fingerDraws: boolean
}

const DEFAULT_PEN: Pen = { brush: 'pencil', ink: INKS[0], size: 4 }

let state: State = { mapId: null, layers: [], loaded: false, activeId: null, hidden: [], pen: DEFAULT_PEN, fingerDraws: false }
const listeners = new Set<() => void>()

function emit(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
  persist()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSketchLayers<T>(pick: (state: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state))
}

export const sketchLayersState = () => state

const storageKey = (mapId: number) => `designer:map:${mapId}:ink`
const PEN_KEY = 'designer:ink:pen'

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function persist() {
  if (state.mapId == null) return
  try {
    window.localStorage.setItem(storageKey(state.mapId), JSON.stringify({ hidden: state.hidden, activeId: state.activeId }))
    window.localStorage.setItem(PEN_KEY, JSON.stringify({ ...state.pen, fingerDraws: state.fingerDraws }))
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}

const base = (mapId: number) => `/maps/${mapId}/sketch_layers`
type Response = { sketchLayer?: SketchLayer; sketchLayers: SketchLayer[] }

function settle(layers: SketchLayer[], activeId = state.activeId) {
  const ids = new Set(layers.map((l) => l.id))
  emit({
    layers,
    loaded: true,
    activeId: activeId != null && ids.has(activeId) ? activeId : (layers[layers.length - 1]?.id ?? null),
    hidden: state.hidden.filter((id) => ids.has(id)),
  })
}

export const sketchLayers = {
  async load(mapId: number) {
    if (state.mapId !== mapId) {
      const saved = read<{ hidden?: number[]; activeId?: number | null }>(storageKey(mapId))
      const pen = read<Pen & { fingerDraws?: boolean }>(PEN_KEY)
      state = {
        ...state,
        mapId,
        layers: [],
        loaded: false,
        hidden: Array.isArray(saved?.hidden) ? saved.hidden.filter(Number.isInteger) : [],
        activeId: saved?.activeId ?? null,
        pen: pen && BRUSH_KEYS.includes(pen.brush) && INKS.includes(pen.ink) && Number.isFinite(pen.size) ? { brush: pen.brush, ink: pen.ink, size: pen.size } : DEFAULT_PEN,
        fingerDraws: pen?.fingerDraws === true,
      }
      emit({})
    }
    try {
      const data = await api<Response>(base(mapId))
      if (state.mapId === mapId) settle(data.sketchLayers)
    } catch {
      if (state.mapId === mapId) emit({ loaded: true })
    }
  },

  async create(name: string): Promise<SketchLayer | null> {
    if (state.mapId == null) return null
    const data = await api<Response>(base(state.mapId), { method: 'POST', body: { sketch_layer: { name } } })
    settle(data.sketchLayers, data.sketchLayer?.id ?? state.activeId)
    return data.sketchLayer ?? null
  },

  async update(id: number, patch: Partial<Pick<SketchLayer, 'name' | 'opacity' | 'position'>>) {
    if (state.mapId == null) return
    // At once on this screen; the answer brings everyone's truth back.
    emit({ layers: state.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) })
    const data = await api<Response>(`${base(state.mapId)}/${id}`, { method: 'PATCH', body: { sketch_layer: patch } })
    settle(data.sketchLayers)
  },

  async remove(id: number) {
    if (state.mapId == null) return
    const data = await api<Response>(`${base(state.mapId)}/${id}`, { method: 'DELETE' })
    settle(data.sketchLayers)
  },

  setActive(id: number | null) {
    emit({ activeId: id, hidden: id == null ? state.hidden : state.hidden.filter((h) => h !== id) })
  },

  toggleHidden(id: number) {
    emit({ hidden: state.hidden.includes(id) ? state.hidden.filter((h) => h !== id) : [...state.hidden, id] })
  },

  setPen(pen: Partial<Pen>) {
    emit({ pen: { ...state.pen, ...pen } })
  },

  setFingerDraws(on: boolean) {
    emit({ fingerDraws: on })
  },
}

/** The sketches (feature ids) of the sheets this viewer hides. */
export function hiddenSketchIds(features: { properties: Record<string, unknown> }[], hidden: number[]): number[] {
  if (hidden.length === 0) return []
  const set = new Set(hidden)
  return features
    .filter((f) => f.properties.kind === 'sketch' && set.has(Number(f.properties.sketch_layer_id)))
    .map((f) => f.properties.id as number)
}
