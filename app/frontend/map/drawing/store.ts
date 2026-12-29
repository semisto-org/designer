import { useSyncExternalStore } from 'react'
import type { PointTool } from '@/map/editor/draw'

/**
 * Small shared state of the drawing tools: which design layers, kinds of
 * elements and plant strata are hidden (per viewer and per map, kept in
 * localStorage), which tool is open and the
 * feature whose shape is being edited. Shared by the toolbar, the
 * inspector section, the layers panel and the exports.
 */
export type DrawingTool = 'draw' | 'zone' | 'bubble' | 'measure' | 'sketch' | 'lasso' | 'shape' | null

export type DrawingState = {
  mapId: number | null
  hiddenLayers: string[]
  /** Kinds of elements hidden on their own (« mare », « haie »…), their layer staying shown. */
  hiddenKinds: string[]
  /** Plant strata hidden (`unknown`: plants whose strata is not known). */
  hiddenStrata: string[]
  /** Markers of the « Sol » module hidden here: `bioindicators`, `samples`. */
  hiddenSoil: string[]
  /** Names written on the map (plants, zones, elements) hidden: they show on hover only. */
  labelsHidden: boolean
  /** Plant crowns and their shade hidden: the plants as points only, to place them over a drone view. */
  crownsHidden: boolean
  tool: DrawingTool
  shapeEditId: number | null
  /** Where the edit was asked from, and goes back to once done: a plant's card or the inspector. */
  shapeEditFrom: 'peek' | 'inspector'
  /** The tool the edit starts with: `extend` for « Continuer le tracé ». */
  shapeEditTool: PointTool
  /**
   * One tag shown on its own (« Flux récolte »…): elements carrying it, and
   * those with no tag at all; null: every element. Set in « Calques », kept
   * by « Présenter » steps. Project variants are map/variants.
   */
  shownTag: string | null
  /** The design layer the element picker opens on, set by whoever opened it (a tracing sheet); null: the last one used. */
  pickerLayer: string | null
  /** The family the element picker shows, and the element last chosen there: it opens again where one left it. */
  pickerFamily: string | null
  pickerKind: string | null
  /** An element to draw at once, asked from outside the toolbar (the studio's crate): the toolbar takes it and clears it. */
  request: { kind: string; planned: boolean } | null
}

let state: DrawingState = { mapId: null, hiddenLayers: [], hiddenKinds: [], hiddenStrata: [], hiddenSoil: [], labelsHidden: false, crownsHidden: false, tool: null, shapeEditId: null, shapeEditFrom: 'inspector', shapeEditTool: 'move', shownTag: null, pickerLayer: null, pickerFamily: null, pickerKind: null, request: null }
const listeners = new Set<() => void>()

export const drawingStore = {
  get: () => state,
  set(patch: Partial<DrawingState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}

export function useDrawingState<T>(select: (s: DrawingState) => T): T {
  return useSyncExternalStore(drawingStore.subscribe, () => select(state))
}

type HiddenList = 'layers' | 'kinds' | 'strata' | 'soil'
const storageKey = (mapId: number, list: HiddenList = 'layers') => `designer:map:${mapId}:hidden-${list}`
// The former « Version » picker's key: the tag a viewer chose stays chosen.
const shownTagKey = (mapId: number) => `designer:map:${mapId}:version`
const labelsKey = (mapId: number) => `designer:map:${mapId}:labels-hidden`
const crownsKey = (mapId: number) => `designer:map:${mapId}:crowns-hidden`

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(key, '1')
    else window.localStorage.removeItem(key)
  } catch {
    // Private mode or blocked storage: the choice lasts for this visit only.
  }
}

function readLabelsHidden(mapId: number): boolean {
  return readFlag(labelsKey(mapId))
}

function readList(mapId: number, list: HiddenList): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey(mapId, list)) ?? '[]')
    return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function writeList(list: HiddenList, values: string[]) {
  if (state.mapId == null) return
  try {
    window.localStorage.setItem(storageKey(state.mapId, list), JSON.stringify(values))
  } catch {
    // Private mode or blocked storage: the choice lasts for this visit only.
  }
}

/** Loads the hidden layers, kinds, strata and soil markers remembered for this map (if storage allows). */
export function initDrawingState(mapId: number) {
  if (state.mapId === mapId) return
  const hidden = readList(mapId, 'layers')
  let shownTag: string | null = null
  try {
    shownTag = window.localStorage.getItem(shownTagKey(mapId)) || null
  } catch {
    shownTag = null
  }
  drawingStore.set({
    mapId, hiddenLayers: hidden, hiddenKinds: readList(mapId, 'kinds'), hiddenStrata: readList(mapId, 'strata'), hiddenSoil: readList(mapId, 'soil'),
    labelsHidden: readLabelsHidden(mapId), crownsHidden: readFlag(crownsKey(mapId)), tool: null, shapeEditId: null, shownTag, pickerLayer: null, pickerFamily: null, pickerKind: null,
  })
}

/** Shows one tag on its own (null: every element); remembered per map. */
export function setShownTag(tag: string | null) {
  drawingStore.set({ shownTag: tag })
  if (state.mapId == null) return
  try {
    if (tag) window.localStorage.setItem(shownTagKey(state.mapId), tag)
    else window.localStorage.removeItem(shownTagKey(state.mapId))
  } catch {
    // Private mode or blocked storage: the choice lasts for this visit only.
  }
}

export function setHiddenLayers(hidden: string[]) {
  drawingStore.set({ hiddenLayers: hidden })
  writeList('layers', hidden)
}

export function setHiddenKinds(kinds: string[]) {
  drawingStore.set({ hiddenKinds: kinds })
  writeList('kinds', kinds)
}

export function setHiddenStrata(strata: string[]) {
  drawingStore.set({ hiddenStrata: strata })
  writeList('strata', strata)
}

export function setHiddenSoil(soil: string[]) {
  drawingStore.set({ hiddenSoil: soil })
  writeList('soil', soil)
}

/** Hides the names written on the map (they then show on hover only), or shows them again; remembered per map. */
export function setLabelsHidden(labelsHidden: boolean) {
  drawingStore.set({ labelsHidden })
  if (state.mapId == null) return
  try {
    if (labelsHidden) window.localStorage.setItem(labelsKey(state.mapId), '1')
    else window.localStorage.removeItem(labelsKey(state.mapId))
  } catch {
    // Private mode or blocked storage: the choice lasts for this visit only.
  }
}

/** Hides the plant crowns and their shade (points only, to place plants over a drone view), or shows them again; remembered per map. */
export function setCrownsHidden(crownsHidden: boolean) {
  drawingStore.set({ crownsHidden })
  if (state.mapId != null) writeFlag(crownsKey(state.mapId), crownsHidden)
}

/** Adds or removes one value of a hidden list. */
export const toggled = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

/** Before drawing an element: its layer and its kind show again, so one sees what one draws. */
export function revealForDrawing(layer: string, kind?: string) {
  const { hiddenLayers, hiddenKinds } = drawingStore.get()
  if (hiddenLayers.includes(layer)) setHiddenLayers(hiddenLayers.filter((l) => l !== layer))
  if (kind && hiddenKinds.includes(kind)) setHiddenKinds(hiddenKinds.filter((k) => k !== kind))
}

/** « Tout afficher »: every layer, kind, strata, soil marker and name again. */
export function showEverything() {
  setLabelsHidden(false)
  setCrownsHidden(false)
  setHiddenLayers([])
  setHiddenKinds([])
  setHiddenStrata([])
  setHiddenSoil([])
  setShownTag(null)
}

/** Asks the drawing toolbar to draw one element of the library, without opening the library. */
export const requestElement = (kind: string, planned: boolean) => drawingStore.set({ request: { kind, planned } })

/** Asks the drawing toolbar to let the user reshape a feature. */
export function startShapeEdit(featureId: number, from: 'peek' | 'inspector' = 'inspector', pointTool: PointTool = 'move') {
  drawingStore.set({ tool: 'shape', shapeEditId: featureId, shapeEditFrom: from, shapeEditTool: pointTool })
}
