import clsx from 'clsx'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { LngLat } from './geodesy.ts'
import { LONGEST_TAPE_M, tapeTo } from './setOut.ts'
import { Warn } from './StakeCard.tsx'
import type { FixedPoint, Reach, Staking } from './types.ts'
import { bothText, hookText, numbersText, orderText } from './words.ts'

export type Mark = 'a' | 'b'

/** The two things one measures from, where to hold them, and which stakes a tape reaches from there. */
export function FixedPoints({ staking, choosing, onChoose, onPick }: { staking: Staking; choosing: Mark | null; onChoose: (mark: Mark | null) => void; onPick: (point: FixedPoint) => void }) {
  const { a, b, between, betweenTaut } = staking.fixed
  if (!a || !b) return <NoFixed one={a ?? b} />
  const many = staking.candidates.length > 2
  return (
    <>
      <p className="text-sm leading-snug text-loam-700">{t('field_day.stakes.fixed_why')}</p>
      <ul className="mt-1.5 space-y-1">
        {([['a', a], ['b', b]] as const).map(([mark, point]) => (
          <li key={mark} className="flex min-h-[44px] items-center gap-2.5">
            <MarkBadge mark={mark} />
            <span className="min-w-0 flex-1">
              <span className="block text-base leading-tight text-loam-900">{point.label}</span>
              {hookText(point) && <span className="block text-sm leading-snug text-loam-700">{hookText(point)}</span>}
            </span>
            {many && <Button size="sm" variant={choosing === mark ? 'secondary' : 'ghost'} className="min-h-[44px]" aria-pressed={choosing === mark} onClick={() => onChoose(choosing === mark ? null : mark)}>{t(choosing === mark ? 'field_day.stakes.keep' : 'field_day.stakes.change')}</Button>}
          </li>
        ))}
      </ul>
      {choosing ? (
        <>
          <HandNote tone="prune" arrow="right" className="mt-1">{t('field_day.stakes.choose', { mark: choosing.toUpperCase() })}</HandNote>
          <Candidates staking={staking} other={choosing === 'a' ? b : a} chosen={choosing === 'a' ? a : b} onPick={onPick} />
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-loam-800">{t('field_day.stakes.between', { metres: bothText(between ?? 0, betweenTaut) })}</p>
          {staking.reach && <ReachText reach={staking.reach} />}
        </>
      )}
    </>
  )
}

export function MarkBadge({ mark, className = 'size-7 text-base' }: { mark: Mark; className?: string }) {
  return <span className={clsx('grid shrink-0 place-items-center rounded-md font-bold text-white', mark === 'a' ? 'bg-prune-800' : 'bg-humus-700', className)}>{mark.toUpperCase()}</span>
}

/** Every point one could measure from, the most useful first: several corners of one house stand too close together on the land for a finger. */
function Candidates({ staking, other, chosen, onPick }: { staking: Staking; other: FixedPoint; chosen: FixedPoint; onPick: (point: FixedPoint) => void }) {
  const of = staking.stakes.length
  const reaches = (point: FixedPoint) => staking.stakes.filter((stake) => tapeTo({ at: [point.lng, point.lat], radius: point.radius }, [stake.lng, stake.lat] as LngLat, () => null).m <= LONGEST_TAPE_M).length
  const list = staking.candidates.filter((point) => point.key !== other.key).map((point) => ({ point, count: reaches(point) })).sort((p, q) => q.count - p.count)
  return (
    <ul className="mt-2 max-h-[21rem] divide-y divide-loam-200/70 overflow-y-auto rounded-2xl bg-white/80 ring-1 ring-loam-200 [scrollbar-width:thin]">
      {list.map(({ point, count }) => (
        <li key={point.key}>
          <RowButton aria-pressed={point.key === chosen.key} onClick={() => onPick(point)} className={clsx('min-h-[44px] flex-col gap-0! rounded-none! px-3 py-2', point.key === chosen.key && 'bg-prune-50')}>
            <span className="text-base leading-tight text-loam-900">{point.label}</span>
            <span className="text-sm leading-snug text-loam-600">{t('field_day.stakes.serves', { count, of })}</span>
          </RowButton>
        </li>
      ))}
    </ul>
  )
}

/** Which stakes a tape of 50 m reaches from A and B, which are measured from the others, and which it does not reach. */
function ReachText({ reach }: { reach: Reach }) {
  const { direct, relayed, sighted, out, order } = reach
  const away = relayed.length > 0 || sighted.length > 0
  if (!away && !out.length) return <p className="mt-1 text-sm leading-snug text-loam-800">{t('field_day.reach.all')}</p>
  return (
    <ul className="mt-1.5 space-y-1 text-sm leading-snug text-loam-800">
      {direct.length > 0 && <li>{t('field_day.reach.direct', { list: numbersText(direct) })}</li>}
      {relayed.length > 0 && <li>{t('field_day.reach.relayed', { list: numbersText(relayed) })}</li>}
      {sighted.length > 0 && <li>{t('field_day.reach.sighted', { list: numbersText(sighted) })}</li>}
      {away && <li className="font-semibold">{t('field_day.reach.order', { list: orderText(order) })}</li>}
      {out.length > 0 && <Warn>{t('field_day.reach.out', { list: numbersText(out) })}</Warn>}
    </ul>
  )
}

/** Fewer than two things to measure from: say so, and what to do about it. */
function NoFixed({ one }: { one?: FixedPoint }) {
  return (
    <div className="mt-1 rounded-2xl bg-white/80 p-3 ring-1 ring-loam-200">
      <p className="text-sm leading-snug text-loam-800">{one ? t('field_day.stakes.only_one', { name: one.label }) : t('field_day.stakes.none')}</p>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm leading-snug text-loam-800">
        <li>{t('field_day.stakes.none_draw')}</li>
        <li>{t('field_day.stakes.none_drive')}</li>
      </ol>
    </div>
  )
}
