// The words of the field notebook: figures as one reads them on a tape, and
// what the page one takes outside says.

import { formatNumber, t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { PageWords } from './page.ts'
import { runsOf } from './runs.ts'
import type { FixedPoint, Part, Staking, StakingPage } from './types.ts'

/** As a tape reads: 45,71 m. */
export function metres(m: number): string {
  return `${new Intl.NumberFormat(localeTag(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(m)} m`
}

/** Against the first stake: « +12 cm », « −2 cm », « 0 cm », and past a metre « −7,11 m ». */
export function levelText(m: number): string {
  const cm = Math.round(m * 100)
  return `${cm > 0 ? '+' : cm < 0 ? '−' : ''}${Math.abs(cm) < 100 ? `${Math.abs(cm)} cm` : metres(Math.abs(m))}`
}

export const upper = (text: string) => text.charAt(0).toLocaleUpperCase(localeTag()) + text.slice(1)

export function dayText(iso: string, { year = false, weekday = true } = {}): string {
  return upper(new Date(`${iso}T12:00:00`).toLocaleDateString(localeTag(), { ...(weekday ? { weekday: 'long' as const } : {}), day: 'numeric', month: 'long', ...(year ? { year: 'numeric' as const } : {}) }))
}
export const monthText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(localeTag(), { month: 'long' })

const monthYear = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(localeTag(), { month: 'long', year: 'numeric' })
/** « novembre », and « novembre 2028 » when it is not this year's. */
export const sinceText = (iso: string, today: string) => (iso.slice(0, 4) === today.slice(0, 4) ? monthText(iso) : monthYear(iso))
/** « août à octobre 2027 », « novembre 2027 à mars 2028 ». */
export const spanText = (from: string, to: string) =>
  from.slice(0, 7) === to.slice(0, 7) ? monthYear(to) : t('field_day.phasing.span', { from: sinceText(from, to), to: monthYear(to) })

const list = (parts: readonly string[], type: 'conjunction' | 'disjunction') => new Intl.ListFormat(localeTag(), { type }).format(parts)

/** « 5 à 8, 12 et 23 »: numbers one after the other are said by their ends. */
export const numbersText = (numbers: readonly number[]): string => list(ends(numbers), 'conjunction')
/** « 9 à 23, 8 à 1 »: one after the other, in the order given. */
export const orderText = (numbers: readonly number[]): string => ends(numbers).join(', ')
const ends = (numbers: readonly number[]) => runsOf(numbers).flatMap((run) => (run.length > 2 ? t('field_day.reach.range', { from: run[0], to: run[run.length - 1] }) : run.map(String)))

/** « 2, 3 ou 5 ». */
export const orText = (parts: readonly string[]) => list(parts, 'disjunction')

/** « 83,24 m à plat, 84,02 m tendu », or the one figure when both read the same. */
export const bothText = (flat: number, taut?: number) => (taut == null ? metres(flat) : t('field_day.reach.both', { flat: metres(flat), taut: metres(taut) }))

/** « 36,55 m à plat, 37,10 m au sol »: what one walks is longer than what the map measures. */
const longText = (flat: number, ground?: number) => (ground == null || ground - flat < 0.05 ? metres(flat) : t('field_day.reach.long', { flat: metres(flat), ground: metres(ground) }))

/** « 9 piquets, un tous les 4,57 m. En tout : 36,55 m. » */
export function countText(staking: Staking): string {
  const { part } = staking
  const count = part?.total ?? staking.stakes.length
  const drop = staking.drop == null ? '' : ` ${t('field_day.book.count_drop', { drop: levelText(staking.drop).replace('+', '') })}`
  if (staking.shape === 'corners') return `${t('field_day.book.count_corners', { count })}.${drop}`
  if (staking.shape === 'points') return t('field_day.book.count_plants', { count })
  const apart = staking.stakes[1]?.fromPrevious
  const line = t('field_day.book.count_line', { count, spacing: apart ? metres(apart) : '', length: longText(staking.length ?? 0, staking.ground) })
  return part ? line : `${line}${drop}`
}

/** « Piquets 22 à 43 sur 84 »: which stakes this page holds. */
export const partText = ({ from, to, total }: Part) => t('field_day.reach.part', { from, to, total })

/** What to hold of a tree: the map's point is the middle of its trunk. */
export function hookText(point: FixedPoint): string | null {
  if (!point.trunk) return null
  return point.radius ? t('field_day.reach.bark', { cm: Math.round(point.radius * 100) }) : t('field_day.reach.trunk')
}

/** The words of the sheet, in the reader's language. */
export function pageWords({ staking, sketch, day, knownNetwork }: Pick<StakingPage, 'staking' | 'sketch' | 'day' | 'knownNetwork'>, mapName: string): PageWords {
  const { between, betweenTaut, a, b } = staking.fixed
  const { stakes, part, reach } = staking
  const plants = staking.shape === 'points'
  const corners = staking.shape === 'corners'
  const cm = staking.tolerance ? Math.round(staking.tolerance.m * 100) : null
  const taped = !!a && !!b
  const tapes = stakes.flatMap((s) => [s.a, s.b]).filter((tape) => !!tape)
  const taut = tapes.some((tape) => tape.taut != null)
  const levels = stakes.some((s) => s.level != null)
  const first = reach?.order[0] ?? stakes[0].n
  const unit = t(taut ? 'field_day.page.unit.taut' : 'field_day.page.unit.metres')
  const away = tapes.some((tape) => tape.from != null)
  return {
    title: t('field_day.page.title', { work: staking.label }),
    when: `${dayText(day, { year: true })} · ${mapName}`,
    count: part ? `${countText(staking)} ${partText(part)}.` : countText(staking),
    part: part ? t('field_day.reach.page', { n: part.n, of: part.of }) : null,
    alert: knownNetwork ? t('field_day.networks.known') : null,
    fixed: { none: t('field_day.page.no_fixed'), between: between != null ? t('field_day.page.between', { metres: bothText(between, betweenTaut) }) : null, measured: t('field_day.page.measured_between'), hook: hookText },
    head: {
      n: t('field_day.page.head.stake'), a: t('field_day.page.head.a'), b: t('field_day.page.head.b'), level: t('field_day.page.head.level'), along: t(levels ? 'field_day.page.head.ground' : 'field_day.page.head.along'),
      plant: t('field_day.page.head.plant'), measured: t('field_day.page.head.measured'), seen: t('field_day.page.head.seen'),
    },
    unit: {
      a: unit, b: unit, along: stakes[0].n > 1 ? t('field_day.page.unit.since', { n: stakes[0].n }) : t('field_day.page.unit.metres'),
      level: t('field_day.page.unit.relief'), measured: t('field_day.page.unit.hose'),
    },
    metres: (m) => metres(m).replace(/ m$/, ''),
    level: levelText,
    sight: ([p, q]) => t('field_day.page.sight', { a: p, b: q }),
    foot: [
      taped ? t(taut ? 'field_day.page.foot_taut' : 'field_day.page.foot_tape') : null,
      away ? t('field_day.page.foot_from') : null,
      stakes.some((s) => s.sight) ? t('field_day.page.foot_sight') : null,
      tapes.some((tape) => tape.far) ? t('field_day.page.foot_far') : null,
      cm != null && levels ? t('field_day.page.foot_level', { n: stakes[0].n, cm }) : null,
      levels ? null : t('field_day.page.foot_no_level'),
      tapes.some((tape) => tape.hidden) ? t('field_day.page.foot_hidden') : null,
    ].filter((line): line is string => !!line),
    downhill: sketch.downhill && sketch.downhill.pct >= 0.5 ? t('field_day.page.downhill', { pct: formatNumber(sketch.downhill.pct) }) : null,
    contours: sketch.contourStep ? t('field_day.page.contours', { step: sketch.contourStep < 1 ? `${Math.round(sketch.contourStep * 100)} cm` : `${formatNumber(sketch.contourStep)} m` }) : null,
    north: 'N',
    order: {
      title: t('field_day.page.order.title'),
      steps: [
        taped ? t('field_day.page.order.check', { metres: between != null ? bothText(between, betweenTaut) : '' }) : t('field_day.page.order.anchor'),
        !taped ? t(plants ? 'field_day.page.order.first_free_plant' : 'field_day.page.order.first_free')
          : reach && reach.out.length === stakes.length ? t('field_day.page.order.first_far') : t(plants ? 'field_day.page.order.first_plant' : 'field_day.page.order.first', { n: first }),
        !taped ? t('field_day.page.order.rest_free')
          : away && reach ? t('field_day.page.order.rest_from', { list: orderText(reach.order.slice(1)) })
            : t(plants ? 'field_day.page.order.rest_plants' : corners ? 'field_day.page.order.rest_corners' : 'field_day.page.order.rest'),
        reach?.out.length && reach.out.length < stakes.length ? t('field_day.reach.out', { list: numbersText(reach.out) }) : null,
        staking.diagonals ? t('field_day.page.order.diagonals', { a: bothText(staking.diagonals[0].m, staking.diagonals[0].taut), b: bothText(staking.diagonals[1].m, staking.diagonals[1].taut) }) : null,
        t('field_day.page.order.walk'),
        plants ? null : t(staking.levelLine ? 'field_day.page.order.level_line' : 'field_day.page.order.level'),
        t('field_day.page.order.write'),
      ].filter((step): step is string => !!step),
    },
    doubts: { title: t('field_day.page.doubts') },
    notes: { title: t('field_day.page.notes'), back: t('field_day.page.back') },
    brand: 'Semisto Terranova',
  }
}
