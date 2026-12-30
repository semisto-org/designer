import clsx from 'clsx'
import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

/** Something stands too close to what one draws or carries, and why it matters. */
export function Warned({ tone, className, children }: { tone: 'bad' | 'warn'; className?: string; children: ReactNode }) {
  return (
    <span className={clsx('mt-1.5 flex items-start gap-1.5', tone === 'bad' ? 'text-clay-700' : 'text-humus-800', className)}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>{children}</span>
    </span>
  )
}
