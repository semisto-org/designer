import clsx from 'clsx'
import { RunningChip } from '@/components/ui/RunningChip'
import { t } from '@/lib/i18n'

export type SceneChip = { key: string; label: string; close: string; onOpen: () => void; onClose: () => void }

/** What runs over the terrain, whatever the tab open. */
export function SceneChips({ chips, className }: { chips: SceneChip[]; className?: string }) {
  if (!chips.length) return null
  return (
    <ul aria-label={t('relief_panel.chips.label')} className={clsx('pointer-events-none absolute z-10 flex flex-wrap gap-2 *:pointer-events-auto', className)}>
      {chips.map((chip) => (
        <li key={chip.key} className="max-w-full"><RunningChip closeLabel={chip.close} onOpen={chip.onOpen} onClose={chip.onClose}>{chip.label}</RunningChip></li>
      ))}
    </ul>
  )
}
