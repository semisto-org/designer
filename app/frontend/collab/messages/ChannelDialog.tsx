import clsx from 'clsx'
import { Hash, Lock } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { confirmAction } from '@/components/ui/confirm'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { RowButton } from '@/components/ui/RowButton'
import { Avatar } from '@/collab/Avatar'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { ChannelRoom, TeamRooms } from '@/types/messages'

/**
 * A channel of the team, created by any member: what it is about, and who
 * reads it (the whole team, or some people: the others do not even see its
 * name). The same form sets it later, for who made it or a team admin.
 */
export function ChannelDialog({ team, channel, me, onClose, onSaved }: {
  team: TeamRooms
  /** The channel to change; absent for a new one. */
  channel?: ChannelRoom
  me: number | null
  onClose: () => void
  onSaved: (created: { key: string; url: string } | null) => void
}) {
  const [name, setName] = useState(channel?.name ?? '')
  const [restricted, setRestricted] = useState(channel?.restricted ?? false)
  const [people, setPeople] = useState<Set<number>>(() => new Set(channel?.memberIds ?? []))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const others = team.members.filter((member) => member.id !== me)

  async function run(action: () => Promise<{ key: string; url: string } | null>) {
    setBusy(true)
    setError(null)
    try {
      onSaved(await action())
    } catch (e) {
      setError(e instanceof ApiError && typeof e.data.message === 'string' ? e.message : t('messages.form.error'))
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = { channel: { name: name.trim(), restricted, member_ids: restricted ? [...people] : [] } }
    void run(async () => {
      if (!channel) return api<{ key: string; url: string }>(`/teams/${team.id}/channels`, { method: 'POST', body })
      await api(`/channels/${channel.id}`, { method: 'PATCH', body })
      return null
    })
  }

  async function archive() {
    if (!channel) return
    if (!channel.archived && !(await confirmAction({ title: t('messages.form.archive_confirm', { name: channel.name }), body: t('messages.form.archive_body'), confirmLabel: t('messages.form.archive') }))) return
    void run(async () => {
      await api(`/channels/${channel.id}/archive`, { method: channel.archived ? 'DELETE' : 'POST' })
      return null
    })
  }

  return (
    <Dialog
      open
      onClose={onClose}
      dismissOnBackdrop={false}
      title={channel ? t('messages.form.edit_title') : t('messages.form.new_title')}
      footer={(
        <>
          {channel && <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => void archive()}>{t(channel.archived ? 'messages.form.unarchive' : 'messages.form.archive')}</Button>}
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          {!channel?.archived && (
            <Button type="submit" form="channel-form" disabled={busy || name.trim() === '' || (restricted && people.size === 0)}>
              {channel ? t('common.save') : t('messages.form.create')}
            </Button>
          )}
        </>
      )}
    >
      <form id="channel-form" onSubmit={submit} className="space-y-5">
        <Field label={t('messages.form.name')} error={error ?? undefined}>
          <Input autoFocus required maxLength={60} value={name} disabled={channel?.archived} onChange={(e) => setName(e.target.value)} placeholder={t('messages.form.name_placeholder')} />
        </Field>
        <div role="radiogroup" aria-label={t('messages.form.who')} className="space-y-2">
          <p className="text-sm font-medium text-loam-700">{t('messages.form.who')}</p>
          {([false, true] as const).map((some) => (
            <RowButton
              key={String(some)}
              role="radio"
              aria-checked={restricted === some}
              disabled={channel?.archived}
              onClick={() => setRestricted(some)}
              className={clsx('px-3 py-2.5 ring-1 ring-inset', restricted === some ? 'bg-prune-50 ring-prune-600' : 'ring-loam-200')}
            >
              {some ? <Lock className="mt-0.5 h-5 w-5 shrink-0 text-prune-600" aria-hidden /> : <Hash className="mt-0.5 h-5 w-5 shrink-0 text-prune-600" aria-hidden />}
              <span>
                <span className="block text-sm font-medium text-loam-900">{t(some ? 'messages.form.some' : 'messages.form.whole_team')}</span>
                <span className="block text-sm text-loam-600">{t(some ? 'messages.form.some_hint' : 'messages.form.whole_team_hint')}</span>
              </span>
            </RowButton>
          ))}
        </div>
        {restricted && (
          <fieldset disabled={channel?.archived}>
            <legend className="mb-1 text-sm font-medium text-loam-700">{t('messages.form.people')}</legend>
            <ul className="max-h-56 overflow-y-auto rounded-xl ring-1 ring-loam-200">
              {others.map((member) => (
                <li key={member.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm text-loam-900 hover:bg-loam-50">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-loam-300 text-prune-600"
                      checked={people.has(member.id)}
                      onChange={(e) => setPeople((current) => {
                        const next = new Set(current)
                        if (e.target.checked) next.add(member.id)
                        else next.delete(member.id)
                        return next
                      })}
                    />
                    <Avatar name={member.name} url={member.avatarUrl} />
                    {member.name}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </form>
    </Dialog>
  )
}
