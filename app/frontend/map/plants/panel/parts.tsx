import clsx from 'clsx'
import { ChevronDown } from 'lucide-react'
import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'

/** A titled part of a tab, under a thin ruled line. */
export function Part({ title, action, children, className, id }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={clsx('space-y-2 border-t border-loam-200 pt-3 text-sm first:border-t-0 first:pt-0', className)}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-loam-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

/**
 * A question about the plant's place answered in one line, its details
 * under it on demand (« Soleil », « Vent », « S'il tombait »).
 */
export function Answer({ icon, title, summary, children }: { icon: ReactNode; title: string; summary: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const head = (
    <>
      <span className="mt-0.5 shrink-0 [&_svg]:h-5 [&_svg]:w-5" aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-loam-900">{title}</span>
        <span className="block text-loam-700">{summary}</span>
      </span>
    </>
  )
  if (!children) return <div className="flex gap-3 border-t border-loam-200 py-3 text-sm">{head}</div>
  return (
    <div className="border-t border-loam-200 text-sm">
      <RowButton aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="py-3">
        {head}
        <ChevronDown className={clsx('mt-0.5 h-4 w-4 shrink-0 text-loam-500 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </RowButton>
      {open && <div id={id} className="space-y-2 pb-3 pl-8 text-loam-700">{children}</div>}
    </div>
  )
}

/** One choice among a few in a sheet, on or off, wide enough for a thumb. */
export function Choice({ on, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <Button size="sm" variant={on ? 'primary' : 'ghost'} aria-pressed={on}
      className={clsx('min-h-10 px-3.5', !on && 'bg-white font-normal ring-1 ring-inset ring-loam-400', className)} {...rest} />
  )
}

/** Shared sections (tags, variant, functions…) set in the panel: their own title and rule give way to the row's. */
export const NESTED = '[&_section]:border-t-0 [&_section]:pt-0 [&_h3]:sr-only'

/**
 * Brings something of the panel into view by scrolling its page alone:
 * `scrollIntoView` would also push the panel's head out of its frame.
 */
export function reveal(target: HTMLElement | null | undefined, block: 'start' | 'nearest' = 'nearest') {
  const page = target?.closest<HTMLElement>('[role="tabpanel"]')
  if (!target || !page) return
  const [box, frame] = [target.getBoundingClientRect(), page.getBoundingClientRect()]
  const above = box.top - frame.top - 12
  if (block === 'start' || above < 0) page.scrollTop += above
  else if (box.bottom > frame.bottom) page.scrollTop += Math.min(above, box.bottom - frame.bottom + 12)
}

/** `reveal` at the top, held while what stands above still loads (harvests, photos), until the person scrolls. */
export function revealFirmly(target: HTMLElement | null | undefined) {
  reveal(target, 'start')
  const page = target?.closest<HTMLElement>('[role="tabpanel"]')
  if (!target?.parentElement || !page || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(() => reveal(target, 'start'))
  observer.observe(target.parentElement)
  const stop = () => {
    observer.disconnect()
    window.clearTimeout(timer)
    for (const type of ['wheel', 'pointerdown', 'keydown']) page.removeEventListener(type, stop)
  }
  const timer = window.setTimeout(stop, 2000)
  for (const type of ['wheel', 'pointerdown', 'keydown']) page.addEventListener(type, stop)
}
