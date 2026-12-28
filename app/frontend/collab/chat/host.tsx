import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { photoActions } from '@/map/photos/store'
import { geometryCenter } from '../geometry'
import { chatFeatureLabel, type Citable } from './cite'
import { chatActions } from './chatStore'

/**
 * Where a conversation is being read: over its own map (the dock), or away
 * from it (« Messages », or another project's conversation in the dock). The
 * message box and the messages ask their host for what depends on it: what
 * « # » cites, how a cited element or a pinned spot is shown.
 */
export type ChatHost = {
  /** The project's map; null in a team's channel, which has no land: nothing to cite, pin or join. */
  mapId: number | null
  /** May join photos and documents, and send someone to look on site. */
  canEdit: boolean
  citables: Citable[]
  placeholder: string
  hint: string
  notify: (message: string, tone?: 'info' | 'error') => void
  /** The project's client reads it: nothing meant for the team alone is offered. */
  withClient?: boolean
  /** The message box of a thread; the usual one when absent. */
  threadPlaceholder?: string
  /** Picks a spot on the map; absent away from it. */
  pickSpot?: () => Promise<[number, number] | null>
  /** Something is already being drawn on the map. */
  drawing?: boolean
  showFeature: (id: number) => void
  showPlace: (location: [number, number], messageId: number) => void
  openPhoto: (id: number) => void
}

const HostContext = createContext<ChatHost | null>(null)

export function ChatHostProvider({ host, children }: { host: ChatHost; children: ReactNode }) {
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>
}

export function useChatHost(): ChatHost {
  const host = useContext(HostContext)
  if (!host) throw new Error('useChatHost outside ChatHostProvider')
  return host
}

const PHONE = '(max-width: 767px)'

/** The dock over its own map: everything is shown in place; on a phone the discussion steps aside for it. */
export function useEditorChatHost(): ChatHost {
  const editor = useEditor()
  const citables = useMemo<Citable[]>(() => editor.features
    .filter((f) => f.properties.status !== 'rejected')
    .map((f) => ({ id: f.properties.id, layer: f.properties.layer, label: chatFeatureLabel(f.properties, t(`editor.kinds.${f.properties.kind}`)) })), [editor.features])
  const stepAside = () => { if (window.matchMedia(PHONE).matches) chatActions.setOpen(false) }
  const goTo = (center: [number, number]) => editor.instance.easeTo({ center, zoom: Math.max(editor.instance.getZoom(), 18), duration: 600 })
  return {
    mapId: editor.map.id,
    canEdit: editor.canEdit,
    citables,
    placeholder: t('collab.chat.placeholder'),
    hint: t('collab.chat.hint'),
    notify: editor.notify,
    drawing: !!editor.drawing,
    async pickSpot() {
      chatActions.setPicking(true)
      editor.notify(t('collab.chat.pin_picking'))
      try {
        const geometry = await editor.draw('point')
        return geometry?.type === 'Point' ? [geometry.coordinates[0], geometry.coordinates[1]] : null
      } finally {
        chatActions.setPicking(false)
      }
    },
    showFeature(id) {
      const feature = editor.features.find((f) => f.properties.id === id)
      if (!feature) return editor.notify(t('collab.chat.feature_gone'))
      editor.select(id)
      const center = geometryCenter(feature.geometry)
      if (center) goTo(center as [number, number])
      stepAside()
    },
    showPlace(location) {
      goTo(location)
      stepAside()
    },
    openPhoto: (id) => photoActions.open(id),
  }
}
