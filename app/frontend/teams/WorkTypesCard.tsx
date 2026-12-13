import { Tags } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Pill } from '@/components/ui/Pill'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { formatNumber, t } from '@/lib/i18n'
import type { TeamPageProps, TeamWorkType } from '@/types/teams'

type Answer = { workTypes: TeamWorkType[]; workType: TeamWorkType }

/**
 * « Types de travail » on the team page (Q01): the eight every team shares,
 * then the team's own. An admin adds one, renames it, archives it (no
 * longer offered, kept on the hours that carry it) or offers it again;
 * nothing is ever deleted. Members read the list.
 */
export function WorkTypesCard({ base, admin, workTypes }: { base: string; admin: boolean; workTypes: TeamPageProps['workTypes'] }) {
  const [team, setTeam] = useState(workTypes.team)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)

  async function send(url: string, method: 'POST' | 'PATCH', body: object, done: (answer: Answer) => string) {
    setBusy(true)
    try {
      const answer = await api<Answer>(url, { method, body: { work_type: body } })
      setTeam(answer.workTypes)
      toast(done(answer), { tone: 'success' })
      return true
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t('team_work_types.error'), { tone: 'error' })
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    if (await send(`${base}/work_types`, 'POST', { name }, (a) => t('team_work_types.added', { name: a.workType.name }))) setName('')
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base"><Tags className="h-4 w-4 text-leaf-500" aria-hidden="true" />{t('team_work_types.title')}</h2>
      <p className="mt-2 text-sm text-loam-600">{t('team_work_types.intro')}</p>

      <p className="mt-4 text-sm font-medium text-loam-500">{t('team_work_types.base')}</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {workTypes.base.map((w) => <li key={w.key}><Pill>{w.label}</Pill></li>)}
      </ul>

      <p className="mt-4 text-sm font-medium text-loam-500">{t('team_work_types.team')}</p>
      {team.length === 0 ? (
        <p className="mt-1.5 text-sm text-loam-500">{t('team_work_types.none_yet')}</p>
      ) : (
        <ul className="mt-1.5 divide-y divide-loam-900/5">
          {team.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
              {editing === w.id ? (
                <RenameForm
                  type={w}
                  busy={busy}
                  onCancel={() => setEditing(null)}
                  onSave={async (next) => { if (await send(`${base}/work_types/${w.id}`, 'PATCH', { name: next }, () => t('team_work_types.saved'))) setEditing(null) }}
                />
              ) : (
                <>
                  <span className={w.archived ? 'text-sm text-loam-500 line-through decoration-loam-300' : 'text-sm text-loam-900'}>{w.name}</span>
                  {w.archived && <Pill tone="humus">{t('team_work_types.archived_badge')}</Pill>}
                  {w.hours > 0 && <span className="text-sm tabular-nums text-loam-500">{t('team_work_types.hours', { hours: `${formatNumber(w.hours)} h` })}</span>}
                  {admin && (
                    <span className="ml-auto flex gap-1">
                      {!w.archived && <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditing(w.id)}>{t('team_work_types.rename')}</Button>}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => send(`${base}/work_types/${w.id}`, 'PATCH', { archived: !w.archived }, (a) => t(w.archived ? 'team_work_types.restored' : 'team_work_types.archived', { name: a.workType.name }))}
                      >
                        {t(w.archived ? 'team_work_types.restore' : 'team_work_types.archive')}
                      </Button>
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {admin ? (
        <form onSubmit={add} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label={t('team_work_types.add_label')} className="flex-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('team_work_types.add_placeholder')} maxLength={40} />
          </Field>
          <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>{t('team_work_types.add')}</Button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-loam-500">{t('team_work_types.admins_only')}</p>
      )}
    </Card>
  )
}

function RenameForm({ type, busy, onSave, onCancel }: { type: TeamWorkType; busy: boolean; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(type.name)
  return (
    <form className="flex w-full flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave(name) }}>
      <Field label={t('team_work_types.rename_label')} className="flex-1">
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
      </Field>
      <span className="flex gap-2">
        <Button variant="ghost" onClick={onCancel}>{t('team_work_types.cancel')}</Button>
        <Button type="submit" disabled={busy || !name.trim()}>{t('team_work_types.save')}</Button>
      </span>
    </form>
  )
}
