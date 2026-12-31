import { router } from '@inertiajs/react'
import { ArrowLeft, Check, Gift, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Field, Input } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { tf as t, values } from '@/lib/content'
import { LinkLines } from './desk/LinkLines.tsx'
import type { WalkDesk, WalkLink } from './types.ts'
import './desk/strip.css'
import './give.css'

type Desk = Omit<WalkDesk, 'stops' | 'answers'>
const first = (name: string) => name.trim().split(' ')[0]

/**
 * Over the client's own page, for the person who composed it: whom it is for,
 * what goes with it and what does not, and the address to hand on. What is
 * given is the very copy one looks at.
 */
export default function Give({ mapId, editionId, shared, desk: given }: { mapId: number; editionId: number; shared: boolean; desk: Desk }) {
  const [desk, setDesk] = useState(given)
  const [current, setCurrent] = useState(shared)
  const [open, setOpen] = useState(false)
  const learn = (next: WalkDesk) => { setDesk(next); if (!next.links.length) setCurrent(false) }

  async function give(to: { guest_id: number } | { guest: { name: string; email: string } }): Promise<WalkLink> {
    const { link, walk } = await api<{ link: WalkLink; walk: WalkDesk }>(`/maps/${mapId}/client_walk/links`, { method: 'POST', body: { edition_id: editionId, ...to } })
    setDesk(walk)
    setCurrent(true)
    return link
  }
  const some = desk.links.length === 1 ? first(desk.links[0].name) : desk.guests.length === 1 ? first(desk.guests[0].name) : null

  return (
    <aside className="give-band" aria-label={t('relief_walk.give.open')}>
      <div className="give-tape">
        <Button variant="ghost" onClick={() => router.visit(`/maps/${mapId}/relief?balade`)} className="min-h-[44px] whitespace-nowrap"><ArrowLeft className="h-4 w-4" aria-hidden />{t('relief_walk.give.back')}</Button>
        <p className="min-w-0 flex-1 text-center font-hand text-xl font-semibold leading-tight text-prune-900 max-sm:hidden">{some ? t('relief_walk.give.preview_name', { name: some }) : t('relief_walk.give.preview')}</p>
        <Button onClick={() => setOpen(!open)} aria-expanded={open} className="min-h-[44px] whitespace-nowrap"><Gift className="h-4 w-4" aria-hidden />{t('relief_walk.give.open')}</Button>
      </div>
      {open && (
        <div className="give-sheet walk-slip field-page" role="group" aria-label={t('relief_walk.give.open')} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 pt-1 font-serif text-2xl font-semibold leading-tight text-prune-950">{t('relief_walk.give.open')}</h2>
            <IconButton label={t('relief_walk.give.close')} onClick={() => setOpen(false)} className="-mr-2 size-[44px]!"><X /></IconButton>
          </div>
          <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
            <Side title={t('relief_walk.give.sees')} items={values('relief_walk.give.sees_items')} seen />
            <Side title={t('relief_walk.give.hides')} items={values('relief_walk.give.hides_items')} />
          </div>
          <p className="border-b border-dashed border-prune-200 pb-3 pt-2 text-sm leading-snug text-loam-700">{desk.idea ? `${t('relief_walk.strip.idea', { name: desk.idea })} ` : ''}{t('relief_walk.give.frozen')}</p>

          {desk.links.length > 0 && (
            <div className="space-y-2 border-b border-dashed border-prune-200 py-3">
              {!current && <Older onUpdate={() => give({ guest_id: desk.links[0].guestId })} />}
              <LinkLines mapId={mapId} links={desk.links} onDesk={learn} />
            </div>
          )}
          <Whom desk={desk} onGive={give} />
        </div>
      )}
    </aside>
  )
}

function Side({ title, items, seen }: { title: string; items: string[]; seen?: boolean }) {
  return (
    <div>
      <h3 className="font-hand text-[1.4rem] font-bold leading-tight text-prune-800">{title}</h3>
      <ul className="mt-1 space-y-1 text-sm leading-snug text-loam-800">
        {items.map((item) => (
          <li key={item} className="flex gap-1.5">
            {seen ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-700" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-clay-600" aria-hidden />}
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const failed = (error: unknown) => toast(error instanceof ApiError ? error.message : t('relief_walk.give.failed'), { tone: 'error' })

/** Those who have a link still open the copy before this one. */
function Older({ onUpdate }: { onUpdate: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const update = () => { setBusy(true); void onUpdate().then(() => toast(t('relief_walk.give.updated'), { tone: 'success' }), failed).finally(() => setBusy(false)) }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="min-w-0 flex-1 text-sm leading-snug text-humus-800">{t('relief_walk.give.old')}</p>
      <Button onClick={update} disabled={busy} className="min-h-[44px]">{t('relief_walk.give.update')}</Button>
    </div>
  )
}

/** Someone of the conversation, or someone new. */
function Whom({ desk, onGive }: { desk: Desk; onGive: (to: { guest_id: number } | { guest: { name: string; email: string } }) => Promise<unknown> }) {
  const left = desk.guests.filter((guest) => !desk.links.some((link) => link.guestId === guest.id))
  const [who, setWho] = useState<number | 'new' | null>(desk.links.length ? null : left[0]?.id ?? 'new')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  const chosen = typeof who === 'number' ? left.find((guest) => guest.id === who) ?? null : null

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      await onGive(chosen ? { guest_id: chosen.id } : { guest: { name: name.trim(), email: email.trim() } })
      setWho(null); setName(''); setEmail('')
    } catch (error) {
      const fields = error instanceof ApiError ? (error.data.errors as Record<string, string[]> | undefined) : undefined
      if (fields?.name || fields?.email) setErrors(fields)
      else failed(error)
    } finally {
      setBusy(false)
    }
  }
  const called = chosen ? first(chosen.name) : first(name)

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3 pt-3">
      <fieldset className="flex flex-wrap items-center gap-1.5">
        <legend className="mb-1 font-hand text-[1.4rem] font-bold leading-tight text-prune-800">{t('relief_walk.give.whom')}</legend>
        {left.map((guest) => <ChipButton key={guest.id} pressed={who === guest.id} onClick={() => setWho(guest.id)} className="min-h-[44px]">{guest.name}</ChipButton>)}
        {desk.suggestions.map((person) => (
          <ChipButton key={person.email} pressed={who === 'new' && email === person.email} onClick={() => { setWho('new'); setName(person.name ?? ''); setEmail(person.email) }} className="min-h-[44px]">{person.name ?? person.email}</ChipButton>
        ))}
        <ChipButton pressed={who === 'new' && !desk.suggestions.some((person) => person.email === email)} onClick={() => { setWho('new'); setName(''); setEmail('') }} className="min-h-[44px]">{t('relief_walk.give.someone')}</ChipButton>
      </fieldset>
      {who === 'new' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('relief_walk.give.name')} error={errors.name}><Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required autoComplete="off" className="min-h-[44px]" /></Field>
          <Field label={t('relief_walk.give.email')} error={errors.email}><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required autoComplete="off" className="min-h-[44px]" /></Field>
          <p className="text-sm leading-snug text-loam-600 sm:col-span-2">{t('relief_walk.give.email_hint')}</p>
        </div>
      )}
      {who != null && <Button type="submit" size="lg" disabled={busy || !desk.open || (who === 'new' && !(name.trim() && email.trim()))}><Gift className="h-5 w-5" aria-hidden />{called ? t('relief_walk.give.give', { name: called }) : t('relief_walk.give.give_blank')}</Button>}
    </form>
  )
}
