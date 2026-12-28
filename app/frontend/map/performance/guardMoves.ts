import * as Sentry from '@sentry/react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { MoveGuard } from '@/map/performance/moveGuard'

/**
 * Puts a MoveGuard on the map's `moveLayer`, whoever calls it, and tells
 * Sentry once per map which layer kept moving: that is a bug to fix, two
 * overlays disagreeing on the order (see map/layers/stack.ts for how to ask
 * for a place without causing the next `styledata`).
 */
export function guardMoves(map: MapLibreMap) {
  let reported = false
  const guard = new MoveGuard((id) => {
    if (reported) return
    reported = true
    Sentry.captureMessage('Map layers keep moving', {
      level: 'warning',
      fingerprint: ['map-layers-keep-moving'],
      extra: { layer: id, order: map.getLayersOrder() },
    })
  })
  const move = map.moveLayer.bind(map)
  map.moveLayer = (id, beforeId) => (guard.allows(id, performance.now()) ? move(id, beforeId) : map)
}
