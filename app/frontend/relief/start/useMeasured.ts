import { useEffect, type RefObject } from 'react'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import type { ReliefController } from '../controller.ts'
import type { Keeper, KeeperState } from '../keep/keeper.ts'
import { awaiting, measuredOn } from './marks.ts'
import { readsTrees } from './treeAt.ts'

/**
 * A finer relief lies under trees and hedges set down before it: it says how
 * tall they are. The hand does it, whatever page of the notebook is open or
 * none: they may have been drawn yesterday, on another machine, or just come
 * back with « Rétablir ».
 */
export function useMeasured({ controller, elements, keeper, kept, say }: {
  controller: RefObject<ReliefController | null>
  elements: MapFeature[]
  keeper: Keeper
  kept: KeeperState
  say: (text: string) => void
}) {
  useEffect(() => {
    const land = controller.current?.standingLand
    if (!land || !readsTrees(land)) return
    // What is on its way to the map goes first: they are read once it has them.
    const waiting = awaiting(elements, (id) => keeper.outbox.holds(id))
    if (!waiting.length) return
    const changes = measuredOn(land, waiting)
    keeper.remark(t('relief_start.marks.steps.measured'), changes)
    if (waiting.some(({ properties: p }) => p.kind === 'existing_tree' && p.height_m == null && !changes.some((change) => change.id === p.id && 'properties.height_m' in change.to))) {
      say(t('relief_start.marks.no_tree'))
    }
  }, [controller, elements, keeper, kept.held, say])
}
