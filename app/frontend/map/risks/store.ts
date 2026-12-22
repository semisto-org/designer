import { useSyncExternalStore } from 'react'
import { api } from '@/lib/api'

export type RiskKind = 'fire' | 'frost' | 'wind' | 'rain' | 'power_line' | 'tree_fall' | 'chill'
export type RiskItem = {
  key: string
  kind: RiskKind
  severity: 'high' | 'watch'
  featureIds: number[]
  point: [number, number] | null
  title: string
  why: string
  todo: string
  /** Who went to look at it (« J'ai vu »), null while it is still to look at. */
  seen: RiskSeen | null
}
export type RiskSeen = { at: string; by: string | null }
export type RisksData = { items: RiskItem[]; counts: Partial<Record<RiskKind, number>>; networks: boolean }

/** The pictogram of each kind, from the drawing icons (map/drawing/icons). */
export const RISK_ICONS: Record<RiskKind, string> = {
  fire: 'flame', frost: 'thermometer-snowflake', wind: 'wind', rain: 'cloud-rain', power_line: 'zap', tree_fall: 'tree-deciduous', chill: 'thermometer-sun',
}
export const RISK_KINDS = Object.keys(RISK_ICONS) as RiskKind[]

/**
 * Shared by the « Risques extrêmes » panel, its pictograms on the map and
 * the risk section of the inspector: the map's risks (Risks::Assessment,
 * GET /maps/:id/risks), whether they and the « Périmètres de sécurité »
 * layer are drawn, and the risk last picked on the map.
 */
type State = {
  mapId: number | null
  networks: boolean
  data: RisksData | null
  loading: boolean
  failed: boolean
  /** Pictograms on the map, even with the panel closed. */
  showOnMap: boolean
  /** Fall circles and fire bands, at the size of the time strip's moment. */
  perimeters: boolean
  focusKey: string | null
}

const SHOW_KEY = 'designer.risks.showOnMap'
const PERIMETERS_KEY = 'designer.risks.perimeters'

function stored(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === 'true'
  } catch {
    return false
  }
}

function store(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // Private window: the choice lasts until the page is closed.
  }
}

let state: State = { mapId: null, networks: false, data: null, loading: false, failed: false, showOnMap: stored(SHOW_KEY), perimeters: stored(PERIMETERS_KEY), focusKey: null }
const listeners = new Set<() => void>()
let request = 0

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useRisks = (): State => useSyncExternalStore(subscribe, () => state)

export const risksActions = {
  /** Reads the risks again when the map, the drawing (`version`) or the networks shown changed. */
  async load(mapId: number, networks: boolean, force = false) {
    if (!force && state.mapId === mapId && state.networks === networks && (state.data || state.loading)) return
    const mine = ++request
    set({ mapId, networks, loading: true, failed: false, ...(state.mapId === mapId ? {} : { data: null, focusKey: null }) })
    try {
      const data = await api<RisksData>(`/maps/${mapId}/risks${networks ? '?networks=1' : ''}`)
      if (mine === request) set({ data, loading: false })
    } catch {
      if (mine === request) set({ loading: false, failed: true })
    }
  },
  /** « J'ai vu » on a risk, or back to look at again. Shown once the server kept it. */
  async setSeen(mapId: number, item: RiskItem, seen: boolean) {
    const path = `/maps/${mapId}/risk_check`
    const kept = seen
      ? (await api<{ seen: RiskSeen }>(path, { method: 'POST', body: { key: item.key, severity: item.severity, feature_ids: item.featureIds } })).seen
      : (await api(`${path}?key=${encodeURIComponent(item.key)}`, { method: 'DELETE' }), null)
    if (state.mapId !== mapId || !state.data) return
    set({ data: { ...state.data, items: state.data.items.map((other) => (other.key === item.key ? { ...other, seen: kept } : other)) } })
  },
  setShowOnMap(showOnMap: boolean) {
    store(SHOW_KEY, showOnMap)
    set({ showOnMap })
  },
  setPerimeters(perimeters: boolean) {
    store(PERIMETERS_KEY, perimeters)
    set({ perimeters })
  },
  focus(focusKey: string | null) {
    set({ focusKey })
  },
}

/** The risks that name a feature: its section in the inspector. */
export function risksOf(data: RisksData | null, featureId: number): RiskItem[] {
  return data ? data.items.filter((item) => item.featureIds.includes(featureId)) : []
}
