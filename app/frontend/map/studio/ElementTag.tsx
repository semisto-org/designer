import { Footprints, Move, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { todayIso } from '@/components/plants/format'
import { formatArea, formatLength, t } from '@/lib/i18n'
import { storedProperties } from '@/map/drawing/catalog'
import { elementGuide } from '@/map/drawing/ElementGuide'
import { elementPicture } from '@/map/drawing/pictures'
import { saveFeature } from '@/map/drawing/save'
import { startShapeEdit } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { measure } from '@/map/editor/measure'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import { canBePlanned, isPlannedElement } from '@/map/scenario'
import type { MapFeature } from '@/types'
import { goAndSee } from './hands'
import { studioStore } from './store'

/** The label tied to an element in Simple: what it is, its name, whether it is there yet, and going to see the spot. */
export function ElementTag({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const p = feature.properties
  const kindName = t(`editor.kinds.${p.kind}`)
  const isNote = p.layer === 'notes'
  const [name, setName] = useState(p.name ?? '')
  const [notes, setNotes] = useState(p.notes ?? '')
  const picture = elementPicture(p.kind)
  const { area, length } = measure(feature.geometry)
  const size = area != null ? formatArea(area) : length != null ? formatLength(length) : null
  const planned = isPlannedElement(p)
  const guide = elementGuide(p.layer, p.kind)
  const save = (patch: Parameters<typeof saveFeature>[2]) => void saveFeature(editor, p.id, patch)
  const setPlanned = (idea: boolean) => {
    if (idea === planned) return
    const { built_on: _built, planned: _planned, ...rest } = storedProperties(feature)
    save({ properties: idea ? { ...rest, planned: true } : { ...rest, built_on: todayIso() } })
  }

  return (
    <ZoneCard id="inspector" zone="right" priority={PRIORITY.inspector} className="max-h-full">
      <section aria-label={kindName} className="studio-card flex w-80 flex-col gap-4 overflow-y-auto">
        <header className="flex items-start gap-3">
          {picture && <img src={picture} alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" />}
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-2xl leading-tight text-prune-800">{kindName}</h2>
            {size && <p className="text-sm text-loam-700">{size}</p>}
          </div>
          <IconButton label={t('common.close')} onClick={() => editor.select(null)} className="-mr-2 -mt-1"><X aria-hidden /></IconButton>
        </header>
        {guide && <p className="text-sm leading-relaxed text-loam-800">{guide.what}</p>}
        {editor.canEdit ? (
          <>
            {isNote ? (
              <Field label={t('studio.tag.words')}>
                <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (p.notes ?? '') && save({ notes })} />
              </Field>
            ) : (
              <Field label={t('studio.tag.name')}>
                <Input
                  value={name} placeholder={t('studio.tag.name_hint')} onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={() => name.trim() !== (p.name ?? '') && save({ name: name.trim() })}
                />
              </Field>
            )}
            {canBePlanned(p.layer, p.kind) && (
              <Segmented
                label={t('studio.tag.state')} value={planned ? 'idea' : 'there'} onChange={(v) => setPlanned(v === 'idea')}
                options={[{ value: 'idea', label: t('studio.tag.idea') }, { value: 'there', label: t('studio.tag.there') }]}
              />
            )}
            {!isNote && (
              <Button variant="leaf" onClick={() => void goAndSee(editor, feature, p.name || kindName)} className="min-h-11">
                <Footprints className="h-5 w-5" aria-hidden />{t('studio.see.go')}
              </Button>
            )}
            <div className="flex items-center justify-between">
              <Button variant="ghost" className="min-h-11 !px-3" onClick={() => startShapeEdit(p.id)}><Move className="h-4 w-4" aria-hidden />{t('studio.tag.move')}</Button>
              <Button variant="danger-ghost" className="min-h-11 !px-3" onClick={() => void editor.deleteFeature(p.id).catch((e: Error) => editor.notify(e.message, 'error'))}><Trash2 className="h-4 w-4" aria-hidden />{t('studio.tag.remove')}</Button>
            </div>
          </>
        ) : (p.name || p.notes) && <p className="text-base text-loam-900">{p.name || p.notes}</p>}
        <Button variant="ghost" className="min-h-11 self-center" onClick={() => studioStore.set({ detailId: p.id })}>{t('studio.tag.all')}</Button>
      </section>
    </ZoneCard>
  )
}
