import { captureMessage } from '@sentry/react'
import { deepMerge } from '@/lib/localeSegments'
import { DEFAULT_LOCALE, currentLocale, localeTag } from '@/lib/locale'

export { DEFAULT_LOCALE, currentLocale, localeTag, setLocale } from '@/lib/locale'

// Interface strings live in config/locales/*.yml (Rails I18n), shared by
// the server and this frontend. Keys are English, values French and Dutch.
// Each feature area keeps its own files (config/locales/<area>.fr.yml and
// <area>.nl.yml).
//
// The browser does not download them all: the `rails-locales` plugin
// (vite.config.ts) cuts the French strings into segments
// (lib/localeSegments) and adds to each module the segments its key strings
// name, so a page's strings come with its code. Each segment calls
// `register` as it loads. A page in Dutch (`<html lang="nl">`, set by the
// server from Localized) also loads all the Dutch strings once, before the
// app starts (entrypoints/inertia.tsx, `loadLocale`); a string not yet in
// Dutch shows in French, as on the server (config.i18n.fallbacks).
type Dict = Record<string, unknown>

const locales: Record<string, Dict> = {}
const registered = new Set<string>()

export function register(id: string, tree: Dict) {
  registered.add(id)
  for (const [locale, keys] of Object.entries(tree)) locales[locale] = deepMerge(locales[locale] ?? {}, keys as Dict)
}

/**
 * The strings of the current language, once, before the app renders. The
 * entrypoint hands the loaders (entrypoints/inertia.tsx), so the offline
 * viewer, built as one classic script, has no chunk to split off.
 */
export function loadLocale(loaders: Record<string, () => Promise<unknown>>): Promise<void> {
  const load = currentLocale() === DEFAULT_LOCALE ? undefined : loaders[currentLocale()]
  return load ? load().then(() => undefined) : Promise.resolve()
}

function lookupIn(locale: string, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    if (node && typeof node === 'object') return (node as Dict)[part]
    return undefined
  }, locales[locale])
}

// The current language first, French for what is not translated yet. A
// subtree merges both, so a half-translated list still has every entry.
function lookup(key: string): unknown {
  const own = lookupIn(currentLocale(), key)
  if (currentLocale() === DEFAULT_LOCALE) return own
  const fallback = lookupIn(DEFAULT_LOCALE, key)
  if (own === undefined) return fallback
  if (isDict(own) && isDict(fallback)) return deepMerge(structuredClone(fallback), own)
  return own
}

const isDict = (value: unknown): value is Dict => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

// A key the code builds from something no module spells out (a key sent by
// the server, say) can name a segment nobody loaded: everything is then
// fetched once, for the next renders, and the key reported so that the
// module that uses it can name it.
let everything: Promise<void> | null = null
const reported = new Set<string>()

function missing(key: string) {
  const [top, second] = key.split('.')
  if (second !== undefined && registered.has(`${top}.${second}`)) return
  everything ??= import('virtual:rails-locale/all').then(() => undefined, () => { everything = null })
  void everything.then(() => {
    if (lookup(key) === undefined || reported.has(key)) return
    reported.add(key)
    console.warn(`[i18n] ${key} was read before its strings were loaded: name it in the module that reads it.`)
    if (!import.meta.env.DEV) captureMessage('locale-segment-missing', { level: 'warning', fingerprint: ['locale-segment-missing'], extra: { key } })
  })
}

/**
 * t('maps.index.title') or t('maps.count', { count: 3 }).
 * Pluralization follows Rails keys: one / other (zero optional).
 */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  let value = lookup(key)
  if (value === undefined) missing(key)
  if (value && typeof value === 'object' && 'count' in vars) {
    const count = Number(vars.count)
    const forms = value as Dict
    value = (count === 0 && forms.zero) || (count === 1 ? forms.one : forms.other) || forms.other
  }
  if (typeof value !== 'string') return import.meta.env.DEV ? `⟨${key}⟩` : key.split('.').pop() ?? key
  return value.replace(/%\{(\w+)\}/g, (_, name) => (name in vars ? String(vars[name]) : `%{${name}}`))
}

export function translations(key: string): Dict {
  const value = lookup(key)
  if (value === undefined && !key.includes('.')) missing(key)
  return value && typeof value === 'object' ? (value as Dict) : {}
}

const numberFormat = new Intl.NumberFormat(localeTag(), { maximumFractionDigits: 1 })
export const formatNumber = (n: number) => numberFormat.format(n)

/** Human area: m² under one hectare, then hectares. */
export function formatArea(m2: number | null | undefined): string {
  if (m2 == null) return '—'
  if (m2 < 10_000) return `${formatNumber(Math.round(m2))} m²`
  return `${new Intl.NumberFormat(localeTag(), { maximumFractionDigits: 2 }).format(m2 / 10_000)} ha`
}

export function formatLength(m: number | null | undefined): string {
  if (m == null) return '—'
  if (m < 1000) return `${formatNumber(Math.round(m * 10) / 10)} m`
  return `${new Intl.NumberFormat(localeTag(), { maximumFractionDigits: 2 }).format(m / 1000)} km`
}
