import { Languages } from 'lucide-react'
import { clsx } from 'clsx'
import { LOCALES, currentLocale } from '@/lib/locale'
import { t } from '@/lib/i18n'
import { sitePageOf, sitePath } from '@/lib/sitePaths'

// « Français · Nederlands »: plain links, so the page loads again in the
// other language (its strings come before the first render, lib/i18n). On
// the public site each language has its own address (/tarifs, /nl/prijzen);
// elsewhere `?lang=` tells the server, which remembers the choice for this
// browser and the signed-in account (Localized).
export function hrefFor(locale: string, location: Pick<Location, 'pathname' | 'search'> = window.location): string {
  const page = sitePageOf(location.pathname)
  if (page) return sitePath(page, locale)
  const params = new URLSearchParams(location.search)
  params.set('lang', locale)
  return `${location.pathname}?${params}`
}

// `hrefs`: a page whose address says its language gives its own address in
// each one (the request form: /request/semisto, /nl/request/semisto).
export function LanguageSwitch({ className, hrefs, onDark = false }: { className?: string; hrefs?: Record<string, string>; onDark?: boolean }) {
  return (
    <nav aria-label={t('languages.label')} className={clsx('flex items-center gap-2 text-sm', className)}>
      <Languages className="h-4 w-4 text-loam-400" aria-hidden="true" />
      {LOCALES.map((locale, i) => (
        <span key={locale} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden="true" className="text-loam-300">·</span>}
          {locale === currentLocale() ? (
            <span aria-current="true" className={onDark ? 'text-prune-200' : 'font-medium text-loam-900'}>{t(`languages.names.${locale}`)}</span>
          ) : (
            <a href={hrefs?.[locale] ?? hrefFor(locale)} hrefLang={`${locale}-BE`} lang={locale} className={onDark ? 'text-white underline underline-offset-4' : 'text-loam-500 underline-offset-4 hover:text-prune-700 hover:underline'}>
              {t(`languages.names.${locale}`)}
            </a>
          )}
        </span>
      ))}
    </nav>
  )
}
