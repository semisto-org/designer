import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { toast } from '@/components/ui/toast'
import { ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { ClientGuests } from './useClientGuests'

/** Name and address of someone the project is for: all it takes to write to them. */
export function GuestForm({ mapName, clients, submitLabel, onDone }: { mapName: string; clients: ClientGuests; submitLabel: string; onDone?: () => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState(() => t('messages.client.invite.message_default', { map: mapName }))
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      await clients.invite({ name, email, message })
      toast(t(message.trim() ? 'messages.client.invite.sent' : 'messages.client.invite.added', { name: name.trim() }), { tone: 'success' })
      onDone?.()
    } catch (error) {
      const fields = error instanceof ApiError ? (error.data.errors as Record<string, string[]> | undefined) : undefined
      if (fields?.name || fields?.email || fields?.body) setErrors(fields)
      else toast(error instanceof ApiError ? error.message : t('collab.network_error'), { tone: 'error' })
      setBusy(false)
    }
  }

  const suggestions = clients.data?.suggestions ?? []
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3 text-left">
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-loam-600">
          {t('messages.client.invite.suggestions')}
          {suggestions.map((person) => (
            <ChipButton key={person.email} tone="humus" title={person.email} onClick={() => { setName(person.name); setEmail(person.email) }}>{person.name}</ChipButton>
          ))}
        </div>
      )}
      <Field label={t('messages.client.invite.name')} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('messages.client.invite.name_placeholder')} maxLength={80} required autoComplete="off" />
      </Field>
      <Field label={t('messages.client.invite.email')} error={errors.email}>
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoComplete="off" />
      </Field>
      <Field label={t('messages.client.invite.message')} hint={t(message.trim() ? 'messages.client.invite.message_hint' : 'messages.client.invite.message_none')} error={errors.body}>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} />
      </Field>
      <p className="text-sm text-loam-600">{t('messages.client.invite.sees', { map: mapName })}</p>
      <Button type="submit" disabled={busy || !name.trim() || !email.trim()}>{submitLabel}</Button>
    </form>
  )
}

/** « Ouvre la conversation avec ton client »: before the first word, who it is for. */
export function InviteClient({ mapName, clients }: { mapName: string; clients: ClientGuests }) {
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-dashed border-humus-300 bg-humus-50/60 px-5 py-6 text-left">
      <div className="space-y-1.5">
        <h3 className="font-serif text-xl font-semibold text-loam-950">{t('messages.client.invite.title')}</h3>
        <p className="text-sm text-loam-700">{t(clients.data?.replyByEmail ? 'messages.client.invite.body_reply' : 'messages.client.invite.body')}</p>
      </div>
      <GuestForm mapName={mapName} clients={clients} submitLabel={t('messages.client.invite.submit')} />
    </div>
  )
}
