import { usePage } from '@inertiajs/react'
import { useEditor } from '@/map/editor/EditorContext'
import type { SharedProps } from '@/types'
import { useLiveFeatures } from './liveFeatures'

/** Real-time co-editing on the map (liveFeatures.ts); the 3D view does the same on its own page. */
export default function LiveSync() {
  const editor = useEditor()
  useLiveFeatures(editor.map.id, usePage<SharedProps>().props.currentUser?.id ?? null, editor)
  return null
}
