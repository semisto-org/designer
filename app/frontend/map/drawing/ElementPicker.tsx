import { Sprout, X } from 'lucide-react'
import { useEffect, useMemo, type ReactNode } from 'react'
import { askFeedback } from '@/components/feedback/openFeedback'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { ElementLibrary, familyOfKind, familyOfLayer } from '@/map/drawing/ElementLibrary'
import { drawingStore, useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { canBePlanned } from '@/map/scenario'
import type { DesignMode } from '@/map/time/mode'
import type { ElementSpec } from '@/types/drawing'

/**
 * The library as an editor uses it: in its mode, on the family one left,
 * with what this map already holds. `narrow`: one column, for a side sheet,
 * with what the caller puts between the search and the families.
 */
export function PickerLibrary({ onPick, onPickFree, narrow, between }: {
  onPick: (spec: ElementSpec, planned: boolean) => void
  onPickFree: (name: string, planned: boolean) => void
  narrow?: boolean
  between?: ReactNode
}) {
  const { mode, features } = useEditor()
  const planned = mode === 'project'
  // Opened from a tracing sheet (map/tracing): on that sheet's family. Asked
  // again while the picker is open (another sheet's button): follow, then
  // forget the request.
  const asked = useDrawingState((s) => s.pickerLayer)
  // Otherwise where one left it: « Choisir un autre élément » comes back to the same family.
  const family = useDrawingState((s) => (s.pickerLayer ? familyOfLayer(s.pickerLayer) : s.pickerFamily))
  const lastKind = useDrawingState((s) => s.pickerKind)
  const setFamily = (next: string | null) => drawingStore.set({ pickerFamily: next, pickerKind: null })
  useEffect(() => {
    if (asked) drawingStore.set({ pickerFamily: familyOfLayer(asked), pickerKind: null, pickerLayer: null })
  }, [asked])

  const used = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { properties } of features) if (properties.status === 'active') counts.set(properties.kind, (counts.get(properties.kind) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1]).map(([kind]) => kind)
  }, [features])

  return (
    <ElementLibrary
      mode={mode} used={used} family={family} onFamily={setFamily}
      autoFocus={window.matchMedia('(min-width: 768px) and (pointer: fine)').matches}
      lastKind={lastKind} narrow={narrow} between={between}
      onPick={(spec, searched) => {
        drawingStore.set({ pickerKind: spec.kind, ...(searched ? { pickerFamily: familyOfKind(spec.kind) } : {}) })
        onPick(spec, planned && canBePlanned(spec.layer, spec.kind))
      }}
      onPickFree={(name) => onPickFree(name, planned)}
      onMissing={({ query, family: where }) => askFeedback([
        t('drawing.library.missing_draft', { name: query ?? '' }),
        where && t('drawing.library.missing_family', { family: where }),
        t('drawing.library.missing_use'),
      ].filter(Boolean).join('\n'))}
    />
  )
}

/**
 * The element library over the map: the editor's mode first (« Existant » or
 * « Projet », map/time/mode: what is drawn is on the land or still a
 * project; switching it here switches the whole map), then the library.
 */
export function ElementPicker({ onPick, onPickFree, onClose }: {
  onPick: (spec: ElementSpec, planned: boolean) => void
  onPickFree: (name: string, planned: boolean) => void
  onClose: () => void
}) {
  const { mode, setMode, openPanel } = useEditor()
  const planned = mode === 'project'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog over the picker (« Un retour ? ») keeps its own Escape.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="pointer-events-auto flex h-[calc(100dvh-15rem)] flex-col rounded-2xl bg-white p-3 shadow-xl ring-1 ring-loam-200 md:h-[min(43rem,78dvh)] md:p-4" role="dialog" aria-label={t('drawing.toolbar.choose')}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-serif text-xl leading-tight text-loam-900 md:text-2xl">{t('drawing.toolbar.choose')}</h2>
        <IconButton size="sm" label={t('common.close')} onClick={onClose}><X /></IconButton>
      </div>

      <div className="mb-3 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Segmented<DesignMode> label={t('design_mode.label')} value={mode} onChange={setMode}
          options={[{ value: 'existing', label: t('design_mode.existing'), tone: 'leaf' }, { value: 'project', label: t('design_mode.project') }]} />
        <p className="hidden min-w-0 flex-1 text-sm text-loam-600 md:block">{t(planned ? 'design_mode.picker_project' : 'design_mode.picker_existing')}</p>
      </div>

      <PickerLibrary onPick={onPick} onPickFree={onPickFree} />

      {planned && (
        // Trees and every plant are planted from the palette, not from this library (Chris looked for them here).
        <Button
          variant="ghost" size="sm"
          onClick={() => { onClose(); openPanel('palette') }}
          className="mt-2 w-full shrink-0 justify-start! rounded-xl! bg-leaf-50 px-2.5! py-2! text-left font-normal! text-leaf-800! ring-1 ring-leaf-200 hover:bg-leaf-100"
        >
          <Sprout className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 whitespace-normal">{t('drawing.toolbar.plants_hint')}</span>
          <span className="shrink-0 font-medium">{t('drawing.toolbar.plants_open')}</span>
        </Button>
      )}
    </div>
  )
}
