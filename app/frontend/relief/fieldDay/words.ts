// The words of the field notebook: figures as one reads them on a tape, and
// what the page one takes outside says.

import { formatNumber, t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { PageWords } from './page.ts'
import type { SketchData, Staking } from './types.ts'

/** As a tape reads: 45,71 m. */
export function metres(m: number): string {
  return `${new Intl.NumberFormat(localeTag(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(m)} m`
}

/** Against the first stake: « +12 cm », « −2 cm », « 0 cm », and past a metre « −7,11 m ». */
export function levelText(m: number): string {
  const cm = Math.round(m * 100)
  return `${cm > 0 ? '+' : cm < 0 ? '−' : ''}${Math.abs(cm) < 100 ? `${Math.abs(cm)} cm` : metres(Math.abs(m))}`
}

const upper = (text: string) => text.charAt(0).toLocaleUpperCase(localeTag()) + text.slice(1)

export function dayText(iso: string, { year = false, weekday = true } = {}): string {
  return upper(new Date(`${iso}T12:00:00`).toLocaleDateString(localeTag(), { ...(weekday ? { weekday: 'long' as const } : {}), day: 'numeric', month: 'long', ...(year ? { year: 'numeric' as const } : {}) }))
}
export const monthText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(localeTag(), { month: 'long' })

/** « 9 piquets, tous les 4,57 m · 36,55 m de long ». */
export function countText(staking: Staking): string {
  const count = staking.stakes.length
  const drop = staking.drop == null ? '' : ` ${t('field_day.book.count_drop', { drop: levelText(staking.drop).replace('+', '') })}`
  if (staking.shape === 'corners') return `${t('field_day.book.count_corners', { count })}.${drop}`
  if (staking.shape === 'points') return t('field_day.book.count_plants', { count })
  const apart = staking.stakes[1]?.fromPrevious
  const line = t('field_day.book.count_line', { count, spacing: apart ? metres(apart) : '', length: metres(staking.ground ?? staking.length ?? 0) })
  return `${line}${drop}`
}

/** The words of the sheet, in the reader's language. */
export function pageWords(staking: Staking, sketch: SketchData, day: string, mapName: string): PageWords {
  const { between, a, b } = staking.fixed
  const plants = staking.shape === 'points'
  const cm = staking.tolerance ? Math.round(staking.tolerance.m * 100) : null
  const taped = !!a && !!b
  return {
    title: t('field_day.page.title', { work: staking.label }),
    when: `${dayText(day, { year: true })} · ${mapName}`,
    count: countText(staking),
    fixed: { none: t('field_day.page.no_fixed'), between: between != null ? t('field_day.page.between', { metres: metres(between) }) : null, measured: t('field_day.page.measured_between') },
    head: {
      stake: t('field_day.page.head.stake'), a: t('field_day.page.head.a'), b: t('field_day.page.head.b'), level: t('field_day.page.head.level'), along: t('field_day.page.head.along'),
      plant: t('field_day.page.head.plant'), measured: t('field_day.page.head.measured'), seen: t('field_day.page.head.seen'),
    },
    metres: (m) => metres(m).replace(/ m$/, ''),
    level: levelText,
    foot: [
      taped ? t('field_day.page.foot_tape') : null,
      cm != null ? t('field_day.page.foot_level', { cm }) : null,
      staking.stakes.some((s) => s.a?.hidden || s.b?.hidden) ? t('field_day.page.foot_hidden') : null,
    ].filter((line): line is string => !!line),
    downhill: sketch.downhill && sketch.downhill.pct >= 0.5 ? t('field_day.page.downhill', { pct: formatNumber(sketch.downhill.pct) }) : null,
    contours: sketch.contourStep ? t('field_day.page.contours', { step: sketch.contourStep < 1 ? `${Math.round(sketch.contourStep * 100)} cm` : `${formatNumber(sketch.contourStep)} m` }) : null,
    north: 'N',
    order: {
      title: t('field_day.page.order.title'),
      steps: [
        taped ? t('field_day.page.order.check', { metres: between != null ? metres(between) : '' }) : t('field_day.page.order.anchor'),
        taped ? t(plants ? 'field_day.page.order.first_plant' : 'field_day.page.order.first') : null,
        t(plants ? 'field_day.page.order.rest_plants' : staking.shape === 'corners' ? 'field_day.page.order.rest_corners' : 'field_day.page.order.rest'),
        staking.diagonals ? t('field_day.page.order.diagonals', { a: metres(staking.diagonals[0].m), b: metres(staking.diagonals[1].m) }) : null,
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
