import { useEffect } from 'react'
import type { ReliefController } from '@/relief/controller'
import { toGrid } from '@/relief/grid'
import type { MapFeature } from '@/types'
import { arrow, middle, type Side } from './marks.ts'

/** What is only here, what is only in the other idea, and the way things went. */
const [HERE, GHOST, WENT] = ['#ef9b0d', '#ffffff', '#5b5781']
/** Things that went together share one arrow past this many. */
const EACH = 3

/** The differences on the land of one half: a thin dotted ring at first, all of it in clear on demand. */
export function useMarks(controller: ReliefController | null, across: ReliefController | null, ready: boolean, side: Side, clear: boolean) {
  useEffect(() => {
    if (!controller || !across || !ready) return
    const on = (land: ReliefController, features: readonly MapFeature[]) => features.flatMap((feature) => land.outlinesOf(feature as never))
    const own = [...side.own, ...side.changed, ...side.moves.flatMap((move) => move.here)]
    controller.setLines('differ', !own.length ? null : { of: () => on(controller, own), color: HERE, ...(clear ? { width: 3 } : { width: 1.5, opacity: 0.6, dashed: true }) })
    const ghosts = [...side.missing, ...side.moves.flatMap((move) => move.there)]
    controller.setLines('differ-ghosts', !clear || !ghosts.length ? null : { of: () => on(across, ghosts), color: GHOST, width: 2.4, opacity: 0.95, dashed: true })
    const spot = (features: readonly MapFeature[]) => middle(features.flatMap((feature) => {
      const lines = controller.outlinesOf(feature as never)
      return middle(lines.flat()) ?? ('coordinates' in feature.geometry && feature.geometry.type === 'Point' ? toGrid(controller.meta, feature.geometry.coordinates) : [])
    }))
    const ways = side.moves.flatMap(({ here, there }) => (here.length > EACH ? [[there, here]] : here.map((one, i) => [[there[i]], [one]])))
    const arrows = () => ways.flatMap(([there, here]) => { const [a, b] = [spot(there), spot(here)]; return a && b ? arrow(a, b) : [] })
    controller.setLines('differ-ways', !clear || !ways.length ? null : { of: arrows, color: WENT, width: 4 })
    return () => { for (const key of ['differ', 'differ-ghosts', 'differ-ways']) if (!controller.disposed) controller.setLines(key, null) }
  }, [controller, across, ready, side, clear])
}
