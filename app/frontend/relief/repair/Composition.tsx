// What grows together in the patch or the hedge one holds, changed right
// there: a species comes, goes, takes the place of another, stands closer or
// further apart. Each touch is one step of the history, and the land follows.

import clsx from 'clsx'
import { ArrowLeft, Minus, Plus, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { elementFor } from '@/map/drawing/catalog'
import { edited, stateOf, type PatchPlant } from '@/map/editor/steps'
import { formatNumber } from '@/relief/format'
import { toGrid } from '@/relief/grid'
import { added, apart, hedgeCount, keyOf, lineOf, nextSpacing, replaced, spaced, standing, without, type StrataOf } from '@/relief/guild/compose.ts'
import { hedgeGrowth } from '@/relief/hedges'
import { inputsOf } from '@/relief/keep/inputs'
import type { Keeper } from '@/relief/keep/keeper'
import { capital, quoted } from '@/relief/keep/names'
import type { StrokeHand } from '@/relief/stroke/hand'
import { groundArea } from '@/relief/stroke/planting'
import { fine } from '@/relief/stroke/words'
import type { MapFeature } from '@/types'
import type { RepairHand } from './RepairHand'
import { DOTS, Suited } from './Suited'

type Props = { mapId: number; hand: StrokeHand; keeper: Keeper; feature: MapFeature; repair: RepairHand; name: string; onClose: () => void }

export function Composition(props: Props) {
  const { mapId, hand, keeper, feature, repair, name, onClose } = props
  const patch = feature.properties.kind === 'patch'
  const lines = keeper.growsIn(feature) ?? []
  // The line whose place another species takes; 'new': one more.
  const [asking, setAsking] = useState<string | null>(null)
  const strataOf: StrataOf = (line) => (line.strata as ReturnType<StrataOf>) || inputsOf(mapId, line.species_id, line.variety_id)?.strata || 'herbaceous'
  const nameOf = (line: Pick<PatchPlant, 'species_id' | 'variety_id'>) => inputsOf(mapId, line.species_id, line.variety_id)?.name ?? t('relief_repair.something')
  const change = (label: string, next: PatchPlant[] | null) => {
    if (!next) return
    const before = { ...stateOf(feature), items: lines }
    const step = edited(feature.properties.id, before, { ...before, items: next })
    if (step) repair.change(label, [step])
  }

  const other = asking && lines.find((line) => keyOf(line) === asking)
  if (asking) {
    return (
      <Page title={other ? t('relief_guild.compose.instead', { name: nameOf(other) }) : t('relief_guild.compose.with', { name })} onBack={() => setAsking(null)} onClose={onClose}>
        <Suited
          mapId={mapId} repair={repair} roles={patch ? ['ground', 'herb'] : ['shrub', 'nitrogen']} there={lines.map(keyOf)}
          onTake={(item) => {
            const species = { species_id: item.speciesId, variety_id: item.varietyId }
            setAsking(null)
            if (other) change(t('relief_repair.did.swapped', { name: nameOf(other), other: item.name }), patch ? replaced(lines, keyOf(other), species, strataOf) : swappedIn(lines, other, species))
            else change(t('relief_guild.compose.did.added', { name: item.name }), patch ? added(lines, species, strataOf) : [...lines.filter((line) => keyOf(line) !== keyOf(species)), { ...lineOf(species.species_id, species.variety_id, 0, Math.max(0, ...lines.map((line) => line.position ?? 0)) + 1), density: null }])
          }}
        />
      </Page>
    )
  }

  const area = patch && feature.geometry.type === 'Polygon' ? groundArea(feature.geometry.coordinates[0].slice(0, -1)) : 0
  const hedge = patch ? null : hedgeOf(hand, feature)
  const counts = hedge ? lines.map((_, i) => Math.max(0, Math.ceil((hedge.plants - i) / lines.length))) : lines.map((line) => standing(line, area, strataOf))
  const total = hedge ? hedge.plants : counts.reduce((sum, count) => sum + count, 0)
  const size = hedge ? fine(hedge.lengthM) : `${formatNumber(area, area < 20 ? 1 : 0)} m²`
  return (
    <Page title={capital(name)} about={!hedge && lines.length < 2 ? size : t('relief_guild.compose.plants_on', { plants: plants(total), size })} onClose={onClose}>
      {!lines.length && <p className="px-1.5 pb-1 text-sm leading-snug text-loam-800">{t(patch ? 'relief_guild.compose.empty' : 'relief_guild.compose.hedge_empty')}</p>}
      <ul className={clsx(lines.length > 4 && 'pointer-events-auto max-h-64 touch-pan-y overflow-y-auto overscroll-contain')}>
        {lines.map((line, i) => {
          const [key, plant] = [keyOf(line), nameOf(line)]
          const needs = inputsOf(mapId, line.species_id, line.variety_id)
          const [wider, closer] = hedge ? [null, null] : [spaced(lines, key, false, strataOf), spaced(lines, key, true, strataOf)]
          return (
            <li key={key} className="flex items-center">
              <RowButton className="min-h-12 min-w-0 flex-1 items-start! px-1.5 py-1" title={t('relief_guild.compose.change', { name: plant })} onClick={() => setAsking(key)}>
                <span className={clsx('mt-1.5 size-3 shrink-0 rounded-full', DOTS[needs ? repair.wouldSuit({ exposures: needs.exposures ?? [], soilMoisture: needs.soilMoisture ?? [], flowering: needs.flowering, hardinessZone: needs.hardinessZone, strata: needs.strata }) : 'unknown'])} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-medium leading-5 text-loam-900">{plant}</span>
                  <span className="block text-sm leading-snug text-loam-700">{hedge ? plants(counts[i]) : t('relief_guild.compose.count', { plants: plants(counts[i]), distance: distance(apart(line, area, strataOf)) })}</span>
                </span>
              </RowButton>
              {!hedge && (
                <>
                  <IconButton label={t('relief_guild.compose.fewer', { name: plant })} className="size-[44px]!" disabled={!wider} onClick={() => change(t('relief_guild.compose.did.wider', { name: plant }), wider)}><Minus /></IconButton>
                  <IconButton label={t('relief_guild.compose.more', { name: plant })} className="size-[44px]!" disabled={!closer} onClick={() => change(t('relief_guild.compose.did.closer', { name: plant }), closer)}><Plus /></IconButton>
                </>
              )}
              {(hedge || lines.length > 1) && <IconButton label={t('relief_guild.compose.remove', { name: plant })} className="size-[44px]!" onClick={() => change(t('relief_guild.compose.did.removed', { name: plant }), hedge ? lines.filter((one) => one !== line) : without(lines, key, strataOf))}><X /></IconButton>}
            </li>
          )
        })}
      </ul>
      <Button variant="ghost" className="min-h-[44px] w-full justify-start! px-1!" onClick={() => setAsking('new')}><Plus className="size-5" aria-hidden />{t('relief_guild.compose.add')}</Button>
      {hedge && <Line feature={feature} hedge={hedge} repair={repair} name={name} />}
    </Page>
  )
}

const plants = (count: number) => t('relief_guild.compose.plants', { count, shown: formatNumber(count, 0) })
const distance = (metres: number) => (metres < 1 ? `${Math.round(metres * 100)} cm` : fine(metres))
const swappedIn = (lines: readonly PatchPlant[], was: PatchPlant, by: Pick<PatchPlant, 'species_id' | 'variety_id'>) => lines.filter((line) => line === was || keyOf(line) !== keyOf(by)).map((line) => (line === was ? { ...line, ...by, strata: null } : line))

type Hedge = { rows: number; spacing: number; lengthM: number; plants: number }
function hedgeOf(hand: StrokeHand, feature: MapFeature): Hedge | null {
  const growth = hedgeGrowth(feature.properties.kind, feature.properties as unknown as Record<string, unknown>)
  if (!growth || feature.geometry.type !== 'LineString') return null
  const line = feature.geometry.coordinates.map((p) => toGrid(hand.land.meta, p))
  const lengthM = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - line[i].x, p.y - line[i].y), 0)
  return { rows: growth.rows, spacing: growth.spacingM, lengthM, plants: hedgeCount(lengthM, growth.rows, growth.spacingM) }
}

/** Its rows, and how far apart its plants stand. */
function Line({ feature, hedge, repair, name }: { feature: MapFeature; hedge: Hedge; repair: RepairHand; name: string }) {
  const spec = elementFor(feature.properties.kind)
  const within = (key: string) => {
    const field = spec?.fields.find((one) => one.key === key) as { min?: number; max?: number } | undefined
    return { min: field?.min ?? 0.2, max: field?.max ?? 10 }
  }
  const set = (label: string, properties: Record<string, unknown>) => {
    const before = stateOf(feature)
    const step = edited(feature.properties.id, before, { ...before, properties: { ...before.properties, ...properties } })
    if (step) repair.change(label, [step])
  }
  const rows = within('rows')
  const [closer, wider] = [false, true].map((way) => nextSpacing(hedge.spacing, way, within('spacing_m')))
  return (
    <div className="mt-1 border-t border-loam-200 pt-1">
      <Setting said={t('relief_guild.compose.rows', { count: hedge.rows })}>
        <IconButton label={t('relief_guild.compose.fewer_rows')} className="size-[44px]!" disabled={hedge.rows <= rows.min} onClick={() => set(t('relief_guild.compose.did.rows', { name }), { rows: hedge.rows - 1 })}><Minus /></IconButton>
        <IconButton label={t('relief_guild.compose.more_rows')} className="size-[44px]!" disabled={hedge.rows >= rows.max} onClick={() => set(t('relief_guild.compose.did.rows', { name }), { rows: hedge.rows + 1 })}><Plus /></IconButton>
      </Setting>
      <Setting said={t('relief_guild.compose.every', { distance: distance(hedge.spacing) })}>
        <IconButton label={t('relief_guild.compose.closer')} className="size-[44px]!" disabled={closer == null} onClick={() => set(t('relief_guild.compose.did.closer', { name }), { spacing_m: closer })}><Minus /></IconButton>
        <IconButton label={t('relief_guild.compose.wider')} className="size-[44px]!" disabled={wider == null} onClick={() => set(t('relief_guild.compose.did.wider', { name }), { spacing_m: wider })}><Plus /></IconButton>
      </Setting>
    </div>
  )
}

function Setting({ said, children }: { said: string; children: ReactNode }) {
  return <div className="flex items-center"><p className="min-w-0 flex-1 px-1.5 text-base leading-5 text-loam-900">{said}</p>{children}</div>
}

function Page({ title, about, onBack, onClose, children }: { title: string; about?: string; onBack?: () => void; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!onBack) return
    const back = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onBack()
    }
    window.addEventListener('keydown', back, true)
    return () => window.removeEventListener('keydown', back, true)
  })
  return (
    <div className="p-2 pt-2.5">
      <div className="flex items-start gap-1 pl-1.5">
        {onBack && <IconButton label={t('relief_guild.compose.back')} onClick={onBack} className="-ml-2 -mt-2 size-12!"><ArrowLeft /></IconButton>}
        <p className="min-w-0 flex-1 pt-0.5 font-serif text-xl font-semibold leading-tight text-loam-900">{quoted(title)}</p>
        <IconButton label={t('relief_guild.compose.close')} onClick={onClose} className="-mr-1 -mt-2 size-12!"><X /></IconButton>
      </div>
      {about && <p className="px-1.5 pb-1 text-sm leading-5 text-loam-800">{about}</p>}
      {children}
    </div>
  )
}
