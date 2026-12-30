import { usePage } from '@inertiajs/react'
import type { ReactNode } from 'react'
import { Flash } from '@/components/ui/Flash'
import { Wordmark } from '@/components/Logo'
import { MetaHead } from '@/components/MetaHead'
import { buttonClass } from '@/components/ui/Button'
import { PublicFooter } from '@/components/site/PublicFooter'
import { tf } from '@/lib/content'
import { sitePath } from '@/lib/sitePaths'
import type { SharedProps } from '@/types'

const NAV = [
  [sitePath('features'), 'site_frame.nav.features'],
  [sitePath('farms'), 'site_frame.nav.farms'],
  [sitePath('professionals'), 'site_frame.nav.professionals'],
  [sitePath('municipalities'), 'site_frame.nav.municipalities'],
  [sitePath('guides'), 'site_frame.nav.guides'],
  [sitePath('pricing'), 'site_frame.nav.pricing'],
]

/** The public site's React pages, sign-in and the help center, in the same
 * frame as its server-rendered pages (app/views/site/_header and _footer).
 * Plain links: most of those pages load without the application. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  const { currentUser } = usePage().props as unknown as SharedProps
  return (
    <div className="flex min-h-dvh flex-col bg-loam-50">
      <MetaHead />
      <Flash />
      <header className="relative z-20 border-b border-loam-200 bg-loam-50 print:hidden">
        <div className="mx-auto flex min-h-[4.5rem] max-w-[82rem] items-center gap-9 px-5 sm:px-8">
          <a href={sitePath('home')} className="flex items-center" aria-label="Semisto Terranova"><Wordmark beta={false} /></a>
          <nav className="hidden items-center gap-7 text-base text-loam-800 lg:flex" aria-label={tf('site_frame.nav.label')}>
            {NAV.map(([href, label]) => <a key={href} href={href} className="underline-offset-4 hover:underline">{tf(label)}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <a href={currentUser ? '/maps' : '/session/new'} className={buttonClass('primary', 'sm')}>{tf(currentUser ? 'site_frame.nav.my_maps' : 'site_frame.nav.sign_in')}</a>
            <details className="lg:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center font-medium text-loam-800 [&::-webkit-details-marker]:hidden">{tf('site_frame.nav.menu')}</summary>
              <nav aria-label={tf('site_frame.nav.menu')} className="absolute inset-x-0 top-full grid divide-y divide-loam-200 border-b border-loam-200 bg-loam-50 px-5 pb-5 shadow-lg sm:px-8">
                {[...NAV, [sitePath('about'), 'site_frame.footer.about_link'], ['/help', 'site_frame.nav.help']].map(([href, label]) => <a key={href} href={href} className="py-3 text-lg text-loam-800">{tf(label)}</a>)}
              </nav>
            </details>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  )
}
