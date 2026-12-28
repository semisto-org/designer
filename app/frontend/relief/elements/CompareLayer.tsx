// Another variant laid over the one shown, in 3D: its own elements drawn on
// the ground in a teammate's ink, its plants by their crowns at the year
// shown, and the same card as on the map to copy one of them here.
import { useEffect, useMemo, type RefObject } from 'react'
import { useEditor } from '@/map/editor/EditorContext'
import { COMPARE_INK, compareWith, useCompareState } from '@/map/variants/compare'
import { CompareBody } from '@/map/variants/CompareCard'
import { useShownVariant, useVariants } from '@/map/variants/store'
import { comparedOf } from '@/map/variants/variants'
import type { ReliefController } from '../controller.ts'
import type { GrowingPlantsData } from '../growth.ts'
import type { OverlayFeature } from '../overlay.ts'
import { grownIn } from '../scenario.ts'

export default function CompareLayer({ controller, growing }: { controller: RefObject<ReliefController | null>; growing: GrowingPlantsData }) {
  const { features, mode } = useEditor()
  const other = useCompareState((s) => s.other)
  const shown = useShownVariant()
  const exists = useVariants((s) => other != null && s.variants.some((v) => v.id === other))
  const active = other != null && exists && shown != null && shown.id !== other && mode === 'project'
  const own = useMemo(() => (active ? comparedOf(features, other) : null), [active, other, features])

  useEffect(() => {
    if (other != null && !active) compareWith(null)
  }, [other, active])

  useEffect(() => {
    const c = controller.current
    c?.setCompared(own as unknown as OverlayFeature[] | null, own && grownIn(growing, own), COMPARE_INK.line)
  }, [controller, own, growing])
  useEffect(() => () => controller.current?.setCompared(null, null, COMPARE_INK.line), [controller])

  if (!active || !own) return null
  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-[calc(9.75rem+env(safe-area-inset-bottom))] z-10 flex justify-center sm:bottom-auto sm:left-(--scene-left) sm:right-(--scene-right) sm:top-16">
      <div className="w-full max-w-[30rem]"><CompareBody other={other} shown={shown.id} empty={own.length === 0} /></div>
    </div>
  )
}
