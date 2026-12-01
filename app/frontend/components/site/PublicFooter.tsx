import { Link } from '@inertiajs/react'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { Wordmark } from '@/components/Logo'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { sitePath } from '@/lib/sitePaths'

/** The public site's footer, shared by PublicLayout and the home page. */
export function PublicFooter() {
  return (
    <footer className="relative z-10 border-t border-loam-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Link href={sitePath('home')} className="flex items-center" aria-label="Semisto Terranova">
            <Wordmark beta={false} />
          </Link>
          <p className="mt-3 max-w-xs text-sm text-loam-500">{tf('site.footer.tagline')}</p>
        </div>
        <nav aria-label={t('site.footer.product')}>
          <h2 className="font-sans text-sm font-semibold text-loam-900">{t('site.footer.product')}</h2>
          <ul className="mt-3 space-y-2 text-sm text-loam-500">
            <li><Link href={sitePath('features')} className="hover:text-loam-900">{t('public.nav.features')}</Link></li>
            <li><Link href={sitePath('pricing')} className="hover:text-loam-900">{t('public.nav.pricing')}</Link></li>
            <li><Link href={sitePath('gallery')} className="hover:text-loam-900">{t('site.footer.gallery')}</Link></li>
            <li><Link href={sitePath('drone')} className="hover:text-loam-900">{t('site.footer.drone')}</Link></li>
            <li><Link href={sitePath('plants')} className="hover:text-loam-900">{t('site.footer.plants')}</Link></li>
            <li><Link href="/help" className="hover:text-loam-900">{t('public.nav.help')}</Link></li>
          </ul>
        </nav>
        <nav aria-label={t('site.footer.about')}>
          <h2 className="font-sans text-sm font-semibold text-loam-900">{t('site.footer.about')}</h2>
          <ul className="mt-3 space-y-2 text-sm text-loam-500">
            <li><Link href={sitePath('open_source')} className="hover:text-loam-900">{t('public.footer.license')}</Link></li>
            <li><Link href={sitePath('ecoconception')} className="hover:text-loam-900">{t('site.footer.ecoconception')}</Link></li>
            <li><Link href={sitePath('privacy')} className="hover:text-loam-900">{t('public.footer.privacy')}</Link></li>
            <li><Link href={sitePath('terms')} className="hover:text-loam-900">{t('public.footer.terms')}</Link></li>
            <li><a href="https://www.semisto.org" className="hover:text-loam-900">semisto.org</a></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-loam-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <p className="text-xs text-loam-400">{t('site.footer.rights')}</p>
          <LanguageSwitch />
        </div>
      </div>
    </footer>
  )
}
