import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { PresenceAvatars } from './PresenceAvatars'

/** Header of the map editor: the faces of the people on this map right now. */
export default function EditorPresence() {
  const editor = useEditor()
  return (
    <PresenceAvatars
      mapId={editor.map.id}
      page="map"
      menuAlign="left"
      selectedName={(peer) => {
        const feature = peer.selectedId == null ? null : editor.features.find((f) => f.properties.id === peer.selectedId)
        if (!feature) return null
        const name = feature.properties.name || t(`editor.kinds.${feature.properties.kind}`)
        return t('live.presence.editing', { name })
      }}
    />
  )
}
