import clsx from 'clsx'
import { t } from '@/lib/i18n'
import { MarkBadge, type Mark } from './FixedPoints.tsx'
import type { LngLat } from './geodesy.ts'
import { LandPin, PinButton, type Land } from './land.tsx'
import type { Change, SeenThere } from './seen.ts'
import { STAKE_TOP_M } from './stakes3d.ts'
import type { FixedPoint, Staking } from './types.ts'

/** What one can press on the land: the numbers of the stakes, the two fixed points, and what else could serve as one. */
export function StakePins({ land, staking, at, choosing, change, seen, movable, onStake, onFixed, onMove }: {
  land: Land
  staking: Staking
  at: number
  choosing: Mark | null
  change: Change | null
  seen: SeenThere | null
  movable: boolean
  onStake: (i: number) => void
  onFixed: (point: FixedPoint) => void
  onMove: (i: number, spot: LngLat | null) => void
}) {
  const { a, b } = staking.fixed
  /** A stake is taken by its number and set down where its foot goes. */
  const drag = (i: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
    const node = event.currentTarget
    const foot = land.sheet.screen(land.at(change?.to[i] ?? [staking.stakes[i].lng, staking.stakes[i].lat]))
    if (!foot) return
    const start = { x: event.clientX, y: event.clientY }
    const by = { x: foot.x - event.clientX, y: foot.y - event.clientY }
    let going = false
    let frame = 0
    node.setPointerCapture(event.pointerId)
    onStake(i)
    const move = (now: PointerEvent) => {
      if (!going && Math.hypot(now.clientX - start.x, now.clientY - start.y) < 6) return
      going = true
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const spot = land.sheet.land.groundPoint({ clientX: now.clientX + by.x, clientY: now.clientY + by.y })
        if (spot) onMove(i, [spot.lng, spot.lat])
      })
    }
    const end = () => {
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerup', end)
      node.removeEventListener('pointercancel', end)
    }
    node.addEventListener('pointermove', move)
    node.addEventListener('pointerup', end)
    node.addEventListener('pointercancel', end)
  }
  return (
    <>
      {!choosing && staking.stakes.map((stake, i) => {
        const spot = change?.to[i] ?? ([stake.lng, stake.lat] as LngLat)
        const noted = seen && (seen.levels[i] != null || seen.remarks[i] || seen.moved[i])
        return (
          <LandPin key={stake.n} land={land} at={land.at(spot)} up={STAKE_TOP_M + 0.1} className="-translate-x-1/2 -translate-y-[calc(100%-6px)]">
            <PinButton label={t('field_day.stakes.stake', { n: stake.n })} tone={i === at ? 'chosen' : noted ? 'leaf' : 'paper'} pressed={i === at} onPress={() => onStake(i)} onPointerDown={movable ? drag(i) : undefined} className={movable ? 'cursor-grab active:cursor-grabbing' : undefined}>{stake.n}</PinButton>
          </LandPin>
        )
      })}
      {choosing && staking.candidates.filter((c) => c.key !== (choosing === 'a' ? b?.key : a?.key)).map((point) => (
        <LandPin key={point.key} land={land} at={land.at([point.lng, point.lat])} up={0.3} apart className="-translate-x-1/2 -translate-y-1/2">
          <PinButton label={point.label} tone="choice" onPress={() => onFixed(point)}>{choosing.toUpperCase()}</PinButton>
          {/* A tree has its name; a corner is one of several of the same thing, and the list tells them apart. */}
          {!point.key.includes(':') && <Name className="top-9 max-w-40 text-base">{point.label}</Name>}
        </LandPin>
      ))}
      {([['a', a], ['b', b]] as const).map(([mark, point]) => point && choosing !== mark && (
        <LandPin key={mark} land={land} at={land.at([point.lng, point.lat])} up={0.3} className="-translate-x-1/2 -translate-y-1/2">
          <MarkBadge mark={mark} className="field-pop size-8 text-base shadow-md ring-2 ring-paper" />
          <Name className="top-8.5 max-w-44 px-2 py-0.5 text-lg">{point.label}</Name>
        </LandPin>
      ))}
    </>
  )
}

const Name = ({ className, children }: { className: string; children: string }) => <span className={clsx('absolute left-1/2 w-max -translate-x-1/2 text-balance rounded-lg bg-paper/90 px-1.5 text-center font-hand font-semibold leading-tight text-loam-900', className)}>{children}</span>
