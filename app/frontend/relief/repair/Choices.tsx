import clsx from 'clsx'
import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Input } from '@/components/ui/Field'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { iconComponent } from '@/map/drawing/icons'
import { quoted } from '@/relief/keep/names.ts'
import { usePlanting } from '@/map/plants/store'
import { paletteNeeds } from '@/relief/paletteItem'
import type { FitLevel, PlantNeeds } from '@/relief/plantFit'
import type { StrokeHand } from '@/relief/stroke/hand'
import type { MapFeature } from '@/types'
import type { ElementSpec } from '@/types/drawing'
import { become, swapped } from './edits'
import type { RepairHand } from './RepairHand'

const DOTS: Record<FitLevel, string> = { good: 'bg-leaf-600', fair: 'bg-humus-500', poor: 'bg-clay-500', unknown: 'bg-loam-400' }
const RANK: Record<FitLevel, number> = { good: 0, fair: 1, unknown: 2, poor: 3 }

/** What can take its place there: another plant of the palette, how it would do on that very spot; another kind of the same family. */
export function Choices({ mapId, hand, features, kinds, repair, nameOf, onPlants, onClose }: {
  mapId: number
  hand: StrokeHand
  features: MapFeature[]
  kinds: ElementSpec[]
  repair: RepairHand
  nameOf: (feature: MapFeature | undefined) => string
  onPlants: () => void
  onClose: () => void
}) {
  const plants = features[0]?.properties.species_id != null
  return (
    <div className="p-2 pt-2.5">
      <div className="flex items-start gap-1 pl-1.5">
        <p className="min-w-0 flex-1 pt-0.5 font-serif text-xl font-semibold leading-tight text-loam-900">
          {features.length === 1 ? quoted(t('relief_repair.swap.title', { name: nameOf(features[0]) })) : t('relief_repair.swap.title_many', { count: features.length })}
        </p>
        <IconButton label={t('relief_repair.swap.close')} onClick={onClose} className="-mr-1 -mt-2 size-12!"><X /></IconButton>
      </div>
      {plants
        ? <Plants mapId={mapId} hand={hand} features={features} repair={repair} nameOf={nameOf} onPlants={onPlants} />
        : <Kinds feature={features[0]} kinds={kinds} repair={repair} nameOf={nameOf} />}
    </div>
  )
}

type Row = { key: string; species: number; variety: number | null; name: string; needs: PlantNeeds }
const keyOf = (species: number, variety: number | null) => `${species}:${variety ?? ''}`

/** More plants than this, and one searches by name; accents do not matter. */
const SEARCHED = 6
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const LIST = 'pointer-events-auto max-h-64 touch-pan-y overflow-y-auto overscroll-contain'

function Plants({ mapId, hand, features, repair, nameOf, onPlants }: { mapId: number; hand: StrokeHand; features: MapFeature[]; repair: RepairHand; nameOf: (feature: MapFeature | undefined) => string; onPlants: () => void }) {
  const { data } = usePlanting(mapId)
  const [search, setSearch] = useState('')
  // Read once when it opens: the order must not change under the finger.
  const [strata] = useState(() => hand.land.standing(features[0].properties.id)?.plant.strata ?? null)
  const rows = useMemo(() => {
    const now = new Set(features.map((one) => keyOf(Number(one.properties.species_id), one.properties.variety_id == null ? null : Number(one.properties.variety_id))))
    const palette: Row[] = (data?.palette ?? []).filter((item) => (item.status ?? 'active') === 'active' && !item.newVariety)
      .map((item) => ({ key: keyOf(item.speciesId, item.varietyId), species: item.speciesId, variety: item.varietyId, name: item.name, needs: paletteNeeds(item) }))
    // What already grows on the place, even when it was never put in the palette.
    const known = new Set(palette.map((row) => row.species))
    const placed: Row[] = Object.values(data?.species ?? {}).filter(({ id }) => !known.has(id))
      .map((one) => ({ key: keyOf(one.id, null), species: one.id, variety: null, name: one.commonName ?? one.latinName, needs: { exposures: one.exposures ?? [], soilMoisture: one.soilMoisture ?? [], strata: one.strata } }))
    return [...palette, ...placed].filter(({ key }) => !(now.size === 1 && now.has(key)))
      .map((row) => ({ ...row, level: repair.wouldSuit(row.needs) }))
      .sort((a, b) => Number(b.needs.strata === strata) - Number(a.needs.strata === strata) || RANK[a.level] - RANK[b.level] || a.name.localeCompare(b.name, localeTag()))
  }, [data, features, repair, strata])
  if (!rows.length) {
    return (
      <div className="px-1.5 pb-1.5">
        <p className="text-sm leading-snug text-loam-800">{t('relief_repair.swap.none')}</p>
        <Button size="sm" variant="secondary" className="mt-2 min-h-12" onClick={onPlants}>{t('relief_stroke.godet.choose')}</Button>
      </div>
    )
  }
  const asked = fold(search.trim())
  const found = asked ? rows.filter(({ name }) => fold(name).includes(asked)) : rows
  return (
    <>
    {rows.length > SEARCHED && (
      <Input
        type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('relief_repair.swap.search')} aria-label={t('relief_repair.swap.search')}
        autoComplete="off" className="pointer-events-auto mb-1.5 min-h-12"
      />
    )}
    {!found.length && <p role="status" className="px-1.5 py-2 text-sm leading-snug text-loam-800">{t('relief_repair.swap.no_match')}</p>}
    <ul className={LIST}>
      {found.map(({ key, name, species, variety, level }) => (
        <li key={key}>
          <RowButton
            className="min-h-12 items-center! px-2 py-1.5"
            onClick={() => repair.change(
              features.length === 1 ? t('relief_repair.did.swapped', { name: nameOf(features[0]), other: name }) : t('relief_repair.did.swapped_many', { count: features.length, other: name }),
              swapped(features, species, variety),
            )}
          >
            <span className={clsx('size-3 shrink-0 rounded-full', DOTS[level])} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-medium text-loam-900">{name}</span>
              {level !== 'unknown' && <span className="block truncate text-sm text-loam-700">{t(`relief.planting.fit.${level}`)}</span>}
            </span>
          </RowButton>
        </li>
      ))}
    </ul>
    </>
  )
}

function Kinds({ feature, kinds, repair, nameOf }: { feature: MapFeature; kinds: ElementSpec[]; repair: RepairHand; nameOf: (feature: MapFeature | undefined) => string }) {
  return (
    <ul className={LIST}>
      {kinds.map((spec) => {
        const Icon = iconComponent(spec.icon)
        return (
          <li key={spec.kind}>
            <RowButton className="min-h-12 items-center! px-2 py-1.5" onClick={() => repair.change(t('relief_repair.did.became', { name: nameOf(feature), other: t(`editor.kinds.${spec.kind}`) }), become(feature, spec))}>
              <Icon className="size-5 shrink-0 text-loam-700" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-base font-medium text-loam-900">{t(`editor.kinds.${spec.kind}`)}</span>
            </RowButton>
          </li>
        )
      })}
    </ul>
  )
}
