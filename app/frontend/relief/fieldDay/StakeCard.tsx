import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import type { LngLat } from './geodesy.ts'
import type { Stands } from './seen.ts'
import { hooksOf, tapeTo, TAUT_M, type Height } from './setOut.ts'
import type { Staking, Tape } from './types.ts'
import { bothText, levelText, metres } from './words.ts'

/** One stake and its figures, as one holds them outside: two tapes, one level, and the next one. */
export function StakeCard({ staking, at, to, stands, height, onStep }: {
  staking: Staking
  at: number
  /** Where each stake goes with what was seen; empty while nothing moved. */
  to: ReadonlyArray<LngLat | null>
  /** The level it stands at, and who says so. */
  stands: Stands | null
  height: Height
  onStep: (by: number) => void
}) {
  const { stakes, part } = staking
  const stake = stakes[at]
  const hooks = hooksOf(staking, at, to)
  const moved = to[at] != null || to[0] != null
  /** The tape as it reads where the stake is now, or where the one it starts from is. */
  const live = (mark: 'a' | 'b'): Tape | undefined => {
    const tape = stake[mark]
    const hook = hooks[mark]
    if (!tape || !hook || !to.some(Boolean)) return tape
    const { m, taut } = tapeTo(hook, to[at] ?? [stake.lng, stake.lat], height)
    return { ...tape, m, taut: taut - m >= TAUT_M ? taut : undefined }
  }
  const [toA, toB] = [live('a'), live('b')]
  const role = stake.label ?? (stake.role ? t(`field_day.stakes.role.${stake.role}`) : null)
  const levelLabel = !at ? 'field_day.stakes.level_first' : stands?.how === 'measured' ? 'field_day.stakes.level_measured' : stands?.how === 'level' ? 'field_day.stakes.level_set' : moved ? 'field_day.stakes.level_now' : 'field_day.stakes.level'
  return (
    <section className="mt-3 rounded-2xl bg-white/85 p-3 shadow-sm ring-1 ring-loam-200" aria-live="polite">
      <div className="flex items-center gap-1">
        <IconButton label={t('field_day.stakes.previous')} onClick={() => onStep(-1)} className="size-[44px]!"><ChevronLeft /></IconButton>
        <p className="min-w-0 flex-1 text-center">
          <span className="font-hand text-[2.1rem] font-bold leading-none text-loam-950">{t('field_day.stakes.stake', { n: stake.n })}</span>
          <span className="block truncate text-sm text-loam-600">{role ?? t('field_day.stakes.of', { count: part?.total ?? stakes.length })}</span>
        </p>
        <IconButton label={t('field_day.stakes.next')} onClick={() => onStep(1)} className="size-[44px]!"><ChevronRight /></IconButton>
      </div>
      <dl className="mt-1 grid auto-cols-fr grid-flow-col gap-2 text-center">
        {toA && <TapeFigure mark="a" tape={toA} />}
        {toB && <TapeFigure mark="b" tape={toB} />}
        {stands && <Figure label={t(levelLabel)} value={levelText(at ? stands.m : 0)} />}
      </dl>
      <ul className="mt-2 space-y-1 text-sm leading-snug text-loam-700 empty:hidden">
        {stake.sight && <li>{t('field_day.stakes.sight', { a: stake.sight[0], b: stake.sight[1] })}</li>}
        {at > 0 && stake.fromPrevious != null && !to[at] && !to[at - 1] && <li>{t('field_day.stakes.from_previous', { metres: bothText(stake.fromPrevious, stake.fromPreviousTaut), n: stakes[at - 1].n })}</li>}
        {(toA?.taut || toB?.taut) && <li>{t('field_day.stakes.taut')}</li>}
        {(toA?.hidden || toB?.hidden) && <Warn>{t('field_day.stakes.hidden', { mark: toA?.hidden ? 'A' : 'B' })}</Warn>}
        {(toA?.far || toB?.far) && <Warn>{t('field_day.stakes.far')}</Warn>}
        {stake.crossing?.weak && !to[at] && <Warn>{t('field_day.stakes.weak')}</Warn>}
      </ul>
    </section>
  )
}

export const Warn = ({ as: Tag = 'li', children, className }: { as?: 'li' | 'p'; children: ReactNode; className?: string }) => <Tag className={clsx('border-l-2 border-humus-400 pl-2 text-humus-800', className)}>{children}</Tag>

/** A tape: held level in large, pulled tight down the slope in small, when that reads something else. */
function TapeFigure({ mark, tape }: { mark: 'a' | 'b'; tape: Tape }) {
  const from = tape.from != null
  return (
    <Figure
      swatch={from ? 'rounded-full bg-loam-600' : mark === 'a' ? 'rounded-xs bg-prune-800' : 'rounded-xs bg-humus-700'}
      label={from ? t('field_day.stakes.from_stake', { n: tape.from! }) : t('field_day.stakes.from', { mark: mark.toUpperCase() })}
      value={metres(tape.m)} under={tape.taut ? t('field_day.stakes.tight', { metres: metres(tape.taut) }) : undefined}
    />
  )
}

function Figure({ swatch, label, value, under }: { swatch?: string; label: string; value: string; under?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center justify-center gap-1 whitespace-nowrap text-sm text-loam-600">{swatch && <span className={clsx('size-2.5 shrink-0', swatch)} aria-hidden />}{label}</dt>
      <dd className="whitespace-nowrap font-hand text-[1.75rem] font-bold leading-tight text-loam-950">{value}</dd>
      {under && <dd className="whitespace-nowrap font-hand text-lg font-semibold leading-none text-loam-700">{under}</dd>}
    </div>
  )
}
