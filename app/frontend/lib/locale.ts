// The interface language of this page: 'fr' (the default) or 'nl', as the
// server wrote it on <html lang> (Localized). No imports, so that plain
// helpers tested under Node (test/frontend) can format and sort with it.
export const DEFAULT_LOCALE = 'fr'
export const LOCALES = ['fr', 'nl'] as const

let current: string = (() => {
  const lang = typeof document === 'undefined' ? '' : document.documentElement.lang
  return (LOCALES as readonly string[]).includes(lang) ? lang : DEFAULT_LOCALE
})()

/** The interface language: 'fr' or 'nl'. */
export const currentLocale = () => current

/** The BCP 47 tag for Intl, sorting and `lang` attributes: 'fr-BE' or 'nl-BE'. */
export const localeTag = () => `${current}-BE`

export function setLocale(locale: string) {
  if ((LOCALES as readonly string[]).includes(locale)) current = locale
}
