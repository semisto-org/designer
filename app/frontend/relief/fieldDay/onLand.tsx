import clsx from 'clsx'
import { useEffect, useMemo, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import { drawWork, type Shown } from './ink.ts'
import { LandPin, middleOf, PinButton, shapeOf, type Land } from './land.tsx'
import type { FieldBoard } from './types.ts'

/** What is chosen on the page and shows on the land. */
export type Picked = { key: string; ids: number[] } | null

/** On the land: the first steps numbered in ink, the rest in pencil with its month, what is chosen in full. */
export function useBoardOnLand(board: FieldBoard | null, elements: MapFeature[], land: Land, picked: Picked) {
  const byId = useMemo(() => new Map(elements.map((f) => [f.properties.id, f])), [elements])
  const shown = useMemo(() => {
    const shapes = (ids: readonly number[]) => ids.flatMap((id) => {
      const feature = byId.get(id)
      const shape = feature && shapeOf(land, feature)
      return shape ? [{ ...shape, layer: feature.properties.layer }] : []
    })
    const works = board ? [...board.phases.flatMap((phase) => phase.works), ...board.unphased] : []
    const first = new Set(board?.first.flatMap((step) => step.featureIds))
    return {
      first: board?.first.map((step) => shapes(step.featureIds)) ?? [],
      waiting: works.filter((work) => work.layer !== 'plants' && work.state === 'wait').flatMap((work) => shapes(work.todoIds.filter((id) => !first.has(id)))),
      picked: picked ? shapes(picked.ids) : [],
    }
  }, [board, byId, land, picked])

  useEffect(() => {
    const on = (list: Array<{ points: Array<{ x: number; y: number }>; closed: boolean; layer: string }>): Shown[] => list.map((one) => ({ ...one, points: one.points.map((p) => land.sheet.spot(p)) }))
    land.sheet.show((paper) => {
      if (!shown.picked.length) on(shown.waiting).forEach((one) => drawWork(paper, one, 'pencil'))
      if (shown.picked.length) on(shown.picked).forEach((one) => drawWork(paper, one, 'ink'))
      else on(shown.first.flat()).forEach((one) => drawWork(paper, one, 'ink'))
    })
    return () => land.sheet.show(null)
  }, [land, shown])

  // Opening the page: this Saturday's places first, seen together from where one was looking.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || !board) return
    opened.current = true
    const all = shown.first.flat().flatMap((one) => one.points)
    if (all.length > 1) land.look([...all, ...shown.waiting.flatMap((one) => one.points)])
  }, [board, shown, land])

  useEffect(() => {
    if (!shown.picked.length) return
    const all = shown.picked.flatMap((one) => one.points)
    land.look(all, { line: shown.picked.length === 1 && !shown.picked[0].closed ? all : undefined })
    // Only when another thing is chosen, not when the land is drawn again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked])
}

/** The numbers of the first steps and the months of the others, hanging over the land. */
export function BoardPins({ board, elements, land, picked, onPick }: { board: FieldBoard; elements: MapFeature[]; land: Land; picked: Picked; onPick: (picked: Picked) => void }) {
  const byId = useMemo(() => new Map(elements.map((f) => [f.properties.id, f])), [elements])
  const middle = (ids: readonly number[]) => {
    const feature = byId.get(ids[0])
    const shape = feature && shapeOf(land, feature)
    return shape ? middleOf(shape.points, shape.closed) : null
  }
  const first = new Set(board.first.map((step) => step.key))
  const waiting = [...board.phases.flatMap((phase) => phase.works), ...board.unphased].filter((work) => work.layer !== 'plants' && work.state === 'wait' && !first.has(work.key)).slice(0, 12)
  return (
    <>
      {waiting.map((work) => {
        const at = middle(work.todoIds)
        return at && (
          <LandPin key={work.key} land={land} at={at} className="-translate-x-1/2 -translate-y-1/2">
            <Button variant="ghost" aria-label={`${work.label}, ${work.waits?.month ? t('field_day.book.in_month', { month: work.waits.month }) : t('field_day.book.after_digging')}`} onClick={() => onPick({ key: work.key, ids: work.featureIds })}
              className={clsx('pointer-events-auto min-h-[44px] px-1! py-0! hover:bg-transparent!', picked && picked.key !== work.key && 'opacity-60')}>
              <span className="whitespace-nowrap rounded-full bg-paper/90 px-2.5 py-0.5 font-hand text-lg font-semibold leading-tight text-loam-700 shadow-[0_1px_4px_rgb(26_26_26/0.25)]">{work.waits?.month ?? t('field_day.book.later')}</span>
            </Button>
          </LandPin>
        )
      })}
      {board.first.map((step, i) => {
        const at = middle(step.featureIds)
        return at && (
          <LandPin key={step.key} land={land} at={at} up={0.4} className="-translate-x-1/2 -translate-y-1/2">
            <PinButton label={t(`field_day.book.act.${step.act}`, { work: step.label })} tone={picked?.key === `first-${i}` ? 'chosen' : 'leaf'} onPress={() => onPick({ key: `first-${i}`, ids: step.featureIds })}>{i + 1}</PinButton>
          </LandPin>
        )
      })}
    </>
  )
}
