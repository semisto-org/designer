import { Camera } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { todayIso } from '@/components/plants/format'
import { ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { PLANT_OBSERVATION_KINDS, type PlantObservationKind } from '@/types/plants'
import { BottomSheet } from './BottomSheet'
import type { Journal } from './hooks'
import type { Survival } from './logic'
import { Choice } from './parts'

const SURVIVALS: Survival[] = ['established', 'struggling', 'dead']
/** What a note can be about; how the plant is doing is asked on its own, above. */
const KINDS = PLANT_OBSERVATION_KINDS.filter((k) => k !== 'follow_up')
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif'

/**
 * « Qu'as-tu vu ? »: a dated entry of the plant's journal. Its state is never
 * filled in ahead: only what the person saw is written.
 */
export function NoteSheet({ journal, plantedOn, onClose, onSaved }: {
  journal: Journal
  /** The planting day when it is known: nothing was seen before it. */
  plantedOn?: string
  onClose: () => void
  onSaved: () => void
}) {
  const editor = useEditor()
  const [observedOn, setObservedOn] = useState(todayIso())
  const [survival, setSurvival] = useState<Survival | null>(null)
  const [vigor, setVigor] = useState<number | null>(null)
  const [topic, setTopic] = useState<PlantObservationKind | null>(null)
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [saving, setSaving] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  // Without a subject, a state alone is a follow-up, and words alone are « Autre ».
  const kind: PlantObservationKind = topic ?? (survival ? 'follow_up' : 'other')
  const ready = kind !== 'other' || note.trim() !== ''
  const started = survival != null || vigor != null || topic != null || photo != null

  async function submit() {
    const body = new FormData()
    body.append('plant_observation[observed_on]', observedOn)
    body.append('plant_observation[kind]', kind)
    if (survival) body.append('plant_observation[survival]', survival)
    if (vigor != null) body.append('plant_observation[vigor]', String(vigor))
    if (note.trim()) body.append('plant_observation[note]', note.trim())
    if (photo) body.append('plant_observation[photo]', photo)
    setSaving(true)
    try {
      await journal.add(body)
      editor.notify(t('plant_observations.saved'))
      onSaved()
    } catch (e) {
      if (e instanceof ApiError) setErrors((e.data.errors as Record<string, string[]>) ?? {})
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
      setSaving(false)
    }
  }

  return (
    <BottomSheet title={t('plant_panel.note.title')} onClose={onClose}>
      <fieldset className="space-y-1.5">
        <legend className="font-semibold text-loam-900">{t('plant_panel.note.how')} <span className="font-normal text-loam-600">{t('plant_panel.note.how_hint')}</span></legend>
        <div className="flex flex-wrap gap-2">
          {SURVIVALS.map((s) => <Choice key={s} on={survival === s} onClick={() => setSurvival(survival === s ? null : s)}>{t(`plant_panel.state.${s}`)}</Choice>)}
        </div>
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="font-semibold text-loam-900">{t('plant_panel.note.vigor')} <span className="font-normal text-loam-600">{vigor ? t(`plant_observations.vigors.${vigor}`) : t('plant_panel.note.vigor_hint')}</span></legend>
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((v) => (
            <Choice key={v} on={vigor === v} aria-label={`${v}, ${t(`plant_observations.vigors.${v}`)}`} onClick={() => setVigor(vigor === v ? null : v)} className="w-10 !px-0 tabular-nums">{v}</Choice>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="font-semibold text-loam-900">{t('plant_panel.note.about')}</legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => <Choice key={k} on={topic === k} onClick={() => setTopic(topic === k ? null : k)}>{t(`plant_panel.note.kinds.${k}`)}</Choice>)}
        </div>
        {topic && <p className="text-loam-600">{t(`plant_observations.kind_hints.${topic}`)}</p>}
      </fieldset>
      <Textarea rows={2} value={note} aria-label={t('plant_observations.note')} placeholder={t('plant_observations.note_placeholder')} onChange={(e) => setNote(e.target.value)} />
      <Field label={t('plant_panel.note.seen_on')} error={errors.observed_on}>
        <Input type="date" value={observedOn} min={plantedOn} max={todayIso()} onChange={(e) => setObservedOn(e.target.value)} />
      </Field>
      {errors.photo && <p role="alert" className="text-clay-700">{errors.photo[0]}</p>}
      {started && !ready && <p className="text-loam-600">{t('plant_panel.note.needs_words')}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" className="min-h-11 min-w-0 flex-1" onClick={() => file.current?.click()}>
          <Camera className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{photo ? photo.name : t('plant_panel.trace.photo')}</span>
        </Button>
        <input ref={file} type="file" accept={PHOTO_TYPES} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        <Button className="min-h-11 flex-1" disabled={saving || !ready || !observedOn} onClick={() => void submit()}>{t('plant_observations.save')}</Button>
      </div>
    </BottomSheet>
  )
}
