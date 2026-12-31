// « Les étages »: the edge one is planting reads itself. Its layers seen from
// the side, how bare its soil is year by year, and for the layer still
// missing two or three species that suit a place right there, with the reason:
// a touch takes the ink, the place shows in pencil on the land, and the hand
// plants there or anywhere else.

import clsx from 'clsx'
import { Layers3, Minus, Move, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { noonHour } from '@/relief/fitWords'
import { formatNumber } from '@/relief/format'
import type { StrokeHand } from '@/relief/stroke/hand'
import type { PlantInk } from '@/relief/stroke/plantStroke'
import { fine } from '@/relief/stroke/words'
import type { MapFeature } from '@/types'
import { ROLES, SUPPORT_M, type Guild, type Named, type Role } from './guild.ts'
import type { MetItem, Offer } from './met.ts'
import { canClimb, mainOf, supportFar, type Place } from './places.ts'
import { Section, SoilStrip } from './Section'
import { supportsOf, useOffers, usePlaceOf, useSuggestions, type Suggestion } from './useGuild'

const DOTS = { good: 'bg-leaf-600', fair: 'bg-humus-500', poor: 'bg-clay-500', unknown: 'bg-loam-400' }
const percent = (share: number) => new Intl.NumberFormat(localeTag(), { style: 'percent', maximumFractionDigits: 0 }).format(share)
const keyOf = ({ speciesId, varietyId }: Pick<MetItem, 'speciesId' | 'varietyId'>) => `${speciesId}:${varietyId ?? ''}`
const FOLDED = 'relief.guild.folded'
/** More of the soil than this without leaves over it fifteen years on: it asks for more of a carpet. */
const MOSTLY_BARE = 0.5
/** A pointer that stays this long (ms) on a proposal looks at it. */
const DWELL_MS = 350

export function GuildCard({ mapId, hand, guild, ink, year, today, quiet, small, holding, nameOf, onTake, onSearch, onMoveAll: carry, onSee }: {
  mapId: number
  hand: StrokeHand
  guild: Guild
  ink: PlantInk | null
  /** The year shown, and the one the plan is in. */
  year: number
  today: number
  quiet: boolean
  /** A phone: folded until one opens it. */
  small: boolean
  /** Plants are in the empty hand. */
  holding: boolean
  nameOf: (feature: MapFeature) => string
  onTake: (item: MetItem) => void
  /** Another plant than those offered: the ink's own search, on what the layer is called. */
  onSearch: (words: string) => void
  onMoveAll: () => void
  /** A place to look at: the eye goes there when something hides it, or would once this card is back. */
  onSee: (place: Place, behind: DOMRect | null, gently?: boolean) => void
}) {
  const [kept, setFolded] = useState(() => small || stored(FOLDED) === 'yes')
  // Something is in hand: its own ring and card come first, this one waits to be asked.
  const [opened, setOpened] = useState(false)
  useEffect(() => { setOpened(false) }, [holding])
  const folded = holding ? !opened : kept
  const [picked, setPicked] = useState<Role | null>(null)
  const { offers, lost, again } = useOffers(mapId, !folded)
  // Once it is there, the next one still missing comes forward by itself.
  const filled = ROLES.filter((role) => guild.layers[role]).join()
  useEffect(() => { setPicked(null) }, [filled])
  const shown = Math.min(30, Math.max(0, Math.round(year)))
  // A tree is judged fifteen years on, as under the hand: its place does not move when the ink lends that year.
  const judged = Math.max(shown, Math.min(30, today + 15))
  const [climbable, support] = useMemo(() => {
    const supports = supportsOf(hand, nameOf)
    return [canClimb(guild, supports), supportFar(guild, supports)] as const
  }, [guild, hand, nameOf])
  // First what is missing and can be planted now, then the soil that would stay bare.
  const next = guild.missing.find((one) => one !== 'climber' || climbable) ?? (guild.soil.bare[judged] > MOSTLY_BARE ? 'ground' : null) ?? guild.missing[0] ?? null
  const role = picked ?? next
  const suggestions = useSuggestions(hand, folded ? null : guild, role, offers, judged, nameOf)
  const own = usePlaceOf(mapId, hand, folded ? null : guild, ink, judged, nameOf)
  // Once planted, the ink has done its part: the next layer comes forward, and it can still plant more of the same.
  const inHand = ink != null && picked == null && !guild.members.some((one) => one.speciesId === ink.speciesId) && !guild.carpets.some(({ lines }) => lines.some((line) => line.speciesId === ink.speciesId))
  const card = useRef<HTMLElement>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const over = suggestions?.find(({ offer }) => keyOf(offer.item) === pointed) ?? null
  // It stays while the hand is down: a touch inside the carpet fills it.
  const [place, key] = folded ? [null, ''] : inHand ? [own, ink.key] : quiet ? [null, ''] : [over?.place ?? null, pointed ?? '']
  useEffect(() => {
    hand.offer(place && { ...place, key })
  }, [hand, place, key])
  useEffect(() => () => hand.offer(null), [hand])
  // The plant just taken: its place comes into sight, once.
  const box = useRef<DOMRect | null>(null)
  // Where this card is when it is whole: it comes back there once planted.
  useEffect(() => { if (card.current) box.current = card.current.getBoundingClientRect() })
  const taken = inHand && own && !folded ? ink.key : null
  useEffect(() => { if (taken && own) onSee(own, box.current) }, [taken]) // eslint-disable-line react-hooks/exhaustive-deps

  // One looks at a proposal: its place comes from under this card, if it lies there.
  const looked = over?.place
  useEffect(() => {
    if (!looked) return
    const timer = window.setTimeout(() => onSee(looked, box.current, true), DWELL_MS)
    return () => window.clearTimeout(timer)
  }, [looked]) // eslint-disable-line react-hooks/exhaustive-deps

  const soil = useMemo(() => {
    const now = t('relief_guild.card.soil', { share: percent(guild.soil.bare[shown]) })
    const { closes } = guild.soil
    const then = closes == null ? t('relief_guild.card.stays') : closes <= shown ? t('relief_guild.card.closed') : t('relief_guild.card.closes', { year: closes })
    return { now, then, label: t('relief_guild.card.strip', { from: today, year: shown, soil: now, closes: then }) }
  }, [guild, shown, today])

  // The trees grow and the share stays: why, in one line.
  const later = guild.soil.bare.slice(Math.min(shown, 5))
  const still = guild.soil.closes == null && !!guild.layers.tree && Math.max(...later) - Math.min(...later) < 0.05

  // In hand, the guild needs the land under it: its page folds.
  const onMoveAll = () => { setOpened(false); carry() }
  function fold(on: boolean) {
    setOpened(!on)
    setFolded(on)
    if (!small) store(FOLDED, on ? 'yes' : 'no')
  }
  if (folded) {
    return (
      <Button variant="secondary" className={clsx('stroke-ink mb-2 min-h-12 bg-paper! hover:text-prune-800! shadow-[0_3px_10px_rgb(26_26_26/0.16)]', quiet && 'opacity-40')} onClick={() => fold(false)}>
        <Layers3 className="size-5" aria-hidden />{next ? t(guild.layers[next] ? `relief_guild.more_of.${next}` : `relief_guild.missing.${next}`) : t('relief_guild.card.open')}
      </Button>
    )
  }
  // With the plant in hand the land comes first: the page of the layers steps aside until it is planted.
  if (inHand && ink && own) return <InHand name={ink.name} place={own} quiet={quiet} />
  const layer = role && guild.layers[role]
  const describe = (one: Role) => {
    const there = guild.layers[one]
    const name = capital(t(`relief_guild.roles.${one}`))
    return there ? t('relief_guild.card.there', { role: name, names: namesOf(there.named), height: fine(there.height[shown]) }) : t('relief_guild.card.is_missing', { role: name })
  }
  return (
    <section
      ref={card} aria-label={t('relief_guild.card.label')} data-keeps-clear=""
      className={clsx('field-page before:hidden! stroke-ink relative mb-2 w-80 max-w-[calc(100vw-var(--scene-left)-1.5rem)] rounded-2xl p-2 shadow-[0_6px_20px_rgb(26_26_26/0.2)] ring-1 ring-loam-200 transition-opacity', quiet ? 'pointer-events-none opacity-30' : 'pointer-events-auto')}
    >
      <IconButton label={t('relief_guild.card.fold')} onClick={() => fold(true)} className="absolute! left-0 top-0 z-1 size-[44px]!"><Minus /></IconButton>
      <Section guild={guild} year={shown} active={role} onPick={setPicked} describe={describe} />
      <div className="px-1.5 pt-0.5">
        <SoilStrip bare={guild.soil.bare} from={Math.min(29, today)} year={shown} label={soil.label} />
        <p className="truncate text-sm leading-5 text-loam-800" aria-hidden><span className="font-semibold text-loam-900">{soil.now}</span> · {soil.then}</p>
        {still && <p className="text-sm leading-snug text-loam-700">{t('relief_guild.card.only_low')}</p>}
      </div>
      {role ? (
        <>
          <div className="mt-1 flex items-center border-t border-loam-200 pl-1.5">
            <p className="min-w-0 flex-1 py-1 font-serif text-lg font-semibold leading-tight text-loam-900">{t(layer ? `relief_guild.more_of.${role}` : `relief_guild.missing.${role}`)}</p>
            {guild.ids.length > 1 && <IconButton label={t('relief_guild.card.move_all')} onClick={onMoveAll} className="size-[44px]!"><Move /></IconButton>}
            <IconButton label={t('relief_guild.card.other')} onClick={() => onSearch(t(`relief_guild.roles.${role}`))} className="size-[44px]!"><Search /></IconButton>
          </div>
          {layer && <p className="px-1.5 pb-1 text-sm leading-snug text-loam-800">{describe(role)} {t(role === 'climber' ? 'relief_guild.card.full_height' : 'relief_guild.card.full', { year: layer.full })}</p>}
          <Offered role={role} suggestions={suggestions} known={offers?.roles[role] ?? null} far={role === 'climber' ? support : null} lost={lost} onAgain={again} onTake={onTake} onPoint={setPointed} />
        </>
      ) : <Whole hand={hand} guild={guild} onMoveAll={onMoveAll} />}
    </section>
  )
}

/** Two or three species for the layer, each with its reason and its place. */
function Offered({ role, suggestions, known, far, lost, onAgain, onTake, onPoint }: {
  role: Role; suggestions: Suggestion[] | null; known: readonly Offer[] | null; lost: boolean
  /** The nearest support, for a climber. */
  far: { name: string; far: number } | null
  onAgain: () => void; onTake: (item: MetItem) => void; onPoint: (key: string | null) => void
}) {
  const tall = useMediaQuery('(min-height: 1000px)')
  if (lost) {
    return (
      <p className="flex items-center justify-between gap-2 px-1.5 text-sm text-loam-800">{t('relief_guild.card.lost')}
        <Button size="sm" variant="ghost" className="min-h-12" onClick={onAgain}>{t('relief_guild.card.retry')}</Button>
      </p>
    )
  }
  if (!suggestions || !known) return <p role="status" className="px-1.5 py-2 text-sm text-loam-700">{t('relief_guild.card.reading')}</p>
  if (!suggestions.length) return <p className="px-1.5 py-1.5 text-sm leading-snug text-loam-800">{t(!known.length ? 'relief_guild.card.none' : role === 'climber' && !far ? 'relief_guild.card.no_support' : role === 'climber' && far!.far > SUPPORT_M ? 'relief_guild.card.far_support' : 'relief_guild.card.no_spot', far ? { name: far.name, distance: fine(far.far) } : {})}</p>
  // What they all do is said once, over them.
  const helps = new Set(suggestions.map(({ offer }) => offer.helps))
  const shared = helps.size === 1 ? suggestions[0].offer.helps : null
  return (
    <>
      {shared && <p className="px-1.5 pb-0.5 text-sm leading-5 text-loam-800">{capital(shared)}</p>}
      <ul onPointerLeave={() => onPoint(null)}>
        {(tall ? suggestions : suggestions.slice(0, 2)).map(({ offer, place }) => (
          <li key={keyOf(offer.item)}>
            <RowButton
              className="min-h-[44px] items-start! px-1.5 py-1" onClick={() => onTake(offer.item)}
              onPointerEnter={() => onPoint(keyOf(offer.item))} onFocus={() => onPoint(keyOf(offer.item))} onBlur={() => onPoint(null)}
            >
              <span className={clsx('mt-1.5 size-3 shrink-0 rounded-full', DOTS[place.level])} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-medium leading-5 text-loam-900">{offer.item.name}</span>
                <span className="block text-sm leading-snug text-loam-700">{capital(reasonOf({ offer, place }, !shared))}</span>
              </span>
            </RowButton>
          </li>
        ))}
      </ul>
      <Source offers={suggestions.map(({ offer }) => offer)} />
    </>
  )
}

/** « Au soleil, côté sud · indigène, chez elle dans le pays ». */
function reasonOf({ offer, place }: Suggestion, helps: boolean): string {
  const side = place.side && t(`relief_guild.side.${place.side}`)
  const where = offer.role === 'climber' && place.of && side ? t(place.away ? 'relief_guild.against_far' : 'relief_guild.against', { name: place.of, side, ...(place.away ? { distance: fine(place.away) } : {}) }) : [place.light && t(`relief_guild.light.${place.light}`), side].filter(Boolean).join(', ')
  return [helps && offer.helps, where, offer.home].filter(Boolean).join(' · ')
}

/** Where the layers of these species are written: a role is never made up. */
export function Source({ offers }: { offers: readonly Offer[] }) {
  const names = [...new Set(offers.flatMap(({ source }) => source?.name ?? []))]
  if (!names.length) return null
  const sure = offers.every(({ source }) => source?.verified)
  return <p className="px-1.5 pt-0.5 text-sm text-loam-600">{t(sure ? 'relief_guild.card.source' : 'relief_guild.card.source_check', { name: names.join(', ') })}</p>
}

/** The one just taken: where it would go, and that one is free. */
function InHand({ name, place, quiet }: { name: string; place: Place; quiet: boolean }) {
  return (
    <div role="status" data-keeps-clear="" className={clsx('field-page before:hidden! pointer-events-none relative mb-2 w-72 rounded-2xl px-3.5 py-2.5 shadow-[0_3px_12px_rgb(26_26_26/0.18)] ring-1 ring-loam-200 transition-opacity', quiet && 'opacity-30')}>
      <p className="flex items-center gap-2 text-base font-medium leading-5 text-loam-900"><span className={clsx('size-3 shrink-0 rounded-full', DOTS[place.level])} aria-hidden />{name}</p>
      <p className="mt-1 font-hand text-[1.375rem] font-semibold leading-6 text-loam-900">{t(place.ring ? 'relief_guild.card.touch_carpet' : 'relief_guild.card.touch_ring')}</p>
    </div>
  )
}

/** Nothing is missing: what is left to do is outside. */
function Whole({ hand, guild, onMoveAll }: { hand: StrokeHand; guild: Guild; onMoveAll: () => void }) {
  const near = useMemo(() => nearestOld(hand, guild), [hand, guild])
  return (
    <div className="mt-1.5 border-t border-loam-200 px-1.5 pb-1 pt-1.5">
      <p className="font-serif text-lg font-semibold leading-tight text-loam-900">{t('relief_guild.card.whole')}</p>
      <p className="mt-1.5 border-l-2 border-leaf-500 pl-2 text-sm leading-snug text-leaf-800">{near ? t('relief_guild.card.go_see', { name: near, time: noonHour() }) : t('relief_guild.card.go_dig')}</p>
      <Button size="sm" variant="ghost" className="-mx-2 mt-1 min-h-[44px]" onClick={onMoveAll}><Move className="size-4" aria-hidden />{t('relief_guild.card.move_all')}</Button>
    </div>
  )
}

/** The tree already there whose shade reaches the guild. */
function nearestOld(hand: StrokeHand, guild: Guild): string | null {
  const main = mainOf(guild)
  if (!main) return null
  const own = new Set(guild.ids)
  let best: { name: string; far: number } | null = null
  for (const feature of hand.land.features()) {
    const { id, kind } = feature.properties
    if (kind !== 'existing_tree' || own.has(id)) continue
    const plant = hand.land.standing(id)?.plant
    const far = plant ? Math.hypot(plant.x - main.x, plant.y - main.y) : Infinity
    if (far < 25 && (!best || far < best.far)) best = { name: hand.named(feature), far }
  }
  return best?.name ?? null
}

function namesOf(named: readonly Named[]): string {
  const said = named.slice(0, 2).map(({ name, count }) => (count > 1 ? `${name} ×\u00a0${formatNumber(count)}` : name)).join(', ')
  return named.length > 2 ? `${said} ${t('relief_guild.card.and_more', { count: named.length - 2 })}` : said
}
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

function stored(key: string): string | null { try { return window.localStorage.getItem(key) } catch { return null } }
function store(key: string, value: string) { try { window.localStorage.setItem(key, value) } catch { /* private mode */ } }
