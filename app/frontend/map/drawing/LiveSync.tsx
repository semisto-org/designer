import { usePage } from '@inertiajs/react'
import { useEffect, useRef } from 'react'
import { api } from '@/lib/api'
import { cable } from '@/lib/cable'
import { t } from '@/lib/i18n'
import { useEditor, type Editor } from '@/map/editor/EditorContext'
import type { SharedProps } from '@/types'
import type { FeatureBroadcast } from '@/types/drawing'
import type { MapFeature } from '@/types'
import { catchUp } from './catchUp'

/** A tab hidden longer than this may have been frozen by the browser: it catches up when shown again. */
const HIDDEN_CATCH_UP_MS = 15_000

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
export default function LiveSync() {
  const editor = useEditor()
  const userId = usePage<SharedProps>().props.currentUser?.id ?? null
  const latest = useRef({ editor, userId })
  latest.current = { editor, userId }
  const mapId = editor.map.id

  useEffect(() => {
    let connectedOnce = false
    let hiddenAt: number | null = null
    let running = false
    const resync = async () => {
      if (running) return
      running = true
      try {
        const before = new Set(latest.current.editor.features.map((f) => f.properties.id))
        const data = await api<{ features: MapFeature[] }>(`/maps/${mapId}/features`)
        const editor = latest.current.editor
        const { upserts, removals } = catchUp(editor.features, data.features, before)
        if (upserts.length) editor.upsertFeatures(upserts)
        if (removals.length) editor.removeFeatures(removals)
        const count = upserts.length + removals.length
        if (count) editor.notify(t('drawing.live.caught_up', { count }))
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
        received: (message: FeatureBroadcast) => apply(latest.current.editor, message, latest.current.userId),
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

  return null
}

function apply(editor: Editor, message: FeatureBroadcast, userId: number | null) {
  const current = editor.features.find((f) => f.properties.id === message.id)
  if (message.action === 'upsert') {
    if (current && current.properties.lockVersion >= message.feature.properties.lockVersion) return
    editor.upsertFeatures([message.feature])
    // Our own change can echo back before its response, too.
    if (current && editor.selectedId === message.id && message.actorId !== userId) editor.notify(t('drawing.live.changed_selected'))
  } else if (current) {
    editor.removeFeatures([message.id])
    // Our own deletion can echo back before its response: no « someone else » then.
    if (editor.selectedId === message.id && message.actorId !== userId) editor.notify(t('drawing.live.removed_selected'))
  }
}
