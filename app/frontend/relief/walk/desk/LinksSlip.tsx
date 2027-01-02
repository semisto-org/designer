import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { tf as t } from '@/lib/content'
import type { WalkDesk, WalkLink } from '../types.ts'
import { LinkLines } from './LinkLines.tsx'

/** Who has the walk, at hand while one composes: what changed since it was given, their address, and taking it back. */
export function LinksSlip({ mapId, links, onDesk, onClose, className, children }: { mapId: number; links: readonly WalkLink[]; onDesk: (desk: WalkDesk) => void; onClose: () => void; className: string; children?: ReactNode }) {
  return (
    <div className={`walk-slip field-page field-turn pb-4 pl-7 pr-4 pt-2 ${className}`} role="group" aria-label={t('relief_walk.give.open')} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <div className="flex justify-end"><IconButton label={t('relief_walk.give.close')} onClick={onClose} className="-mb-2 -mr-2 size-[44px]!"><X /></IconButton></div>
      {children}
      <LinkLines mapId={mapId} links={links} onDesk={onDesk} />
    </div>
  )
}
