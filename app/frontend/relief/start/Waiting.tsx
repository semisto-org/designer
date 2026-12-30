import { Check, Circle, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useState, type ReactNode } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { AddressSearch } from '@/map/data/AddressSearch'
import type { MapData } from '@/types'
import { formatNumber } from '../format.ts'
import type { First } from './useFirstRelief.ts'
import '../fieldDay/fieldDay.css'
import './start.css'

/** Past this, the service is having a slow day (s). */
const SLOW_S = 18

type Props = {
  map: MapData
  first: First
  /** The heights are here: the view is laying them down. */
  laying: boolean
  /** Why the view could not. */
  trouble: string | null
  leaving: boolean
  onPlace: () => Promise<void>
}

/** Before the land stands: its place seen from above, laid flat in the notebook, and what to look for meanwhile. */
export function Waiting({ map, first, laying, trouble, leaving, onPlace }: Props) {
  const { state, error, coming, asking } = first
  const relief = state?.relief
  return (
    <div className={clsx('field-page absolute inset-0 z-40 overflow-y-auto', leaving && 'start-leaving')} aria-live="polite" data-start-waiting>
      <div className="mx-auto flex min-h-full max-w-[76rem] flex-col gap-6 px-6 py-6 pl-10 sm:gap-10 lg:flex-row lg:items-center lg:gap-14 lg:py-10">
        <figure className="mx-auto w-full max-w-[min(100%,54dvh)] shrink-0 lg:mx-0 lg:max-w-[min(44vw,76dvh)]">
          <Print photoUrl={relief?.photoUrl ?? null} spanM={relief?.spanM ?? null} placed={!!state?.hasPlace} address={map.address} />
        </figure>
        <div className="min-w-0 flex-1 pb-6 lg:max-w-lg">
          {!state?.available ? (
            <Page title={map.name}><p className="text-lg text-loam-700">{t('relief_start.waiting.unavailable')}</p><Home /></Page>
          ) : !state.hasPlace ? (
            <Address map={map} onPlace={onPlace} />
          ) : error || trouble ? (
            <Page title={t('relief_start.waiting.failed')}>
              <p className="text-lg text-loam-700">{trouble ?? error}</p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {trouble ? <Button size="lg" onClick={() => window.location.reload()}>{t('relief_start.waiting.retry')}</Button>
                  : <Button size="lg" disabled={asking} onClick={() => void first.ask(relief?.wide)}>{asking && <Loader2 className="size-5 animate-spin" aria-hidden />}{t('relief_start.waiting.retry')}</Button>}
                <Home />
              </div>
              <LookFor photo={relief?.photo === 'there'} />
            </Page>
          ) : (
            <Page title={t('relief_start.waiting.title')}>
              <Steps first={first} laying={laying} since={coming || asking || !relief} />
              <LookFor photo={relief?.photo === 'there'} />
            </Page>
          )}
        </div>
      </div>
    </div>
  )
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="font-serif text-[2.1rem] font-semibold leading-[1.05] text-loam-950 sm:text-[2.6rem]">{title}</h1>
      <div className="mt-4">{children}</div>
    </>
  )
}

const Home = () => <ButtonLink href="/maps" variant="ghost" size="lg">{t('relief_start.book.maps')}</ButtonLink>

function Address({ map, onPlace }: { map: MapData; onPlace: () => Promise<void> }) {
  const [going, setGoing] = useState(false)
  return (
    <Page title={t('relief_start.address.title')}>
      <p className="mb-5 text-lg text-loam-700">{t('relief_start.address.intro')}</p>
      <AddressSearch
        size="lg" regionId={map.region.id} label={t('relief_start.address.label')} placeholder={t('relief_start.address.placeholder')} submitLabel={t('relief_start.address.submit')}
        onSelect={({ lng, lat, label, zoom }) => {
          setGoing(true)
          api(`/maps/${map.id}`, { method: 'PATCH', body: { map: { address: label, center: [lng, lat], zoom } } })
            .then(onPlace)
            .catch(() => toast(t('relief_start.address.failed'), { tone: 'error' }))
            .finally(() => setGoing(false))
        }}
      />
      {going && <Loader2 className="mt-4 size-6 animate-spin text-prune-700" aria-hidden />}
    </Page>
  )
}

/** What was asked for and what came, as it comes; how long it takes is counted, never guessed. */
function Steps({ first, laying, since }: { first: First; laying: boolean; since: boolean }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!since) return
    const began = performance.now()
    const timer = window.setInterval(() => setSeconds(Math.floor((performance.now() - began) / 1000)), 500)
    return () => window.clearInterval(timer)
  }, [since])
  const { relief, providerLabel } = first.state ?? {}
  const photo = relief?.photo ?? 'coming'
  return (
    <>
      <ul className="space-y-2 text-lg leading-snug text-loam-800">
        <Step done={photo === 'there'} skipped={photo === 'none'}>{t(`relief_start.waiting.photo_${photo}`)}</Step>
        <Step done={laying}>
          {t('relief_start.waiting.ground', { provider: providerLabel ?? '' })}
          {!laying && seconds > 1 && <span className="ml-2 font-hand text-2xl leading-none tabular-nums text-prune-700">{t('relief_start.waiting.since', { seconds })}</span>}
        </Step>
        {laying && <Step>{t('relief_start.waiting.laying')}</Step>}
      </ul>
      {!laying && seconds >= SLOW_S && <p className="start-write mt-3 rounded-xl bg-humus-50 px-3 py-2 text-base text-loam-800">{t('relief_start.waiting.slow')}</p>}
    </>
  )
}

function Step({ done = false, skipped = false, children }: { done?: boolean; skipped?: boolean; children: ReactNode }) {
  const Icon = done ? Check : skipped ? Circle : Loader2
  return (
    <li className="start-write flex items-start gap-2.5">
      <Icon className={clsx('mt-0.5 size-5 shrink-0', done ? 'text-leaf-700' : skipped ? 'text-loam-400' : 'animate-spin text-prune-600')} strokeWidth={done ? 3 : 2} aria-hidden />
      <span>{children}</span>
    </li>
  )
}

/** The wait teaches to read a place: on its photo when there is one, in one's memory of it else. */
function LookFor({ photo }: { photo: boolean }) {
  const notes = photo ? ['look_hedges', 'look_grass', 'look_house'] : ['think_water', 'think_wind', 'think_sun']
  return (
    <section key={String(photo)} className="mt-7 border-t-2 border-dashed border-loam-300 pt-4">
      <h2 className="font-hand text-2xl font-bold leading-none text-prune-700">{t(photo ? 'relief_start.waiting.look' : 'relief_start.waiting.think')}</h2>
      <ol className="mt-3 space-y-2.5">
        {notes.map((note, i) => (
          <li key={note} className="start-write flex gap-3 text-base leading-snug text-loam-800" style={{ animationDelay: `${400 + i * 500}ms` }}>
            <span className="font-hand text-2xl font-bold leading-none text-humus-700" aria-hidden>{i + 1}</span>
            <span>{t(`relief_start.waiting.${note}`)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The aerial photo as a print stuck on the page; squared paper as long as it has not come. */
function Print({ photoUrl, spanM, placed, address }: { photoUrl: string | null; spanM: number | null; placed: boolean; address: string | null }) {
  const bar = spanM ? (spanM >= 800 ? 250 : 100) : null
  return (
    <div className="start-print relative mt-2 bg-white p-3 pb-9 shadow-xl ring-1 ring-loam-200">
      <span className="start-tape absolute -top-3 left-8 h-6 w-20 -rotate-6" aria-hidden />
      <span className="start-tape absolute -top-3 right-8 h-6 w-20 rotate-3" aria-hidden />
      <div className="start-squared relative aspect-square overflow-hidden">
        {photoUrl
          ? <img src={photoUrl} alt={t('relief_start.waiting.photo_alt')} className="start-photo size-full object-cover" />
          : (
            <svg viewBox="0 0 160 160" className="size-full" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" aria-hidden>
              <g className="text-prune-400">
                {['M8 118 C34 96 58 128 86 104 S132 86 154 98', 'M6 92 C32 74 60 102 88 80 S130 60 154 70', 'M10 66 C36 52 62 76 88 56 S126 38 152 44', 'M22 40 C46 30 64 50 88 34 S120 18 146 20'].map((d, i) => (
                  <path key={d} d={d} pathLength={1} className="start-pencil" style={{ animationDelay: `${i * 380}ms` }} />
                ))}
              </g>
            </svg>
          )}
        {placed && (
          <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center" aria-hidden>
            <svg viewBox="0 0 44 44" className={clsx('size-11', photoUrl ? 'text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]' : 'text-prune-700')} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
              <path d="M22 5 C33 4 39 13 38 23 C37 34 29 39 21 38 C10 37 5 29 6 20 C7 11 14 5 25 6" />
              <path d="M18 18 L26 26 M26 18 L18 26" />
            </svg>
          </span>
        )}
        <span className={clsx('absolute right-2 top-2 flex flex-col items-center font-hand text-2xl font-bold leading-none', photoUrl ? 'text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]' : 'text-prune-700')} aria-hidden>
          N<svg viewBox="0 0 12 26" className="h-7 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 25 V2 M6 2 L2 8 M6 2 L10 8" /></svg>
        </span>
        {bar && spanM && (
          <span className={clsx('absolute bottom-2 left-3 border-x-2 border-b-2 px-1 text-center font-hand text-xl font-bold leading-tight', photoUrl ? 'border-white text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]' : 'border-prune-700 text-prune-700')} style={{ width: `${(bar / spanM) * 100}%` }} aria-hidden>
            {formatNumber(bar)} m
          </span>
        )}
      </div>
      <p className="absolute inset-x-3 bottom-1.5 truncate text-center font-hand text-2xl leading-none text-loam-700">{placed ? address || t('relief_start.waiting.place') : ' '}</p>
    </div>
  )
}
