import { Head, Link, router, useForm } from '@inertiajs/react'
import clsx from 'clsx'
import { CalendarDays, Check, MapPin, Search, Sprout } from 'lucide-react'
import { useState } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { Pill } from '@/components/ui/Pill'
import { confirmAction } from '@/components/ui/confirm'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import type { InternshipPageProps, OwnCandidacy, PublicOpportunity } from '@/types/internships'

const dateFormat = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * A team's public internship page (« Stagiaires », /internships/:slug): what
 * the team offers, and the form where one says one would like to join as an
 * intern. An internship here starts outside, on a real place: the form asks
 * first where one lives and when one can come on site.
 */
export default function InternshipPage(props: InternshipPageProps) {
  const { team, live, intro, opportunities, candidacy } = props
  const [editing, setEditing] = useState(false)

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-10 sm:py-14">
      <Head title={t('internships.public.page_title', { team: team.name })} />

      <header className="space-y-4">
        {team.logoUrl && <img src={team.logoUrl} alt="" className="h-14 w-auto" />}
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-leaf-700">
          <Sprout className="h-4 w-4" aria-hidden />{t('internships.public.eyebrow')}
        </p>
        <h1 className="font-serif text-4xl leading-tight text-loam-900 sm:text-5xl">{t('internships.public.title', { team: team.name })}</h1>
        <p className="whitespace-pre-line text-lg text-loam-700">{intro || t('internships.public.default_intro', { team: team.name })}</p>
        <HandNote arrow="down" tone="leaf">{t('internships.public.hand_note')}</HandNote>
      </header>

      {!live ? (
        <div className="rounded-2xl border border-dashed border-loam-300 season-paper px-6 py-10 text-center">
          <h2 className="font-serif text-2xl text-loam-900">{t('internships.public.closed_title')}</h2>
          <p className="mx-auto mt-2 max-w-md text-loam-600">{t('internships.public.closed_body', { team: team.name })}</p>
        </div>
      ) : (
        <>
          {opportunities.length > 0 && (
            <section aria-labelledby="opportunities" className="space-y-4">
              <h2 id="opportunities" className="font-serif text-3xl text-loam-900">{t('internships.public.opportunities_title')}</h2>
              <ul className="space-y-3">
                {opportunities.map((o) => <OpportunityCard key={o.id} opportunity={o} />)}
              </ul>
            </section>
          )}

          <section id="form" aria-labelledby="form-title" className="scroll-mt-24 space-y-4 rounded-2xl bg-loam-50 p-5 ring-1 ring-loam-900/10 sm:p-8">
            <h2 id="form-title" className="font-serif text-3xl text-loam-900">{t('internships.public.form_title')}</h2>
            {!props.signedIn ? (
              <SignInFirst slug={team.slug} />
            ) : props.member ? (
              <p className="text-loam-700">{t('internships.public.member', { team: team.name })}</p>
            ) : candidacy && !editing ? (
              <Registered candidacy={candidacy} team={team} opportunities={opportunities} onEdit={() => setEditing(true)} />
            ) : (
              <CandidacyForm {...props} onDone={() => setEditing(false)} />
            )}
          </section>
        </>
      )}

      <p className="text-sm text-loam-500">
        {t('internships.public.footer')}{' '}
        <Link href="/" className="underline hover:text-prune-700">Semisto Terranova</Link>
      </p>
    </div>
  )
}

function OpportunityCard({ opportunity: o }: { opportunity: PublicOpportunity }) {
  return (
    <li className="rounded-2xl border border-loam-200 season-paper p-5 shadow-[0_1px_0_var(--color-loam-200)]">
      <h3 className="font-serif text-2xl leading-tight text-loam-900">{o.title}</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {o.period && <Pill tone="leaf" icon={<CalendarDays aria-hidden />}>{o.period}</Pill>}
        {o.place?.region && (
          <Pill icon={<MapPin aria-hidden />}>
            {o.place.distanceKm != null
              ? t('internships.public.place_distance', { region: o.place.region, km: o.place.distanceKm })
              : o.place.region}
          </Pill>
        )}
      </div>
      {o.description && <p className="mt-3 whitespace-pre-line text-loam-700">{o.description}</p>}
    </li>
  )
}

function SignInFirst({ slug }: { slug: string }) {
  return (
    <div className="space-y-4">
      <p className="text-loam-700">{t('internships.public.signin_body')}</p>
      <ButtonLink href={`/internships/${slug}/join`} size="lg">{t('internships.public.signin_button')}</ButtonLink>
      <p className="text-sm text-loam-500">{t('internships.public.signin_hint')}</p>
    </div>
  )
}

function Registered({ candidacy, team, opportunities, onEdit }: {
  candidacy: OwnCandidacy; team: InternshipPageProps['team']; opportunities: PublicOpportunity[]; onEdit: () => void
}) {
  const chosen = opportunities.filter((o) => candidacy.opportunityIds.includes(o.id))
  const withdraw = async () => {
    const ok = await confirmAction({
      title: t('internships.public.withdraw_title'),
      body: t('internships.public.withdraw_body', { team: team.name }),
      confirmLabel: t('internships.public.withdraw_confirm'),
      tone: 'danger',
    })
    if (ok) router.delete(`/internships/${team.slug}`, { preserveScroll: true })
  }
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-loam-800">
        <Check className="mt-1 h-5 w-5 shrink-0 text-leaf-600" aria-hidden />
        <span>{t('internships.public.registered', { team: team.name, date: dateFormat.format(new Date(candidacy.createdAt)) })}</span>
      </p>
      {candidacy.status === 'interning' && <Pill tone="leaf">{t('internships.statuses.interning')}</Pill>}
      <dl className="grid gap-3 text-loam-700 sm:grid-cols-2">
        <div><dt className="text-sm font-medium text-loam-500">{t('internships.fields.city')}</dt><dd>{candidacy.city}</dd></div>
        {candidacy.availability && <div><dt className="text-sm font-medium text-loam-500">{t('internships.fields.availability')}</dt><dd className="whitespace-pre-line">{candidacy.availability}</dd></div>}
        {chosen.length > 0 && <div className="sm:col-span-2"><dt className="text-sm font-medium text-loam-500">{t('internships.fields.opportunities')}</dt><dd>{chosen.map((o) => o.title).join(' · ')}</dd></div>}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onEdit}>{t('internships.public.edit')}</Button>
        <Button variant="danger-ghost" onClick={withdraw}>{t('internships.public.withdraw')}</Button>
      </div>
    </div>
  )
}

type GeocodeResult = { label: string; detail?: string | null; lng: number; lat: number }

function CandidacyForm({ team, opportunities, candidacy, prefill, limits, onDone }: InternshipPageProps & { onDone: () => void }) {
  const form = useForm({
    name: candidacy?.name ?? prefill?.name ?? '',
    city: candidacy?.city ?? '',
    latitude: candidacy?.latitude ?? null as number | null,
    longitude: candidacy?.longitude ?? null as number | null,
    availability: candidacy?.availability ?? '',
    presentation: candidacy?.presentation ?? '',
    opportunity_ids: candidacy?.opportunityIds ?? [] as number[],
  })
  const [results, setResults] = useState<GeocodeResult[] | null>(null)
  const [searching, setSearching] = useState(false)

  const search = async () => {
    if (form.data.city.trim().length < 2) return
    setSearching(true)
    try {
      const data = await api<{ results: GeocodeResult[] }>(`/internships/${team.slug}/geocode?q=${encodeURIComponent(form.data.city)}`)
      setResults(data.results)
    } catch {
      setResults([])
    } finally {
      setSearching(false)
    }
  }

  const toggle = (id: number) => form.setData('opportunity_ids', form.data.opportunity_ids.includes(id)
    ? form.data.opportunity_ids.filter((x) => x !== id)
    : [...form.data.opportunity_ids, id])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    form.transform((data) => ({ candidacy: data }))
    const options = { preserveScroll: true, onSuccess: onDone }
    if (candidacy) form.patch(`/internships/${team.slug}`, options)
    else form.post(`/internships/${team.slug}`, options)
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-loam-700">{t('internships.public.form_intro', { team: team.name })}</p>
      <Field label={t('internships.fields.name')} error={form.errors.name}>
        <Input value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} maxLength={120} autoComplete="name" />
      </Field>

      <div className="space-y-2">
        <Field label={t('internships.fields.city')} hint={t('internships.public.city_hint')} error={form.errors.city}>
          <div className="flex gap-2">
            <Input value={form.data.city} required maxLength={limits.city} autoComplete="address-level2"
              onChange={(e) => { form.setData((d) => ({ ...d, city: e.target.value, latitude: null, longitude: null })); setResults(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void search() } }} />
            <Button variant="secondary" onClick={search} disabled={searching || form.data.city.trim().length < 2}>
              <Search className="h-4 w-4" aria-hidden />{t('internships.public.locate')}
            </Button>
          </div>
        </Field>
        {form.data.latitude != null && (
          <p className="flex items-center gap-1.5 text-sm text-leaf-700"><MapPin className="h-4 w-4" aria-hidden />{t('internships.public.located')}</p>
        )}
        {results && form.data.latitude == null && (
          results.length === 0 ? (
            <p className="text-sm text-loam-500">{t('internships.public.no_result')}</p>
          ) : (
            <ul className="space-y-1">
              {results.map((r) => (
                <li key={`${r.lng},${r.lat}`}>
                  <Button variant="ghost" size="sm" className="!justify-start text-left"
                    onClick={() => { form.setData((d) => ({ ...d, city: r.label, latitude: r.lat, longitude: r.lng })); setResults(null) }}>
                    <MapPin className="h-4 w-4" aria-hidden />{r.label}{r.detail ? ` · ${r.detail}` : ''}
                  </Button>
                </li>
              ))}
            </ul>
          )
        )}
      </div>

      <Field label={t('internships.fields.availability')} hint={t('internships.public.availability_hint')} error={form.errors.availability}>
        <Textarea rows={3} value={form.data.availability} maxLength={limits.text} onChange={(e) => form.setData('availability', e.target.value)} />
      </Field>
      <Field label={t('internships.fields.presentation')} hint={t('internships.public.presentation_hint')} error={form.errors.presentation}>
        <Textarea rows={5} value={form.data.presentation} maxLength={limits.text} onChange={(e) => form.setData('presentation', e.target.value)} />
      </Field>

      {opportunities.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-loam-700">{t('internships.public.opportunities_pick')}</legend>
          {opportunities.map((o) => (
            <label key={o.id} className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border bg-white px-4 py-3',
              form.data.opportunity_ids.includes(o.id) ? 'border-leaf-500' : 'border-loam-200')}>
              <input type="checkbox" className="mt-1 h-4 w-4 accent-leaf-600" checked={form.data.opportunity_ids.includes(o.id)} onChange={() => toggle(o.id)} />
              <span><span className="font-medium text-loam-900">{o.title}</span>{o.period && <span className="text-loam-500"> · {o.period}</span>}</span>
            </label>
          ))}
        </fieldset>
      )}

      <p className="text-sm text-loam-500">{t('internships.public.privacy', { team: team.name })}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={form.processing}>{candidacy ? t('common.save') : t('internships.public.submit')}</Button>
        {candidacy && <Button variant="ghost" size="lg" onClick={onDone}>{t('common.cancel')}</Button>}
      </div>
    </form>
  )
}
