import clsx from 'clsx'
import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

/** A line that opens on more: what most people do not need at first. */
export function Fold({ label, children, defaultOpen = false }: { label: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-sm font-semibold text-prune-700 focus-visible:outline-2 focus-visible:outline-prune-600"
      >
        <span className="min-w-0 flex-1">{label}</span>
        <ChevronDown className={clsx('h-4 w-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div id={id} className="pb-3">{children}</div>}
    </div>
  )
}
