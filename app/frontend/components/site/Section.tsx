import clsx from 'clsx'
import type { ReactNode } from 'react'

/** A full-width band of the public site, with the content held to the page width. */
export function Section({ children, tone = 'plain', className, id }: {
  children: ReactNode
  tone?: 'plain' | 'white' | 'prune' | 'leaf'
  className?: string
  id?: string
}) {
  const tones = {
    plain: '',
    white: 'bg-white border-y border-loam-200/70',
    prune: 'bg-prune-900 text-prune-50',
    leaf: 'bg-leaf-50 border-y border-leaf-100',
  }
  return (
    <section id={id} className={clsx('scroll-mt-20', tones[tone], className)}>
      <div className="mx-auto max-w-[82rem] px-5 py-12 sm:px-8 sm:py-16">{children}</div>
    </section>
  )
}

export function SectionHeading({ title, intro, center, className, tone = 'plain' }: {
  title: ReactNode
  intro?: ReactNode
  center?: boolean
  className?: string
  tone?: 'plain' | 'dark'
}) {
  return (
    <div className={clsx('max-w-2xl', center && 'mx-auto text-center', className)}>
      <h2 className={clsx('text-balance text-3xl font-medium leading-tight sm:text-4xl', tone === 'dark' && 'text-white')}>{title}</h2>
      {intro && <p className={clsx('mt-3 text-pretty text-base leading-relaxed sm:text-lg', tone === 'dark' ? 'text-prune-200' : 'text-loam-700')}>{intro}</p>}
    </div>
  )
}

/** The head of an inner page: a large serif title and its lead, on the page's paper. */
export function PageHero({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mx-auto max-w-[82rem] px-5 pb-6 pt-12 sm:px-8 sm:pt-20">
      <h1 className="max-w-4xl text-balance text-[2.6rem] font-medium leading-[1.03] tracking-tight text-prune-900 sm:text-6xl">{title}</h1>
      {lead && <p className="mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-loam-800">{lead}</p>}
      {children && <div className="mt-7">{children}</div>}
    </header>
  )
}

/** The closing call to action of a page. */
export function CtaBand({ title, body, children }: { title: ReactNode; body?: ReactNode; children: ReactNode }) {
  return (
    <Section tone="prune">
      <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
        <h2 className="text-balance text-2xl text-white sm:text-3xl">{title}</h2>
        {body && <p className="mt-3 text-pretty text-lg text-prune-200">{body}</p>}
        <div className="mt-7 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </Section>
  )
}
