import clsx from 'clsx'
import { Hammer, MapPin, Search, Sprout, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { t } from '@/lib/i18n'
import { ELEMENT_LAYERS, elementFor } from '@/map/drawing/catalog'
import { elementGuide } from '@/map/drawing/ElementGuide'
import { drawingStore, useDrawingState } from '@/map/drawing/store'
import { iconComponent } from '@/map/drawing/icons'
import { useEditor } from '@/map/editor/EditorContext'
import { canBePlanned, isAnnotationLayer } from '@/map/scenario'
import type { DesignMode } from '@/map/time/mode'
import type { ElementLayer, ElementSpec } from '@/types/drawing'

const RECENT_KEY = 'designer:drawing:recent'
export function loadRecent(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((k) => typeof k === 'string' && elementFor(k)) : []
  } catch {
    return []
  }
}

export function rememberRecent(kind: string) {
  const next = [kind, ...loadRecent().filter((k) => k !== kind)].slice(0, 4)
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Storage unavailable: no recent list, nothing else changes.
  }
}

export function ElementBadge({ spec, size = 'md' }: { spec: ElementSpec; size?: 'sm' | 'md' }) {
  const Icon = iconComponent(spec.icon)
  return (
    <span
      className={clsx('grid shrink-0 place-items-center rounded-full text-white', size === 'sm' ? 'h-6 w-6' : 'h-9 w-9')}
      style={{ background: spec.color === '#ffffff' ? '#1b1712' : spec.color }}
      aria-hidden
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]'} />
    </span>
  )
}

const PICKER_LAYERS = ELEMENT_LAYERS.filter((l) => l.elements.some((e) => e.pickable))

/** Lower case, without accents: « bâche » finds « Bâche », « regenpijp » « Regenpijp ». */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/**
 * A layer's elements under the headings of its families (`groups` in
 * config/map_elements.yml, in their order), then those without one. A layer
 * with no families is one list.
 */
export function grouped(layer: ElementLayer, specs: ElementSpec[]): Array<{ group: string | null; specs: ElementSpec[] }> {
  if (!layer.groups.length) return [{ group: null, specs }]
  const out = layer.groups.map((group) => ({ group: group as string | null, specs: specs.filter((s) => s.group === group) }))
  out.push({ group: null, specs: specs.filter((s) => !s.group || !layer.groups.includes(s.group)) })
  return out.filter((g) => g.specs.length)
}

/**
 * What the picker offers: in « Existant », every element; in « Projet », what
 * can still be built, and notes (drawn over the plan, never a project).
 */
export function offered(spec: ElementSpec, mode: DesignMode): boolean {
  return spec.pickable && (mode === 'existing' || canBePlanned(spec.layer, spec.kind) || isAnnotationLayer(spec.layer))
}

/**
 * The element library: the editor's mode first (« Existant » or « Projet »,
 * map/time/mode: what is drawn is on the land or still a project; switching
 * it here switches the whole map), then a design layer, then the element.
 */
export function ElementPicker({ onPick, onClose }: { onPick: (spec: ElementSpec, planned: boolean) => void; onClose: () => void }) {
  const { mode, setMode, openPanel } = useEditor()
  const planned = mode === 'project'
  const recent = loadRecent().filter((kind) => offered(elementFor(kind)!, mode))
  const layers = PICKER_LAYERS.filter((l) => l.elements.some((e) => offered(e, mode)))
  // Opened from a tracing sheet (map/tracing): on that sheet's first layer, once.
  const [layer, setLayer] = useState(() => {
    const asked = drawingStore.get().pickerLayer
    return (asked && layers.some((l) => l.layer === asked) ? asked : null) ?? elementFor(recent[0])?.layer ?? layers[0].layer
  })
  // Asked again while the picker is open (another sheet's button): follow, then forget the request.
  const asked = useDrawingState((s) => s.pickerLayer)
  useEffect(() => {
    if (!asked) return
    if (layers.some((l) => l.layer === asked)) setLayer(asked)
    drawingStore.set({ pickerLayer: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked])
  const current = layers.find((l) => l.layer === layer) ?? layers[0]
  const [query, setQuery] = useState('')
  // Searching looks through every layer: the name of the element, of its family and of its layer.
  const found = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean)
    if (!words.length) return null
    return layers.flatMap((l) => l.elements.filter((e) => offered(e, mode)).filter((e) => {
      const text = fold([
        t(`editor.kinds.${e.kind}`), t(`editor.layers.${l.layer}`),
        e.group ? t(`drawing.groups.${l.layer}.${e.group}`) : '',
        elementGuide(l.layer, e.kind)?.what ?? '',
      ].join(' '))
      return words.every((w) => text.includes(w))
    }))
  }, [query, layers, mode])
  const pick = (spec: ElementSpec) => onPick(spec, planned && canBePlanned(spec.layer, spec.kind))
  const choose = (next: boolean) => setMode(next ? 'project' : 'existing')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="pointer-events-auto max-h-[70dvh] overflow-y-auto rounded-xl bg-white p-3 shadow-xl ring-1 ring-loam-200" role="dialog" aria-label={t('drawing.toolbar.choose')}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-sans text-sm font-semibold text-loam-900">{t('drawing.toolbar.choose')}</h2>
        <button type="button" onClick={onClose} className="rounded p-1 text-loam-400 hover:bg-loam-100" aria-label={t('common.close')}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 flex gap-1 rounded-full bg-loam-50 p-1 ring-1 ring-loam-200" role="group" aria-label={t('design_mode.label')}>
        <Button size="sm" variant={planned ? 'ghost' : 'leaf'} className="flex-1" aria-pressed={!planned} onClick={() => choose(false)}>
          <MapPin className="h-4 w-4" aria-hidden />{t('design_mode.existing')}
        </Button>
        <Button size="sm" variant={planned ? 'primary' : 'ghost'} className="flex-1" aria-pressed={planned} onClick={() => choose(true)}>
          <Hammer className="h-4 w-4" aria-hidden />{t('design_mode.project')}
        </Button>
      </div>
      <p className="mt-1.5 text-sm text-loam-500">{t(planned ? 'design_mode.picker_project' : 'design_mode.picker_existing')}</p>

      {planned && (
        // Trees and every plant are planted from the palette, not from this library (Chris looked for them here).
        <Button
          variant="ghost" size="sm"
          onClick={() => { onClose(); openPanel('palette') }}
          className="mt-2 w-full justify-start! rounded-lg! bg-leaf-50 px-2.5! py-2! text-left font-normal! text-leaf-800! ring-1 ring-leaf-200 hover:bg-leaf-100"
        >
          <Sprout className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 whitespace-normal">{t('drawing.toolbar.plants_hint')}</span>
          <span className="shrink-0 font-medium">{t('drawing.toolbar.plants_open')}</span>
        </Button>
      )}

      {recent.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-loam-400">{t('drawing.toolbar.recent')}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {recent.map((kind) => {
              const spec = elementFor(kind)!
              return (
                <button key={kind} type="button" onClick={() => pick(spec)}
                  className="flex items-center gap-1.5 rounded-full bg-loam-50 py-1 pl-1 pr-2.5 text-sm text-loam-800 ring-1 ring-loam-200 hover:bg-loam-100">
                  <ElementBadge spec={spec} size="sm" />
                  {t(`editor.kinds.${kind}`)}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <label className="relative mt-3 block">
        <span className="sr-only">{t('drawing.toolbar.search')}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-loam-400" aria-hidden />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('drawing.toolbar.search_placeholder')} className="pl-9" />
      </label>

      {found ? (
        found.length ? (
          <ul className="mt-2 grid gap-0.5 sm:grid-cols-2">
            {found.map((spec) => <li key={spec.kind}><ElementRow spec={spec} onPick={pick} hint={t(`editor.layers.${spec.layer}`)} /></li>)}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-loam-500">{t('drawing.toolbar.search_none', { query: query.trim() })}</p>
        )
      ) : (
        <>
          <div className="-mx-1 mt-3 flex gap-1 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible" role="tablist">
            {layers.map((l) => (
              <button
                key={l.layer}
                type="button"
                role="tab"
                aria-selected={l.layer === layer}
                onClick={() => setLayer(l.layer)}
                className={clsx(
                  'flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-sm',
                  l.layer === layer ? 'bg-prune-600 text-white' : 'bg-loam-50 text-loam-700 hover:bg-loam-100',
                )}
              >
                <span className="h-2 w-2 rounded-full ring-1 ring-white/60" style={{ background: l.color }} />
                {t(`editor.layers.${l.layer}`)}
              </button>
            ))}
          </div>

          <div className="mt-1 space-y-2" role="tabpanel">
            {grouped(current, current.elements.filter((e) => offered(e, mode))).map(({ group, specs }) => (
              <section key={group ?? 'other'}>
                {group && <h3 className="px-1.5 pt-1 text-sm font-medium text-loam-500">{t(`drawing.groups.${current.layer}.${group}`)}</h3>}
                <ul className="grid gap-0.5 sm:grid-cols-2">
                  {specs.map((spec) => <li key={spec.kind}><ElementRow spec={spec} onPick={pick} /></li>)}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
      {current.layer === 'networks' && <p className="mt-2 text-xs text-loam-500">{t('drawing.layers_panel.sensitive')}</p>}
    </div>
  )
}

/** One element of the library, on one compact line: its badge, its name, what it is drawn as. */
function ElementRow({ spec, onPick, hint }: { spec: ElementSpec; onPick: (spec: ElementSpec) => void; hint?: string }) {
  const guide = elementGuide(spec.layer, spec.kind)
  return (
    <Button variant="ghost" size="sm" onClick={() => onPick(spec)}
      className="w-full justify-start! rounded-lg! px-1.5! py-1! text-left font-normal! text-loam-900!"
      title={guide ? `${guide.what}\n${t('element_guides.labels.example')} : ${guide.example}` : t(`drawing.geometry_short.${spec.geometries[0]}`)}>
      <ElementBadge spec={spec} size="sm" />
      {guide ? (
        <span className="min-w-0">
          <span className="block truncate">{t(`editor.kinds.${spec.kind}`)}</span>
          <span className="line-clamp-2 text-sm text-loam-500">{guide.what}</span>
        </span>
      ) : (
        <span className="min-w-0 truncate">{t(`editor.kinds.${spec.kind}`)}</span>
      )}
      {hint && <span className="ml-auto shrink-0 text-sm text-loam-400">{hint}</span>}
    </Button>
  )
}
