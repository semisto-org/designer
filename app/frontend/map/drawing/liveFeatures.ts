import { useEffect, useRef } from 'react'
import { api } from '@/lib/api'
import { cable } from '@/lib/cable'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import type { FeatureBroadcast } from '@/types/drawing'
import { catchUp } from './catchUp'

/** A tab hidden longer than this may have been frozen by the browser: it catches up when shown again. */
const HIDDEN_CATCH_UP_MS = 15_000

/** Where the changes go: the map's editor, or the 3D view's page. */
export type LivePlan = {
  features: MapFeature[]
  selectedId: number | null
  upsertFeatures: (features: MapFeature[]) => void
  removeFeatures: (ids: number[]) => void
  notify: (message: string) => void
  /** Someone else's change to the element whose sheet is open. True: the page said it its own way (the 3D names who, and what). */
  heard?: (message: FeatureBroadcast, current: MapFeature) => boolean
  /** An element that was not there comes, and who brought it. */
  came?: (feature: MapFeature, actorId: number | null) => void
}

/**
 * Real-time co-editing: applies the feature changes other people make on
 * this map (MapFeaturesChannel). A change is applied only when it is newer
 * than the local copy (lock_version), so our own echoes are ignored.
 *
 * Changes made while this tab was not listening (connection cut, laptop
 * asleep, a background tab frozen during a video call) are never sent
 * again: the tab reads the features anew when it reconnects or is shown
 * again after a while, and applies what it missed.
 */
export function useLiveFeatures(mapId: number, userId: number | null, plan: LivePlan) {
  const latest = useRef({ plan, userId })
  latest.current = { plan, userId }

  useEffect(() => {
    let connectedOnce = false
    let hiddenAt: number | null = null
    let running = false
    const resync = async () => {
      if (running) return
      running = true
      try {
        const before = new Set(latest.current.plan.features.map((f) => f.properties.id))
        const data = await api<{ features: MapFeature[] }>(`/maps/${mapId}/features`)
        const plan = latest.current.plan
        const { upserts, removals } = catchUp(plan.features, data.features, before)
        if (upserts.length) plan.upsertFeatures(upserts)
        if (removals.length) plan.removeFeatures(removals)
        const count = upserts.length + removals.length
        if (count) plan.notify(t('drawing.live.caught_up', { count }))
      } catch {
        // Offline still: the next reconnection tries again.
      } finally {
        running = false
      }
    }
    const subscription = cable().subscriptions.create(
      { channel: 'MapFeaturesChannel', map_id: mapId },
      {
        connected: () => {
          // Back after a cut: catch up on what was drawn meanwhile.
          if (connectedOnce) void resync()
          connectedOnce = true
        },
        received: (message: FeatureBroadcast) => apply(latest.current.plan, message, latest.current.userId),
      },
    )
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
      } else if (hiddenAt != null) {
        if (Date.now() - hiddenAt >= HIDDEN_CATCH_UP_MS) void resync()
        hiddenAt = null
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      subscription.unsubscribe()
    }
  }, [mapId])
}

function apply(plan: LivePlan, message: FeatureBroadcast, userId: number | null) {
  const current = plan.features.find((f) => f.properties.id === message.id)
  const others = plan.selectedId === message.id && message.actorId !== userId
  const said = others && current ? plan.heard?.(message, current) ?? false : false
  if (message.action === 'upsert') {
    if (current && current.properties.lockVersion >= message.feature.properties.lockVersion) return
    if (!current) plan.came?.(message.feature, message.actorId)
    plan.upsertFeatures([message.feature])
    // Our own change can echo back before its response, too.
    if (current && others && !said) plan.notify(t('drawing.live.changed_selected'))
  } else if (current) {
    plan.removeFeatures([message.id])
    // Our own deletion can echo back before its response: no « someone else » then.
    if (others && !said) plan.notify(t('drawing.live.removed_selected'))
  }
}
