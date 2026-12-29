import clsx from 'clsx'
import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { iconComponent } from '@/map/drawing/icons'
import { usePlanting } from '@/map/plants/store'
import { paletteNeeds } from '@/relief/paletteItem'
import type { FitLevel } from '@/relief/plantFit'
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
          {features.length === 1 ? t('relief_repair.swap.title', { name: nameOf(features[0]) }) : t('relief_repair.swap.title_many', { count: features.length })}
        </p>
        <IconButton label={t('relief_repair.swap.close')} onClick={onClose} className="-mr-1 -mt-2 size-12!"><X /></IconButton>
      </div>
      {plants
        ? <Plants mapId={mapId} hand={hand} features={features} repair={repair} nameOf={nameOf} onPlants={onPlants} />
        : <Kinds feature={features[0]} kinds={kinds} repair={repair} nameOf={nameOf} />}
    </div>
  )
}

const LIST = 'pointer-events-auto max-h-64 touch-pan-y overflow-y-auto overscroll-contain'

function Plants({ mapId, hand, features, repair, nameOf, onPlants }: { mapId: number; hand: StrokeHand; features: MapFeature[]; repair: RepairHand; nameOf: (feature: MapFeature | undefined) => string; onPlants: () => void }) {
  const { data } = usePlanting(mapId)
  // Read once when it opens: the order must not change under the finger.
  const [strata] = useState(() => hand.land.standing(features[0].properties.id)?.plant.strata ?? null)
  const rows = useMemo(() => {
    const now = new Set(features.map((one) => `${one.properties.species_id}:${one.properties.variety_id ?? ''}`))
    return (data?.palette ?? [])
      .filter((item) => (item.status ?? 'active') === 'active' && !item.newVariety && !(now.size === 1 && now.has(`${item.speciesId}:${item.varietyId ?? ''}`)))
      .map((item) => ({ item, level: repair.wouldSuit(paletteNeeds(item)) }))
      .sort((a, b) => Number(b.item.effectiveStrata === strata) - Number(a.item.effectiveStrata === strata) || RANK[a.level] - RANK[b.level])
  }, [data, features, repair, strata])
  if (!rows.length) {
    return (
      <div className="px-1.5 pb-1.5">
        <p className="text-sm leading-snug text-loam-800">{t('relief_repair.swap.none')}</p>
        <Button size="sm" variant="secondary" className="mt-2 min-h-12" onClick={onPlants}>{t('relief_stroke.godet.choose')}</Button>
      </div>
    )
  }
  return (
    <ul className={LIST}>
      {rows.map(({ item, level }) => (
        <li key={item.id}>
          <RowButton
            className="min-h-12 items-center! px-2 py-1.5"
            onClick={() => repair.change(
              features.length === 1 ? t('relief_repair.did.swapped', { name: nameOf(features[0]), other: item.name }) : t('relief_repair.did.swapped_many', { count: features.length, other: item.name }),
              swapped(features, item.speciesId, item.varietyId),
            )}
          >
            <span className={clsx('size-3 shrink-0 rounded-full', DOTS[level])} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-medium text-loam-900">{item.name}</span>
              <span className="block truncate text-sm text-loam-700">{t(`relief.planting.fit.${level}`)}</span>
            </span>
          </RowButton>
        </li>
      ))}
    </ul>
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
