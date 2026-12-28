import { Loader2, Pause, Play, Sun } from 'lucide-react'
import { useMemo } from 'react'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { SUN_RAMP } from '../colors.ts'
import type { SunDate, SunInfo, SunMode } from '../controller.ts'
import { formatClock, formatHours, formatNumber } from '../format.ts'
import type { sunPath } from './logic.ts'
import { BigTime, GradientLegend, Range } from './parts.tsx'

type SunSettings = { mode: SunMode; date: SunDate; minutes: number }

/** « Soleil »: the shadows of an hour, or the hours of sun of a whole day. */
export function SunTab({ sun, lastMode, info, window, arc, update, onLight, surface, plants, marginM, timezone }: {
  sun: SunSettings
  /** What was shown before the sun was put out. */
  lastMode: Exclude<SunMode, 'off'>
  info: SunInfo
  window: { min: number; max: number }
  arc: ReturnType<typeof sunPath> | null
  update: (patch: Partial<SunSettings>) => void
  onLight: () => void
  surface: boolean
  /** The design's plants are shown, and cast their shadows of the year shown. */
  plants: boolean
  marginM: number
  timezone: string
}) {
  const localZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])
  const off = sun.mode === 'off'
  const mode = off ? lastMode : sun.mode
  const [x, y] = arc?.at(sun.minutes) ?? [158, 40]
  return (
    <div className="space-y-3.5">
      {off && <Button variant="secondary" className="w-full" onClick={onLight}><Sun className="h-4 w-4" aria-hidden />{t('relief_panel.sun.light')}</Button>}
      <Segmented solid className="w-full" label={t('relief_panel.sun.shows')} value={mode} onChange={(next) => update({ mode: next })}
        options={(['instant', 'day'] as const).map((value) => ({ value, label: t(`relief.page.sun.modes.${value}`) }))} />
      <Segmented solid className="w-full" label={t('relief.page.sun.date')} value={sun.date} onChange={(date) => update({ date, ...(off ? { mode } : {}) })}
        options={(['winter', 'equinox', 'summer', 'today'] as const).map((value) => ({ value, label: t(`relief_panel.sun.days.${value}`) }))} />
      {mode === 'instant' ? (
        <div>
          <svg viewBox="0 0 316 100" className="block w-full max-sm:h-18" aria-hidden>
            {arc && <path d={arc.path} fill="none" className="stroke-loam-400" strokeWidth="1.5" strokeDasharray="2 5" strokeLinecap="round" />}
            <path d="M4 92C60 90 110 94 160 92S270 90 312 92" fill="none" className="stroke-loam-600" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx={x} cy={y} r="15" className="fill-humus-400/25" />
            <circle cx={x} cy={y} r="9" className="fill-humus-400" />
          </svg>
          <BigTime time={formatClock(sun.minutes)}>{t(`relief.page.sun.date_titles.${sun.date}`)}</BigTime>
          <Range label={t('relief.page.sun.hour')} valueText={formatClock(sun.minutes)} min={window.min} max={window.max} step={5} value={sun.minutes}
            onChange={(minutes) => update({ minutes, ...(off ? { mode } : {}) })} />
          {!off && info.mode === 'instant' && (
            <p className="text-sm text-loam-700" aria-live="polite">
              {info.set ? t('relief.page.sun.status_set') : t('relief_panel.sun.status', {
                direction: t(`relief.page.compass.at.${info.azimuth}`), altitude: formatNumber(info.altitude), shaded: formatNumber(info.shadedShare * 100),
              })}
            </p>
          )}
          <p className="text-sm text-loam-500">{t('relief_panel.sun.span', { rise: formatClock(window.min), set: formatClock(window.max) })}{localZone !== timezone && ` ${t('relief.page.sun.timezone', { zone: timezone })}`}</p>
        </div>
      ) : !off && info.mode === 'day' && (info.computing != null || info.daylight == null) ? (
        <p className="flex items-center gap-2 text-sm text-loam-700" aria-live="polite"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t('relief.page.sun.computing', { progress: Math.round((info.computing ?? 0) * 100) })}</p>
      ) : (
        <div className="space-y-1.5">
          <GradientLegend stops={SUN_RAMP} left={t('relief_panel.sun.in_shade')} right={info.mode === 'day' && info.daylight != null ? t('relief_panel.sun.full', { hours: formatHours(info.daylight) }) : ''} />
          <p className="text-sm text-loam-700">{t('relief_panel.sun.suits')}</p>
          <p className="text-sm text-loam-500">{t('relief.page.sun.legend_hint', { margin: Math.round(marginM) })}</p>
        </div>
      )}
      <HandNote className="rotate-0!">{t('relief_panel.sun.go_see')}</HandNote>
      <div className="space-y-1.5 border-t border-loam-200 pt-3 text-sm text-loam-600">
        <p>{t(plants ? 'relief_panel.sun.season_plants' : 'relief_panel.sun.season')}</p>
        {!surface && <p className="text-humus-700">{t(plants ? 'relief.page.sun.no_surface_plants' : 'relief.page.sun.no_surface')}</p>}
      </div>
    </div>
  )
}

export function PlayFoot({ running, play, onToggle }: { running: boolean; play: string; onToggle: () => void }) {
  return (
    <Button size="lg" className="w-full" onClick={onToggle}>
      {running ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
      {running ? t('relief_panel.stop_here') : play}
    </Button>
  )
}
