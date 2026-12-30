import { CalendarCheck, Loader2, Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { MapFeature } from '@/types'
import { formatDepth, formatNumber, formatSurface, formatVolume } from '../format.ts'
import { polygonMask, toGrid, toLngLat } from '../grid.ts'
import { noonSun } from '../plantFit.ts'
import { sunPosition } from '../sun.ts'
import { DrainField, type Spot } from '../stroke/drain.ts'
import { marksOf, shadedShare, shadowReach } from './marks.ts'
import { middleOf, shapeOf } from './outline.ts'
import { OnFirst, Title, type PageProps } from './StartBook.tsx'
import { roughly, saturdayOf, seasonOf, sightOf, walkTo, type Sight } from './visit.ts'

const Reads = ({ children }: { children: ReactNode }) => <p className="mt-3 text-lg leading-snug text-loam-900">{children}</p>
const Lesson = ({ children }: { children: ReactNode }) => <p className="mt-4 border-l-4 border-humus-300 pl-3 text-base leading-snug text-loam-800">{children}</p>
/** What the land measures, as one would write it in the margin. */
const Figure = ({ children }: { children: ReactNode }) => <p className="field-underline mt-4 inline-block font-hand text-[3rem] font-bold leading-[0.95] tabular-nums text-prune-800">{children}</p>

/** Whole land in view, from the south, where the winter sun stands. */
function useWholeLand({ kit, controller, look, landed }: PageProps, pitch: number) {
  useEffect(() => {
    const meta = controller.current?.strokeLand?.meta
    if (meta) look?.at(shapeOf(meta, kit.outline.get().shown.boundary).flat(2), { pitch, bearing: 0 })
  }, [controller, kit, look, pitch, landed])
}

/** Less of the land than this in the shade at noon in December: the light is not what is missing. */
const OPEN_SHARE = 0.35

/** December noon: what lies in the shade, and how far the tall tree reaches. */
export function DecemberPage(props: PageProps) {
  const { map, controller, sun, elements, acts, go, landed, onFirst } = props
  useWholeLand(props, 48)
  useEffect(() => { acts.noon(true); return () => acts.noon(false) }, [landed]) // eslint-disable-line react-hooks/exhaustive-deps

  const [share, setShare] = useState<number | null>(null)
  useEffect(() => {
    const view = controller.current
    const meta = view?.strokeLand?.meta
    if (sun.mode !== 'instant' || !view?.lastMask || !meta) return
    setShare(shadedShare(view.lastMask, polygonMask(meta, map.boundary)))
  }, [sun, controller, map.boundary, landed])

  const { tree } = marksOf(elements)
  const height = Number(tree?.properties.height_m) || null
  const reach = useMemo(() => {
    const view = controller.current
    const land = view?.standingLand
    const at = view?.location
    if (!land || !at || !height || tree?.geometry.type !== 'Point') return null
    const trunk = toGrid(land.meta, tree.geometry.coordinates)
    const [lng, lat] = at
    const noon = (month: number) => shadowReach(land, trunk, height, noonSun({ year: new Date().getUTCFullYear(), month, day: 21 }, lat, lng, sunPosition))
    const [december, june] = [noon(12), noon(6)]
    return december == null || june == null ? null : { december, june }
  }, [controller, height, tree, landed])

  return (
    <>
      <Title>{t('relief_start.december.title')}</Title>
      <OnFirst {...props} />
      {/* The first relief sees no tree: a share of shade read on it would be false. */}
      {onFirst && sun.mode === 'instant' && (
        <>
          <Figure>{formatNumber(sun.altitude)}°</Figure>
          <Reads>{t('relief_start.december.sun_first', { height: formatNumber(sun.altitude) })}</Reads>
        </>
      )}
      {!onFirst && share != null && sun.mode === 'instant' && (
        <>
          <Figure>{formatNumber(share * 100)} %</Figure>
          <Reads>{t('relief_start.december.sun', { height: formatNumber(sun.altitude), share: formatNumber(share * 100) })}</Reads>
        </>
      )}
      {reach && <Reads>{t('relief_start.december.tree', { december: formatNumber(reach.december), june: formatNumber(reach.june) })}</Reads>}
      {!onFirst && share != null && <Lesson>{t(share < OPEN_SHARE ? 'relief_start.december.lesson_open' : 'relief_start.december.lesson_shade')}</Lesson>}
      <Button size="lg" className="mt-5 w-full" onClick={() => go('storm')}>{t('relief_start.december.next')}</Button>
    </>
  )
}

/** An hour of heavy rain on one's own ground. */
export function StormPage(props: PageProps) {
  const { kit, acts, stats, playing, rain, go, landed } = props
  useWholeLand(props, 44)
  useEffect(() => { acts.storm(true); return () => acts.storm(false) }, [landed]) // eslint-disable-line react-hooks/exhaustive-deps
  const mm = (rain.intensity * rain.duration) / 60
  const stopped = !!stats && stats.time > 0 && !stats.raining
  return (
    <>
      <Title>{t('relief_start.storm.title')}</Title>
      <OnFirst {...props} />
      <Figure>{stats && !stopped ? `${formatNumber(Math.min(rain.duration, stats.time / 60))} min` : `${formatNumber(mm)} mm`}</Figure>
      <Reads>{t('relief_start.storm.falls', { rain: formatNumber(mm), volume: formatVolume((mm / 1000) * kit.outline.areaM2) })}</Reads>
      {stopped && <Lesson>{t('relief_start.storm.after')}</Lesson>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" className="min-h-[44px]" onClick={acts.togglePlay}>{playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}{t(!playing ? 'relief_start.storm.play' : stopped ? 'relief_start.storm.freeze' : 'relief_start.storm.pause')}</Button>
        <Button variant="ghost" className="min-h-[44px]" onClick={() => acts.storm(true)}><RotateCcw className="size-4" aria-hidden />{t('relief_start.storm.again')}</Button>
      </div>
      <Button size="lg" className="mt-5 w-full" onClick={() => go('visit')}>{t('relief_start.storm.next')}</Button>
    </>
  )
}

/** The visit as the map has it (FieldDay::FirstVisit). */
type Visit = { taskId: number; noteId: number | null; dueOn: string | null; done: boolean }
type Found = { sight: Sight; from: 'house' | 'tree' | 'middle'; paces: number; metres: number; towards: string }

/** One thing the relief cannot know, to go and see with one's boots on. */
export function VisitPage(props: PageProps) {
  const { map, start, kit, controller, elements, look, landed, fine, onFirst, acts } = props
  const [found, setFound] = useState<Found | null>(null)
  const [busy, setBusy] = useState(false)
  const today = useMemo(() => new Date(), [])
  const saturday = saturdayOf(today)
  const failed = fine.is === 'failed'

  useEffect(() => {
    const view = controller.current
    const land = view?.standingLand
    // The first relief is read only when there will be no other, and for what it can say.
    if (!view || !land || (onFirst && !failed)) return
    let gone = false
    const { meta, ground } = land
    void Promise.all([view.ensureStation(), DrainField.read(ground, meta.cols, meta.rows, meta.cellSizeM)]).then(([station, drain]) => {
      const { drainage } = view
      if (gone || !station || !drainage) return
      const outline = shapeOf(meta, kit.outline.get().shown.boundary)
      const marks = marksOf(elements)
      const roofs = view.knownBuildings.flatMap(({ rings }) => shapeOf(meta, { type: 'Polygon', coordinates: rings }))
      const sight = sightOf({ meta, ground, drain, depression: drainage.depression, slope: station.slope, frost: station.frost, coarse: onFirst || start.sourceM != null }, outline, roofs)
      if (!sight) return
      const house = marks.house && middleOf(shapeOf(meta, marks.house.geometry))
      const tree = marks.tree?.geometry.type === 'Point' ? toGrid(meta, marks.tree.geometry.coordinates) : null
      const from: Spot = house ?? tree ?? middleOf(outline)!
      const next: Found = { sight, from: house ? 'house' : tree ? 'tree' : 'middle', ...walkTo(from, sight.at) }
      setFound(next)
      const metres = Math.min(9, Math.max(4, Math.sqrt((sight.areaM2 ?? 50) / Math.PI) * 1.25))
      kit.pin({ at: sight.at, metres, words: t(`relief_start.visit.sights.${sight.is}`) })
      const { x, y } = sight.at
      look?.at([from, ...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => ({ x: x + dx * metres * 2, y: y + dy * metres * 2 }))], { pitch: 48, least: 45 })
    })
    return () => { gone = true; kit.pin(null) }
    // Read once a page and a relief: what one sets down meanwhile does not move the visit.
  }, [controller, kit, look, landed, onFirst, failed]) // eslint-disable-line react-hooks/exhaustive-deps

  // Noted once per map, whatever the tab or the language: the server says so.
  const [visit, setVisit] = useState<Visit | null | undefined>(undefined)
  useEffect(() => {
    let gone = false
    void api<{ visit: Visit | null }>(`/maps/${map.id}/first_visit`).then((said) => said.visit, () => null).then((said) => { if (!gone) setVisit((now) => now ?? said) })
    return () => { gone = true }
  }, [map.id])
  // Its pin taken back (« Annuler »), its task went with it; one whose pin is gone alone was done, or taken over.
  const noted = visit && (visit.noteId == null || elements.some(({ properties: p }) => p.id === visit.noteId)) ? visit : null

  /** A pin on the land and a task for Saturday, tied to it: the phone leads there. */
  async function keep() {
    const lent = kit.get()
    const meta = controller.current?.strokeLand?.meta
    if (!found || !lent || !meta) return
    setBusy(true)
    const { is, at } = found.sight
    const name = t(`relief_start.visit.sights.${is}`)
    const [lng, lat] = toLngLat(meta, at)
    try {
      await lent.keeper.outbox.settled()
      const said = await api<{ visit: Visit; feature: MapFeature | null }>(`/maps/${map.id}/first_visit`, { method: 'POST', body: { visit: {
        lng, lat, name, due_on: saturday,
        title: t('relief_start.visit.task', { sight: name.toLowerCase(), paces: formatNumber(found.paces), from: t(`relief_start.visit.from_${found.from}`) }),
        notes: [why(found.sight), t(`relief_start.visit.${seasonOf(today.getMonth() + 1)}.${is}`), walk(found)].join('\n'),
      } } })
      if (said.feature) lent.keeper.made(t('undo.labels.create', { name }), said.feature)
      setVisit(said.visit)
    } catch {
      toast(t('relief_start.visit.not_kept'), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Title>{t('relief_start.visit.title')}</Title>
      <OnFirst {...props} />
      {!found ? <Loader2 className="mt-5 size-6 animate-spin text-prune-700" aria-hidden /> : (
        <>
          <Figure>{t(`relief_start.visit.sights.${found.sight.is}`)}</Figure>
          <Reads>{why(found.sight)}</Reads>
          <p className="mt-2 text-base font-semibold leading-snug text-loam-800">{walk(found)}</p>
          <Lesson>{t(`relief_start.visit.${seasonOf(today.getMonth() + 1)}.${found.sight.is}`)}</Lesson>
          {noted ? (
            <>
              <p className="start-write mt-5 flex items-center gap-2 text-lg font-semibold text-leaf-800"><CalendarCheck className="size-5" aria-hidden />{noted.done || !noted.dueOn ? t(noted.done ? 'relief_start.visit.done' : 'relief_start.visit.kept_undated') : t('relief_start.visit.kept', { day: new Date(`${noted.dueOn}T12:00`).toLocaleDateString(localeTag(), { weekday: 'long', day: 'numeric', month: 'long' }) })}</p>
              <Button size="lg" className="mt-3 w-full" onClick={acts.saturday}>{t('relief_start.visit.open_day')}</Button>
            </>
          ) : (
            <Button size="lg" className="mt-5 w-full" disabled={busy || visit === undefined} onClick={() => void keep()}>{busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <CalendarCheck className="size-5" aria-hidden />}{t('relief_start.visit.keep')}</Button>
          )}
        </>
      )}
    </>
  )
}

function why({ is, depthM, areaM2, drainedM2, beyond, slopePct }: Sight): string {
  if (is === 'runoff' && drainedM2 == null) return t('relief_start.visit.why.runoff_coarse')
  if (is === 'runoff' && beyond) return t('relief_start.visit.why.runoff_beyond', { area: formatSurface(roughly(drainedM2!, true)) })
  return t(`relief_start.visit.why.${is}`, { depth: formatDepth(depthM ?? 0), area: formatSurface(is === 'runoff' ? roughly(drainedM2 ?? 0) : areaM2 ?? 0), slope: formatNumber(slopePct ?? 0) })
}
const walk = ({ paces, from, towards, metres }: Found): string => (metres < 4
  ? `${t(`relief_start.visit.from_${from}`)}: ${t('relief_start.visit.here')}`
  : t('relief_start.visit.walk', { paces: formatNumber(paces), from: t(`relief_start.visit.from_${from}`), towards: t(`relief_start.visit.towards.${towards}`) }))
