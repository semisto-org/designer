import clsx from 'clsx'
import type { ReactNode } from 'react'

/** A chapter of the plant's page: the whole width when it is coloured, its text always on the same column. */
export function Band({ id, title, children, aside, className, inner }: {
  id: string
  title: ReactNode
  children: ReactNode
  /** Set beside the title (« Voir les sources »). */
  aside?: ReactNode
  /** The band's colours; without them, plain paper. */
  className?: string
  inner?: string
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={clsx('scroll-mt-20', className ?? 'pt-16 sm:pt-20')}>
      <div className={clsx('mx-auto max-w-6xl px-4', inner)}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id={`${id}-title`} className="text-3xl leading-tight text-balance sm:text-[2.75rem]">{title}</h2>
          {aside}
        </div>
        {children}
      </div>
    </section>
  )
}
