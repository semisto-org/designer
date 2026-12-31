import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Footprints, MapPin, MessageCircle, Pause, PencilLine, Play, RotateCcw, SunMedium, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { tf as t } from '@/lib/content'
import { localeTag } from '@/lib/locale'
import { GROWTH_YEARS, SEASON_MONTH, yearsBetween, type Season } from '@/relief/growth'
import { toGrid } from '@/relief/grid'
import { hasProject } from '@/relief/scenario'
import type { SharedView } from '@/relief/sharedView'
import { useFlyKeys } from '@/relief/useFlyKeys'
import { thaw } from '../edition.ts'
import { BEFORE_MS, boundsOf, comingYear, headingTo, metresBetween, overview, readingMs, roseOf, scenesOf } from '../journey.ts'
import type { Said, WalkEdition, WalkFiles } from '../types.ts'
import { AnswerSlip } from './AnswerSlip.tsx'
import { metaOf } from './drawing.ts'
import { Glide } from './glide.ts'
import { Plan } from './Plan.tsx'
import { Route, type Mark } from './Route.tsx'
import { Time } from './time.ts'
import { useLand } from './useLand.ts'
import { useOnSite } from './useOnSite.ts'
import { Words } from './Words.tsx'
import { Years } from './Years.tsx'
import './walk.css'

export type WalkPageProps = {
  walk: WalkEdition
  me: string | null
  /** Who speaks for the team, by their first name. */
  host: string
  /** Answers are still received. */
  open: boolean
  /** What one wrote here before, from this browser. */
  said: Said[]
  files: WalkFiles
  buildingsUrl: string | null
  roadsUrl: string | null
  /** Where an answer goes; null for the person who composes. */
  answersUrl: string | null
  /** Above the page: the person who composes decides there. */
  children?: ReactNode
}

/** Close enough to a stop to be at it, on the land (m). */
const ARRIVED_M = 12
/** Farther than this from the land, one is not there yet (m). */
const AWAY_M = 400
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = window.setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { window.clearTimeout(timer); resolve() }, { once: true })
})
const first = (name: string) => name.split(' ')[0]

/**
 * A client walks through their garden: the relief, a few stops, the years
 * that pass before their eyes, and a word left where they touch the land.
 * Everything it knows is the frozen copy it was given.
 */
export default function WalkPage({ walk, me, host, open, said: before, files, buildingsUrl, roadsUrl, answersUrl, children }: WalkPageProps) {
  const garden = useMemo(() => thaw(walk, files), [walk, files])
  const { stops } = garden
  const canvas = useRef<HTMLDivElement>(null)
  // The drawn plan instead of the relief, asked for on a slow phone.
  const [plan, setPlan] = useState(false)
  const { land, state, show, credit } = useLand(garden, { container: canvas, buildingsUrl, roadsUrl, off: plan })
  const there = state === 'there' && !plan
  const flat = plan || state === 'failed'

  const present = useMemo(() => Math.min(GROWTH_YEARS, Math.max(0, yearsBetween(garden.growing.origin, garden.growing.today))), [garden])
  const time = useMemo(() => new Time(present), [present])
  const [year, setYear] = useState(Math.round(present))
  const changes = useMemo(() => hasProject(garden.features), [garden])
  const [today, setToday] = useState(true)
  const season = useRef<Season | null>(null)

  /** Null before the first stop. */
  const [at, setAt] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  // The hand turned the land since the last stop: nothing moves by itself any more.
  const [loose, setLoose] = useState(false)
  const [place, setPlace] = useState<{ at: [number, number]; thing: string | null } | null>(null)
  const [said, setSaid] = useState<Said[]>(before)
  // Not sent yet: touched the wrong place, or left it, one finds them again at the next.
  const unsent = useRef('')
  /** Reading one's own words again: those of one place, or all of them. */
  const [reading, setReading] = useState<number | 'all' | null>(null)
  const [thanks, setThanks] = useState(false)
  const { here, start: startOnSite, leave: leaveSite, possible } = useOnSite()

  const glide = useRef<Glide | null>(null)
  const run = useRef<AbortController | null>(null)
  const stop = at == null ? null : stops[at]
  const bounds = useMemo(() => boundsOf(garden.boundary, stops), [garden, stops])
  const above = useMemo<SharedView>(() => overview(stops, bounds), [stops, bounds])

  // ---- The years, on the land and on the page.
  useEffect(() => time.follow((now) => {
    land.current?.setPlantYear(now)
    setYear(Math.round(now))
  }), [time, land])

  const paint = useCallback((asItIs: boolean) => {
    setToday(asItIs)
    show(asItIs)
  }, [show])

  const dress = useCallback((next: Season) => {
    if (season.current === next) return
    season.current = next
    land.current?.setPlantMonth(SEASON_MONTH[next])
  }, [land])

  const halt = useCallback(() => {
    run.current?.abort()
    glide.current?.stop()
    time.stop()
  }, [time])

  // The relief is there (again): it shows what the page says.
  useEffect(() => {
    const c = land.current
    if (!there || !c) return
    glide.current = new Glide(() => land.current, calm())
    c.setPlantYear(time.year)
    if (season.current) c.setPlantMonth(SEASON_MONTH[season.current])
    c.followView(at == null ? above : stops[at].view, 1)
    return () => { glide.current?.stop(); glide.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [there])

  /** To a stop: the eye goes there, then what it has to show passes. `on`: the walk goes on by itself after it. */
  const go = useCallback(async (index: number, on: boolean) => {
    halt()
    const { signal } = (run.current = new AbortController())
    const next = stops[index]
    if (!next) return
    setAt(index)
    setPlaying(on)
    setLoose(false)
    setEnded(false)
    setPlace(null)
    setReading(null)
    setThanks(false)
    const [opening, after] = scenesOf(next, present)
    if (opening.today) { paint(true); time.jump(opening.year) }
    dress(next.season)
    if (land.current && land.current.sun.mode !== 'off' && !next.sun) void land.current.setSun({ mode: 'off' })
    if (glide.current && !(await glide.current.to(next.view))) return
    if (signal.aborted) return
    const shown = after ?? opening
    if (after) await wait(BEFORE_MS, signal)
    if (signal.aborted) return
    if (!shown.today) {
      paint(false)
      await time.pass(shown.year, calm())
      if (signal.aborted) return
    }
    if (next.sun) void land.current?.setSun({ mode: 'instant', ...next.sun })
    if (!on) return
    await wait(readingMs(`${next.name} ${next.sentence}`), signal)
    if (signal.aborted) return
    if (index + 1 < stops.length) void go(index + 1, true)
    else { setPlaying(false); setEnded(true) }
  }, [stops, present, halt, paint, dress, time, land])
  useEffect(() => () => run.current?.abort(), [])

  const pause = () => { halt(); setPlaying(false) }
  const begin = () => void go(0, true)
  function goToYear(next: number) {
    pause()
    paint(false)
    void time.pass(next, calm())
  }
  function goToToday() {
    pause()
    paint(true)
    time.jump(present)
  }

  // ---- The hand on the land: it always wins, and a touch asks for a word.
  const down = useRef<[number, number] | null>(null)
  function onDown(event: React.PointerEvent) { down.current = [event.clientX, event.clientY] }
  function onMove(event: React.PointerEvent) {
    if (!down.current || !event.buttons || Math.hypot(event.clientX - down.current[0], event.clientY - down.current[1]) < 6) return
    byHand()
  }
  function byHand() {
    if (glide.current && (playing || !loose)) { halt(); setPlaying(false); setLoose(true) }
  }
  function onUp(event: React.PointerEvent) {
    const from = down.current
    down.current = null
    const c = land.current
    if (!from || !c || !there || Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 6) return
    const spot = c.groundPoint(event)
    if (spot) speak([spot.lng, spot.lat], c.plantAt(event)?.name ?? null)
  }
  function speak(where: [number, number], thing: string | null) {
    pause()
    setThanks(false)
    setReading(null)
    setPlace({ at: where, thing })
  }
  function read(which: number | 'all') {
    pause()
    setPlace(null)
    setReading(which)
  }
  /** The eye goes over a place, as high as it was. */
  function lookAt(where: [number, number]) {
    const view = land.current?.sharedView()
    if (!view) return
    halt()
    setLoose(true)
    void glide.current?.to({ ...view, center: where })
  }
  useFlyKeys(land, there && !place)
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      // The slip opens with the caret in it: one leaves it from there too.
      if (event.key === 'Escape' && (place || reading != null)) { setPlace(null); setReading(null); return }
      if ((event.target as HTMLElement | null)?.closest('input, textarea')) return
      if (event.key === 'PageDown' || event.key === 'n') void go(at == null ? 0 : Math.min(stops.length - 1, at + 1), false)
      else if (event.key === 'PageUp' || event.key === 'p') void go(Math.max(0, (at ?? 0) - 1), false)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [go, at, place, reading, stops.length])

  // ---- On the land itself: how far the stop is, and the page turns when one gets there.
  const standing = here.state === 'there' ? here : null
  const meta = useMemo(() => metaOf(garden), [garden])
  const away = useMemo(() => {
    if (!standing) return false
    const p = toGrid(meta, standing.at)
    const inside = p.x >= 0 && p.y >= 0 && p.x <= (meta.cols - 1) * meta.cellSizeM && p.y <= (meta.rows - 1) * meta.cellSizeM
    return !inside && metresBetween(standing.at, bounds.center) > AWAY_M
  }, [standing, meta, bounds])
  const toward = standing && !away ? stops[Math.min(stops.length - 1, at ?? 0)] : null
  const left = toward ? metresBetween(standing!.at, toward.view.center) : null
  const reached = useRef(new Set<string>())
  useEffect(() => {
    if (!standing || away) return
    const close = stops.findIndex((s) => metresBetween(standing.at, s.view.center) <= ARRIVED_M)
    if (close < 0 || reached.current.has(stops[close].id)) return
    reached.current.add(stops[close].id)
    void go(close, false)
  }, [standing, away, stops, go])

  const marks = useMemo<Mark[]>(() => [
    ...said.flatMap((one) => (one.at ? [{ key: `said:${one.id}`, at: one.at, paper: true, children: (
      <Button variant="ghost" onClick={() => read(one.id)} aria-label={t('relief_walk.page.words.open', { words: one.body })} className="walk-flag">
        <MessageCircle className="walk-flag-sign" aria-hidden /><span className="walk-flag-words">{one.body}</span>{one.replies.length > 0 && <span className="walk-flag-back">{t('relief_walk.page.words.answered', { name: one.replies[one.replies.length - 1].by })}</span>}
      </Button>
    ) }] : [])),
    ...(place ? [{ key: 'place', at: place.at, children: <span className="walk-pin"><MapPin className="h-9 w-9" strokeWidth={1.6} aria-hidden /></span> }] : []),
    ...(standing && !away ? [{ key: 'me', at: standing.at, children: <span className="walk-me"><Footprints className="h-5 w-5" aria-hidden /></span> }] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [said, place, standing, away])

  // On a land already planted the first years are behind: « été 2024 » after « aujourd'hui » would read backwards.
  const calendar = useCallback((y: number) => comingYear(garden.growing, y), [garden])
  const when = (season: Season, y: number) => {
    const coming = calendar(y)
    if (coming == null) return y < 1 ? t('relief_walk.page.planting') : t(`relief_walk.page.seasons_of.${season}`, { year: Math.floor(y) })
    return t(`relief_walk.page.seasons.${season}`, { year: coming })
  }
  const last = stops.length - 1
  const shows = stop && !stop.today && !today && changes
  const back = [...said].reverse().find((one) => one.replies.length)

  const leaf = reading != null ? (
    <Words
      key="words" said={reading === 'all' ? [...said].reverse() : said.filter((one) => one.id === reading)} host={host}
      onGo={there ? lookAt : null} onMore={open ? (where) => speak(where, null) : null} onClose={() => setReading(null)}
    />
  ) : place ? (
    open ? (
      <AnswerSlip
        key={place.at.join()} at={place.at} thing={place.thing} host={host} url={answersUrl}
        unsent={unsent}
        onSent={(one) => { unsent.current = ''; setSaid((now) => [...now, one]); setPlace(null); setThanks(true) }} onClose={() => setPlace(null)}
      />
    ) : (
      <div className="flex items-start gap-2"><p className="py-2 text-base text-loam-700">{t('relief_walk.page.errors.closed')}</p><IconButton label={t('relief_walk.page.answer.close')} onClick={() => setPlace(null)} className="size-[44px]!"><X /></IconButton></div>
    )
  ) : stop == null ? (
    <div className="walk-write flex flex-col gap-3" key="cover">
      {me && <p className="font-hand text-3xl leading-none text-prune-700">{t('relief_walk.page.cover.dear', { name: first(me) })}</p>}
      <h1 className="font-serif text-[2.1rem] font-semibold leading-[1.05] text-prune-950">{t('relief_walk.page.cover.title')}</h1>
      {/* Back to read what one was answered: that comes first, the introduction has been read. */}
      {here.state === 'off' && !back && <p className="text-base leading-relaxed text-loam-700">{t('relief_walk.page.cover.body', { host: host, count: stops.length })}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button size="lg" onClick={begin}><Play className="h-5 w-5" aria-hidden />{t('relief_walk.page.cover.start')}</Button>
        {possible && here.state === 'off' && <Button size="lg" variant="ghost" onClick={startOnSite}><Footprints className="h-5 w-5" aria-hidden />{t('relief_walk.page.site.start')}</Button>}
      </div>
    </div>
  ) : (
    <div className="walk-write flex flex-col gap-2" key={ended ? 'end' : stop.id} aria-live="polite">
      <p className="flex items-center gap-2 font-hand text-xl leading-none text-loam-500">
        {ended ? t('relief_walk.page.end.mark') : t('relief_walk.page.stop', { number: at! + 1, count: stops.length })}
        {!ended && <span className="text-prune-600">{today ? t('relief_walk.page.as_it_is') : when(stop.season, year)}</span>}
      </p>
      <h1 className="font-serif text-[1.9rem] font-semibold leading-[1.08] text-prune-950">{ended ? t('relief_walk.page.end.title') : stop.name}</h1>
      {(ended || stop.sentence) && <p className={clsx(ended ? 'text-base leading-relaxed text-loam-700' : 'font-hand text-[1.7rem] leading-[1.12] text-prune-800')}>{ended ? t('relief_walk.page.end.body', { host: host }) : stop.sentence}</p>}
      {thanks && <p role="status" className="font-hand text-2xl leading-tight text-leaf-700">{t(answersUrl ? 'relief_walk.page.answer.sent' : 'relief_walk.page.answer.pretend', { host: host })}</p>}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 pt-1">
        <IconButton label={t('relief_walk.page.previous')} disabled={at === 0} onClick={() => void go(at! - 1, false)} className="size-12!"><ChevronLeft /></IconButton>
        <IconButton label={t(playing ? 'relief_walk.page.pause' : 'relief_walk.page.play')} tone="solid" onClick={() => (playing ? pause() : void go(ended ? 0 : at!, true))} className="size-12!">{playing ? <Pause /> : ended ? <RotateCcw /> : <Play />}</IconButton>
        <IconButton label={t('relief_walk.page.next')} disabled={at === last} onClick={() => void go(at! + 1, false)} className="size-12!"><ChevronRight /></IconButton>
        {loose && there && <Button variant="ghost" onClick={() => void go(at!, false)} className="min-h-12">{t('relief_walk.page.back')}</Button>}
        {shows && !loose && <Button variant="ghost" onClick={goToToday} className="min-h-12">{t('relief_walk.page.before')}</Button>}
        {today && !stop.today && <Button variant="ghost" onClick={() => goToYear(stop.year)} className="min-h-12">{t('relief_walk.page.after')}</Button>}
      </div>
    </div>
  )

  return (
    <div className="walk-page fixed inset-0 overflow-hidden bg-paper" data-flat={flat || undefined} data-walk={plan ? 'plan' : state}>
      <div className="walk-picture absolute">
        <div
          ref={canvas} hidden={plan} className={clsx('absolute inset-0 touch-none', !there && 'opacity-0')} data-walk-land
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onWheel={byHand}
        />
        {!there && (
          <div className="walk-paper absolute inset-0 flex items-center justify-center p-4 pt-16">
            <Plan
              garden={garden} today={today} year={year} stop={stop} stops={stops} at={at} marks={marks} className="h-full w-full"
              onStop={flat ? (i) => void go(i, false) : undefined} onTouch={flat ? (where) => speak(where, null) : undefined}
            />
          </div>
        )}
        <Route land={land} stops={stops} at={at} onStop={(i) => void go(i, false)} marks={marks} ready={there} free={at == null || loose || ended} />
      </div>

      {state === 'coming' && !plan && <p role="status" className="walk-coming font-hand text-2xl text-prune-800">{t('relief_walk.page.coming')}</p>}
      {state === 'failed' && !plan && !stop && <p role="status" className="walk-coming font-hand text-2xl text-prune-800">{t('relief_walk.page.drawn')}</p>}

      <section className="walk-leaf" aria-label={t('relief_walk.page.title')}>
        <div className="walk-leaf-inner">
          {leaf}
          {!place && reading == null && said.length > 0 && (
            <Button variant="ghost" onClick={() => read('all')} className="mt-1 min-h-[44px] self-start px-0! font-hand! text-2xl! font-normal! leading-tight!" data-words-open>
              <MessageCircle className="h-5 w-5 shrink-0" aria-hidden /><span className={clsx(back && 'walk-wash')}>{back ? t('relief_walk.page.words.back', { name: back.replies[back.replies.length - 1].by }) : t('relief_walk.page.words.yours')}</span>
            </Button>
          )}
          {here.state !== 'off' && !place && (
            <div className="mt-3 flex items-center gap-2 border-t border-dashed border-prune-200 pt-2 text-base text-loam-700" role="status">
              <Footprints className="h-5 w-5 shrink-0 text-leaf-700" aria-hidden />
              <p className="min-w-0 flex-1">
                {here.state === 'looking' ? t('relief_walk.page.site.looking') : here.state === 'refused' ? t('relief_walk.page.site.refused')
                  : away ? t('relief_walk.page.site.away')
                    : left != null && left <= ARRIVED_M ? t('relief_walk.page.site.arrived')
                      : t('relief_walk.page.site.toward', { number: (at ?? 0) + 1, metres: Math.round(left ?? 0), way: t(`relief_walk.page.rose.${roseOf(headingTo(standing!.at, toward!.view.center))}`) })}
              </p>
              <IconButton label={t('relief_walk.page.site.stop')} onClick={leaveSite} className="size-[44px]!"><X /></IconButton>
            </div>
          )}
          {!place && !stop && here.state !== 'off' && <p className="pt-1 text-sm text-loam-500">{t('relief_walk.page.site.private')}</p>}
          {!place && reading == null && (there || flat) && open && said.length === 0 && stop && (
            <p className="walk-hint pt-1 font-hand text-xl leading-tight text-loam-500"><PencilLine className="mr-1 inline h-5 w-5 -translate-y-0.5" aria-hidden />{t('relief_walk.page.touch', { host: host })}</p>
          )}
        </div>
        {!place && changes && <Years time={time} today={today} year={year} onToday={goToToday} onYear={goToYear} calendar={calendar} className={clsx('walk-years-in', !stop && 'walk-years-wait')} />}
      </section>

      <footer className="walk-foot text-sm text-loam-600">
        <span>{t('relief_walk.page.made', { date: new Date(walk.made_on).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }) })}</span>
        {state !== 'failed' && <Button variant="ghost" size="sm" onClick={() => { pause(); setPlan(!plan) }} className="min-h-[44px]">{plan ? <SunMedium className="h-4 w-4" aria-hidden /> : <PencilLine className="h-4 w-4" aria-hidden />}{t(plan ? 'relief_walk.page.relief' : 'relief_walk.page.drawing')}</Button>}
        <LanguageSwitch className="[&_a]:inline-flex [&_a]:min-h-[44px] [&_a]:items-center" />
        <span className="walk-credit">{credit}</span>
      </footer>
      {children}
    </div>
  )
}
