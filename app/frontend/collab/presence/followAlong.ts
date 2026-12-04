import { router } from '@inertiajs/react'
import { useEffect, useRef } from 'react'
import { mapViewHref, type MapViewKey } from '@/components/map_views/MapViews'
import { follow, onFollowFocus, pageChanged, showFollowedFocus, usePresence } from './presence'

export const VIEW_KEYS: MapViewKey[] = ['map', 'info', 'project', 'palette', 'implementation', 'tasks', 'photos', 'documents', 'finances', 'offer', 'time', 'forms', 'ai_journal']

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
      if (VIEW_KEYS.includes(theirPage as MapViewKey)) router.visit(mapViewHref(mapId, theirPage as MapViewKey), { preserveState: false })
      return
    }
    if (page === 'map' || shown.current === theirFocus) return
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
