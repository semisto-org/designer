// The hand's figures in words, as the sheets of the elements write them.
import { t } from '@/lib/i18n'
import { formatNumber, formatSurface } from '@/relief/format'
import type { Made, Note } from './hand.ts'

/** Two figures after the comma never help on the land: 3,4 m, then 18 m. */
export const metres = (m: number) => `${formatNumber(m, m < 10 && m % 1 ? 1 : 0)} m`
const surface = (m2: number) => (m2 < 10 && m2 % 1 ? `${formatNumber(m2, 1)} m²` : formatSurface(m2))

/** Water held, to the litre under a cubic metre, to the tenth above: the sheet's own rounding. */
export function water(m3: number): string {
  if (m3 < 1) return t('drawing.computed.liters', { value: formatNumber(Math.round(m3 * 1000)) })
  return t('drawing.computed.cubic_meters', { value: formatNumber(m3, m3 % 1 ? 1 : 0) })
}

export type Lines = { title: string; more: string[] }

function waterLines(note: Extract<Note, { kind: 'swale' | 'pond' }>): string[] {
  return [
    ...(note.gathersM2 != null ? [t(note.beyond ? 'relief_stroke.note.gathers_beyond' : 'relief_stroke.note.gathers', { area: surface(note.gathersM2) })] : []),
    ...(note.holdsM3 != null ? [t('relief_stroke.note.holds', { volume: water(note.holdsM3) })] : []),
  ]
}

const row = (note: Extract<Note, { kind: 'row' }>, spacing: number) => (note.full
  ? t('relief_stroke.note.full', { count: note.count })
  : t('relief_stroke.note.every', { distance: metres(spacing), length: metres(note.lengthM) }))

/** Why a row or a patch is not at its best where it goes. */
const fit = (note: { level: string; about: string | null }) => (note.about ? [t(`relief.planting.fit.${note.about}`)] : [])

/** What rides beside the tip. */
export function noteLines(note: Note, name: string, spacing: number): Lines {
  switch (note.kind) {
    case 'swale': return { title: metres(note.lengthM), more: waterLines(note) }
    case 'pond': return { title: t('relief_stroke.note.pond', { area: surface(note.areaM2) }), more: waterLines(note) }
    case 'gathers': return { title: '', more: [t(note.beyond ? 'relief_stroke.note.here_beyond' : 'relief_stroke.note.here', { area: surface(note.gathersM2) })] }
    case 'plant': return { title: t(`relief.planting.fit.${note.level}`), more: fit(note) }
    case 'row': return { title: t('relief_stroke.note.count', { count: note.count, name }), more: [row(note, spacing), ...fit(note)] }
    case 'patch': return { title: t('relief_stroke.note.count', { count: formatNumber(note.count), name }), more: [t('relief_stroke.note.over', { area: surface(note.areaM2) }), ...fit(note)] }
    case 'hint': return { title: '', more: [t(`relief_stroke.hint.${note.hint}`)] }
  }
}

/** What its tag says once it is drawn. */
export function madeLines({ note, ink }: Made): Lines {
  const name = ink.kind === 'plant' ? ink.name : ''
  const spacing = ink.kind === 'plant' ? ink.spacing : 0
  if (note.kind === 'swale') return { title: t('relief_stroke.made.swale', { length: metres(note.lengthM) }), more: waterLines(note) }
  if (note.kind === 'pond') return { title: t('relief_stroke.made.pond', { area: surface(note.areaM2) }), more: waterLines(note) }
  if (note.kind === 'patch') return { title: t('relief_stroke.made.patch', { name }), more: [t('relief_stroke.made.plants', { count: formatNumber(note.count), area: surface(note.areaM2) }), ...fit(note)] }
  if (note.kind === 'row') return { title: t('relief_stroke.note.count', { count: note.count, name }), more: [row(note, spacing), ...fit(note)] }
  const { more, title } = noteLines(note, name, spacing)
  return { title: name, more: [title, ...more] }
}
