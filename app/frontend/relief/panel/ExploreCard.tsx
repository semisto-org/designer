// On foot or at the wheel: what the keys do, and how to come back. The car's
// settings only show while one drives.
import clsx from 'clsx'
import { Move, SlidersHorizontal, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { Switch } from '@/components/ui/Switch'
import { t } from '@/lib/i18n'
import type { NivaInfo } from '../controller.ts'
import { formatNumber } from '../format.ts'
import type { NivaSettings } from '../NivaControls.tsx'

export function ExploreCard({ niva, settings, onSettings, onLeave, onMove, touch, className }: {
  /** The car driven; null on foot. */
  niva: Extract<NivaInfo, { mode: 'driving' }> | null
  settings: NivaSettings
  onSettings: (patch: Partial<NivaSettings>) => void
  onLeave: () => void
  onMove: () => void
  touch: boolean
  className?: string
}) {
  const [more, setMore] = useState(false)
  const message = niva && (niva.status ?? niva.warning)
  const title = t(niva ? 'relief_panel.explore.drive' : 'relief_panel.explore.walk')
  const speed = niva && (
    <p className="text-sm tabular-nums text-loam-700">
      <span className="font-serif text-2xl text-loam-900">{formatNumber(niva.speedKmh)} km/h</span>
      <span className="block max-sm:hidden">{t('relief.page.niva.dashboard', { pitch: `${niva.pitchPct > 0 ? '+' : ''}${niva.pitchPct}`, roll: niva.rollPct, altitude: formatNumber(niva.altitude) })}</span>
    </p>
  )
  const warning = message && (
    <p role="status" className={clsx('text-sm font-semibold', niva?.status ? 'text-clay-700' : 'text-humus-700')}>{t(`relief.page.niva.status.${message}`)}</p>
  )
  const controls = niva && (
    <div>
      <Segmented solid className="w-full" label={t('relief.page.niva.camera')} value={settings.camera} onChange={(camera) => onSettings({ camera })}
        options={(['chase', 'orbit'] as const).map((value) => ({ value, label: t(`relief.page.niva.cameras.${value}`) }))} />
      <div className="pt-1.5">
        <Switch checked={settings.lights.low} onChange={(low) => onSettings({ lights: { ...settings.lights, low } })} label={t('relief.page.niva.headlights')} />
        <Switch checked={settings.lights.bar} onChange={(bar) => onSettings({ lights: { ...settings.lights, bar } })} label={t('relief_panel.explore.light_bar')} />
        <Switch checked={settings.night} onChange={(night) => onSettings({ night })} label={t('relief_panel.explore.starry')} hint={t('relief_panel.explore.starry_hint')} />
      </div>
    </div>
  )
  return (
    <>
      <section aria-label={title} className={clsx('absolute z-20 w-80 space-y-3 rounded-2xl bg-paper p-4 shadow-lg ring-1 ring-loam-200 max-sm:hidden', className)}>
        <h2 className="font-serif text-2xl leading-tight text-loam-900">{title}</h2>
        {speed}{warning}
        {!niva && <p className="text-sm text-loam-600">{t('relief_panel.explore.eyes')}</p>}
        {controls}
        <p className="text-sm text-loam-600">{niva ? t(touch ? 'relief_panel.explore.drive_touch' : 'relief.page.niva.keys') : t(touch ? 'relief.page.walk.keys_touch' : 'relief.page.walk.keys')}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onLeave}>{t('relief_panel.explore.leave')}</Button>
          <Button variant="secondary" onClick={onMove}>{t('relief_panel.explore.move')}</Button>
        </div>
      </section>
      {/* On a phone the scene is what one looks at: one line, and the settings on demand. */}
      <section aria-label={title} className="absolute inset-x-2 top-2 z-30 rounded-3xl bg-paper p-1.5 shadow-md ring-1 ring-loam-200 sm:hidden">
        <div className="flex items-center gap-1 pl-3">
          <div className="min-w-0 flex-1">{niva ? speed : <h2 className="truncate font-serif text-xl text-loam-900">{title}</h2>}</div>
          <IconButton label={t('relief_panel.explore.move')} onClick={onMove}><Move /></IconButton>
          {niva && <IconButton label={t('relief_panel.explore.settings')} pressed={more} aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal /></IconButton>}
          <IconButton label={t('relief_panel.explore.leave')} onClick={onLeave}><X /></IconButton>
        </div>
        {warning && <div className="px-3 pb-1">{warning}</div>}
        {more && <div className="px-3 pb-2 pt-1">{controls}</div>}
      </section>
    </>
  )
}

/** While one picks where to stand, to set the car or a silhouette down. */
export function PlacingPill({ children, action, onStop, className }: { children: string; action: string; onStop: () => void; className?: string }) {
  return (
    <div role="status" className={clsx('absolute z-30 flex justify-center px-3', className)}>
      <div className="flex min-h-12 max-w-full items-center gap-3 rounded-3xl bg-prune-600 py-1.5 pl-5 pr-1.5 font-semibold leading-snug text-white shadow-lg">
        <span className="min-w-0">{children}</span>
        <Button variant="secondary" size="sm" className="min-h-9 shrink-0" onClick={onStop}>{action}</Button>
      </div>
    </div>
  )
}
