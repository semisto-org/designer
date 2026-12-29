import { Apple, Camera, Droplets, FileText, Footprints, Globe, Handshake, ListChecks, Mountain, Scale, Search, Sun, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Input } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { PlainButton } from '@/components/ui/PlainButton'
import { api } from '@/lib/api'
import { t, translations } from '@/lib/i18n'
import { ELEMENT_FAMILIES, elementFor } from '@/map/drawing/catalog'
import { elementGuide } from '@/map/drawing/ElementGuide'
import { searchLibrary, type SearchEntry } from '@/map/drawing/elementSearch'
import { iconComponent } from '@/map/drawing/icons'
import { elementPicture } from '@/map/drawing/pictures'
import { useEditor } from '@/map/editor/EditorContext'
import type { EditorPanel } from '@/map/panels/registry'
import { usePlanting } from '@/map/plants/store'
import { lookOf, SEASONS, spriteOf } from '@/public_maps/garden'
import { fold } from '@/quick_switcher/match'
import type { PlantSearchResult, SpeciesSummary } from '@/types/plants'
import { Sprite } from './art'
import { takeElement, takePlant } from './hands'
import { openOnly, studioStore, useStudio } from './store'

/** « Autre chose… »: say it in one's own words, and the thing, the plant or the sheet comes to hand. */
export function Finder({ panels }: { panels: EditorPanel[] }) {
  return useStudio((s) => s.finderOpen) ? <Card panels={panels} /> : null
}

type Question = { icon: LucideIcon; label: string; panel?: string; run?: () => void }

function Card({ panels }: { panels: EditorPanel[] }) {
  const editor = useEditor()
  const [query, setQuery] = useState('')
  const q = query.trim()
  const { elements, sheets } = useLibrary(panels, q)
  const plants = usePlantSearch(editor.map.id, q)
  const open = (id: string) => { openOnly({}); editor.openPanel(id) }

  const questions = useMemo<Question[]>(() => ([
    { icon: Sun, label: t('studio.ask.shade'), run: () => { openOnly({}); editor.openPanel(null); studioStore.set({ sun: { season: 'june', minutes: 14 * 60 } }) } },
    { icon: Droplets, label: t('studio.ask.water'), panel: 'relief' },
    { icon: Mountain, label: t('studio.ask.soil'), panel: 'soil' },
    { icon: Apple, label: t('studio.ask.harvest'), panel: 'harvests' },
    { icon: ListChecks, label: t('studio.ask.plants'), panel: 'plant-list' },
    { icon: Camera, label: t('studio.ask.photo'), panel: 'photos' },
    { icon: FileText, label: t('studio.ask.document'), panel: 'documents' },
    { icon: Scale, label: t('studio.ask.rules'), panel: 'site-rules' },
    { icon: Handshake, label: t('studio.ask.help'), panel: 'actions' },
    { icon: Globe, label: t('studio.ask.publish'), panel: 'publish' },
  ].filter((question) => !question.panel || panels.some((p) => p.id === question.panel))), [panels]) // eslint-disable-line react-hooks/exhaustive-deps

  const nothing = q && !elements.length && !sheets.length && !plants.length
  return (
    <section role="dialog" aria-label={t('studio.finder.title')} className="studio-card studio-finder pointer-events-auto">
      <div className="flex items-center gap-2">
        <label className="relative block flex-1">
          <span className="sr-only">{t('studio.finder.title')}</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-prune-600" aria-hidden />
          <Input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('studio.finder.placeholder')} className="!min-h-12 !rounded-full !pl-11 !text-base" />
        </label>
        <IconButton label={t('common.close')} onClick={() => openOnly({})}><X aria-hidden /></IconButton>
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        {!q && (
          <ul className="grid grid-cols-1 gap-x-2 sm:grid-cols-2">
            {questions.map(({ icon: Icon, label, panel, run }) => (
              <li key={label}><PlainButton className="studio-row" onClick={run ?? (() => open(panel!))}><Icon aria-hidden /><span>{label}</span></PlainButton></li>
            ))}
          </ul>
        )}
        {elements.length > 0 && (
          <Group title={t('studio.finder.elements')}>
            {elements.map((spec) => {
              const picture = elementPicture(spec.kind)
              const Icon = iconComponent(spec.icon)
              return (
                <PlainButton key={spec.kind} className="studio-pick" onClick={() => takeElement(editor, spec.kind)}>
                  {picture ? <img src={picture} alt="" className="h-16 w-20 rounded-lg object-cover" /> : <span className="grid h-16 w-16 place-items-center text-prune-600"><Icon className="h-8 w-8" aria-hidden /></span>}
                  <span>{t(`editor.kinds.${spec.kind}`)}</span>
                </PlainButton>
              )
            })}
          </Group>
        )}
        {plants.length > 0 && editor.canEdit && (
          <Group title={t('studio.finder.plants')}>
            {plants.map((s) => {
              const name = s.commonName ?? s.latinName
              return (
                <PlainButton key={s.id} className="studio-pick" onClick={() => void takePlant(editor, s.strata === 'canopy' || s.strata === 'sub_canopy' ? 'tree' : 'shrub', { id: s.id, name })}>
                  <Sprite name={spriteOf(lookOf({ latinName: s.latinName, strata: s.strata, plantType: s.plantType, foliage: s.foliageType }, s.id), SEASONS.summer, s.id)} size={64} />
                  <span>{name}</span>
                </PlainButton>
              )
            })}
          </Group>
        )}
        {sheets.length > 0 && (
          <section className="mt-3">
            <h3 className="px-2 text-sm font-semibold text-loam-700">{t('studio.finder.sheets')}</h3>
            {sheets.map((p) => <PlainButton key={p.id} className="studio-row" onClick={() => open(p.id)}><p.icon aria-hidden /><span>{t(p.label)}</span></PlainButton>)}
          </section>
        )}
        {nothing && <p className="flex items-center gap-2 px-2 py-4 text-base text-loam-800"><Footprints className="h-5 w-5 text-leaf-600" aria-hidden />{t('studio.finder.nothing', { query: q })}</p>}
      </div>
    </section>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-3 first:mt-0">
      <h3 className="px-2 text-sm font-semibold text-loam-700">{title}</h3>
      <div className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(6.75rem,1fr))] gap-1">{children}</div>
    </section>
  )
}

/** The elements and the sheets that answer what one typed. */
function useLibrary(panels: EditorPanel[], q: string) {
  const { canEdit } = useEditor()
  const entries = useMemo(() => {
    const keywords = translations('drawing.keywords') as Record<string, string | undefined>
    return ELEMENT_FAMILIES.flatMap((f): SearchEntry[] => f.sections.flatMap((s) => s.specs.filter((spec) => spec.pickable).map((spec) => ({
      kind: spec.kind, name: t(`editor.kinds.${spec.kind}`),
      keywords: [keywords[spec.kind], t(`drawing.families.${f.key}`)].filter(Boolean).join(' '), about: elementGuide(spec.layer, spec.kind)?.what ?? '',
    }))))
  }, [])
  return useMemo(() => {
    if (!q) return { elements: [], sheets: [] }
    const wanted = fold(q)
    return {
      elements: canEdit ? searchLibrary(entries, q).slice(0, 10).flatMap((kind) => elementFor(kind) ?? []) : [],
      sheets: panels.filter((p) => !p.hiddenFromRail && fold(t(p.label)).includes(wanted)).slice(0, 5),
    }
  }, [entries, panels, q, canEdit])
}

function usePlantSearch(mapId: number, q: string): SpeciesSummary[] {
  const { data } = usePlanting(mapId)
  const country = data?.country ?? null
  const [found, setFound] = useState<SpeciesSummary[]>([])
  useEffect(() => {
    if (q.length < 2) return setFound([])
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q, ...(country ? { country } : {}) })
      api<PlantSearchResult>(`/plants?${params}`, { signal: controller.signal }).then((r) => setFound(r.results.slice(0, 5))).catch(() => undefined)
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [q, country])
  return found
}
