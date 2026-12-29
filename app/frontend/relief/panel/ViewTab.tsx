import clsx from 'clsx'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { PictureButton } from '@/components/ui/PictureButton'
import { RowButton } from '@/components/ui/RowButton'
import { Segmented } from '@/components/ui/Segmented'
import { Switch } from '@/components/ui/Switch'
import { aerialViewLabel } from '@/drone/format'
import { t } from '@/lib/i18n'
import { STRATA_COLORS } from '@/map/plants/strataColors'
import type { AerialView } from '@/types/drone'
import type { LandcoverClassData, TerrainGridData } from '@/types/relief'
import { CANOPY_MAX, CANOPY_RAMP, FROST_RAMP, HYPSOMETRY, WETNESS_RAMP } from '../colors.ts'
import type { BaseLayer, BuildingsInfo, RoadsInfo } from '../controller.ts'
import type { DroneStatus } from '../droneGround.ts'
import { formatNumber } from '../format.ts'
import { GradientLegend, PanelRange, PanelTitle } from './parts.tsx'

export type ViewState = {
  base: BaseLayer
  droneViewId: number | null
  exaggeration: number
  contour: number
  axes: boolean
  hollows: boolean
  features: boolean
  particles: boolean
  surfaceOn: boolean
  buildingsOn: boolean
  roadsOn: boolean
  xray: boolean
}

export type PlantsView = { on: boolean; strataColors: boolean; dots: boolean; detail: boolean }

const CONTOURS = [1, 2.5, 5]
const metres = (value: number) => `${formatNumber(value, value % 1 ? 1 : 0)} m`
export const heightsLabel = (value: number) => `×${formatNumber(value, value % 1 ? 1 : 0)}`

/** « Vue »: how the ground is painted, what it tells, and what stands on it. */
export function ViewTab({ view, update, onGround, aerialViews, droneStatus, terrain, zRange, landcoverClasses, previews, dronePreview, buildings, roads, onCars, names, onNames, drawn, plants, plantCount, plantsAt, patches, updatePlants }: {
  view: ViewState
  update: (patch: Partial<ViewState>) => void
  onGround: (base: BaseLayer, droneViewId?: number) => void
  aerialViews: AerialView[]
  droneStatus: DroneStatus
  terrain: TerrainGridData
  zRange: [number, number]
  landcoverClasses: Record<string, LandcoverClassData>
  previews: Partial<Record<BaseLayer, string>>
  dronePreview: string | null
  buildings: BuildingsInfo | null
  roads: RoadsInfo | null
  onCars: (on: boolean) => void
  /** What the map holds, by kind, the most frequent first. */
  drawn: Array<[string, number]>
  plants: PlantsView
  plantCount: number
  /** The names of plants and elements over the relief. */
  names: boolean
  onNames: (on: boolean) => void
  /** « An 15, en été ». */
  plantsAt: string
  patches: boolean
  updatePlants: (patch: Partial<PlantsView>) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const layer = (id: string) => ({ open: open === id, onOpen: () => setOpen(open === id ? null : id) })
  const drone = aerialViews.find((v) => v.id === view.droneViewId) ?? aerialViews[0]
  const photo = terrain.files.texture ?? null
  const onPhoto = view.base === 'ortho' || view.base === 'drone'
  const looks: BaseLayer[] = [...(drone ? ['drone' as const] : []), ...(photo ? ['ortho' as const] : []), 'blocks']
  const readings: BaseLayer[] = [
    'altitude', ...(terrain.surface ? ['canopy' as const] : []), 'aspect', 'wetness', 'frost', ...(terrain.landcover ? ['landcover' as const] : []),
  ]
  const thumbs = (bases: BaseLayer[]) => (
    <div className="grid grid-cols-3 gap-2.5">
      {bases.map((base) => (
        <PictureButton
          key={base}
          label={t(`relief.page.view.bases.${base}`)}
          title={t(`relief.page.view.base_titles.${base}`)}
          picture={base === 'ortho' ? previews.ortho ?? (previews.altitude && photo) : base === 'drone' ? dronePreview ?? photo ?? previews.altitude : previews[base]}
          pixelated={base === 'blocks'}
          pressed={view.base === base}
          onClick={() => onGround(base, base === 'drone' ? drone.id : undefined)}
        />
      ))}
    </div>
  )

  const around = [
    buildings && { on: view.buildingsOn, name: t('relief_panel.around.buildings') },
    roads && { on: view.roadsOn && onPhoto, name: t('relief_panel.around.roads') },
    terrain.surface && { on: view.surfaceOn, name: t('relief_panel.around.trees') },
  ].filter((v): v is { on: boolean; name: string } => !!v)
  const aroundOn = around.filter((v) => v.on)
  const list = (names: string[]) => names.map((name, i) => (i ? name.toLowerCase() : name)).join(', ')
  const drawnTotal = drawn.reduce((sum, [, count]) => sum + count, 0)
  const waterOn = view.axes || view.hollows

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        {thumbs(looks)}
        <PanelTitle className="pt-1">{t('relief_panel.view.read')}</PanelTitle>
        {thumbs(readings)}
        <GroundCard
          base={view.base} zRange={zRange} landcoverClasses={landcoverClasses}
          onHollows={view.hollows ? undefined : () => update({ hollows: true })}
          drone={drone && (
            <>
              {aerialViews.length > 1 ? (
                <Select aria-label={t('relief.page.view.drone.which')} value={String(drone.id)} onChange={(event) => onGround('drone', Number(event.target.value))}>
                  {aerialViews.map((v) => <option key={v.id} value={v.id}>{aerialViewLabel(v)}</option>)}
                </Select>
              ) : <p className="font-medium text-loam-900">{aerialViewLabel(drone)}</p>}
              <p role="status" className={clsx(droneStatus === 'failed' || droneStatus === 'outside' ? 'text-clay-700' : undefined)}>{t(`relief.page.view.drone.${droneStatus}`)}</p>
            </>
          )}
        />
      </div>

      <section>
        <PanelTitle className="pb-1.5">{t('relief_panel.view.over')}</PanelTitle>
        <ul className="divide-y divide-loam-200 border-y border-loam-200">
          {plantCount > 0 && (
            <LayerRow
              {...layer('plants')} on={plants.on} onToggle={(on) => updatePlants({ on })} name={t('relief_panel.plants.name')}
              summary={plants.on ? (plants.strataColors ? t('relief_panel.plants.in_strata') : t('relief_panel.plants.summary', { count: plantCount, at: plantsAt })) : t('relief_panel.hidden.f')}
            >
              <Switch checked={plants.strataColors} onChange={(strataColors) => updatePlants({ strataColors })} label={t('relief_panel.plants.strata')} />
              {plants.strataColors && (
                <ul className="flex flex-wrap gap-x-3 gap-y-1 pb-2 text-sm text-loam-700">
                  {Object.entries(STRATA_COLORS).map(([strata, color]) => (
                    <li key={strata} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: color }} aria-hidden />{t(`plants.strata.${strata}`)}</li>
                  ))}
                </ul>
              )}
              <Switch checked={plants.detail} onChange={(detail) => updatePlants({ detail })} label={t('relief_panel.plants.detail')} hint={t('relief_panel.plants.detail_hint')} />
              <Switch checked={plants.dots} onChange={(dots) => updatePlants({ dots })} label={t('relief_panel.plants.dots')} />
              <p className="text-sm text-loam-500">{t('relief_panel.plants.sizes')}{patches && ` ${t('relief.page.growth.patch_note')}`}</p>
            </LayerRow>
          )}
          <LayerRow
            on={view.features} onToggle={(features) => update({ features })} name={t('relief_panel.drawn.name')}
            summary={!view.features ? t('relief_panel.hidden.m') : drawnTotal
              ? t('relief_panel.drawn.summary', { count: drawnTotal, kinds: drawn.slice(0, 3).map(([kind]) => t(`editor.kinds.${kind}`)).join(', ') })
              : t('relief_panel.drawn.none')}
          />
          {(plantCount > 0 || drawnTotal > 0) && (
            <LayerRow on={names} onToggle={onNames} name={t('relief_panel.names.name')} summary={names ? t('relief_panel.names.summary') : t('relief_panel.hidden.m')} />
          )}
          {around.length > 0 && (
            <LayerRow
              {...layer('around')} on={aroundOn.length > 0} name={t('relief_panel.around.name')}
              onToggle={(on) => update({ buildingsOn: on, roadsOn: on, ...(on ? (buildings || roads ? {} : { surfaceOn: true }) : { surfaceOn: false }) })}
              summary={aroundOn.length ? list(aroundOn.map((v) => v.name)) : t('relief_panel.hidden.m')}
            >
              {buildings && <Switch checked={view.buildingsOn} onChange={(buildingsOn) => update({ buildingsOn })} label={t('relief_panel.around.buildings')} hint={t('relief_panel.around.buildings_hint')} />}
              {terrain.surface && <Switch checked={view.surfaceOn} onChange={(surfaceOn) => update({ surfaceOn })} label={t(buildings ? 'relief_panel.around.trees' : 'relief.page.view.surface')} hint={t('relief_panel.around.trees_hint')} />}
              {roads && <Switch checked={view.roadsOn} onChange={(roadsOn) => update({ roadsOn })} label={t('relief_panel.around.roads')} hint={onPhoto ? undefined : t('relief.page.view.roads_photo_only')} />}
              {roads?.traffic && view.roadsOn && onPhoto && <Switch checked={roads.cars} onChange={onCars} label={t('relief_panel.around.cars')} hint={t('relief_panel.around.cars_hint')} />}
              {(buildings || roads) && <p className="text-sm text-loam-500">{aroundSources(buildings, roads)}</p>}
            </LayerRow>
          )}
          <LayerRow
            {...layer('water')} on={waterOn} onToggle={(on) => update({ axes: on, hollows: on })} name={t('relief_panel.water.name')}
            summary={waterOn ? list([view.axes && t('relief_panel.water.paths'), view.hollows && t('relief_panel.water.hollows')].filter((v): v is string => !!v)) : t('relief_panel.hidden.f')}
          >
            <Switch checked={view.axes} onChange={(axes) => update({ axes })} label={t('relief_panel.water.paths')} hint={t('relief_panel.water.paths_hint')} />
            <Switch checked={view.hollows} onChange={(hollows) => update({ hollows })} label={t('relief_panel.water.hollows')} hint={t('relief_panel.water.hollows_hint')} />
          </LayerRow>
          <LayerRow
            {...layer('contours')} on={view.contour > 0} onToggle={(on) => update({ contour: on ? 5 : 0 })} name={t('relief.page.view.contours')}
            summary={[view.contour ? t('relief_panel.contours.every', { step: metres(view.contour) }) : t('relief_panel.hidden.f'), view.exaggeration !== 1 && t('relief_panel.contours.heights', { value: heightsLabel(view.exaggeration) })].filter(Boolean).join(', ')}
          >
            <PanelTitle className="pt-1">{t('relief_panel.contours.step')}</PanelTitle>
            <Segmented solid className="w-full" label={t('relief_panel.contours.step')} value={String(view.contour)} onChange={(value) => update({ contour: Number(value) })}
              options={CONTOURS.map((value) => ({ value: String(value), label: metres(value) }))} />
            <PanelRange id="relief-heights" label={t('relief_panel.contours.raise')} display={heightsLabel(view.exaggeration)} min={1} max={5} step={0.5} value={view.exaggeration} onChange={(exaggeration) => update({ exaggeration })} />
          </LayerRow>
          <LayerRow on={view.xray} onToggle={(xray) => update({ xray })} name={t('relief.page.view.xray')} summary={t('relief_panel.xray')} />
        </ul>
      </section>
    </div>
  )
}

/** Where the buildings come from, and how many the region modelled or measured. */
function aroundSources(buildings: BuildingsInfo | null, roads: RoadsInfo | null): string {
  return [
    buildings?.modelled ? t('relief.page.view.buildings_modelled', { count: buildings.modelled }) : null,
    buildings?.count ? (buildings.measured
      ? t('relief.page.view.buildings_measured', { count: buildings.count, measured: buildings.measured })
      : t('relief.page.view.buildings_hint', { count: buildings.count })) : null,
    buildings?.planned ? t('relief.page.view.buildings_planned', { count: buildings.planned }) : null,
    roads ? t('relief_panel.around.roads_source') : null,
  ].filter(Boolean).join(' ')
}

/** One thing laid over the ground: the eye shows or hides it, its line opens its settings. */
function LayerRow({ on, onToggle, name, summary, open, onOpen, children }: {
  on: boolean
  onToggle: (on: boolean) => void
  name: string
  summary: ReactNode
  open?: boolean
  onOpen?: () => void
  children?: ReactNode
}) {
  const id = useId()
  const foldable = !!onOpen
  return (
    <li>
      <div className="flex items-center gap-1">
        <IconButton className="-ml-2.5" pressed={on} label={t(on ? 'relief_panel.hide' : 'relief_panel.show', { name })} onClick={() => onToggle(!on)}>
          {on ? <Eye /> : <EyeOff />}
        </IconButton>
        <RowButton
          className="min-h-12 items-center! py-1"
          aria-expanded={foldable ? open : undefined}
          aria-controls={foldable ? id : undefined}
          onClick={foldable ? onOpen : () => onToggle(!on)}
        >
          <span className="min-w-0 flex-1 leading-snug">
            <span className={clsx('block font-semibold', on ? 'text-loam-900' : 'text-loam-500')}>{name}</span>
            <span className="block truncate text-sm text-loam-500">{summary}</span>
          </span>
          {foldable && <ChevronDown className={clsx('h-4 w-4 shrink-0 text-loam-500 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />}
        </RowButton>
      </div>
      {foldable && open && <div id={id} className="space-y-1 pb-3 pl-8">{children}</div>}
    </li>
  )
}

/** What the ground chosen tells, in its colours, and what to go and check outside. */
function GroundCard({ base, zRange, landcoverClasses, drone, onHollows }: {
  base: BaseLayer
  zRange: [number, number]
  landcoverClasses: Record<string, LandcoverClassData>
  drone: ReactNode
  onHollows?: () => void
}) {
  if (base === 'ortho') return null
  const says = <p>{t(`relief_panel.grounds.${base}`)}</p>
  let legend: ReactNode = null
  if (base === 'altitude') legend = <GradientLegend stops={HYPSOMETRY} left={`${formatNumber(zRange[0])} m`} right={`${formatNumber(zRange[1])} m`} />
  else if (base === 'canopy') legend = <GradientLegend stops={CANOPY_RAMP} left="0 m" right={`${CANOPY_MAX} m`} />
  else if (base === 'wetness') legend = <GradientLegend stops={WETNESS_RAMP} left={t('relief_panel.legend.dry')} right={t('relief_panel.legend.wet')} />
  else if (base === 'frost') legend = <GradientLegend stops={FROST_RAMP} left={t('relief_panel.legend.sheltered')} right={t('relief_panel.legend.late_frost')} />
  else if (base === 'aspect') {
    legend = <ColorKey items={[['south', 'rgb(232 119 46)'], ['flat', 'rgb(222 216 200)'], ['north', 'rgb(59 111 182)']].map(([key, color]) => ({ label: t(`relief_panel.legend.${key}`), color }))} />
  } else if (base === 'landcover') {
    legend = <ColorKey items={Object.values(landcoverClasses).map(({ label, color }) => ({ label, color }))} />
  }
  return (
    <div className="space-y-1.5 rounded-xl bg-loam-100 px-3 py-2.5 text-sm leading-snug text-loam-700">
      {legend}
      {says}
      {base === 'drone' && drone}
      {base === 'wetness' && onHollows && (
        <Button variant="ghost" size="sm" className="-ml-2.5 underline underline-offset-4" onClick={onHollows}>{t('relief_panel.grounds.show_hollows')}</Button>
      )}
    </div>
  )
}

function ColorKey({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1">
      {items.map(({ label, color }) => (
        <li key={label} className="flex items-center gap-1.5"><span className="h-3 w-3 shrink-0 rounded ring-1 ring-loam-900/10" style={{ background: color }} aria-hidden />{label}</li>
      ))}
    </ul>
  )
}
