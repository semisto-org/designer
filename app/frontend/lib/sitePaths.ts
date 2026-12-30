// The public website's addresses in the page's language (config/site_paths.yml,
// read by the routes too): sitePath('pricing') is /tarifs in French and
// /nl/prijzen in Dutch.
import raw from '../../../config/site_paths.yml'
import { DEFAULT_LOCALE, currentLocale } from '@/lib/locale'

export type SitePage = 'home' | 'features' | 'farms' | 'professionals' | 'municipalities' | 'about' | 'guides' | 'pricing' | 'gallery' | 'drone' | 'open_source' | 'ecoconception' | 'plants' | 'privacy' | 'terms'

const PATHS = raw as Record<SitePage, Record<string, string>>

export function sitePath(page: SitePage, locale = currentLocale()): string {
  return PATHS[page][locale] ?? PATHS[page][DEFAULT_LOCALE]
}

/** The page a public address shows: '/nl/prijzen' → 'pricing'. */
export function sitePageOf(path: string): SitePage | null {
  const clean = path === '/' ? '/' : path.replace(/\/$/, '')
  for (const [page, paths] of Object.entries(PATHS)) if (Object.values(paths).includes(clean)) return page as SitePage
  return null
}
