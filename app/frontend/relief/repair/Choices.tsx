import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { iconComponent } from '@/map/drawing/icons'
import { usePlanting } from '@/map/plants/store'
import { keyOf } from '@/relief/guild/compose.ts'
import { rolesOf } from '@/relief/guild/guild'
import { feeds } from '@/relief/guild/useGuild'
import { quoted } from '@/relief/keep/names.ts'
import { inputsOf } from '@/relief/keep/inputs'
import { needsOf, paletteNeeds } from '@/relief/paletteItem'
import type { StrokeHand } from '@/relief/stroke/hand'
import type { MapFeature } from '@/types'
import type { ElementSpec } from '@/types/drawing'
import { become, swapped } from './edits'
import type { RepairHand } from './RepairHand'
import { Suited, type Own } from './Suited'

/** What can take its place there: another plant, how it would do on that very spot; another kind of the same family. */
export function Choices({ mapId, hand, features, kinds, repair, nameOf, onClose }: {
  mapId: number
  hand: StrokeHand
  features: MapFeature[]
  kinds: ElementSpec[]
  repair: RepairHand
  nameOf: (feature: MapFeature | undefined) => string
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
        ? <Plants mapId={mapId} hand={hand} features={features} repair={repair} nameOf={nameOf} />
        : <Kinds feature={features[0]} kinds={kinds} repair={repair} nameOf={nameOf} />}
    </div>
  )
}

const LIST = 'pointer-events-auto max-h-64 touch-pan-y overflow-y-auto overscroll-contain'

function Plants({ mapId, hand, features, repair, nameOf }: { mapId: number; hand: StrokeHand; features: MapFeature[]; repair: RepairHand; nameOf: (feature: MapFeature | undefined) => string }) {
  const { data } = usePlanting(mapId)
  // Read once when it opens: the order must not change under the finger.
  const [now] = useState(() => hand.land.standing(features[0].properties.id)?.plant ?? null)
  const strata = now?.strata ?? null
  const tallest = !now || now.strata === 'canopy' || now.strata === 'sub_canopy' ? Infinity : Math.max(now.heightM * 1.6, now.heightM + 2)
  // A goumi feeds the soil; another shrub has room there too.
  const roles = useMemo(() => (strata ? [...new Set([...rolesOf(strata, feeds(mapId)(Number(features[0].properties.species_id))), ...rolesOf(strata, false)])] : []), [mapId, strata, features])
  const there = useMemo(() => {
    const now = new Set(features.map(({ properties: { species_id: species, variety_id: variety } }) => keyOf({ species_id: Number(species), variety_id: variety == null ? null : Number(variety) })))
    return now.size === 1 ? [...now] : []
  }, [features])
  const own = useMemo(() => {
    const palette: Own[] = (data?.palette ?? []).filter((item) => (item.status ?? 'active') === 'active' && !item.newVariety)
      .map((item) => ({ speciesId: item.speciesId, varietyId: item.varietyId, name: item.name, needs: paletteNeeds(item), same: false }))
    // What already grows on the place, even when it was never put in the palette.
    const known = new Set(palette.map((one) => one.speciesId))
    const placed: Own[] = Object.values(data?.species ?? {}).filter(({ id }) => !known.has(id))
      .map((one) => ({ speciesId: one.id, varietyId: null, name: one.commonName ?? one.latinName, needs: needsOf(one, one.strata), same: false }))
    return [...palette, ...placed].filter(({ speciesId, varietyId }) => (inputsOf(mapId, speciesId, varietyId)?.heightM ?? 0) <= tallest).map((one) => ({ ...one, same: one.needs.strata === strata }))
      .sort((a, b) => Number(b.same) - Number(a.same) || a.name.localeCompare(b.name, localeTag()))
  }, [data, strata, mapId, tallest])
  return (
    <Suited
      mapId={mapId} repair={repair} roles={roles} there={there} own={own} tallest={tallest}
      onTake={({ speciesId, varietyId, name }) => repair.change(
        features.length === 1 ? t('relief_repair.did.swapped', { name: nameOf(features[0]), other: name }) : t('relief_repair.did.swapped_many', { count: features.length, other: name }),
        swapped(features, speciesId, varietyId),
      )}
    />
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
