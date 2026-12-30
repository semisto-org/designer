import { router } from '@inertiajs/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '@/lib/i18n'
import type { MapData } from '@/types'
import type { TerrainGridData } from '@/types/relief'
import { formatNumber } from '../format.ts'
import type { StartProps } from './types.ts'
import { useFirstRelief, type First } from './useFirstRelief.ts'
import { Waiting } from './Waiting.tsx'

/** The page once it lifts off the land (ms). */
const LEAVE_MS = 540
/** What another place changes on the page. */
const PLACED = ['map', 'start', 'overview', 'location', 'timezone', 'soilModel', 'landcoverClasses', 'aerialViews']

/** What the view is given to stand on: the first relief, then the fine one. */
export type Ground = {
  terrain: TerrainGridData
  first: First
  /** Still the first relief: its volumes, and what to say of its measures. */
  provisional: { buildingsUrl: string | null; note: string } | null
  onStanding: (trouble: string | null) => void
  /** The address was put right: the page waits for the other place. */
  onPlace: () => Promise<void>
}

/**
 * A land whose fine relief is not there yet, for those who start in 3D: its
 * place first, a page that waits with one's own photo, then the land itself.
 * It stays for the whole visit, so that the fine relief comes without a page to turn.
 */
export default function StartPage({ map, start, terrain, viewer }: { map: MapData; start: StartProps; terrain: TerrainGridData | null; viewer: (ground: Ground) => ReactNode }) {
  const first = useFirstRelief(map.id, start.first, !terrain)
  // While a wider one comes, the one under one's feet stays.
  const last = useRef<TerrainGridData | null>(null)
  const relief = first.state?.relief ?? null
  // The one of an address since put right, as long as the page still has it.
  const left = useRef<string | null>(null)
  if (relief?.grid && relief.grid.version !== left.current) last.current = relief.grid
  const ground = terrain ?? last.current

  const [standing, setStanding] = useState(false)
  const [trouble, setTrouble] = useState<string | null>(null)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!standing) return
    const timer = window.setTimeout(() => setGone(true), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [standing])

  /** Another address: nothing of the place before stays under one's feet. */
  async function onPlace() {
    left.current = last.current?.version ?? null
    last.current = null
    setStanding(false)
    setTrouble(null)
    setGone(false)
    await new Promise<void>((resolve) => { router.reload({ only: PLACED, onFinish: () => resolve() }) })
    await first.ask()
  }

  const cellM = last.current?.cellSizeM ?? 0
  const version = last.current?.version ?? ''
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-paper">
      {ground && viewer({
        terrain: ground, first,
        provisional: terrain ? null : {
          buildingsUrl: `/maps/${map.id}/first_relief/buildings?v=${encodeURIComponent(version)}`,
          note: t('relief_start.probe.first', { cell: formatNumber(relief?.sourceM ?? cellM) }),
        },
        onStanding: (why) => { if (why) setTrouble(why); else setStanding(true) },
        onPlace,
      })}
      {!gone && (
        <Waiting
          map={map} first={first} laying={!!ground} trouble={trouble} leaving={standing}
          onPlace={onPlace}
        />
      )}
    </div>
  )
}
