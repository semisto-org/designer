import { ChevronRight, Copy, CopyCheck, Focus, Trash2, X } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { formatArea, formatLength, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { besideGeometry, duplicateInput, placesByClick } from '@/map/editor/duplicate'
import { requestMove } from '@/map/selection/move'
import { elementFor } from '@/map/drawing/catalog'
import { featureName } from '@/map/earthworks/model'
import { measure } from '@/map/editor/measure'
import { canIsolate, idsInside } from '@/map/focus/isolate'
import { focusStore } from '@/map/focus/store'
import { INSPECTOR_SECTIONS } from '@/map/panels'
import type { InspectorSection } from '@/map/panels/registry'
import { SHEET_THEMES, ThemeFold } from '@/map/editor/ThemeFold'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import PlantHeading from '@/map/plants/PlantHeading'
import { isPlant } from '@/map/plants/properties'
import { displayGeometry } from '@/map/zones/zones'
import type { MapFeature } from '@/types'

/**
 * Details of the selected feature: name, notes, measures, extra sections.
 * `frame="page"` fills a side sheet outside the map (the « Palette végétale »
 * opens a plant with it); `lead` comes first, under the heading.
 */
export function Inspector({ feature, frame = 'map', lead }: { feature: MapFeature; frame?: 'map' | 'page'; lead?: ReactNode }) {
  const editor = useEditor()
  const p = feature.properties
  const [name, setName] = useState(p.name ?? '')
  const [notes, setNotes] = useState(p.notes ?? '')
  // A teammate's change arrives live: never over the field this tab is typing in.
  const typing = useRef<'name' | 'notes' | null>(null)
  const shownId = useRef(p.id)
  useEffect(() => {
    const other = shownId.current !== p.id
    shownId.current = p.id
    if (other || typing.current !== 'name') setName(p.name ?? '')
    if (other || typing.current !== 'notes') setNotes(p.notes ?? '')
  }, [p.id, p.name, p.notes])
  // A rounded surface is measured as drawn, like the area written on the map.
  const m = measure(displayGeometry(feature))
  const applicable = INSPECTOR_SECTIONS.filter((s) => s.applies(feature)).sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
  const topSections = applicable.filter((s) => s.placement === 'top')
  const foldSections = applicable.filter((s) => s.placement === 'fold')
  const sections = applicable.filter((s) => s.placement !== 'top' && s.placement !== 'fold')
  // A plant reads as a page of the notebook; what is typed into it waits folded, lower down.
  const folded = isPlant(feature)
  // Any other element shows its essentials; the rest waits folded by theme.
  const themeOf = (s: InspectorSection) => (folded ? undefined : typeof s.theme === 'function' ? s.theme(feature) : s.theme)

  // A sector, a zone or a sketch is made by its own tool, not copied.
  const duplicable = editor.canEdit && frame === 'map' && p.status === 'active' && elementFor(p.kind)?.pickable !== false
  const [duplicating, setDuplicating] = useState(false)

  // Clémence's test (October 2026): thirty oaks already on the land should
  // not mean typing the same sheet thirty times. A tree is copied where each
  // click lands, until Échap; a line or a surface lands beside the original.
  async function duplicate() {
    setDuplicating(true)
    try {
      if (!placesByClick(feature)) {
        const copy = await editor.createFeature(duplicateInput(feature, besideGeometry(feature.geometry)))
        editor.select(copy.properties.id)
        // Eric (November 2026): the copy follows the hand at once, whole, not point by point.
        requestMove(new Map([[copy.properties.id, copy.geometry]]))
        editor.notify(t('selection.duplicate.beside'))
        return
      }
      editor.notify(t('selection.duplicate.placing', { name: featureName(feature) }))
      let count = 0
      for (;;) {
        const at = await editor.draw('point')
        if (!at) break
        await editor.createFeature(duplicateInput(feature, at))
        count += 1
      }
      if (count > 0) editor.notify(t('selection.duplicate.placed', { count }))
    } catch (e) {
      editor.notify((e as Error).message, 'error')
    } finally {
      setDuplicating(false)
    }
  }

  function save(patch: { name?: string; notes?: string }) {
    if (!editor.canEdit) return
    if ((patch.name ?? p.name ?? '') === (p.name ?? '') && (patch.notes ?? p.notes ?? '') === (p.notes ?? '')) return
    editor.updateFeature(p.id, patch).catch((e: Error) => editor.notify(e.message, 'error'))
  }

  const fields = (
    <>
      <Field label={t('editor.inspector.name')}>
        <Input value={name} disabled={!editor.canEdit} onChange={(e) => setName(e.target.value)} onFocus={() => { typing.current = 'name' }} onBlur={() => { typing.current = null; save({ name }) }} />
      </Field>
      <Field label={t('editor.inspector.notes')}>
        <Textarea rows={3} value={notes} disabled={!editor.canEdit} onChange={(e) => setNotes(e.target.value)} onFocus={() => { typing.current = 'notes' }} onBlur={() => { typing.current = null; save({ notes }) }} />
      </Field>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {m.area != null && <div><dt className="text-xs text-loam-500">{t('editor.measure.area')}</dt><dd>{formatArea(m.area)}</dd></div>}
        {m.length != null && <div><dt className="text-xs text-loam-500">{t(m.area != null ? 'editor.measure.perimeter' : 'editor.measure.length')}</dt><dd>{formatLength(m.length)}</dd></div>}
      </dl>
    </>
  )

  const sheet = (
    <aside className={clsx('flex min-h-0 flex-col bg-white', frame === 'map'
      ? 'rounded-xl shadow-xl ring-1 ring-loam-200 md:w-80'
      : 'h-full w-full')}>
      {/* The cross stays in place while the sheet scrolls, where every panel has it. */}
      <div className="flex items-start justify-between gap-2 pb-2 pl-4 pr-2 pt-2">
        <div className="min-w-0 flex-1 self-center">
          {/* A plant is named by its number and species, not « Plantes · Plante ». */}
          {isPlant(feature) ? <PlantHeading feature={feature} /> : (
            <p className="text-xs uppercase tracking-wide text-loam-400">
              {t(`editor.layers.${p.layer}`)} · {t(`editor.kinds.${p.kind}`)}
            </p>
          )}
          {p.status === 'draft' && <p className="mt-1 text-xs text-humus-700">{t('editor.draft_hint')}</p>}
        </div>
        <IconButton label={t('common.close')} onClick={() => editor.select(null)}><X aria-hidden /></IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 pt-1">
        {lead}
        {topSections.map((s) => <s.component key={s.id} feature={feature} />)}
        {folded ? (
          p.notes ? <p className="whitespace-pre-line text-sm text-loam-700">{p.notes}</p> : null
        ) : fields}
        {p.rationale && (
          <div className="rounded-lg bg-prune-50 p-3 text-sm text-prune-800">
            <p className="text-xs font-semibold uppercase tracking-wide">{t('editor.inspector.rationale')}</p>
            <p className="mt-1 whitespace-pre-line">{p.rationale}</p>
          </div>
        )}
        {sections.filter((s) => (s.order ?? 50) < 60 && !themeOf(s)).map((s) => <s.component key={s.id} feature={feature} />)}
        {SHEET_THEMES.map((theme) => {
          const themed = sections.filter((s) => themeOf(s) === theme)
          return themed.length > 0 && (
            <ThemeFold key={theme} theme={theme}>
              {themed.map((s) => <s.component key={s.id} feature={feature} />)}
            </ThemeFold>
          )
        })}
        {/* A plant's sheet folds before its photos nearby and its discussion. */}
        {folded && (
          <SheetFold feature={feature}>
            {fields}
            {foldSections.map((s) => <s.component key={s.id} feature={feature} />)}
          </SheetFold>
        )}
        {sections.filter((s) => (s.order ?? 50) >= 60 && !themeOf(s)).map((s) => <s.component key={s.id} feature={feature} />)}
        {/* Eric (December 2026): a bed on its own, the rest of the map a ghost, to place its plants precisely (map/focus). */}
        {frame === 'map' && canIsolate(feature) && (
          <Button
            variant="ghost"
            size="sm"
            title={t('focus.isolate_hint')}
            onClick={() => focusStore.set({
              ids: idsInside(editor.features, feature),
              label: p.name || t(`editor.kinds.${p.kind}`),
              strength: 'isolate',
              anchorId: p.id,
            })}
          >
            <Focus className="h-4 w-4" aria-hidden />
            {t('focus.isolate')}
          </Button>
        )}
        {/* Picking several to move them together needs the map. */}
        {editor.canEdit && frame === 'map' && (
          <Button
            variant="ghost"
            size="sm"
            title={t('selection.start_hint')}
            onClick={() => {
              editor.select(null)
              editor.setSelection([p.id])
              editor.setMultiSelect(true)
            }}
          >
            <CopyCheck className="h-4 w-4" aria-hidden />
            {t('selection.start')}
          </Button>
        )}
        {duplicable && (
          <Button variant="ghost" size="sm" title={t('selection.duplicate.hint')} disabled={duplicating} onClick={() => void duplicate()}>
            <Copy className="h-4 w-4" aria-hidden />
            {t('selection.duplicate.action')}
          </Button>
        )}
        {editor.canEdit && (
          <Button
            variant="ghost"
            size="sm"
            className="text-clay-500"
            // No « are you sure? »: the toast that follows offers « Annuler », and ⌘Z too.
            onClick={() => editor.deleteFeature(p.id).catch((e: Error) => editor.notify(e.message, 'error'))}
          >
            <Trash2 className="h-4 w-4" />
            {t('common.delete')}
          </Button>
        )}
      </div>
    </aside>
  )
  if (frame !== 'map') return sheet
  // The right zone from md up, the one sheet on a phone; it outranks the discussion, which waits (map/layout/zones).
  return <ZoneCard id="inspector" zone={{ desktop: 'right', phone: 'sheet' }} priority={PRIORITY.inspector} className="max-h-[60%] md:max-h-full">{sheet}</ZoneCard>
}

const FOLD_KEY = 'terranova.plant-sheet-open'

/**
 * « Modifier la fiche »: a plant's editable fields, folded under its page.
 * Open by default only where something is missing (no species yet); the
 * person's own choice to keep it open is remembered on this browser.
 */
function SheetFold({ feature, children }: { feature: MapFeature; children: ReactNode }) {
  const editor = useEditor()
  const missing = editor.canEdit && feature.properties.species_id == null
  const [open, setOpen] = useState(() => missing || readFold())
  useEffect(() => { if (missing) setOpen(true) }, [missing, feature.properties.id])
  return (
    <details open={open} onToggle={(e) => {
      const next = (e.currentTarget as HTMLDetailsElement).open
      setOpen(next)
      writeFold(next)
    }} className="group border-t border-loam-200 pt-3">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-prune-700 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
        {t(editor.canEdit ? 'plant_feature.specimen.edit' : 'plant_feature.specimen.details')}
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  )
}

function readFold(): boolean {
  try { return window.localStorage.getItem(FOLD_KEY) === '1' } catch { return false }
}

function writeFold(open: boolean) {
  try { window.localStorage.setItem(FOLD_KEY, open ? '1' : '0') } catch { /* private window: the choice lasts the visit */ }
}
