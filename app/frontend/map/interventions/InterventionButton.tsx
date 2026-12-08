import { usePage } from '@inertiajs/react'
import { Shovel } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useMapActivity } from '@/lib/mapActivity'
import { useEditor } from '@/map/editor/EditorContext'
import type { SharedProps } from '@/types'
import { durationLabel, gestureCount, minutesBetween, type Intervention, type InterventionsIndex } from '@/map/interventions/types'

const REFRESH_MS = 60_000

const duration = (minutes: number) => durationLabel(minutes, {
  minutes: (n) => t('interventions.minutes', { count: n }),
  hours: (h, m) => t('interventions.hours', { hours: h, minutes: m }),
})

/**
 * « Commencer une intervention » in the editor's header (editors). Under
 * way, the button says since when and how many gestures it holds; a click
 * opens it: who is there, notes typed on the way, and « Terminer », which
 * files the report in the documents (MapIntervention).
 */
export default function InterventionButton() {
  const editor = useEditor()
  const mapId = editor.map.id
  const base = `/maps/${mapId}/interventions`
  const [index, setIndex] = useState<InterventionsIndex | null>(null)
  const [open, setOpen] = useState(false)
  const [, setTick] = useState(0)

  const load = useCallback(async () => {
    try { setIndex(await api<InterventionsIndex>(base)) } catch { /* the header stays quiet */ }
  }, [base])

  useEffect(() => { if (editor.canEdit) void load() }, [editor.canEdit, load])
  // While one is under way, its time and gestures move.
  useEffect(() => {
    if (!index?.current) return
    const timer = window.setInterval(() => { setTick((n) => n + 1); void load() }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [index?.current?.id, load]) // eslint-disable-line react-hooks/exhaustive-deps
  useMapActivity(mapId, 'tasks', usePage<SharedProps>().props.currentUser?.id, () => void load())

  if (!editor.canEdit) return null
  const current = index?.current ?? null

  return (
    <>
      {current ? (
        <Button size="sm" variant="leaf" onClick={() => setOpen(true)} aria-label={t('interventions.open_current')}>
          <span className="relative flex h-2 w-2" aria-hidden><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-white" /></span>
          {t('interventions.under_way', { duration: duration(minutesBetween(current.startedAt, new Date())) })}
        </Button>
      ) : (
        <IconButton size="sm" label={t('interventions.start')} onClick={() => setOpen(true)}>
          <Shovel aria-hidden />
        </IconButton>
      )}
      {open && index && (
        current
          ? <CurrentDialog intervention={current} participants={index.participants} base={base} onClose={() => setOpen(false)} onChanged={load} />
          : <StartDialog participants={index.participants} base={base} onClose={() => setOpen(false)} onStarted={load} />
      )}
    </>
  )
}

function People({ participants, value, onChange }: { participants: InterventionsIndex['participants']; value: number[]; onChange: (ids: number[]) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-loam-800">{t('interventions.people')}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {participants.map((person) => (
          <label key={person.id} className="flex items-center gap-2 text-sm text-loam-700">
            <input
              type="checkbox"
              checked={value.includes(person.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, person.id] : value.filter((id) => id !== person.id))}
              className="h-4 w-4 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
            />
            {person.name}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function StartDialog({ participants, base, onClose, onStarted }: {
  participants: InterventionsIndex['participants']; base: string; onClose: () => void; onStarted: () => Promise<void>
}) {
  const editor = useEditor()
  const me = usePage<SharedProps>().props.currentUser?.id
  const [title, setTitle] = useState('')
  const [people, setPeople] = useState<number[]>(me ? [me] : [])
  const [busy, setBusy] = useState(false)

  const start = async () => {
    setBusy(true)
    try {
      await api(base, { method: 'POST', body: { intervention: { title: title.trim() || undefined, person_ids: people } } })
      await onStarted()
      toast(t('interventions.started'), { tone: 'success' })
      onClose()
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('interventions.start_title')}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('interventions.cancel')}</Button>
          <Button variant="leaf" disabled={busy} onClick={() => void start()}><Shovel className="h-4 w-4" aria-hidden />{t('interventions.start')}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <p className="text-sm text-loam-600">{t('interventions.start_intro')}</p>
        <Field label={t('interventions.title_label')} hint={t('interventions.title_hint')}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('interventions.title_placeholder')} maxLength={120} />
        </Field>
        {participants.length > 1 && <People participants={participants} value={people} onChange={setPeople} />}
      </div>
    </Dialog>
  )
}

function CurrentDialog({ intervention, participants, base, onClose, onChanged }: {
  intervention: Intervention; participants: InterventionsIndex['participants']; base: string; onClose: () => void; onChanged: () => Promise<void>
}) {
  const editor = useEditor()
  const [notes, setNotes] = useState(intervention.notes ?? '')
  const [people, setPeople] = useState(intervention.people.map((p) => p.id))
  const [busy, setBusy] = useState(false)
  const g = intervention.gestures

  const save = async () => {
    await api(`${base}/${intervention.id}`, { method: 'PATCH', body: { intervention: { notes, person_ids: people } } })
  }

  const keep = async () => {
    setBusy(true)
    try { await save(); await onChanged(); onClose() } catch (e) { editor.notify(e instanceof Error ? e.message : String(e), 'error') } finally { setBusy(false) }
  }

  const finish = async () => {
    setBusy(true)
    try {
      await save()
      const result = await api<{ documentUrl: string | null }>(`${base}/${intervention.id}/close`, { method: 'POST', body: { intervention: { notes } } })
      await onChanged()
      onClose()
      toast(t('interventions.closed'), {
        tone: 'success',
        action: result.documentUrl ? { label: t('interventions.read_report'), run: () => window.open(result.documentUrl!, '_blank', 'noopener') } : undefined,
      })
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const lines = ([
    ['planted', g.planted], ['added', g.added], ['changed', g.changed], ['tasks_done', g.tasksDone], ['observations', g.observations], ['photos', g.photos],
  ] as const).filter(([, n]) => n > 0)

  return (
    <Dialog
      open
      onClose={onClose}
      title={intervention.title}
      footer={(
        <>
          <Button variant="ghost" disabled={busy} onClick={() => void keep()}>{t('interventions.keep_going')}</Button>
          <Button variant="leaf" disabled={busy} onClick={() => void finish()}>{t('interventions.finish')}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <p className="text-sm text-loam-600">
          {t('interventions.since', { duration: duration(minutesBetween(intervention.startedAt, new Date())) })}
        </p>
        <div className="rounded-xl bg-leaf-50 p-3 text-sm text-loam-800">
          <p className="font-medium">{t('interventions.gestures', { count: gestureCount(intervention) })}</p>
          {lines.length > 0
            ? <ul className="mt-1 list-disc pl-5">{lines.map(([key, n]) => <li key={key}>{t(`interventions.counts.${key}`, { count: n })}</li>)}</ul>
            : <p className="mt-1 text-loam-600">{t('interventions.no_gesture_yet')}</p>}
        </div>
        <Field label={t('interventions.notes_label')} hint={t('interventions.notes_hint')}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={5000} placeholder={t('interventions.notes_placeholder')} />
        </Field>
        {participants.length > 1 && <People participants={participants} value={people} onChange={setPeople} />}
        <p className="text-sm text-loam-500">{t('interventions.finish_hint')}</p>
      </div>
    </Dialog>
  )
}
