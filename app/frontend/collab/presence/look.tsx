import { router } from '@inertiajs/react'
import { Hand } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'
import { mapViewHref, type MapViewKey } from '@/components/map_views/MapViews'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { t } from '@/lib/i18n'
import { VIEW_KEYS } from './followAlong'
import { onLook, sendLook, unfold, type Look } from './presence'

/**
 * « Regarde ici » : in a video call, show the others a spot of the map or a
 * row of a view (a task, a species) without describing where it is. The
 * button arms the next click; the others see a pulse there, with a name.
 */
let armed = false
const listeners = new Set<() => void>()
function setArmed(value: boolean) {
  armed = value
  document.documentElement.classList.toggle('presence-looking', value)
  listeners.forEach((listener) => listener())
}
export const isLooking = () => armed
export function useLooking() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => armed)
}
/** The map caught the armed click (PresenceOverlay): send the spot. */
export function lookAtPoint(point: [number, number]) {
  sendLook({ point })
  setArmed(false)
}

const pointListeners = new Set<(look: Look) => void>()
/** The map shows a spot someone pointed at (PresenceOverlay). */
export function onLookPoint(listener: (look: Look) => void) {
  pointListeners.add(listener)
  return () => {
    pointListeners.delete(listener)
  }
}

let waiting: Look | null = null
const PULSE_MS = 4_000

function show(look: Look) {
  const name = look.user.name.split(' ')[0]
  if (look.point) {
    pointListeners.forEach((listener) => listener(look))
    return
  }
  const row = look.focus ? document.querySelector<HTMLElement>(`[data-presence="${CSS.escape(look.focus)}"]`) : null
  if (row) {
    unfold(row)
    row.scrollIntoView({ behavior: 'smooth', block: 'center' })
    row.classList.add('presence-look')
    window.setTimeout(() => row.classList.remove('presence-look'), PULSE_MS)
  }
  toast(t('live.look.here', { name }))
}

/** The button beside the faces, and what arrives from the others. */
export function LookButton({ mapId, page }: { mapId: number; page: string }) {
  const looking = useLooking()

  // What the others point at.
  useEffect(() => onLook((look) => {
    if (look.page === page) return show(look)
    const known = VIEW_KEYS.includes(look.page as MapViewKey)
    const view = t(`map_views.views.${known ? look.page : 'map'}`)
    toast(t('live.look.elsewhere', { name: look.user.name.split(' ')[0], view }), known ? {
      action: { label: t('live.look.go'), run: () => { waiting = look; router.visit(mapViewHref(mapId, look.page as MapViewKey)) } },
    } : {})
  }), [mapId, page])
  // Arrived on the view someone pointed at.
  useEffect(() => {
    if (!waiting || waiting.page !== page) return
    const look = waiting
    waiting = null
    const timer = window.setTimeout(() => show(look), 800)
    return () => window.clearTimeout(timer)
  }, [page])

  // Armed off the map: the next click on a row (or anywhere on the page) is shown.
  useEffect(() => {
    if (!looking) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setArmed(false) }
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('[data-look-button]')) return
      if (page === 'map' && target.closest('.maplibregl-canvas')) return
      event.preventDefault()
      event.stopPropagation()
      sendLook({ focus: target.closest<HTMLElement>('[data-presence]')?.dataset.presence ?? null })
      setArmed(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick, true)
    }
  }, [looking, page])
  useEffect(() => () => { if (armed) setArmed(false) }, [])

  return (
    <span data-look-button>
      <IconButton
        size="sm"
        label={t(looking ? 'live.look.cancel' : 'live.look.button')}
        pressed={looking}
        onClick={() => {
          setArmed(!looking)
          if (!looking) toast(t(page === 'map' ? 'live.look.hint_map' : 'live.look.hint_view'))
        }}
      >
        <Hand />
      </IconButton>
    </span>
  )
}
