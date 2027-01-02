import { useEffect, useRef } from 'react'
import { cable } from '@/lib/cable'

export type ActivityScope = 'photos' | 'documents' | 'palette' | 'offer' | 'tasks' | 'project' | 'implementation' | 'time' | 'finances' | 'forms' | 'sketches' | 'variants'

export interface ActivityMessage {
  scope: ActivityScope
  /** The record: « map_photo », « photo_album », « map_document », « palette_item », « offer », « offer_version », « task », « task_list ». */
  type: string
  action: 'create' | 'update' | 'destroy'
  id: number
  actorId: number | null
}

/** What changed on a shelf since the last call, gathered over a short pause. */
export interface ActivityBatch {
  /** Every change, ours included (made from another tab or the phone). */
  changes: ActivityMessage[]
  /** The ones made by someone else (another person, the AI, a job): worth a word. */
  others: ActivityMessage[]
  /** True when the tab came back after a cut and may have missed anything. */
  reconnected: boolean
}

const PAUSE_MS = 400

/**
 * Live shelves of a map (MapActivityChannel): calls `onChange` when photos,
 * documents or the palette changed, after a short pause so a batch of
 * forty photos reloads the page once. Our own changes count too (made from
 * the phone or another tab); after a reconnection the tab catches up on
 * whatever it missed.
 */
export function useMapActivity(mapId: number, scope: ActivityScope, userId: number | null | undefined, onChange: (batch: ActivityBatch) => void) {
  const latest = useRef({ onChange, userId })
  latest.current = { onChange, userId }

  useEffect(() => {
    let timer: number | undefined
    let pending: ActivityBatch = { changes: [], others: [], reconnected: false }
    let connectedOnce = false
    const flush = () => {
      const batch = pending
      pending = { changes: [], others: [], reconnected: false }
      if (batch.changes.length || batch.reconnected) latest.current.onChange(batch)
    }
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(flush, PAUSE_MS)
    }
    const subscription = cable().subscriptions.create(
      { channel: 'MapActivityChannel', map_id: mapId },
      {
        connected: () => {
          if (connectedOnce) {
            pending.reconnected = true
            later()
          }
          connectedOnce = true
        },
        received: (message: ActivityMessage) => {
          if (message.scope !== scope) return
          pending.changes.push(message)
          if (message.actorId == null || message.actorId !== latest.current.userId) pending.others.push(message)
          later()
        },
      },
    )
    return () => {
      window.clearTimeout(timer)
      subscription.unsubscribe()
    }
  }, [mapId, scope])
}

/** How many distinct records of that type others added. */
export function addedCount(batch: ActivityBatch, type: string): number {
  return new Set(batch.others.filter((m) => m.action === 'create' && m.type === type).map((m) => m.id)).size
}

/**
 * Calls `onChange` (after a short pause) when elements of the map change,
 * from MapFeaturesChannel: the palette page counts the plants placed on the
 * map. `layer` keeps only that layer's changes (a removal always counts);
 * null: every element.
 */
export function useMapFeatureChanges(mapId: number, layer: string | null, onChange: () => void) {
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => {
    let timer: number | undefined
    let connectedOnce = false
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => latest.current(), PAUSE_MS)
    }
    const subscription = cable().subscriptions.create(
      { channel: 'MapFeaturesChannel', map_id: mapId },
      {
        connected: () => {
          if (connectedOnce) later()
          connectedOnce = true
        },
        received: (message: { action: string; feature: { properties: { layer: string } } | null }) => {
          if (layer == null || message.action === 'remove' || message.feature?.properties.layer === layer) later()
        },
      },
    )
    return () => {
      window.clearTimeout(timer)
      subscription.unsubscribe()
    }
  }, [mapId, layer])
}
