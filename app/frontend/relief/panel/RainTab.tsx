import clsx from 'clsx'
import { CircleCheck, CloudDrizzle, CloudLightning, CloudRain, Droplets, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Fold } from '@/components/ui/Fold'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { Segmented } from '@/components/ui/Segmented'
import { Switch } from '@/components/ui/Switch'
import { t } from '@/lib/i18n'
import type { SoilModel } from '@/types/relief'
import type { DesignSummary, RainSettings, RainStats } from '../controller.ts'
import { formatDepth, formatDuration, formatMinutes, formatNumber, formatVolume } from '../format.ts'
import { nextSpeed, rainPhase, rainProgress, waterShares } from './logic.ts'
import { PanelQuestion, PanelTitle } from './parts.tsx'

const INTENSITIES = [
  { value: 10, key: 'light', Icon: CloudDrizzle }, { value: 30, key: 'heavy', Icon: CloudRain }, { value: 60, key: 'storm', Icon: CloudLightning },
] as const
const DURATIONS = [15, 30, 60, 120]
const SPEEDS: Record<number, string> = { 1: 'slow', 4: 'normal', 16: 'fast' }
const SHARE_COLORS = { infiltrated: 'bg-leaf-500', stored: 'bg-sky-600', outflow: 'bg-loam-400' } as const

export function rainName(intensity: number): string {
  const key = INTENSITIES.find((i) => i.value === intensity)?.key ?? 'heavy'
  return t(`relief_panel.rain.intensities.${key}`)
}

type RainProps = {
  rain: RainSettings
  playing: boolean
  stats: RainStats | null
}

/** « Pluie »: a shower to prepare, then what became of it, in the same place. */
export function RainTab({ rain, playing, stats, update, designs, designCount, today, kept, soilModel, landcover, simCell, particles, onParticles, onEdit, onReplay, onTask, onWork }: RainProps & {
  update: (patch: Partial<RainSettings>) => void
  designs: DesignSummary[]
  designCount: number
  /** The land today is shown: the works still in project are not in it. */
  today: boolean
  /** What the works kept, the last time this shower fell on them (m³). */
  kept: number | null
  soilModel: SoilModel
  landcover: boolean
  simCell: number
  particles: boolean
  onParticles: (on: boolean) => void
  /** Back to the settings of the shower. */
  onEdit: () => void
  /** The same shower again, with or without the works. */
  onReplay: (dig: boolean) => void
  /** Editors: a task to go and look; the water tools. */
  onTask?: () => void
  onWork?: () => void
}) {
  const phase = rainPhase(stats, playing)
  const tests = soilModel.measurements?.length ?? 0
  const works = (
    <ul className="space-y-1.5 text-sm text-loam-700">
      {designs.map((design) => (
        <li key={String(design.id)}>
          <span className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{design.name || t(`relief.page.rain.kinds.${design.kind}`)}</span>
            <span className="shrink-0 tabular-nums">{phase === 'idle' ? formatVolume(design.capacity) : t('relief_panel.rain.filled', { water: formatVolume(design.water), capacity: formatVolume(design.capacity) })}</span>
          </span>
          {design.full && <span className="block text-loam-600">{t('relief.page.rain.full_before')}</span>}
          {design.kind === 'water_tank' && (
            <span className="block text-loam-500">{design.roofArea ? t('relief.page.rain.tank_roofs', { area: formatNumber(Math.round(design.roofArea)) }) : t('relief.page.rain.tank_no_roof')}</span>
          )}
        </li>
      ))}
    </ul>
  )
  const shared = (
    <>
      <Switch checked={particles} onChange={onParticles} label={t('relief_panel.rain.current')} hint={t('relief_panel.rain.current_hint')} />
      {phase !== 'idle' && stats && (
        <Fold label={t('relief_panel.rain.measures')}>
          <Measures stats={stats} />
          {rain.dig && designs.length > 0 && <><PanelTitle className="pb-1 pt-3">{t('relief_panel.rain.in_works')}</PanelTitle>{works}</>}
          <p className="pt-2 text-sm text-loam-500">{t('relief.page.rain.grid', { cell: formatNumber(simCell, simCell % 1 ? 1 : 0) })}</p>
        </Fold>
      )}
      <Fold label={t('relief.page.rain.limits_title')}><p className="text-sm text-loam-600">{t('relief.page.rain.limits')}</p></Fold>
    </>
  )

  if (phase === 'idle') {
    return (
      <div className="space-y-4">
        <PanelQuestion>{t('relief_panel.rain.question')}</PanelQuestion>
        <div role="radiogroup" aria-label={t('relief.page.rain.intensity')} className="grid grid-cols-3 gap-2">
          {INTENSITIES.map(({ value, key, Icon }) => (
            <RowButton
              key={value} role="radio" aria-checked={rain.intensity === value} onClick={() => update({ intensity: value })}
              className={clsx('flex-col items-center! gap-1! px-1 py-2.5 text-center!', rain.intensity === value ? 'bg-prune-100 ring-2 ring-prune-600' : 'bg-white ring-1 ring-loam-200')}
            >
              <Icon className="h-7 w-7 text-prune-700" strokeWidth={1.6} aria-hidden />
              <span className="font-semibold leading-tight text-loam-900">{t(`relief_panel.rain.intensities.${key}`)}</span>
              <span className="text-sm leading-tight text-loam-600">{value} mm/h</span>
            </RowButton>
          ))}
        </div>
        <div className="space-y-1.5">
          <PanelTitle>{t('relief_panel.rain.during')}</PanelTitle>
          <Segmented solid className="w-full" label={t('relief.page.rain.duration')} value={String(rain.duration)} onChange={(value) => update({ duration: Number(value) })}
            options={DURATIONS.map((value) => ({ value: String(value), label: formatMinutes(value) }))} />
        </div>
        <div className="space-y-1.5">
          <PanelTitle>{t('relief_panel.rain.on_soil')}</PanelTitle>
          <Segmented solid className="w-full" label={t('relief.page.rain.soil_state')} value={rain.soilState} onChange={(soilState) => update({ soilState })}
            options={(['dry', 'normal', 'wet'] as const).map((value) => ({ value, label: t(`relief.page.rain.soil_states.${value}`) }))} />
          <p className="text-sm text-loam-600">
            {t('relief.page.rain.soil_model', { soil: t(`relief.soils.${soilModel.soil}`) })}.{' '}
            {tests > 0 ? t('relief.page.rain.soil_measured', { count: tests })
              : landcover ? t('relief.page.rain.soil_landcover')
                : t('relief.page.rain.soil_uniform', { rate: formatNumber(soilModel.uniformRate * soilModel.rateFactor, 1), storage: formatNumber(soilModel.storage * soilModel.storageFactor) })}
          </p>
        </div>
        <div className="divide-y divide-loam-200 border-t border-loam-200">
          {designCount > 0 ? (
            <div>
              <Switch checked={rain.dig} onChange={(dig) => update({ dig })} label={t('relief_panel.rain.with_works')} />
              {rain.dig && designs.length > 0 && <Fold label={t('relief_panel.rain.works', { count: designs.length })}>{works}</Fold>}
            </div>
          ) : <p className="py-3 text-sm text-loam-600">{t(today ? 'relief_panel.rain.today' : 'relief.page.rain.no_designs')}</p>}
          {shared}
        </div>
      </div>
    )
  }

  const gain = rain.dig ? stats?.comparison?.gain ?? null : kept
  return (
    <div className="space-y-4">
      <div className="flex min-h-11 items-center gap-2 rounded-xl bg-loam-100 pl-3 pr-1 text-sm text-loam-700">
        <span className="min-w-0 flex-1">{t('relief_panel.rain.summary', { rain: rainName(rain.intensity), duration: formatMinutes(rain.duration), soil: t(`relief.page.rain.soil_states.${rain.soilState}`).toLowerCase() })}</span>
        <Button variant="ghost" size="sm" onClick={onEdit}>{t('relief_panel.rain.edit')}</Button>
      </div>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-loam-600" aria-live="polite">{t(`relief_panel.rain.phases.${phase}`)}</span>
          <span className="font-serif text-2xl leading-tight tabular-nums text-loam-900">{formatDuration(stats?.time ?? 0)}</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-loam-200" aria-hidden>
          <div className="h-full rounded-full bg-prune-600" style={{ width: `${rainProgress(stats?.time ?? 0, rain.duration) * 100}%` }} />
        </div>
      </div>
      {stats && stats.time > 0 && (
        <div className="space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-loam-200">
          {gain != null && gain > 0.05 && (
            <p className="flex items-center gap-3 border-b border-loam-200 pb-3">
              <span className="shrink-0 font-serif text-3xl leading-none tabular-nums text-leaf-700">{formatVolume(gain)}</span>
              <span className="leading-snug text-loam-900">{t(rain.dig ? 'relief_panel.rain.kept' : 'relief_panel.rain.kept_without')}</span>
            </p>
          )}
          <WhereItWent stats={stats} />
        </div>
      )}
      {designCount > 0 && (
        <Button variant="secondary" className="w-full" onClick={() => onReplay(!rain.dig)}>
          <RotateCcw className="h-4 w-4" aria-hidden />{t(rain.dig ? 'relief_panel.rain.replay_without' : 'relief_panel.rain.replay_with')}
        </Button>
      )}
      <div className="space-y-2">
        <HandNote className="rotate-0!">{t('relief_panel.rain.go_see')}</HandNote>
        {(onTask || onWork) && (
          <div className="flex flex-wrap gap-2">
            {onTask && <Button variant="secondary" size="sm" className="min-h-9" onClick={onTask}><CircleCheck className="h-4 w-4" aria-hidden />{t('relief_panel.rain.task')}</Button>}
            {onWork && <Button variant="secondary" size="sm" className="min-h-9" onClick={onWork}><Droplets className="h-4 w-4" aria-hidden />{t('relief_panel.rain.trace')}</Button>}
          </div>
        )}
      </div>
      <div className="divide-y divide-loam-200 border-t border-loam-200">{shared}</div>
    </div>
  )
}

function WhereItWent({ stats }: { stats: RainStats }) {
  const shares = waterShares(stats)
  return (
    <div className="space-y-2">
      <PanelTitle>{t('relief_panel.rain.where')}</PanelTitle>
      <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {shares.map(({ key, volume }) => volume > 0 && <span key={key} className={SHARE_COLORS[key]} style={{ flexGrow: volume, flexBasis: 0 }} />)}
      </div>
      <ul className="space-y-1 text-sm text-loam-700">
        {shares.map(({ key, volume, percent }) => (
          <li key={key} className="flex items-center gap-2">
            <span className={clsx('h-3 w-3 shrink-0 rounded', SHARE_COLORS[key])} aria-hidden />
            <span className="min-w-0 flex-1">{t(`relief_panel.rain.fates.${key}`)}</span>
            <span className="tabular-nums">{formatVolume(volume)}</span>
            <span className="w-11 text-right font-semibold tabular-nums">{percent} %</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Measures({ stats }: { stats: RainStats }) {
  const signed = (volume: number) => (Math.abs(volume) < 0.05 ? formatVolume(0) : `${volume < 0 ? '−' : '+'}${formatVolume(Math.abs(volume))}`)
  // No percentage when next to nothing was left without the works: it would say « +900 % » of a puddle.
  const percent = (share: number | null) => (share == null ? '' : ` (${share < 0 ? '−' : share > 0 ? '+' : ''}${Math.abs(share)} %)`)
  const lines: Array<[string, ReactNode] | null> = [
    [t('relief.page.rain.stats.rained'), formatVolume(stats.rained)],
    [t('relief.page.rain.stats.deepest'), formatDepth(stats.deepest)],
    stats.saturated != null ? [t('relief.page.rain.stats.saturated'), `${formatNumber(stats.saturated * 100)} %`] : null,
    stats.comparison ? [t('relief.page.rain.comparison.held'), formatVolume(stats.comparison.held)] : null,
    stats.comparison ? [t('relief.page.rain.comparison.kept'), `${signed(stats.comparison.gain)}${percent(stats.comparison.gainPercent)}`] : null,
    stats.comparison ? [t('relief.page.rain.comparison.soaked'), signed(stats.comparison.soakedMore)] : null,
  ]
  return (
    <>
      <dl className="space-y-1 text-sm text-loam-700">
        {lines.map((line) => line && <div key={line[0]} className="flex justify-between gap-3"><dt>{line[0]}</dt><dd className="shrink-0 tabular-nums">{line[1]}</dd></div>)}
      </dl>
      {stats.comparison && <p className="pt-1 text-sm text-loam-500">{t('relief.page.rain.comparison.hint')}</p>}
    </>
  )
}

/** Always in sight at the foot of the tab: rain, pause, faster, stop. */
export function RainFoot({ rain, playing, stats, update, onPlay, onStop }: RainProps & {
  update: (patch: Partial<RainSettings>) => void
  onPlay: () => void
  onStop: () => void
}) {
  if (rainPhase(stats, playing) === 'idle') {
    return <Button size="lg" className="w-full" onClick={onPlay}><CloudRain className="h-5 w-5" aria-hidden />{t('relief.page.rain.play')}</Button>
  }
  const speed = t(`relief.page.rain.speeds.${SPEEDS[rain.speed] ?? 'normal'}`)
  return (
    <div className="flex items-center gap-2">
      <Button size="lg" className="flex-1 px-3!" onClick={onPlay}>
        {playing ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
        {t(playing ? 'relief.page.rain.pause' : 'relief.page.rain.resume')}
      </Button>
      <Button variant="secondary" className="min-h-12" aria-label={t('relief_panel.rain.speed', { speed })} title={t('relief_panel.rain.speed', { speed })} onClick={() => update({ speed: nextSpeed(Object.keys(SPEEDS).map(Number), rain.speed) })}>{speed}</Button>
      <IconButton label={t('relief_panel.rain.stop')} className="h-12! w-12! ring-1 ring-loam-300" onClick={onStop}><X /></IconButton>
    </div>
  )
}
