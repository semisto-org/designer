import { ArrowLeft, ArrowRight, ExternalLink, Footprints, MapPin } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { ChangeLegend, OriginLegend, Places } from '@/territories/change/Change'
import type { Chapter, ChapterName } from '@/territories/plan/chapters'
import { Pilot, Pilots } from '@/territories/plan/Pilots'
import { amount, count, given } from '@/territories/plan/words'
import { Doubt } from '@/territories/storm/Doubt'
import { Sketch, Swatch } from '@/territories/works/Work'
import type { PilotValley, PlanKind, Storm, StormWorks } from '@/types/territories'

const p = (key: string, options?: Record<string, string | number>) => t(`territories.plan.story.${key}`, options)
/** The pages that say how much of each work there is. */
const LISTED: ChapterName[] = ['slopes', 'hold', 'room', 'feed']

/**
 * The proposal told in a few pages, to someone who has five minutes and must
 * then decide: what happened, where the water came from, what is
 * proposed from the top of the land to its bottom, what that changes and
 * what it does not, and the first three places to go and see. Each page shows one
 * thing on the map, and nothing else.
 */
export function Story({ chapters, at, plan, storm, age, valley, onTurn, onAsk, onGo, onValley, onWhole, onEnd }: {
  chapters: Chapter[]; at: number; plan: StormWorks; storm: Storm; age: 1 | 5 | 15 | 30
  /** The small valley that is open, on the page where one is chosen. */
  valley: PilotValley | null
  onTurn: (page: number) => void; onAsk: (kind: PlanKind) => void; onGo: (place: { lng: number; lat: number }) => void
  onValley: (valley: number | null) => void; onWhole: () => void; onEnd: () => void
}) {
  const { name, kinds } = chapters[at]
  const works = plan.works as NonNullable<StormWorks['works']>
  return (
    <div className="grid gap-4">
      {name !== 'pilot' || !plan.pilots ? <Page name={name} plan={plan} storm={storm} age={age} onGo={onGo} />
        : valley ? <Pilot valley={valley} valleys={plan.pilots.valleys} summer={plan.pilots.summer_mm} onPick={onValley} onAsk={onAsk} onOutlet={() => { const [lng, lat] = valley.outlet; onGo({ lng, lat }) }} onWhole={onWhole} />
          : <Pilots valleys={plan.pilots.valleys} onPick={onValley} />}
      {kinds && LISTED.includes(name) && (
        <ul className="flex flex-wrap gap-1.5">
          {kinds.flatMap((kind) => { const text = amount(kind, works); return text ? [<li key={kind}><ChipButton className="text-base" icon={<Swatch kind={kind} />} onClick={() => onAsk(kind)}>{text}</ChipButton></li>] : [] })}
        </ul>
      )}
      <nav aria-label={p('pages')} className="flex flex-wrap items-center gap-2">
        {at > 0 && <IconButton label={p('back')} onClick={() => onTurn(at - 1)} className="ring-1 ring-loam-200"><ArrowLeft /></IconButton>}
        {at < chapters.length - 1
          ? <Button onClick={() => onTurn(at + 1)}>{p(`next.${chapters[at + 1].name}`)}<ArrowRight className="h-4 w-4" aria-hidden /></Button>
          : <Button onClick={onEnd}>{p('end')}</Button>}
      </nav>
    </div>
  )
}

function Page({ name, plan, storm, age, onGo }: { name: ChapterName; plan: StormWorks; storm: Storm; age: 1 | 5 | 15 | 30; onGo: (place: { lng: number; lat: number }) => void }) {
  const works = plan.works as NonNullable<StormWorks['works']>
  const { change } = plan
  switch (name) {
    case 'flood': return (
      <>
        <p>{p('flood.text')}</p>
        <Figures>
          {change && <Figure value={count(change.houses)} text={p('flood.houses', { count: change.houses })} />}
          <Figure value={count(storm.most ?? 0)} text={p('flood.area')} />
        </Figures>
        <Places places={change?.hit ?? []} onGo={onGo} />
        {storm.check?.found_share != null && <p>{p('flood.limits', { share: count(storm.check.found_share * 100) })}</p>}
        <Doubt storm={storm} />
        <Outside>{p('flood.go')}</Outside>
      </>
    )
    case 'origin': return (
      <>
        <p>{p('origin.text')}</p>
        <OriginLegend />
        {change && <Figures><Figure value={p('percent', { share: count(change.farther * 100) })} text={p('origin.farther')} /></Figures>}
        <p>{p(change && change.farther >= 0.5 ? 'origin.so_together' : 'origin.so_here')}</p>
      </>
    )
    case 'slopes': return <><p>{p('slopes.text')}</p><Sketch key="hedge" kind="hedge" age={age} start="flood" /></>
    case 'hold': return <><p>{works.basins ? p('hold.text', { count: works.basins, volume: count(Math.round((works.basin_m3 ?? 0) / 1000) * 1000) }) : p('hold.none')}</p><Sketch key="hold" kind={works.basins ? 'basin' : 'pond'} age={age} start="flood" /></>
    case 'room': return <><p>{p('room.text')}</p><Sketch key="wet" kind="wet" age={age} start="flood" /></>
    case 'feed': return (
      <>
        <p>{p('feed.text')}</p>
        <Sketch key="feed" kind={works.alley_ha ? 'alley' : 'orchard'} age={age} />
        {works.homes_share && <Figures><Figure value={p('percent', { share: count(works.homes_share[1] * 100) })} text={p('feed.life', { before: count(works.homes_share[0] * 100) })} /></Figures>}
      </>
    )
    case 'change': return change ? (
      <>
        <p>{p('change.when')}</p>
        <p className="font-serif text-3xl leading-tight tabular-nums text-loam-900">{p('change.from_to', { before: count(change.houses), after: count(change.houses_with) })}</p>
        <Figures><Figure value={count(change.houses_lower)} text={p('change.lower')} /></Figures>
        <p>{p('change.not_all')}</p>
        <ChangeLegend />
        <Places places={change.places} tone="leaf" onGo={onGo} />
        {change.houses_higher > 0 && <><p>{t('territories.change.houses.higher', { count: change.houses_higher })}</p><Places places={change.higher} tone="humus" onGo={onGo} /></>}
        <p>{p('change.land', { freed: count(change.freed_ha), lower: count(change.lower_ha), higher: count(change.higher_ha), let_in: count(change.let_in_ha) })}</p>
        <p className="rounded-xl bg-loam-50 p-3">{p('change.elsewhere')}</p>
      </>
    ) : null
    case 'neighbours': return storm.neighbours?.change ? (
      <>
        <p>{p('neighbours.text', { area: count(storm.neighbours.works?.around_km2 ?? 0) })}</p>
        <ChangeLegend />
        <Figures>
          {change && <Figure value={count(change.houses_with)} text={p('neighbours.alone')} />}
          <Figure value={count(storm.neighbours.change.houses_with)} text={p('neighbours.together')} />
        </Figures>
        <p className="rounded-xl bg-loam-50 p-3">{p('neighbours.careful')}</p>
      </>
    ) : null
    case 'pilot': return null
    case 'start': return <Start plan={plan} storm={storm} onGo={onGo} />
  }
}

/** The first three places, from the quickest to the longest to do, with whom; and which doors to knock on. */
function Start({ plan, storm, onGo }: { plan: StormWorks; storm: Storm; onGo: (place: { lng: number; lat: number }) => void }) {
  const visits = plan.works?.visits ?? []
  const steps = (['hedge', 'wet', 'basin'] as const).flatMap((kind) => { const place = visits.find((visit) => visit.kind === kind); return place ? [{ kind, place }] : [] })
  return (
    <>
      {!plan.pilots?.valleys.length && <p className="font-medium text-loam-900">{p('start.pilot')}</p>}
      <p>{p('start.text', { count: steps.length })}</p>
      <ol className="grid gap-3">
        {steps.map(({ kind, place }) => (
          <li key={kind} className="grid justify-items-start gap-2 rounded-2xl bg-leaf-50 p-4">
            <p className="flex items-start gap-2 font-medium text-loam-900"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{p(`start.${kind}`)}</p>
            <ChipButton tone="leaf" className="text-base" icon={<MapPin aria-hidden />} onClick={() => onGo(place)}>{place.place ?? place.stream ?? p('start.see')}</ChipButton>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-loam-50 p-3">{p('start.agreed', { area: count(Math.round(given(plan.works) / 10) * 10) })}</p>
      {storm.partners && storm.partners.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-xl">{p('start.who')}</h3>
          <ul className="grid gap-2">
            {storm.partners.map(({ key, url }) => (
              <li key={key}><a href={url} target="_blank" rel="noopener noreferrer" className="font-medium text-prune-800 underline decoration-prune-300 underline-offset-2">{t(`territories.partners.${key}.name`)}<ExternalLink className="mb-0.5 ml-1 inline h-4 w-4" aria-hidden /></a> {t(`territories.partners.${key}.what`)}</li>
            ))}
          </ul>
          <p className="text-loam-600">{t('territories.partners.checked')}</p>
        </div>
      )}
    </>
  )
}

/** What only going there can tell. */
function Outside({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-2 rounded-xl bg-leaf-50 p-3"><Footprints className="mt-0.5 h-5 w-5 shrink-0 text-leaf-700" aria-hidden />{children}</p>
}

function Figures({ children }: { children: ReactNode }) {
  return <dl className="grid gap-2">{children}</dl>
}

function Figure({ value, text }: { value: string; text: string }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 rounded-2xl bg-loam-50 p-4">
      <dt className="order-2">{text}</dt>
      <dd className="order-1 font-serif text-4xl leading-none tabular-nums text-loam-900">{value}</dd>
    </div>
  )
}
