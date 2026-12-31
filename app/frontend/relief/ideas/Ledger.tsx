import clsx from 'clsx'
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { tf as t } from '@/lib/content'
import { formatPrice } from '@/lib/money'
import { formatNumber } from '@/relief/format'
import { comparable, costOf, type Needs } from './costs.ts'
import type { PlacePair } from './places.ts'
import { YEARS, type Day, type Year } from './figures.ts'
import { landSaid, litres, placeSaid, sunSaid } from './say.ts'
import type { Counted } from './useFigures.ts'

export type { Needs }
/** The two ideas in the order they lie on the page: left and right, or above and below. */
type Two<T> = readonly [T, T]
export type From = 'aslant' | 'above' | 'stand'

type Props = {
  names: Two<string>
  figures: Two<Counted & { again: () => void }>
  needs: Two<Needs | null>
  places: readonly PlacePair[]
  /** How many ponds each has, and the land (m²) whose water comes down to the highest: undefined while it is asked, null when the relief cannot say. */
  ponds: Two<{ count: number; reach: number | null | undefined }>
  /** The year both ideas are shown at; not always one of those counted. */
  year: number
  onYear: (year: Year) => void
  day: Day | null
  onDay: (day: Day) => void
  from: From
  onFrom: (from: From) => void
  stand: 'terrace' | 'house' | null
  open: boolean
  onOpen: (open: boolean) => void
  /** The companion's words, and what to go and see outside. */
  lesson: ReactNode
  outside: ReactNode
}

/** What each idea gives on this land, at three ages, on the strip of paper under the two pictures. */
export function Ledger(props: Props) {
  const { names, figures, needs, places, ponds, year, onYear, day, onDay, from, onFrom, stand, open, onOpen, lesson, outside } = props
  const sheet = useRef<HTMLElement>(null)
  // The pictures take the room the paper leaves, whatever its words need.
  useLayoutEffect(() => {
    const own = sheet.current
    if (!own) return
    // On the page itself: what is told in passing (toast) lies above it too.
    const page = document.documentElement
    const tell = () => page.style.setProperty('--ledger', `${Math.round(own.offsetHeight)}px`)
    tell()
    const watch = new ResizeObserver(tell)
    watch.observe(own)
    return () => { watch.disconnect(); page.style.removeProperty('--ledger') }
  }, [])

  const at = YEARS.find((one) => one === Math.round(year)) ?? null
  const season = day ?? 'summer'
  const stale = figures.map(({ state }) => state === 'stale') as unknown as Two<boolean>
  const waits = (i: 0 | 1) => (figures[i].state === 'failed'
    ? <Button variant="ghost" size="sm" onClick={figures[i].again} title={t('relief_ideas.ledger.retry')} className="min-h-[44px]">{t('relief_ideas.ledger.failed')}</Button>
    : <span className="font-hand text-lg text-loam-500">{t('relief_ideas.ledger.counting')}</span>)

  const sun = (pair: PlacePair) => {
    const hours = ([0, 1] as const).map((i) => YEARS.map((one) => figures[i].hours[one]?.[season]?.[pair.key] ?? null))
    const there = [pair.first, pair.second] as const
    const quarter = (value: number | null) => (value == null ? null : Math.round(value * 4))
    const [a, b] = at ? hours.map((row) => quarter(row[YEARS.indexOf(at)])) : [null, null]
    const more = a == null || b == null || !there[0] || !there[1] ? null : a - b
    return (
      <tr key={pair.key}>
        <Years hours={hours[0]} absent={!there[0]} at={at} stale={stale[0]} waits={waits(0)} />
        <Label
          title={t('relief_ideas.ledger.sun', { place: placeSaid(pair) })} note={t(season === 'summer' ? 'relief_ideas.ledger.june' : 'relief_ideas.ledger.december')}
          more={more == null ? null : { side: more, amount: sunSaid(Math.abs(more) / 4) }}
        />
        <Years hours={hours[1]} absent={!there[1]} at={at} stale={stale[1]} waits={waits(1)} />
      </tr>
    )
  }

  const water = figures.map(({ heldM3 }) => (heldM3 == null ? null : litres(heldM3))) as unknown as Two<number | null>
  /** Full before the storm, the ponds keep nothing of it: what tells them apart is the land that feeds each. */
  const pond = (i: 0 | 1) => {
    const { count, reach } = ponds[i]
    if (!count) return <td key={i} colSpan={3} className="text-center font-hand text-lg text-loam-500">{t('relief_ideas.ledger.no_pond')}</td>
    const had = litres(figures[i].beforeM3 ?? 0)
    return (
      <Whole
        key={i} value={reach === undefined ? null : reach === null ? t('relief_ideas.ledger.failed') : t('relief_ideas.ledger.land', { land: landSaid(reach) })}
        note={had ? t('relief_ideas.ledger.full', { count, litres: formatNumber(had) }) : null}
        waits={<span className="font-hand text-lg text-loam-500">{t('relief_ideas.ledger.counting')}</span>}
      />
    )
  }
  const fed = ponds.map(({ count, reach }) => (count ? reach ?? null : null)) as unknown as Two<number | null>
  const plants = needs.map((one) => one && one.plants + one.hedge_plants) as unknown as Two<number | null>
  const costs = needs.map((one) => one && costOf(one)) as unknown as Two<ReturnType<typeof costOf> | null>
  const weighed = costs[0] && costs[1] ? comparable(costs[0], costs[1]) : null
  const gap = (two: Two<number | null>, say: (amount: number) => string): More | null => (two[0] == null || two[1] == null ? null : { side: two[0] - two[1], amount: say(Math.abs(two[0] - two[1])) })

  return (
    <section ref={sheet} data-ideas-ledger="" aria-label={t('relief_ideas.ledger.title')} className="idea-ledger field-page" data-open={open || undefined}>
      <div className="idea-light">
        <Segmented
          solid label={t('relief_ideas.bar.light')} value={day ?? ''} onChange={(value) => onDay(value as Day)} className="[&_button]:min-h-[44px]! [&_button]:px-1.5!"
          options={[{ value: 'summer', label: t('relief_ideas.bar.june') }, { value: 'winter', label: t('relief_ideas.bar.december') }]}
        />
      </div>
      <div className="idea-from">
        <Segmented
          solid label={t('relief_ideas.bar.from')} value={from} onChange={onFrom} className="[&_button]:min-h-[44px]! [&_button]:px-3!"
          options={[
            { value: 'aslant', label: t('relief_ideas.bar.aslant') }, { value: 'above', label: t('relief_ideas.bar.above') },
            ...(stand ? [{ value: 'stand' as const, label: t(`relief_ideas.bar.stand_${stand}`) }] : []),
          ]}
        />
        <IconButton label={t(open ? 'relief_ideas.bar.fold' : 'relief_ideas.bar.unfold')} aria-expanded={open} onClick={() => onOpen(!open)} className="size-[44px]!">{open ? <ChevronDown /> : <ChevronUp />}</IconButton>
      </div>
      <table className="idea-table">
        <thead>
          <tr className="idea-names">
            <th colSpan={3} scope="colgroup" className="truncate px-1 font-hand text-xl font-bold text-prune-800">{names[0]}</th>
            <td />
            <th colSpan={3} scope="colgroup" className="truncate px-1 font-hand text-xl font-bold text-prune-800">{names[1]}</th>
          </tr>
          <tr>
            {YEARS.map((one) => <YearHead key={one} year={one} on={one === at} onYear={onYear} />)}
            <td className="text-center font-hand text-lg leading-none text-loam-600">{at == null && t('relief_ideas.ledger.year', { year: Math.round(year) })}</td>
            {YEARS.map((one) => <YearHead key={one} year={one} on={one === at} onYear={onYear} />)}
          </tr>
        </thead>
        {open && (
          <tbody>
            {places.map(sun)}
            {season === 'winter' && places.length > 0 && <tr><td colSpan={7} className="px-1 py-0.5 text-center text-sm leading-snug text-loam-600">{t('relief_ideas.ledger.bare')}</td></tr>}
            <tr>
              <Whole value={water[0] == null ? null : t('relief_ideas.ledger.litres', { count: formatNumber(water[0]) })} stale={stale[0]} waits={waits(0)} />
              <Label title={t('relief_ideas.ledger.water')} note={t('relief_ideas.ledger.water_note')} more={gap(water, (amount) => t('relief_ideas.ledger.litres', { count: formatNumber(amount) }))} />
              <Whole value={water[1] == null ? null : t('relief_ideas.ledger.litres', { count: formatNumber(water[1]) })} stale={stale[1]} waits={waits(1)} />
            </tr>
            {(ponds[0].count > 0 || ponds[1].count > 0) && (
              <tr>
                {pond(0)}
                <Label
                  title={t(ponds[0].count > 1 || ponds[1].count > 1 ? 'relief_ideas.ledger.reach_top' : 'relief_ideas.ledger.reach')} note={t('relief_ideas.ledger.reach_note')}
                  more={gap(fed, (amount) => landSaid(amount))}
                />
                {pond(1)}
              </tr>
            )}
            <tr>
              {([0, 1] as const).map((i) => {
                const cell = <Whole key={i} value={plants[i] == null ? null : formatNumber(plants[i])} note={needs[i]?.hedge_plants ? t('relief_ideas.ledger.hedge', { count: needs[i].hedge_plants }) : null} waits={waits(i)} />
                return i ? [<Label key="label" title={t('relief_ideas.ledger.plants')} note={t('relief_ideas.ledger.plants_note')} more={gap(plants, (amount) => formatNumber(amount))} />, cell] : cell
              })}
            </tr>
            <tr>
              {([0, 1] as const).map((i) => {
                const cost = costs[i]
                const cell = (
                  <Whole
                    key={i} value={!cost ? null : cost.cents == null ? t('relief_ideas.ledger.no_price') : formatPrice(Math.round(cost.cents / 100) * 100)}
                    note={cost?.cents != null && cost.priced < cost.all ? t('relief_ideas.ledger.priced', { count: cost.priced, all: formatNumber(cost.all) }) : null} waits={waits(i)}
                  />
                )
                return i ? [<Label key="label" title={t('relief_ideas.ledger.cost')} note={t('relief_ideas.ledger.cost_note')} more={weighed === false ? 'apart' : gap([costs[0]?.cents ?? null, costs[1]?.cents ?? null], (amount) => formatPrice(Math.round(amount / 100) * 100))} />, cell] : cell
              })}
            </tr>
          </tbody>
        )}
      </table>
      {open && <div className="idea-lesson">{lesson}</div>}
      {open && <div className="idea-outside">{outside}</div>}
    </section>
  )
}

function YearHead({ year, on, onYear }: { year: Year; on: boolean; onYear: (year: Year) => void }) {
  return (
    <th scope="col" className="p-0">
      <Button
        variant="ghost" onClick={() => onYear(year)} aria-pressed={on} title={t('relief_ideas.ledger.see_year', { year })}
        className={clsx('min-h-[44px] w-full rounded-lg! px-1! font-hand text-xl leading-none', on ? 'font-bold text-prune-900!' : 'font-medium text-loam-600!')}
      >
        <span className={on ? 'field-underline' : ''}>{t('relief_ideas.ledger.year', { year })}</span>
      </Button>
    </th>
  )
}

/** The sun of a place at the three ages; the age looked at in ink, the others in pencil. */
function Years({ hours, absent, at, stale, waits }: { hours: Array<number | null>; absent: boolean; at: Year | null; stale: boolean; waits: ReactNode }) {
  if (absent) return <td colSpan={3} className="text-center font-hand text-lg text-loam-500">{t('relief_ideas.ledger.absent')}</td>
  if (hours.every((one) => one == null)) return <td colSpan={3} className="text-center">{waits}</td>
  return hours.map((one, i) => (
    <td key={YEARS[i]} className={clsx('whitespace-nowrap text-center tabular-nums transition-opacity', YEARS[i] === at ? 'text-base font-semibold text-prune-900' : 'text-sm text-loam-600', stale && 'opacity-45')}>
      {one == null ? '…' : sunSaid(one)}
    </td>
  ))
}

/** A figure that is the same at every age. */
function Whole({ value, note, stale, waits }: { value: string | null; note?: string | null; stale?: boolean; waits: ReactNode }) {
  return (
    <td colSpan={3} className="text-center leading-tight">
      {value == null ? waits : <span className={clsx('whitespace-nowrap text-base font-semibold tabular-nums text-prune-900', stale && 'opacity-45')}>{value}</span>}
      {value != null && note && <span className="ml-1.5 inline-block whitespace-nowrap text-sm text-loam-600">{note}</span>}
    </td>
  )
}

type More = { side: number; amount: string }

/** What a line counts; on the side of the idea that has more of it, how much more. `apart`: the two figures do not speak of the same thing. */
function Label({ title, note, more: told }: { title: string; note: string; more: More | 'apart' | null }) {
  const more = told === 'apart' ? null : told
  const amount = more && more.side !== 0 && <span className="font-medium text-prune-700" aria-label={t('relief_ideas.ledger.more', { amount: more.amount })}>+ {more.amount}</span>
  return (
    <th scope="row" className="px-1.5 font-normal" title={`${title}, ${note}`}>
      <span className="idea-label">
        <span className="idea-more">{more && more.side > 0 && <><ArrowLeft aria-hidden />{amount}</>}</span>
        <span className="truncate px-1 text-center font-hand text-xl font-semibold leading-none text-loam-950">{title}</span>
        <span className="idea-more justify-end">{more && more.side < 0 && <>{amount}<ArrowRight aria-hidden /></>}{(more?.side === 0 || told === 'apart') && <span className="text-loam-600">{t(more ? 'relief_ideas.ledger.same' : 'relief_ideas.ledger.apart')}</span>}</span>
      </span>
    </th>
  )
}
