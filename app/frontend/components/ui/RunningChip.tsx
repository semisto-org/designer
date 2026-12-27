import { X } from 'lucide-react'
import type { ReactNode } from 'react'

/** Something going on over a scene (« Il pleut · 30 min »): press it for its settings, its cross to stop it. */
export function RunningChip({ children, closeLabel, onOpen, onClose }: {
  children: ReactNode
  closeLabel: string
  onOpen: () => void
  onClose: () => void
}) {
  return (
    <span className="inline-flex h-11 max-w-full items-center rounded-full bg-loam-800 text-white shadow-lg">
      <button type="button" onClick={onOpen} className="h-11 min-w-0 truncate rounded-l-full pl-4 pr-1 text-sm font-semibold tabular-nums hover:text-loam-100 focus-visible:outline-2 focus-visible:outline-prune-300">
        {children}
      </button>
      <button type="button" aria-label={closeLabel} title={closeLabel} onClick={onClose} className="grid h-11 w-10 shrink-0 place-items-center rounded-r-full text-white/80 hover:text-white focus-visible:outline-2 focus-visible:outline-prune-300">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </span>
  )
}
