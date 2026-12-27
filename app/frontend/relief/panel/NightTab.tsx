import { MoonStar } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { t } from '@/lib/i18n'
import { LAYER_AT_DAWN, NIGHT_LENGTH, nightClock } from '../coldAir.ts'
import { formatClock, formatNumber } from '../format.ts'
import { BigTime, Range } from './parts.tsx'

/** The night slider moves by 10 minutes. */
export const NIGHT_STEPS = NIGHT_LENGTH / 10

/** Where the cold air stands at this hour of the night. */
export function nightStatus(night: number, peak: number): string {
  const time = formatClock(nightClock(night))
  return peak > 0.05
    ? t('relief.page.night.status', { time, depth: formatNumber(peak, 1) })
    : t('relief.page.night.status_none', { time })
}

const VALLEY = 'M0 24C50 30 90 84 158 88C222 88 260 46 316 18'

/** « Nuit »: the cold air that flows down and stays in the bottoms. */
export function NightTab({ on, night, peak, surface, onNight, onLight }: {
  on: boolean
  night: number
  peak: number
  surface: boolean
  onNight: (night: number) => void
  onLight: () => void
}) {
  const time = formatClock(nightClock(night))
  // The valley drawn is an example; its cold layer rises as the real one does.
  const depth = Math.min(1, peak / LAYER_AT_DAWN) * 46
  return (
    <div className="space-y-3.5">
      {!on && <Button variant="secondary" className="w-full" onClick={onLight}><MoonStar className="h-4 w-4" aria-hidden />{t('relief_panel.night.light')}</Button>}
      <p className="text-loam-700">{t('relief_panel.night.intro')}</p>
      <div>
        <svg viewBox="0 0 316 100" className="block w-full rounded-xl bg-prune-800" role="img" aria-label={t('relief_panel.night.section')}>
          <rect x="0" y={88 - depth} width="316" height={depth + 2} className="fill-prune-200/75" />
          <path d={`${VALLEY}V100H0Z`} className="fill-humus-900" />
          <path d={VALLEY} fill="none" className="stroke-loam-200" strokeWidth="2" />
          <g className="stroke-loam-200" strokeWidth="2" strokeLinecap="round"><path d="M140 87V70M266 42V24" /></g>
          <circle cx="140" cy="64" r="9" className="fill-leaf-300" />
          <circle cx="266" cy="18" r="9" className="fill-leaf-300" />
        </svg>
        <div className="pt-2"><BigTime time={time}>{t('relief.page.rain.indicative')}</BigTime></div>
        <Range label={t('relief.page.night.hour')} valueText={time} min={0} max={NIGHT_STEPS} step={1} value={Math.round(night * NIGHT_STEPS)} onChange={(step) => onNight(step / NIGHT_STEPS)} />
        <p className="text-loam-900" aria-live="polite">{nightStatus(night, peak)}</p>
      </div>
      <ul className="space-y-1.5 border-t border-loam-200 pt-3 text-sm text-loam-700">
        <li className="flex items-center gap-2.5"><span className="h-2.5 w-7 shrink-0 rounded-full bg-gradient-to-r from-loam-200 to-prune-400" aria-hidden />{t('relief_panel.night.mist')}</li>
        <li className="flex items-center gap-2.5"><span className="h-2.5 w-7 shrink-0 rounded-full bg-prune-200" aria-hidden />{t('relief_panel.night.layer')}</li>
        <li className="flex items-center gap-2.5"><span className="h-2.5 w-7 shrink-0 rounded-full bg-white ring-1 ring-loam-300" aria-hidden />{t('relief_panel.night.frost')}</li>
      </ul>
      <p className="text-sm text-loam-600">{t('relief_panel.night.hedge')}</p>
      <HandNote className="rotate-0!">{t('relief_panel.night.go_see')}</HandNote>
      <p className="text-sm text-loam-500">{t(surface ? 'relief.page.night.indicative' : 'relief.page.night.indicative_no_surface')}</p>
    </div>
  )
}
