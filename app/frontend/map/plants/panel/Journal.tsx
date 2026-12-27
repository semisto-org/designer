import { ImageOff, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { IconButton } from '@/components/ui/IconButton'
import { formatDate, plantedLabel, plantedPrecision, todayIso } from '@/components/plants/format'
import { inWinter, wintersInGround } from '@/components/plants/specimen'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'
import type { PlantObservation } from '@/types/plants'
import type { Journal as JournalData } from './hooks'
import { Part } from './parts'
import { SurvivalPill } from './SurvivalPill'

/** How many entries show before « Tout voir ». */
const RECENT = 3

/**
 * « Journal »: what was seen on this plant, newest first, never rewritten,
 * down to the day it went into the ground.
 */
export function Journal({ feature, journal }: { feature: MapFeature; journal: JournalData }) {
  const editor = useEditor()
  const [all, setAll] = useState(false)
  const entries = journal.entries
  const p = feature.properties
  const plantedOn = typeof p.planted_on === 'string' ? p.planted_on : null

  async function remove(entry: PlantObservation) {
    const ok = await confirmAction({ title: t('plant_observations.confirm_delete'), confirmLabel: t('common.delete'), tone: 'danger' })
    if (!ok) return
    try {
      await journal.remove(entry.id)
      editor.notify(t('plant_observations.deleted'))
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  const more = (entries?.length ?? 0) > RECENT
  return (
    <Part
      title={t('plant_panel.journal.title')}
      action={more && (
        <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('plant_panel.journal.fewer') : t('plant_panel.journal.all', { count: entries!.length })}
        </Button>
      )}
    >
      {entries?.length === 0 && <p className="text-loam-700">{t('plant_feature.specimen.nothing_yet')}</p>}
      {entries && entries.length > 0 && (
        <ol className="space-y-3">
          {(all ? entries : entries.slice(0, RECENT)).map((o) => <Entry key={o.id} entry={o} onDelete={editor.canEdit ? () => void remove(o) : undefined} />)}
        </ol>
      )}
      {plantedOn && <Planted plantedOn={plantedOn} precision={plantedPrecision(p.planted_on_precision)} />}
    </Part>
  )
}

function Entry({ entry: o, onDelete }: { entry: PlantObservation; onDelete?: () => void }) {
  const [broken, setBroken] = useState(false)
  const what = [
    o.kind !== 'follow_up' ? t(`plant_panel.note.kinds.${o.kind}`) : null,
    o.vigor != null ? `${t('plant_observations.vigor')} ${o.vigor}/5` : null,
  ].filter(Boolean).join(' · ')
  return (
    <li className="group flex gap-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <time dateTime={o.observedOn} className="text-loam-600">{formatDate(o.observedOn)}</time>
          {o.survival && <SurvivalPill survival={o.survival} />}
          {what && <span className="font-medium text-loam-900">{what}</span>}
        </p>
        {o.note && <p className="mt-0.5 whitespace-pre-line font-hand text-lg leading-snug text-loam-900">{o.note}</p>}
        {o.author && <p className="text-loam-600">{t('plant_observations.by', { name: o.author })}</p>}
      </div>
      {o.photoUrl && (
        <a href={o.photoUrl} target="_blank" rel="noreferrer" className="shrink-0" aria-label={t('plant_feature.specimen.photo_of', { date: formatDate(o.observedOn) })}>
          {broken
            ? <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-loam-100 text-loam-500"><ImageOff className="h-5 w-5" aria-hidden /></span>
            : <img src={o.thumbUrl ?? o.photoUrl} alt="" onError={() => setBroken(true)} className="h-14 w-14 rounded-lg object-cover ring-1 ring-loam-200" />}
        </a>
      )}
      {onDelete && (
        <IconButton size="sm" tone="danger" label={t('plant_observations.delete')} onClick={onDelete}
          className="-mr-2 -mt-1 self-start opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          <Trash2 aria-hidden />
        </IconButton>
      )}
    </li>
  )
}

/** The foot of the journal: the day it was planted, and the winters since. */
function Planted({ plantedOn, precision }: { plantedOn: string; precision: 'year' | 'unknown' | null }) {
  const today = todayIso()
  const winters = wintersInGround(plantedOn, precision, today)
  const age = winters == null ? null
    : winters === 0 ? t(inWinter(today) ? 'plant_feature.specimen.first_winter_now' : 'plant_feature.specimen.first_winter_ahead')
      : t('plant_feature.specimen.winters', { count: winters })
  return (
    <div className="pt-1">
      {age && <p className="font-hand text-lg leading-tight text-leaf-700">{age}</p>}
      <p className="text-loam-600">{plantedLabel(plantedOn, precision)}</p>
    </div>
  )
}
