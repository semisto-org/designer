// The hand's figures in words, as the sheets of the elements write them.
import { t } from '@/lib/i18n'
import { fitWords } from '@/relief/fitWords'
import { formatNumber, formatSurface } from '@/relief/format'
import { POINT_GATE_M } from './drain.ts'
import type { Made } from './hand.ts'
import type { Close } from './near.ts'
import type { Note } from './notes.ts'

/** Two figures after the comma never help on the land: 3,4 m, then 18 m. */
export const metres = (m: number) => `${formatNumber(m, m < 10 && m % 1 ? 1 : 0)} m`
/** To the centimetre under a metre, the decimetre under ten: a round distance reads as one. */
export const fine = (m: number) => (m < 0.995 ? `${formatNumber(Math.round(m * 100), 0)} cm` : metres(Math.round(m * 10) / 10))
export const surface = (m2: number) => (m2 < 10 && m2 % 1 ? `${formatNumber(m2, 1)} m²` : formatSurface(m2))

/** Water held, to the litre under a cubic metre, to the tenth above: the sheet's own rounding. */
export function water(m3: number): string {
  if (m3 < 1) return t('drawing.computed.liters', { value: formatNumber(Math.round(m3 * 1000)) })
  return t('drawing.computed.cubic_meters', { value: formatNumber(m3, m3 % 1 ? 1 : 0) })
}

/** What stands too close, how far, and why it matters. */
export function closeLine({ rule, metres: far, other, year }: Pick<Close, 'rule' | 'metres' | 'year'> & { other: { name: string } }): string {
  const words = { name: other.name, distance: fine(far) }
  // Two plants whose growth is known: the year they come to it, not a round fifteen.
  if (year != null && (rule === 'tight' || rule === 'crown' || rule === 'touch')) {
    return joined(year < 1 ? t(`relief_repair.near.now.${rule}`, words) : t(`relief_repair.near.year.${rule}`, { ...words, year }))
  }
  return joined(t(`relief_repair.near.${rule}`, words))
}

export type Lines = { title: string; more: string[] }

type Gathering = Extract<Note, { kind: 'swale' | 'pond' | 'ditch' }>
/** `named`: its title already says what it is. */
function waterLines(note: Gathering, named = false): string[] {
  return [
    ...(note.kind === 'ditch' ? [t(named ? 'relief_stroke.note.drops' : 'relief_stroke.note.falls', { drop: metres(note.fallM) })] : []),
    ...(note.kind === 'swale' && note.moved ? [t('relief_stroke.note.on_contour')] : []),
    ...(note.gathersM2 != null ? [t(note.beyond ? 'relief_stroke.note.gathers_beyond' : 'relief_stroke.note.gathers', { area: surface(note.gathersM2) })] : []),
    ...(note.kind !== 'ditch' && note.holdsM3 != null ? [t('relief_stroke.note.holds', { volume: water(note.holdsM3) })] : []),
  ]
}

/** How a path climbs, and what gets up it. */
function pathLines({ way, steepest, gathersM2, beyond }: Extract<Note, { kind: 'path' }>): string[] {
  return [
    ...(steepest && steepest.climb !== 'flat' ? [t('relief_stroke.note.steepest', { slope: `${formatNumber(steepest.pct)} %`, length: metres(steepest.overM) })] : []),
    ...(steepest ? [t(`relief_stroke.climb.${way}.${steepest.climb}`)] : []),
    ...(gathersM2 != null ? [t(beyond ? 'relief_stroke.note.crossed_beyond' : 'relief_stroke.note.crossed', { area: surface(gathersM2) })] : []),
  ]
}

/** What it takes to stand a building level, and where its winter shade goes. */
function shelterLines({ cutM3, fillM3, shadowM }: Extract<Note, { kind: 'shelter' }>): string[] {
  return [
    ...(cutM3 == null || fillM3 == null ? [] : [cutM3 || fillM3 ? t('relief_stroke.note.earth', { cut: earth(cutM3), fill: earth(fillM3) }) : t('relief_stroke.note.no_earth')]),
    ...(shadowM > 0 ? [t('relief_stroke.note.shades', { length: metres(shadowM) })] : []),
  ]
}
const earth = (m3: number) => `${formatNumber(m3, m3 < 10 && m3 % 1 ? 1 : 0)} m³`
const sides = (note: { length: number; width: number }) => t('relief_stroke.note.sides', { length: formatNumber(note.length, note.length % 1 ? 1 : 0), width: formatNumber(note.width, note.width % 1 ? 1 : 0) })

const row = (note: Extract<Note, { kind: 'row' }>, spacing: number) => (note.full
  ? t('relief_stroke.note.full', { count: note.count })
  : t('relief_stroke.note.every', { distance: metres(spacing), length: metres(note.lengthM) }))

/** Why a plant, a row or a patch is not at its best where it goes. */
export function fit({ about, partly = false }: { about: string | null; partly?: boolean }): string[] {
  if (!about) return []
  const why = fitWords(about)
  return [partly ? t('relief_stroke.note.partly', { why: why[0].toLowerCase() + why.slice(1) }) : why]
}

/** The crown that takes its light, and since when: « Noyer commun lui prend le soleil dès l'an 8 ». */
function shaded({ shade }: Extract<Note, { kind: 'plant' }>): string[] {
  if (!shade?.name) return []
  return [shade.from == null ? t('relief_stroke.note.shade_of', { name: shade.name }) : t('relief_stroke.note.shade_from', { name: shade.name, year: shade.from })]
}

/** A figure is never parted from its unit at the end of a line. */
export const joined = (text: string) => text.replace(/([≈×]) /g, '$1\u00a0').replace(/ (?=(?:m[²³]?|%|×|:)(?:[ ,.;)\u00a0]|$))/g, '\u00a0')
const joinedLines = ({ title, more }: Lines): Lines => ({ title: joined(title), more: more.map(joined) })

/** What rides beside the tip. */
export const noteLines = (note: Note, name: string, spacing: number): Lines => joinedLines(noted(note, name, spacing))
/** What its tag says once it is drawn. */
export const madeLines = (made: Pick<Made, 'note' | 'ink'>): Lines => joinedLines(tagged(made))

function noted(note: Note, name: string, spacing: number): Lines {
  switch (note.kind) {
    case 'swale':
    case 'ditch': return { title: metres(note.lengthM), more: waterLines(note) }
    case 'path': return { title: metres(note.lengthM), more: pathLines(note) }
    case 'shelter': return { title: sides(note), more: shelterLines(note) }
    case 'pond': return { title: t('relief_stroke.note.pond', { area: surface(note.areaM2) }), more: waterLines(note) }
    case 'gathers': return { title: '', more: [t(note.beyond ? 'relief_stroke.note.here_beyond' : 'relief_stroke.note.here', { area: surface(note.gathersM2), width: metres(POINT_GATE_M * 2) })] }
    case 'plant': return { title: t(`relief.planting.fit.${note.level}`), more: [...fit(note), ...(note.also ?? []).flatMap((about) => fit({ about })), ...shaded(note)] }
    case 'row': return { title: t('relief_stroke.note.count', { count: note.count, name }), more: [row(note, spacing), ...fit(note)] }
    case 'patch': return { title: t('relief_stroke.note.count', { count: formatNumber(note.count), name }), more: [t('relief_stroke.note.over', { area: surface(note.areaM2) }), ...fit(note)] }
    case 'hint': return { title: '', more: [t(`relief_stroke.hint.${note.hint}`)] }
  }
}

function tagged({ note, ink }: Pick<Made, 'note' | 'ink'>): Lines {
  const name = ink.kind === 'plant' ? ink.name : ''
  const spacing = ink.kind === 'plant' ? ink.spacing : 0
  if (note.kind === 'swale') return { title: t('relief_stroke.made.swale', { length: metres(note.lengthM) }), more: waterLines(note) }
  if (note.kind === 'ditch') return { title: t('relief_stroke.made.ditch', { length: metres(note.lengthM) }), more: waterLines(note, true) }
  if (note.kind === 'path') return { title: t(`relief_stroke.made.${note.way}`, { length: metres(note.lengthM) }), more: pathLines(note) }
  if (note.kind === 'shelter') return { title: t('relief_stroke.made.shelter', { sides: sides(note) }), more: shelterLines(note) }
  if (note.kind === 'pond') return { title: t('relief_stroke.made.pond', { area: surface(note.areaM2) }), more: waterLines(note) }
  if (note.kind === 'patch') return { title: t('relief_stroke.made.patch', { name }), more: [t('relief_stroke.made.plants', { count: formatNumber(note.count), area: surface(note.areaM2) }), ...fit(note)] }
  if (note.kind === 'row') return { title: t('relief_stroke.note.count', { count: note.count, name }), more: [row(note, spacing), ...fit(note)] }
  const { more, title } = noted(note, name, spacing)
  return { title: name, more: [title, ...more] }
}
