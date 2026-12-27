import clsx from 'clsx'
import { ArrowLeft, ChevronRight, Hand, MapPin, MessageCircleHeart, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { RowButton } from '@/components/ui/RowButton'
import { t, translations } from '@/lib/i18n'
import { ELEMENT_FAMILIES, elementFor } from '@/map/drawing/catalog'
import { elementGuide } from '@/map/drawing/ElementGuide'
import { searchLibrary, type SearchEntry } from '@/map/drawing/elementSearch'
import { iconComponent } from '@/map/drawing/icons'
import { elementPicture } from '@/map/drawing/pictures'
import { loadRecent } from '@/map/drawing/recent'
import { canBePlanned, isAnnotationLayer } from '@/map/scenario'
import type { DesignMode } from '@/map/time/mode'
import type { ElementFamily, ElementSpec } from '@/types/drawing'

/** The first family of the library: what one drew lately, and what this map already holds. */
const AT_HAND = 'at_hand'
const AT_HAND_MAX = 12

export function ElementBadge({ spec, size = 'md' }: { spec: Pick<ElementSpec, 'icon' | 'color'>; size?: 'sm' | 'md' }) {
  const Icon = iconComponent(spec.icon)
  return (
    <span
      className={clsx('grid shrink-0 place-items-center rounded-full text-white', size === 'sm' ? 'h-6 w-6' : 'h-9 w-9')}
      style={{ background: spec.color }}
      aria-hidden
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]'} />
    </span>
  )
}

/**
 * What the library offers: in « Existant », every element; in « Projet »,
 * what can still be built, and notes (drawn over the plan, never a project).
 */
export function offered(spec: ElementSpec, mode: DesignMode): boolean {
  return spec.pickable && (mode === 'existing' || canBePlanned(spec.layer, spec.kind) || isAnnotationLayer(spec.layer))
}

/** The families that have something to offer; what is already there comes first when one surveys the land. */
function familiesFor(mode: DesignMode): ElementFamily[] {
  const families = ELEMENT_FAMILIES
    .map((family) => ({
      ...family,
      sections: family.sections.map((s) => ({ ...s, specs: s.specs.filter((spec) => offered(spec, mode)) })).filter((s) => s.specs.length),
    }))
    .filter((family) => family.sections.length)
  if (mode !== 'existing') return families
  const isSurvey = (family: ElementFamily) => family.key === 'existing'
  return [...families.filter(isSurvey), ...families.filter((family) => !isSurvey(family))]
}

/** The family that shows a design layer (a tracing sheet asks for « its » elements); « Bâtir » for the structures. */
export function familyOfLayer(layer: string): string | null {
  if (layer === 'structures') return 'build'
  return ELEMENT_FAMILIES.find((family) => family.sections.some((s) => s.layer === layer))?.key ?? null
}

/** The family an element sits in. */
export function familyOfKind(kind: string): string | null {
  return ELEMENT_FAMILIES.find((family) => family.sections.some((s) => s.specs.some((spec) => spec.kind === kind)))?.key ?? null
}

/**
 * The element library, wherever one draws from (the map, the 3D view): it
 * knows nothing of the editor. A search first; then the families, by what
 * one wants to do, beside the elements of the one that is open. On a phone
 * the families come first and the elements replace them, and so do they in
 * a `narrow` place (the « Ajouter » sheet of the 3D view), as lines with a
 * picture; `between` stands under the search until one searches.
 */
export function ElementLibrary({ mode, used = [], family = null, lastKind = null, onFamily, onPick, onPickFree, onMissing, autoFocus = false, narrow = false, between }: {
  mode: DesignMode
  /** The kinds already on this map, the most frequent first. */
  used?: readonly string[]
  /** The family open, null for the families themselves; the caller keeps it. */
  family?: string | null
  onFamily: (family: string | null) => void
  /** The element chosen last: its family opens again scrolled to it. */
  lastKind?: string | null
  /** `searched`: found by its name, whatever the family open. */
  onPick: (spec: ElementSpec, searched: boolean) => void
  /** Sets down a plain marker with this name, when the library has no such element. */
  onPickFree?: (name: string) => void
  /** « Il manque un élément ? »: tells us, with the name searched or the family open. */
  onMissing?: (place: { query?: string; family?: string }) => void
  autoFocus?: boolean
  narrow?: boolean
  between?: ReactNode
}) {
  const [query, setQuery] = useState('')
  const families = useMemo(() => familiesFor(mode), [mode])
  const atHand = useMemo(() => {
    const kinds = [...new Set([...loadRecent(), ...used])]
    return kinds.map((kind) => elementFor(kind)).filter((spec): spec is ElementSpec => spec != null && offered(spec, mode)).slice(0, AT_HAND_MAX)
  }, [used, mode])

  const entries = useMemo(() => {
    const keywords = translations('drawing.keywords') as Record<string, string | undefined>
    return families.flatMap((f): SearchEntry[] => f.sections.flatMap((s) => s.specs.map((spec) => ({
      kind: spec.kind,
      name: t(`editor.kinds.${spec.kind}`),
      keywords: [keywords[spec.kind], t(`drawing.families.${f.key}`), s.group ? t(`drawing.groups.${s.layer}.${s.group}`) : ''].filter(Boolean).join(' '),
      about: elementGuide(spec.layer, spec.kind)?.what ?? '',
    }))))
  }, [families])
  const found = useMemo(() => (query.trim() ? searchLibrary(entries, query).map((kind) => elementFor(kind)!) : null), [entries, query])

  // On a wide screen a family is always open beside the list; on a phone, only once chosen.
  const shown = family && (family === AT_HAND ? atHand.length : families.some((f) => f.key === family)) ? family : null
  const beside = shown ?? (atHand.length ? AT_HAND : families[0]?.key)
  const open = families.find((f) => f.key === beside)
  const pick = (spec: ElementSpec) => onPick(spec, false)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (found?.length) onPick(found[0], true)
        }}
      >
        <label className="relative block">
          <span className="sr-only">{t('drawing.library.search')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-loam-400" aria-hidden />
          <Input type="search" autoFocus={autoFocus} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('drawing.library.search_placeholder')} className="py-2.5 pl-9" />
        </label>
      </form>

      {!found && between}
      {found ? (
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <p className="sr-only" role="status">{t('drawing.library.found', { count: found.length })}</p>
          {found.length > 0 && <ElementList specs={found} narrow={narrow} onPick={(spec) => onPick(spec, true)} />}
          {found.length === 0 && <p className="text-sm text-loam-600">{t('drawing.library.none', { query: query.trim() })}</p>}
          {onPickFree && found.length === 0 && (
            <div className="mt-3 rounded-2xl bg-loam-50 p-3">
              <p className="text-sm text-loam-600">{t('drawing.library.free_hint')}</p>
              <Button size="sm" variant="secondary" className="mt-2 max-w-full" onClick={() => onPickFree(query.trim())}>
                <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                <span className="truncate">{t('drawing.library.free', { name: query.trim() })}</span>
              </Button>
            </div>
          )}
          {onMissing && <MissingElement found={found.length > 0} onAsk={() => onMissing({ query: query.trim() })} />}
        </div>
      ) : (
        <div className="mt-3 flex min-h-0 flex-1 gap-4">
          {narrow && !shown && (
            <div className="min-h-0 w-full overflow-y-auto pb-3">
              <h3 className="font-sans! text-sm! font-semibold! text-loam-700">{t('drawing.library.by_family')}</h3>
              <ul className="mt-1 divide-y divide-loam-200">
                {atHand.length > 0 && (
                  <li><FamilyLine onClick={() => onFamily(AT_HAND)} label={t('drawing.library.at_hand')} picture={elementPicture(atHand[0].kind)} /></li>
                )}
                {families.map((f) => (
                  <li key={f.key}><FamilyLine onClick={() => onFamily(f.key)} label={t(`drawing.families.${f.key}`)} picture={familyPicture(f)} /></li>
                ))}
              </ul>
            </div>
          )}
          <nav aria-label={t('drawing.library.families')} className={clsx('min-h-0 w-full overflow-y-auto md:w-52 md:shrink-0', narrow ? 'hidden' : 'md:block', shown && 'hidden')}>
            <ul className="grid grid-cols-2 gap-1 md:grid-cols-1 md:gap-0.5">
              {atHand.length > 0 && (
                <li className="col-span-2 md:col-span-1">
                  <FamilyRow current={beside === AT_HAND} onClick={() => onFamily(AT_HAND)} label={t('drawing.library.at_hand')}
                    badge={<span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-prune-100 text-prune-700" aria-hidden><Hand className="h-3.5 w-3.5" /></span>} />
                </li>
              )}
              {families.map((f) => (
                <li key={f.key}>
                  <FamilyRow current={beside === f.key} onClick={() => onFamily(f.key)} label={t(`drawing.families.${f.key}`)} badge={<ElementBadge spec={f} size="sm" />} />
                </li>
              ))}
            </ul>
          </nav>

          <div className={clsx('min-h-0 min-w-0 flex-1 overflow-y-auto', !narrow && 'md:block', !shown && 'hidden')}>
            <Button variant="ghost" size="sm" className={clsx('-ml-2 mb-1', !narrow && 'md:hidden')} onClick={() => onFamily(null)}>
              <ArrowLeft className="h-4 w-4" aria-hidden />{t('drawing.library.back')}
            </Button>
            {beside === AT_HAND ? (
              <>
                <FamilyHeading title={t('drawing.library.at_hand')} />
                <p className="mb-2 text-sm text-loam-600">{t('drawing.library.at_hand_hint')}</p>
                <ElementList specs={atHand} narrow={narrow} onPick={pick} />
              </>
            ) : open && (
              <>
                <FamilyHeading title={t(`drawing.families.${open.key}`)} />
                {/* What to look at outside before drawing it. */}
                <HandNote tone="leaf" className="mb-2 rotate-0!">{t(`drawing.family_hints.${open.key}`)}</HandNote>
                {open.key === 'networks' && <p className="mb-2 text-sm text-loam-600">{t('drawing.layers_panel.sensitive')}</p>}
                <div className="space-y-3">
                  {open.sections.map((s) => (
                    <section key={`${s.layer}.${s.group}`}>
                      {s.group && open.sections.length > 1 && <h4 className="mb-0.5 px-1.5 text-sm font-medium text-loam-500">{t(`drawing.groups.${s.layer}.${s.group}`)}</h4>}
                      <ElementList specs={s.specs} narrow={narrow} lastKind={lastKind} onPick={pick} />
                    </section>
                  ))}
                </div>
                {onMissing && <MissingElement onAsk={() => onMissing({ family: t(`drawing.families.${open.key}`) })} />}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function FamilyHeading({ title }: { title: string }) {
  return <h3 className="font-serif text-xl text-loam-900">{title}</h3>
}

function FamilyRow({ label, badge, current, onClick }: { label: string; badge: ReactNode; current: boolean; onClick: () => void }) {
  return (
    <RowButton onClick={onClick} aria-current={current || undefined}
      className={clsx('min-h-11 items-center! gap-2! px-2 py-1.5 text-sm text-loam-800 md:min-h-8 md:py-1', current && 'md:bg-prune-50 md:font-medium md:text-prune-800')}>
      {badge}
      <span className="min-w-0 flex-1 leading-tight">{label}</span>
    </RowButton>
  )
}

/** The first element of a family that has a picture speaks for it. */
function familyPicture(family: ElementFamily): string | undefined {
  return family.sections.flatMap((s) => s.specs).map((spec) => elementPicture(spec.kind)).find(Boolean)
}

function FamilyLine({ label, picture, onClick }: { label: string; picture?: string; onClick: () => void }) {
  return (
    <RowButton onClick={onClick} className="min-h-13 items-center! py-1.5 text-loam-900">
      <span className="block h-10 w-15 shrink-0 overflow-hidden rounded-lg bg-leaf-50 ring-1 ring-loam-900/5">
        {picture && <img src={picture} alt="" width={90} height={60} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1 leading-snug">{label}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-loam-500" aria-hidden />
    </RowButton>
  )
}

/** The elements, each as it stands in the 3D view, with its name and what it is for. */
function ElementList({ specs, narrow, lastKind, onPick }: { specs: ElementSpec[]; narrow?: boolean; lastKind?: string | null; onPick: (spec: ElementSpec) => void }) {
  const last = useRef<HTMLLIElement>(null)
  // Only when the list opens: back to where one was.
  useEffect(() => {
    last.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <ul className={clsx('grid grid-cols-2 gap-1.5', !narrow && 'sm:grid-cols-3')}>
      {specs.map((spec) => {
        const guide = elementGuide(spec.layer, spec.kind)
        const picture = elementPicture(spec.kind)
        return (
          <li key={spec.kind} ref={spec.kind === lastKind ? last : undefined}>
            <RowButton onClick={() => onPick(spec)} className="group h-full flex-col gap-1.5! p-1.5" title={guide ? [guide.what, guide.when].filter(Boolean).join('\n') : undefined}>
              <span className="relative block aspect-3/2 w-full overflow-hidden rounded-lg bg-leaf-50 ring-1 ring-loam-900/5">
                {picture && <img src={picture} alt="" width={288} height={192} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none" />}
                <span className={clsx('absolute', picture ? 'bottom-1 left-1 rounded-full ring-2 ring-white/80' : 'inset-0 grid place-items-center')}><ElementBadge spec={spec} size={picture ? 'sm' : 'md'} /></span>
              </span>
              <span className="min-w-0 px-0.5">
                <span className="block text-sm font-medium leading-tight text-loam-900">{t(`editor.kinds.${spec.kind}`)}</span>
                {guide && <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-loam-600">{guide.what}</span>}
              </span>
            </RowButton>
          </li>
        )
      })}
    </ul>
  )
}

/** At the foot of a list: what is not there, we want to hear about. */
function MissingElement({ found = true, onAsk }: { found?: boolean; onAsk: () => void }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-prune-50 p-3">
      <p className="min-w-48 flex-1 text-sm text-loam-700">
        <span className="font-medium text-loam-900">{t('drawing.library.missing')}</span>{' '}
        {t(found ? 'drawing.library.missing_hint' : 'drawing.library.missing_none')}
      </p>
      <Button size="sm" variant="secondary" onClick={onAsk}>
        <MessageCircleHeart className="h-4 w-4 shrink-0" aria-hidden />{t('drawing.library.missing_ask')}
      </Button>
    </div>
  )
}
