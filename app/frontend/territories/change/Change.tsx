import type { MultiPolygon } from 'geojson'
import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { Droplets, MapPin } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChipButton } from '@/components/ui/ChipButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { CHANGE_INKS, ORIGIN_INKS } from '@/territories/change/inks'
import { changeAt, changeIn, communeOf, fetchChange, type ChangeSheet, type HereWater, type SeenWater } from '@/territories/change/changeSheet'
import type { ChangedPlace, StormChange, StormWorks } from '@/types/territories'

const c = (key: string, options?: Record<string, string | number>) => t(`territories.change.${key}`, options)
const count = (value: number, digits = 0) => value.toLocaleString(localeTag(), { maximumFractionDigits: digits })
const hectares = (value: number) => count(value, value < 10 ? 1 : 0)
/** Hectares worth telling. */
const TOLD = 0.1
/** A part of the flooded land in view this small is « nearly nothing ». */
const LITTLE = 0.15
/** Most of the water comes from farther over this. */
const MOSTLY = 0.6

/** The sheet of what a landscape changes, once it is wanted. */
export function useChange(works: StormWorks | undefined, wanted: boolean): ChangeSheet | null {
  const [sheet, setSheet] = useState<ChangeSheet | null>(null)
  const { changes, place } = works ?? {}
  useEffect(() => {
    if (!wanted || !changes || !place) return
    let gone = false
    fetchChange(changes, place).then((read) => { if (!gone) setSheet(read) }).catch((error: unknown) => console.warn('Change', error))
    return () => { gone = true; setSheet(null) }
  }, [wanted, changes, place])
  return sheet
}

/** The colours of the map of what changes. */
export function ChangeLegend({ change }: { change?: StormChange }) {
  const kinds = (['freed', 'lower', 'same', 'welcome', 'higher'] as const).filter((kind) => kind !== 'higher' || !change || change.higher_ha >= TOLD)
  return <Legend items={kinds.map((kind) => ({ ink: CHANGE_INKS[kind], text: c(`legend.${kind}`), hatched: kind === 'welcome' }))} />
}

export function OriginLegend() {
  return <Legend items={(['here', 'farther'] as const).map((from) => ({ ink: ORIGIN_INKS[from], text: c(`origin.${from}`) }))} />
}

function Legend({ items }: { items: { ink: string; text: string; hatched?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map(({ ink, text, hatched }) => (
        <li key={text} className="flex items-center gap-1.5">
          <span aria-hidden className="h-3.5 w-5 shrink-0 rounded-sm ring-1 ring-loam-900/15" style={hatched ? { backgroundImage: `repeating-linear-gradient(135deg, ${ink} 0 3px, color-mix(in srgb, ${ink} 35%, white) 3px 6px)` } : { backgroundColor: ink }} />{text}
        </li>
      ))}
    </ul>
  )
}

/**
 * What changes in the part of the land one is looking at: said in hectares,
 * and also when next to nothing does, with the reason and the way to where it
 * shows. Three pictures of one place never have to be compared by eye. The
 * figures are the commune's, unless the neighbours' land is planted too.
 */
export function InView({ map, sheet, change, boundary, neighbours, onGo }: { map: MapLibreMap | null; sheet: ChangeSheet | null; change?: StormChange; boundary: MultiPolygon | null; neighbours: boolean; onGo: (place: ChangedPlace) => void }) {
  const [seen, setSeen] = useState<SeenWater | null>(null)
  const commune = useMemo(() => (sheet && boundary && !neighbours ? communeOf(sheet.place, boundary) : undefined), [sheet, boundary, neighbours])
  useEffect(() => {
    if (!map || !sheet) return
    const look = () => setSeen(changeIn(sheet, outlineOf(map), commune))
    look()
    map.on('moveend', look)
    return () => { map.off('moveend', look) }
  }, [map, sheet, commune])
  if (!seen) return null
  if (seen.wet < 0.3 && seen.welcome < 0.3) return <p aria-live="polite">{c('view.dry')}</p>

  const { wet, freed, lower, welcome, higher, share } = seen
  const parts = [freed >= TOLD && c('view.freed', { area: hectares(freed) }), lower >= TOLD && c('view.lower', { area: hectares(lower), cm: count(seen.cm) }), welcome >= TOLD && c('view.welcome', { area: hectares(welcome) }), higher >= TOLD && c('view.higher', { area: hectares(higher) })].filter((part) => part !== false)
  const little = freed + lower + welcome < LITTLE * wet
  const best = change?.places[0]
  return (
    <div className="grid gap-1.5 rounded-xl bg-lichen-50 p-3" aria-live="polite">
      <p><span className="font-medium text-loam-900">{c(neighbours ? 'view.wet_around' : 'view.wet', { area: hectares(wet) })}</span> {parts.length ? `${c('view.with')} ${new Intl.ListFormat(localeTag(), { type: 'conjunction' }).format(parts)}.` : c('view.nothing')}</p>
      {1 - share >= MOSTLY && <p>{c(neighbours ? 'view.farther_still' : 'view.farther', { share: count((1 - share) * 100) })}</p>}
      {little && best && <ChipButton tone="leaf" className="justify-self-start text-base" icon={<MapPin aria-hidden />} onClick={() => onGo(best)}>{c('view.show')}</ChipButton>}
    </div>
  )
}

/** The land the map shows, as far as it can be read: not up to the haze. */
function outlineOf(map: MapLibreMap): [number, number][] {
  const { clientWidth: wide, clientHeight: high } = map.getContainer()
  const top = high * Math.max(0, (map.getPitch() - 40) / 60)
  return [[0, top], [wide, top], [wide, high], [0, high]].map(([x, y]) => { const { lng, lat } = map.unproject([x, y]); return [lng, lat] })
}

/** The places with the most houses: a click goes there. */
export function Places({ places, tone, onGo }: { places: ChangedPlace[]; tone?: 'leaf' | 'humus'; onGo: (place: ChangedPlace) => void }) {
  if (!places.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {places.slice(0, 5).map((place) => <ChipButton key={`${place.lng}-${place.lat}`} tone={tone} className="text-base" onClick={() => onGo(place)}>{[place.place, c('houses.count', { count: place.houses })].filter(Boolean).join(' · ')}</ChipButton>)}
    </div>
  )
}

/** What it does for the houses, said both ways, and where to go and see. */
export function Houses({ change, onGo }: { change: StormChange; onGo: (place: ChangedPlace) => void }) {
  return (
    <div className="grid gap-2">
      <p>{c('houses.lower', { count: change.houses_lower, all: count(change.houses) })} {c('houses.left', { count: change.houses_with })}</p>
      <Places places={change.places} tone="leaf" onGo={onGo} />
      {change.houses_higher > 0 ? <><p>{c('houses.higher', { count: change.houses_higher })}</p><Places places={change.higher} tone="humus" onGo={onGo} /></> : <p>{c('houses.none_higher')}</p>}
    </div>
  )
}

/** « And here? »: the water where one clicked, without the works and with them. */
export function Here({ map, sheet, at, only }: { map: MapLibreMap | null; sheet: ChangeSheet | null; at: { lng: number; lat: number } | null; only?: 'origin' }) {
  const water = useMemo(() => (sheet && at ? changeAt(sheet, [at.lng, at.lat]) : null), [sheet, at])
  if (!at || !water) return null
  return (
    <Slip map={map} at={at}>
      {only !== 'origin' && <p className="font-medium text-loam-900">{depths(water)}</p>}
      <p className="flex items-start gap-1.5"><Droplets className="mt-1 h-4 w-4 shrink-0 text-lichen-700" aria-hidden />{c(water.share >= 0.95 ? 'here.ours' : 'here.farther', { share: count((1 - water.share) * 100) })}</p>
    </Slip>
  )
}

function depths({ before, after, welcome }: HereWater): string {
  const cm = (metres: number) => count(Math.round(metres * 100))
  if (before < 0.05) return c(welcome ? 'here.welcome' : 'here.new', { after: cm(after) })
  if (after < 0.05) return c('here.freed', { before: cm(before) })
  return Math.abs(after - before) < 0.03 ? c('here.same', { before: cm(before) }) : c('here.change', { before: cm(before), after: cm(after) })
}

/** A slip of paper held on a point of the map. */
function Slip({ map, at, children }: { map: MapLibreMap | null; at: { lng: number; lat: number }; children: ReactNode }) {
  const [holder, setHolder] = useState<HTMLElement | null>(null)
  const { lng, lat } = at
  useEffect(() => {
    if (!map) return
    const marker = new Marker({ element: document.createElement('div'), anchor: 'bottom', offset: [0, -6] }).setLngLat([lng, lat]).addTo(map)
    setHolder(marker.getElement())
    return () => { marker.remove(); setHolder(null) }
  }, [map, lng, lat])
  return holder && createPortal(<div role="status" className="grid w-72 gap-1 rounded-xl bg-white px-3 py-2 text-base text-loam-800 shadow-lg ring-1 ring-loam-200">{children}</div>, holder)
}
