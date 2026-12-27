import clsx from 'clsx'
import { t } from '@/lib/i18n'
import type { Survival } from './logic'

const TONES: Record<Survival, string> = {
  established: 'bg-leaf-100 text-leaf-800',
  struggling: 'bg-humus-100 text-humus-900',
  dead: 'bg-clay-100 text-clay-700',
}

/** How a plant was last seen: « Va bien », « En difficulté », « Mort ». */
export function SurvivalPill({ survival, className }: { survival: Survival; className?: string }) {
  return <span className={clsx('inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold', TONES[survival], className)}>{t(`plant_panel.state.${survival}`)}</span>
}
