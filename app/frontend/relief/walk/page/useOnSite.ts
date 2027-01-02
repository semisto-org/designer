import { useEffect, useRef, useState } from 'react'

export type OnSite = { state: 'off' | 'looking' | 'refused' } | { state: 'there'; at: [number, number]; accuracy: number }

/**
 * Where one stands, asked of the phone itself, for a walk followed on the
 * land. It stays in this page: nothing of it is ever sent.
 */
export function useOnSite() {
  const [here, setHere] = useState<OnSite>({ state: 'off' })
  const watch = useRef<number | null>(null)
  const known = useRef(false)
  const leave = () => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current)
    watch.current = null
    setHere({ state: 'off' })
  }
  const start = () => {
    if (watch.current != null) return
    known.current = false
    setHere({ state: 'looking' })
    watch.current = navigator.geolocation.watchPosition(
      ({ coords }) => { known.current = true; setHere({ state: 'there', at: [coords.longitude, coords.latitude], accuracy: coords.accuracy }) },
      (error) => {
        // Under the trees a phone loses the sky for a while: the last place known stays.
        if (error.code !== error.PERMISSION_DENIED && known.current) return
        leave()
        setHere({ state: 'refused' })
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 30_000 },
    )
  }
  useEffect(() => () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current) }, [])
  return { here, start, leave, possible: typeof navigator !== 'undefined' && 'geolocation' in navigator }
}
