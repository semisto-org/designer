import { Head, Link, router, useForm } from '@inertiajs/react'
import { ArrowLeft, CalendarDays, Footprints, Mail, MapPin, Plus, Send, Sprout, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '@/collab/Avatar'
import { CopyField } from '@/components/CopyField'
import { HelpButton } from '@/components/help/HelpButton'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { Pill, type PillTone } from '@/components/ui/Pill'
import { confirmAction } from '@/components/ui/confirm'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { InternshipStatus, TeamCandidacy, TeamInternsProps, TeamOpportunity } from '@/types/internships'

const dateFormat = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' })
const formatDate = (iso: string) => dateFormat.format(new Date(iso))

const STATUS_TONE: Record<InternshipStatus, PillTone> = { interested: 'humus', contacted: 'prune', interning: 'leaf', alumni: 'neutral' }

/**
 * The team's « Stagiaires » page (Team plan): the people who would like to
 * join as interns, nearest place first, each moved along from « intéressé·e »
 * to « ancien·ne », and welcomed on a project; then the invitations, and the
 * public page's settings for the admins.
 */
export default function TeamInterns(props: TeamInternsProps) {
  const { team, page, candidacies, statuses } = props
  const base = `/teams/${team.id}`

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <Head title={t('internships.team.page_title', { team: team.name })} />
      <div className="space-y-4">
        <Link href={`${base}/board`} className="inline-flex items-center gap-1.5 text-sm text-loam-500 hover:text-loam-900">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('internships.team.back', { team: team.name })}
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h1 className="font-serif text-4xl leading-tight text-loam-900">{t('internships.team.title')}</h1>
            <p className="mt-2 text-loam-600">{t('internships.team.intro')}</p>
          </div>
          <HelpButton slug="accueillir-des-stagiaires" />
        </div>
        <PageStatus page={page} />
      </div>

      {!page.allowed && <TeamPlanCard admin={team.admin} teamId={team.id} />}

      <section aria-labelledby="pool" className="space-y-5">
        <h2 id="pool" className="font-serif text-3xl text-loam-900">{t('internships.team.pool_title', { count: candidacies.length })}</h2>
        {candidacies.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-loam-300 season-paper px-6 py-10 text-center">
            <p className="font-serif text-2xl text-loam-900">{t('internships.team.empty_title')}</p>
            <p className="mx-auto mt-2 max-w-lg text-loam-600">{t('internships.team.empty_body')}</p>
          </div>
        ) : (
          statuses.map((status) => {
            const group = candidacies.filter((c) => c.status === status)
            if (group.length === 0) return null
            return (
              <div key={status} className="space-y-3">
                <h3 className="flex items-center gap-2 text-lg font-semibold text-loam-800">
                  <Pill tone={STATUS_TONE[status]}>{t(`internships.statuses.${status}`)}</Pill>
                  <span className="text-loam-500">{group.length}</span>
                </h3>
                <ul className="grid gap-4 md:grid-cols-2">
                  {group.map((c) => <CandidateCard key={c.id} candidacy={c} {...props} />)}
                </ul>
              </div>
            )
          })
        )}
      </section>

      {page.live && <Invite base={base} invitations={props.invitations} />}
      {team.admin && <PageSettings {...props} base={base} />}
    </div>
  )
}

function PageStatus({ page }: { page: TeamInternsProps['page'] }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-loam-50 px-4 py-3 ring-1 ring-loam-900/10">
      <Pill tone={page.live ? 'leaf' : 'neutral'}>{page.live ? t('internships.team.page_live') : t('internships.team.page_offline')}</Pill>
      {page.live ? (
        <CopyField value={page.url} className="min-w-0 flex-1" />
      ) : (
        <span className="text-sm text-loam-600">{page.allowed ? t('internships.team.page_offline_hint') : t('internships.team.page_plan_hint')}</span>
      )}
    </div>
  )
}

function TeamPlanCard({ admin, teamId }: { admin: boolean; teamId: number }) {
  return (
    <div className="rounded-2xl season-paper p-6 ring-1 ring-humus-300">
      <h2 className="font-serif text-2xl text-loam-900">{t('internships.team.plan_title')}</h2>
      <p className="mt-2 max-w-2xl text-loam-700">{t('internships.team.plan_body')}</p>
      {admin
        ? <ButtonLink href={`/teams/${teamId}`} className="mt-4">{t('internships.team.plan_button')}</ButtonLink>
        : <p className="mt-3 text-sm text-loam-600">{t('internships.team.plan_members')}</p>}
    </div>
  )
}

function CandidateCard({ candidacy: c, team, statuses, opportunities, maps }: { candidacy: TeamCandidacy } & TeamInternsProps) {
  const base = `/teams/${team.id}`
  const [mapId, setMapId] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const note = useForm({ team_note: c.teamNote ?? '' })
  const chosen = opportunities.filter((o) => c.opportunityIds.includes(o.id))
  const available = maps.filter((m) => !c.projects.some((p) => p.mapId === m.id))

  const setStatus = (status: string) => router.patch(`${base}/interns/${c.id}`, { candidacy: { status } }, { preserveScroll: true })
  const welcome = () => mapId && router.post(`${base}/interns/${c.id}/placements`, { map_id: mapId }, { preserveScroll: true, onSuccess: () => setMapId('') })
  const unwelcome = async (placementId: number, name: string) => {
    const ok = await confirmAction({
      title: t('internships.team.unwelcome_title', { name: c.name, map: name }),
      body: t('internships.team.unwelcome_body'),
      confirmLabel: t('internships.team.unwelcome_confirm'),
      tone: 'danger',
    })
    if (ok) router.delete(`${base}/interns/${c.id}/placements/${placementId}`, { preserveScroll: true })
  }
  const remove = async () => {
    const ok = await confirmAction({
      title: t('internships.team.remove_title', { name: c.name }),
      body: t('internships.team.remove_body'),
      confirmLabel: t('internships.team.remove_confirm'),
      tone: 'danger',
    })
    if (ok) router.delete(`${base}/interns/${c.id}`, { preserveScroll: true })
  }

  return (
    <li id={`candidacy-${c.id}`} className="scroll-mt-24 space-y-3 rounded-2xl border border-loam-200 season-paper p-5 shadow-[0_1px_0_var(--color-loam-200)]">
      <div className="flex items-start gap-3">
        <Avatar name={c.name} url={c.avatarUrl} className="h-12 w-12 text-base" />
        <div className="min-w-0 flex-1">
          <h4 className="font-serif text-2xl leading-tight text-loam-900">{c.name}</h4>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-loam-600"><MapPin className="h-4 w-4 shrink-0 text-loam-400" aria-hidden />{c.city}</p>
          {c.nearest && (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-leaf-700">
              <Footprints className="h-4 w-4 shrink-0" aria-hidden />{c.nearest.km < 1 ? t('internships.team.nearest_here', { map: c.nearest.mapName }) : t('internships.team.nearest', { km: c.nearest.km, map: c.nearest.mapName })}
            </p>
          )}
        </div>
        {team.admin && <IconButton label={t('internships.team.remove')} onClick={remove}><Trash2 className="h-4 w-4" /></IconButton>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-loam-500">
        <span>{t('internships.team.since', { date: formatDate(c.createdAt) })}</span>
        {!c.hasAccount && <Pill tone="humus">{t('internships.team.no_account')}</Pill>}
        {c.source === 'my_semisto' && <Pill>{t('internships.team.from_my_semisto')}</Pill>}
      </div>

      {c.availability && (
        <p className="flex items-start gap-2 text-loam-700"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-loam-400" aria-hidden /><span className="whitespace-pre-line">{c.availability}</span></p>
      )}
      {c.presentation && <p className="whitespace-pre-line text-loam-700">{c.presentation}</p>}
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">{chosen.map((o) => <Pill key={o.id} tone="lichen">{o.title}</Pill>)}</div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-prune-700 hover:underline">
          <Mail className="h-4 w-4" aria-hidden />{c.email}
        </a>
      </div>

      <div className="space-y-2 border-t border-loam-200 pt-3">
        <Field label={t('internships.team.status_label')}>
          <Select value={c.status} onChange={(e) => setStatus(e.target.value)}>
            {statuses.map((s) => <option key={s} value={s}>{t(`internships.statuses.${s}`)}</option>)}
          </Select>
        </Field>

        {c.projects.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {c.projects.map((p) => (
              <li key={p.placementId} className="inline-flex items-center gap-1 rounded-full bg-leaf-50 py-0.5 pl-2.5 pr-1 text-sm text-leaf-800">
                <Sprout className="h-3.5 w-3.5" aria-hidden />
                <Link href={`/maps/${p.mapId}`} className="hover:underline">{p.name}</Link>
                <IconButton label={t('internships.team.unwelcome', { map: p.name })} size="sm" onClick={() => unwelcome(p.placementId, p.name)}><X className="h-3.5 w-3.5" /></IconButton>
              </li>
            ))}
          </ul>
        )}
        {c.hasAccount && available.length > 0 && (
          <div className="flex gap-2">
            <Select value={mapId} onChange={(e) => setMapId(e.target.value)} aria-label={t('internships.team.welcome_on')} className="min-w-0 flex-1">
              <option value="">{t('internships.team.welcome_on')}</option>
              {available.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
            <Button variant="leaf" onClick={welcome} disabled={!mapId}>{t('internships.team.welcome')}</Button>
          </div>
        )}
        {!c.hasAccount && <p className="text-sm text-loam-500">{t('internships.team.no_account_hint')}</p>}

        {noteOpen ? (
          <form className="space-y-2" onSubmit={(e) => {
            e.preventDefault()
            note.transform((d) => ({ candidacy: d }))
            note.patch(`${base}/interns/${c.id}`, { preserveScroll: true, onSuccess: () => setNoteOpen(false) })
          }}>
            <Field label={t('internships.team.note_label')}>
              <Textarea rows={3} value={note.data.team_note} onChange={(e) => note.setData('team_note', e.target.value)} autoFocus />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={note.processing}>{t('common.save')}</Button>
              <Button size="sm" variant="ghost" onClick={() => { note.reset(); setNoteOpen(false) }}>{t('common.cancel')}</Button>
            </div>
          </form>
        ) : c.teamNote ? (
          <Button variant="ghost" size="sm" className="!justify-start text-left !font-normal" onClick={() => setNoteOpen(true)}>
            <span className="whitespace-pre-line text-loam-700">{c.teamNote}</span>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setNoteOpen(true)}><Plus className="h-4 w-4" aria-hidden />{t('internships.team.note_add')}</Button>
        )}
      </div>
    </li>
  )
}

function Invite({ base, invitations }: { base: string; invitations: TeamInternsProps['invitations'] }) {
  const form = useForm({ emails: '', note: '' })
  return (
    <section aria-labelledby="invite" className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-loam-900/10 sm:p-6">
      <div>
        <h2 id="invite" className="font-serif text-2xl text-loam-900">{t('internships.team.invite_title')}</h2>
        <p className="mt-1 text-loam-600">{t('internships.team.invite_intro')}</p>
      </div>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault()
        form.transform((d) => ({ invitation: d }))
        form.post(`${base}/internship_invitations`, { preserveScroll: true, onSuccess: () => form.reset() })
      }}>
        <Field label={t('internships.team.invite_emails')} hint={t('internships.team.invite_emails_hint')} error={form.errors.emails}>
          <Textarea rows={2} value={form.data.emails} onChange={(e) => form.setData('emails', e.target.value)} required />
        </Field>
        <Field label={t('internships.team.invite_note')}>
          <Textarea rows={3} value={form.data.note} onChange={(e) => form.setData('note', e.target.value)} placeholder={t('internships.team.invite_note_placeholder')} />
        </Field>
        <Button type="submit" disabled={form.processing || form.data.emails.trim() === ''}><Send className="h-4 w-4" aria-hidden />{t('internships.team.invite_send')}</Button>
      </form>
      {invitations.length > 0 && (
        <div className="space-y-2 border-t border-loam-200 pt-3">
          <h3 className="text-sm font-semibold text-loam-700">{t('internships.team.invited_title', { count: invitations.length })}</h3>
          <ul className="flex flex-wrap gap-2">
            {invitations.map((i) => (
              <li key={i.id} className="inline-flex items-center gap-1 rounded-full border border-loam-200 bg-white py-0.5 pl-3 pr-1 text-sm text-loam-700"
                title={i.sentAt ? t('internships.team.invited_on', { date: formatDate(i.sentAt), by: i.by ?? '' }) : undefined}>
                {i.email}
                <IconButton label={t('internships.team.invited_forget', { email: i.email })} size="sm"
                  onClick={() => router.delete(`${base}/internship_invitations/${i.id}`, { preserveScroll: true })}><X className="h-3.5 w-3.5" /></IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function PageSettings({ page, opportunities, maps, base }: TeamInternsProps & { base: string }) {
  const form = useForm({ intro: page.intro ?? '' })
  const [adding, setAdding] = useState(false)
  const toggle = () => router.patch(`${base}/internship_page`, { page: { open: !page.open } }, { preserveScroll: true })

  return (
    <section aria-labelledby="page-settings" className="space-y-6 border-t border-loam-200 pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="page-settings" className="font-serif text-3xl text-loam-900">{t('internships.team.settings_title')}</h2>
          <p className="mt-1 text-loam-600">{t('internships.team.settings_intro')}</p>
        </div>
        <Button variant={page.open ? 'secondary' : 'leaf'} onClick={toggle} disabled={!page.open && !page.allowed}>
          {page.open ? t('internships.team.page_close') : t('internships.team.page_open')}
        </Button>
      </div>

      <form className="space-y-2" onSubmit={(e) => {
        e.preventDefault()
        form.transform((d) => ({ page: d }))
        form.patch(`${base}/internship_page`, { preserveScroll: true })
      }}>
        <Field label={t('internships.team.intro_label')} hint={t('internships.team.intro_hint')} error={form.errors.intro}>
          <Textarea rows={4} value={form.data.intro} maxLength={page.introMax} onChange={(e) => form.setData('intro', e.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" disabled={form.processing || !form.isDirty}>{t('common.save')}</Button>
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-serif text-2xl text-loam-900">{t('internships.team.opportunities_title')}</h3>
          {!adding && <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />{t('internships.team.opportunity_add')}</Button>}
        </div>
        {opportunities.length === 0 && !adding && (
          <HandNote tone="loam">{t('internships.team.opportunities_empty')}</HandNote>
        )}
        <ul className="space-y-3">
          {opportunities.map((o) => <OpportunityRow key={o.id} opportunity={o} maps={maps} base={base} />)}
        </ul>
        {adding && <OpportunityForm maps={maps} base={base} onDone={() => setAdding(false)} />}
      </div>
    </section>
  )
}

function OpportunityRow({ opportunity: o, maps, base }: { opportunity: TeamOpportunity; maps: TeamInternsProps['maps']; base: string }) {
  const [editing, setEditing] = useState(false)
  if (editing) return <li><OpportunityForm opportunity={o} maps={maps} base={base} onDone={() => setEditing(false)} /></li>
  const remove = async () => {
    const ok = await confirmAction({ title: t('internships.team.opportunity_remove_title', { title: o.title }), confirmLabel: t('internships.team.opportunity_remove'), tone: 'danger' })
    if (ok) router.delete(`${base}/internship_opportunities/${o.id}`, { preserveScroll: true })
  }
  return (
    <li className="flex items-start gap-3 rounded-xl border border-loam-200 bg-white px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-loam-900">{o.title}{!o.active && <Pill className="ml-2">{t('internships.team.opportunity_hidden')}</Pill>}</p>
        <p className="text-sm text-loam-500">{[o.period, o.mapName].filter(Boolean).join(' · ')}</p>
      </div>
      <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>{t('internships.team.opportunity_edit')}</Button>
      <IconButton label={t('internships.team.opportunity_remove')} onClick={remove}><Trash2 className="h-4 w-4" /></IconButton>
    </li>
  )
}

function OpportunityForm({ opportunity, maps, base, onDone }: { opportunity?: TeamOpportunity; maps: TeamInternsProps['maps']; base: string; onDone: () => void }) {
  const form = useForm({
    title: opportunity?.title ?? '',
    period: opportunity?.period ?? '',
    description: opportunity?.description ?? '',
    map_id: opportunity?.mapId ? String(opportunity.mapId) : '',
    active: opportunity?.active ?? true,
  })
  return (
    <form className="space-y-3 rounded-xl bg-loam-50 p-4 ring-1 ring-loam-900/10" onSubmit={(e) => {
      e.preventDefault()
      form.transform((d) => ({ opportunity: d }))
      const options = { preserveScroll: true, onSuccess: onDone }
      if (opportunity) form.patch(`${base}/internship_opportunities/${opportunity.id}`, options)
      else form.post(`${base}/internship_opportunities`, options)
    }}>
      <Field label={t('internships.team.opportunity_title')} error={form.errors.title}>
        <Input value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} required maxLength={120} placeholder={t('internships.team.opportunity_title_placeholder')} autoFocus />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('internships.team.opportunity_period')} error={form.errors.period}>
          <Input value={form.data.period} onChange={(e) => form.setData('period', e.target.value)} maxLength={120} placeholder={t('internships.team.opportunity_period_placeholder')} />
        </Field>
        <Field label={t('internships.team.opportunity_map')} hint={t('internships.team.opportunity_map_hint')} error={form.errors.map_id}>
          <Select value={form.data.map_id} onChange={(e) => form.setData('map_id', e.target.value)}>
            <option value="">{t('internships.team.opportunity_no_map')}</option>
            {maps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={t('internships.team.opportunity_description')} error={form.errors.description}>
        <Textarea rows={3} value={form.data.description} onChange={(e) => form.setData('description', e.target.value)} maxLength={2000} placeholder={t('internships.team.opportunity_description_placeholder')} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-loam-700">
        <input type="checkbox" className="h-4 w-4 accent-leaf-600" checked={form.data.active} onChange={(e) => form.setData('active', e.target.checked)} />
        {t('internships.team.opportunity_active')}
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={form.processing}>{t('common.save')}</Button>
        <Button variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
      </div>
    </form>
  )
}
