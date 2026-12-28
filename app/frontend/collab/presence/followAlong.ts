import { router } from '@inertiajs/react'
import { useEffect, useRef } from 'react'
import { mapViewHref, type MapViewKey } from '@/components/map_views/MapViews'
import { t } from '@/lib/i18n'
import { follow, onFollowFocus, onTerrain, pageChanged, showFollowedFocus, usePresence } from './presence'

export const VIEW_KEYS: MapViewKey[] = ['map', 'project', 'palette', 'implementation', 'tasks', 'photos', 'documents', 'finances', 'offer', 'time', 'forms', 'ai_journal', 'info']

/** The address of a page of the map, null when it is not one to go to. */
export function pageHref(mapId: number, page: string): string | null {
  if (page === 'relief') return `/maps/${mapId}/relief`
  return VIEW_KEYS.includes(page as MapViewKey) ? mapViewHref(mapId, page as MapViewKey) : null
}

/** What a page is called: « Palette végétale », « Vue 3D »… */
export const pageName = (page: string) => (
  page === 'relief' ? t('live.presence.relief') : t(`map_views.views.${VIEW_KEYS.includes(page as MapViewKey) ? page : 'map'}`)
)

/**
 * « Suivre » everywhere on a map: while this tab follows someone, it goes
 * to the view they go to and opens what they open there (pages listen with
 * useFollowFocus). Going elsewhere by oneself stops following.
 */
export function useFollowAlong(mapId: number, page: string) {
  const { peers, following } = usePresence()
  const followed = following ? peers.find((p) => p.client === following) ?? null : null
  const shown = useRef<string | null | undefined>(undefined)
  const theirPage = followed?.page
  const theirFocus = followed?.focus ?? null

  useEffect(() => {
    const previous = pageChanged(page)
    if (!following || !theirPage) {
      shown.current = undefined
      return
    }
    if (theirPage !== page) {
      // This tab moved by itself: stop. Otherwise they moved: go with them.
      if (previous !== null && previous !== page) {
        follow(null)
        return
      }
      const href = pageHref(mapId, theirPage)
      if (href) router.visit(href, { preserveState: false })
      return
    }
    if (onTerrain(page) || shown.current === theirFocus) return
    shown.current = theirFocus
    showFollowedFocus(theirFocus)
  }, [mapId, page, following, theirPage, theirFocus])
}

/** A page opens what the followed person opened (« task:12 », « tab:costs »…). */
export function useFollowFocus(handler: (focus: string | null) => void) {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => onFollowFocus((focus) => latest.current(focus)), [])
}
