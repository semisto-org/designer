// The species that could grow at the very place of what one holds, each with
// its reason: those of the same layer the person already chose, those the
// catalogue knows to do well there, then the rest of the place's plants; any
// other by its name or its role. One touch takes it.

import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { keyOf } from '@/relief/guild/compose.ts'
import type { Role } from '@/relief/guild/guild'
import { Source } from '@/relief/guild/GuildCard'
import { InkSearch } from '@/relief/guild/InkSearch'
import type { MetItem, Offer } from '@/relief/guild/met'
import { useOffers } from '@/relief/guild/useGuild'
import { capital } from '@/relief/keep/names'
import { paletteNeeds } from '@/relief/paletteItem'
import type { FitLevel, PlantNeeds } from '@/relief/plantFit'
import type { RepairHand } from './RepairHand'

export const DOTS: Record<FitLevel, string> = { good: 'bg-leaf-600', fair: 'bg-humus-500', poor: 'bg-clay-500', unknown: 'bg-loam-400' }
/** So many species of the catalogue are offered; the others by name. */
const SHOWN = 4

export type Species = { speciesId: number; varietyId: number | null; name: string }
/** A plant the person already has; `same`: of the layer of the one it would replace. */
export type Own = Species & { needs: PlantNeeds; same: boolean }
const nameKey = (one: Species) => keyOf({ species_id: one.speciesId, variety_id: one.varietyId })

export function Suited({ mapId, repair, roles, there, own = [], tallest = Infinity, onTake }: {
  mapId: number
  repair: RepairHand
  /** The layers asked for, the first ones first. */
  roles: readonly Role[]
  /** What already grows there. */
  there: readonly string[]
  own?: readonly Own[]
  /** Nothing taller once grown (m) is offered: a tree has no room where a currant stood. By its name, it is still found. */
  tallest?: number
  onTake: (species: Species) => void
}) {
  const { offers, lost, again } = useOffers(mapId, true)
  const [words, setWords] = useState('')
  const [asked, grown] = [roles.join(), there.join()]
  const rows = useMemo(() => {
    const met = new Set(grown.split(','))
    const fresh = (one: Species) => !met.has(nameKey(one)) && !!met.add(nameKey(one))
    const mine = own.map((one) => ({ species: one as Species, same: one.same, level: repair.wouldSuit(one.needs), about: null as string | null, offer: null as Offer | null }))
    const first = mine.filter(({ same, level, species }) => same && level !== 'poor' && fresh(species))
    if (!offers && !lost) return first
    const wanted = asked.split(',').filter(Boolean) as Role[]
    const offered = wanted.flatMap((role) => (offers?.roles[role] ?? []).flatMap((offer) => {
      const level = offer.avoid ? 'poor' : repair.wouldSuit(paletteNeeds(offer.item))
      const { helps, home, item } = offer
      if (level === 'poor' || offer.growth.heightM > tallest || !fresh(item)) return []
      return [{ species: item as Species, same: true, level, offer: offer as Offer | null, about: capital([level !== 'unknown' && t(`relief.planting.fit.${level}`).toLowerCase(), helps, home].filter(Boolean).join(' · ') || item.latinName) }]
    }).sort((a, b) => Number(a.level === 'fair') - Number(b.level === 'fair')).slice(0, Math.ceil(SHOWN / wanted.length)))
    return [...first, ...offered, ...mine.filter(({ species }) => fresh(species))]
  }, [offers, lost, own, asked, grown, tallest, repair])
  const dot = (item: MetItem) => <span className="flex size-10 items-center justify-center"><span className={clsx('size-3 rounded-full', DOTS[repair.wouldSuit(paletteNeeds(item))])} aria-hidden /></span>
  return (
    <>
      <InkSearch mapId={mapId} words={words} focus={false} plain glyph={dot} onWords={setWords} onTake={onTake} />
      {!words.trim() && (
        <>
          <ul className={clsx('mt-1', rows.length > SHOWN && 'pointer-events-auto max-h-60 touch-pan-y overflow-y-auto overscroll-contain')}>
            {rows.map(({ species, level, about }) => (
              <li key={nameKey(species)}>
                <RowButton className="min-h-12 items-start! px-1.5 py-1" onClick={() => onTake(species)}>
                  <span className={clsx('mt-1.5 size-3 shrink-0 rounded-full', DOTS[level])} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-medium leading-5 text-loam-900">{species.name}</span>
                    {(about || level !== 'unknown') && <span className="block text-sm leading-snug text-loam-700">{about ?? t(`relief.planting.fit.${level}`)}</span>}
                  </span>
                </RowButton>
              </li>
            ))}
          </ul>
          {lost ? <Button size="sm" variant="ghost" className="min-h-12" onClick={again}>{t('relief_guild.card.lost')} {t('relief_guild.card.retry')}</Button>
            : offers ? <Source offers={rows.flatMap(({ offer }) => (offer ? [offer] : []))} />
              : <p role="status" className="px-1.5 py-2 text-sm text-loam-700">{t('relief_guild.card.reading')}</p>}
        </>
      )}
    </>
  )
}
