import { Head, Link, router, useForm, usePage } from '@inertiajs/react'
import { type ReactNode, useRef, useState } from 'react'
import { Bell, Briefcase, Camera, CreditCard, KeyRound, LogOut, Mail, Receipt, Smartphone, Snowflake, Sprout, Sparkles, Trash2, Video } from 'lucide-react'
import { HelpButton } from '@/components/help/HelpButton'
import { DocumentThemeLink } from '@/components/documents/DocumentThemeLink'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { formatDate } from '@/lib/money'
import { TeamsCard } from '@/teams/TeamsCard'
import type { AccountData, AccountKind, NotificationPreferences } from '@/types/billing'

export default function AccountShow({ account }: { account: AccountData }) {
  const form = useForm({ name: account.name ?? '' })
  const maps = account.maxMaps < 1000
    ? t('account.maps', { used: account.ownedMaps, max: account.maxMaps })
    : t('account.maps_unlimited', { used: account.ownedMaps })
  const planName = t(`account.plan_names.${account.plan}`)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Head title={t('account.title')} />
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl">{t('account.title')}</h1>
        <ButtonLink href="/session" method="delete" variant="secondary" size="sm">
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {t('nav.sign_out')}
        </ButtonLink>
      </div>

      <Card>
        <h2 className="text-base">{t('account.profile')}</h2>
        <AvatarPicker account={account}>
          <p className="truncate font-medium text-loam-900">{account.name ?? account.email}</p>
          <p>{t('account.member_since', { date: formatDate(account.signedUpAt) })}</p>
          {account.googleLinked && <p>{t('account.google')}</p>}
          {account.appleLinked && <p>{t('account.apple')}</p>}
        </AvatarPicker>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            form.transform((data) => ({ user: { name: data.name } }))
            form.patch('/account', { preserveScroll: true })
          }}
          className="mt-6 space-y-4"
        >
          <Field label={t('account.name')} hint={t('account.name_hint')} error={form.errors.name}>
            <Input value={form.data.name} onChange={(event) => form.setData('name', event.target.value)} autoComplete="name" maxLength={120} />
          </Field>
          <Field label={t('account.email')} hint={t('account.email_hint')}>
            <Input value={account.email} readOnly disabled />
          </Field>
          <Button type="submit" disabled={form.processing || !form.isDirty}>{t('account.save')}</Button>
        </form>
        <div className="mt-6 border-t border-loam-100 pt-4">
          <h3 className="font-sans text-sm font-semibold text-loam-900">{t('languages.label')}</h3>
          <LanguageSwitch className="mt-2" />
        </div>
        <div id="catalogue" className="mt-6 scroll-mt-20 border-t border-loam-100 pt-4">
          <Switch
            checked={account.creditedInCatalogue}
            onChange={(shown) => router.patch('/account', { user: { credited_in_catalogue: shown } }, { preserveScroll: true })}
            label={t('plant_page.credit.label')}
            hint={t('plant_page.credit.hint')}
          />
        </div>
      </Card>

      <AccountKindCard kind={account.accountKind} />

      {account.accountKind === 'professional' && (
        <DocumentThemeLink href="/account/charte" />
      )}
      {(account.accountKind === 'professional' || account.vatNumber) && <VatNumberCard vatNumber={account.vatNumber} />}

      <PasswordCard hasPassword={account.hasPassword} />

      <NotificationsCard initial={account.notifications} />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base"><CreditCard className="h-4 w-4 text-leaf-500" aria-hidden="true" />{t('account.plan')}</h2>
            <p className="mt-3 text-lg font-semibold text-loam-900">{planName}</p>
            <p className="mt-1 text-sm text-loam-500">
              {account.planEndsAt ? `${t('account.plan_until', { date: formatDate(account.planEndsAt) })} · ` : ''}
              {maps}
            </p>
            {account.personalMaps !== null && (
              <p className="mt-1 text-sm text-loam-500">{t('team_billing.personal_maps', { used: account.personalMaps.used, max: account.personalMaps.max })}</p>
            )}
          </div>
          <ButtonLink href="/billing" variant="secondary">{t('account.manage_plan')}</ButtonLink>
        </div>
      </Card>

      <TeamsCard />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-xl flex-1">
            <h2 className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-prune-500" aria-hidden="true" />{t('account.ai_title')}</h2>
            <p className="mt-2 text-sm text-loam-600">{t('account.ai_body')}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <HelpButton slug="connecter-son-ia" />
            <Link href="/account/ai" className="inline-flex items-center justify-center rounded-lg bg-prune-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-prune-700">
              {t('account.ai_link')}
            </Link>
          </div>
        </div>
      </Card>

      {account.replay.enabled && <ReplayCard replay={account.replay} />}

      <Card className="border border-clay-100">
        <h2 className="flex items-center gap-2 text-base"><Trash2 className="h-4 w-4 text-clay-500" aria-hidden="true" />{t('account.danger_title')}</h2>
        <p className="mt-2 text-sm text-loam-600">{t('account.danger_body')}</p>
        <Button
          variant="secondary"
          className="mt-4 text-clay-700"
          onClick={() => {
            if (window.confirm(t('account.delete_confirm'))) router.post('/account/deletion_request', {}, { preserveScroll: true })
          }}
        >
          {t('account.delete_request')}
        </Button>
      </Card>
    </div>
  )
}

// « Notifications »: where a discussion message reaches me, for all my maps
// (Michael, 2026-11-04). Each map then says how much, with the bell of its
// discussion. Reached from the header's bell (#notifications).
function NotificationsCard({ initial }: { initial: NotificationPreferences }) {
  const [prefs, setPrefs] = useState(initial)
  const rows = [
    { key: 'app', icon: Bell, hint: t('notifications.preferences.app_hint') },
    { key: 'email', icon: Mail, hint: t('notifications.preferences.email_hint') },
    { key: 'push', icon: Smartphone, hint: `${t('notifications.preferences.push_hint')} ${t('notifications.preferences.phones', { count: prefs.phones })}` },
  ] as const

  async function change(key: 'app' | 'email' | 'push', value: boolean) {
    const before = prefs
    setPrefs({ ...prefs, [key]: value })
    try {
      setPrefs(await api<NotificationPreferences>('/notification_preference', { method: 'PATCH', body: { [key]: value } }))
      toast(t('notifications.preferences.saved'), { tone: 'success' })
    } catch {
      setPrefs(before)
      toast(t('notifications.preferences.error'), { tone: 'error' })
    }
  }

  async function stopFrost(mapId: number) {
    try {
      await api(`/maps/${mapId}/frost_alert`, { method: 'DELETE' })
      setPrefs((p) => ({ ...p, frostAlerts: (p.frostAlerts ?? []).filter((x) => x.mapId !== mapId) }))
      toast(t('climate.frost_alert.stopped'), { tone: 'success' })
    } catch {
      toast(t('notifications.preferences.error'), { tone: 'error' })
    }
  }

  return (
    <section id="notifications" className="scroll-mt-20">
    <Card>
      <h2 className="flex items-center gap-2 text-base"><Bell className="h-4 w-4 text-prune-500" aria-hidden="true" />{t('notifications.preferences.title')}</h2>
      <p className="mt-2 max-w-xl text-sm text-loam-600">{t('notifications.preferences.intro')}</p>
      <ul className="mt-4 divide-y divide-dashed divide-loam-200">
        {rows.map(({ key, icon: Icon, hint }) => (
          <li key={key}>
            <label className="flex cursor-pointer items-start gap-3 py-3">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-loam-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-loam-900">{t(`notifications.preferences.${key}`)}</span>
                <span className="block text-sm text-loam-500">{hint}</span>
              </span>
              <input
                type="checkbox"
                className="mt-0.5 h-5 w-5 shrink-0 rounded border-loam-300 text-prune-600"
                checked={prefs[key]}
                onChange={(event) => void change(key, event.target.checked)}
              />
            </label>
          </li>
        ))}
      </ul>
      <h3 className="mt-5 flex items-center gap-2 text-sm font-semibold text-loam-900"><Snowflake className="h-4 w-4 text-loam-400" aria-hidden="true" />{t('climate.frost_alert.account_title')}</h3>
      {(prefs.frostAlerts ?? []).length === 0 ? (
        <p className="mt-1 text-sm text-loam-500">{t('climate.frost_alert.account_empty')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-dashed divide-loam-200">
          {(prefs.frostAlerts ?? []).map((alert) => (
            <li key={alert.mapId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <a href={`/maps/${alert.mapId}`} className="min-w-0 flex-1 truncate text-sm font-medium text-loam-900 hover:text-prune-700">{alert.mapName}</a>
              <span className="text-sm text-loam-500">{t('climate.frost_alert.days', { count: alert.daysAhead })}</span>
              <Button variant="ghost" size="sm" onClick={() => void stopFrost(alert.mapId)}>{t('climate.frost_alert.stop')}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </section>
  )
}

// « Aider à améliorer Terranova »: the answer to the beta's question (may
// Sentry record my first sessions?), changed here at any time.
function ReplayCard({ replay }: { replay: AccountData['replay'] }) {
  const [busy, setBusy] = useState(false)
  const on = replay.consent === true

  async function change(consent: boolean) {
    setBusy(true)
    try {
      await api('/account/replay_consent', { method: 'PATCH', body: { consent } })
      router.reload({ only: ['account', 'sessionReplay'] })
      toast(t(consent ? 'first_hour.consent.thanks_yes' : 'first_hour.consent.thanks_no'), { tone: 'success' })
    } catch {
      toast(t('first_hour.consent.error'), { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-xl flex-1">
          <h2 className="flex items-center gap-2 text-base"><Video className="h-4 w-4 text-prune-500" aria-hidden="true" />{t('first_hour.account.title')}</h2>
          <p className="mt-2 text-sm text-loam-600">
            {on ? t('first_hour.account.on', { count: replay.perUser }) : t('first_hour.account.off')}
            {on && ` ${t('first_hour.account.recorded', { count: replay.sessions, max: replay.perUser })}`}
          </p>
          <p className="mt-2 text-sm text-loam-500">{t('first_hour.account.erase')}</p>
        </div>
        <Button variant={on ? 'secondary' : 'primary'} size="sm" className="shrink-0" disabled={busy} onClick={() => void change(!on)}>
          {on ? t('first_hour.account.stop') : t('first_hour.account.allow')}
        </Button>
      </div>
    </Card>
  )
}

// The picture shown next to my name everywhere: tap it (or the button) to
// choose one; HEIC from an iPhone is converted on the server.
function AvatarPicker({ account, children }: { account: AccountData; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const error = (usePage().props.errors as unknown as Record<string, string> | undefined)?.avatar
  const upload = (file: File) => {
    setBusy(true)
    router.post('/account/avatar', { _method: 'patch', user: { avatar: file } }, {
      forceFormData: true, preserveScroll: true, onFinish: () => setBusy(false),
    })
  }

  return (
    <div className="mt-4 flex items-start gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600"
        aria-label={account.avatarUrl ? t('account.avatar.change') : t('account.avatar.choose')}
      >
        {account.avatarUrl ? (
          <img src={account.avatarUrl} alt="" className="h-16 w-16 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid h-16 w-16 place-items-center rounded-full bg-prune-100 text-xl font-semibold text-prune-700" aria-hidden="true">
            {(account.name ?? account.email).slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full bg-white text-prune-700 shadow ring-1 ring-loam-200 group-hover:bg-prune-50" aria-hidden="true">
          <Camera className="h-4 w-4" />
        </span>
      </button>
      <div className="min-w-0 flex-1 text-sm text-loam-500">
        {children}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? t('account.avatar.uploading') : account.avatarUrl ? t('account.avatar.change') : t('account.avatar.choose')}
          </Button>
          {account.hasOwnAvatar && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => router.delete('/account/avatar', { preserveScroll: true })}>
              {t('account.avatar.remove')}
            </Button>
          )}
        </div>
        <p className={error ? 'mt-1.5 text-clay-700' : 'mt-1.5'}>{error ?? t('account.avatar.hint')}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) upload(file)
        }}
      />
    </div>
  )
}

// Own place or clients: what the welcome page asked, changeable here.
function AccountKindCard({ kind }: { kind: AccountKind | null }) {
  const other: AccountKind = kind === 'professional' ? 'individual' : 'professional'
  const Icon = kind === 'professional' ? Briefcase : Sprout

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base"><Icon className="h-4 w-4 text-leaf-500" aria-hidden="true" />{t('account.kind.title')}</h2>
          <p className="mt-3 text-lg font-semibold text-loam-900">{kind ? t(`account.kind.${kind}`) : t('account.kind.none')}</p>
          {kind && <p className="mt-1 text-sm text-loam-500">{t(`account.kind.${kind}_hint`)}</p>}
        </div>
        <Button
          variant="secondary"
          onClick={() => router.patch('/account', { user: { account_kind: other } }, { preserveScroll: true })}
        >
          {t(`account.kind.change_to_${other}`)}
        </Button>
      </div>
    </Card>
  )
}

// The VAT (BCE) number: printed on every invoice, and what lets a business
// elsewhere in the EU pay without VAT (reverse charge).
function VatNumberCard({ vatNumber }: { vatNumber: string | null }) {
  const form = useForm({ vat_number: vatNumber ?? '' })
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base"><Receipt className="h-4 w-4 text-leaf-500" aria-hidden="true" />{t('billing.vat_number.title')}</h2>
      <p className="mt-2 text-sm text-loam-600">{t('billing.vat_number.intro')}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          form.transform((data) => ({ user: { vat_number: data.vat_number } }))
          form.patch('/account', { preserveScroll: true })
        }}
        className="mt-4 space-y-4"
      >
        <Field label={t('billing.vat_number.label')} hint={t('billing.vat_number.hint')} error={form.errors.vat_number}>
          <Input value={form.data.vat_number} onChange={(event) => form.setData('vat_number', event.target.value)} placeholder="BE 0123.456.789" autoComplete="off" maxLength={20} />
        </Field>
        <Button type="submit" disabled={form.processing || !form.isDirty}>{t('account.save')}</Button>
      </form>
    </Card>
  )
}

// The optional password: chosen freely the first time, the current one is
// asked to change or remove it.
function PasswordCard({ hasPassword }: { hasPassword: boolean }) {
  const form = useForm({ current_password: '', password: '', password_confirmation: '' })
  const submit = (method: 'patch' | 'delete') => {
    form.transform((data) => ({ user: data }))
    form.submit(method, '/account/password', { preserveScroll: true, onSuccess: () => form.reset() })
  }

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4 text-prune-500" aria-hidden="true" />{t('account.password.title')}</h2>
      <p className="mt-2 text-sm text-loam-600">{hasPassword ? t('account.password.set') : t('account.password.none')}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit('patch')
        }}
        className="mt-4 max-w-sm space-y-4"
      >
        {/* For password managers: the account this password belongs to. */}
        <input type="hidden" autoComplete="username" />
        {hasPassword && (
          <Field label={t('account.password.current')} error={form.errors.current_password}>
            <Input type="password" autoComplete="current-password" required value={form.data.current_password} onChange={(event) => form.setData('current_password', event.target.value)} />
          </Field>
        )}
        <Field label={t('account.password.new')} hint={t('account.password.new_hint')} error={form.errors.password}>
          <Input type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={form.data.password} onChange={(event) => form.setData('password', event.target.value)} />
        </Field>
        <Field label={t('account.password.confirmation')} error={form.errors.password_confirmation}>
          <Input type="password" autoComplete="new-password" required value={form.data.password_confirmation} onChange={(event) => form.setData('password_confirmation', event.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={form.processing}>{hasPassword ? t('account.password.change') : t('account.password.choose')}</Button>
          {hasPassword && (
            <Button
              variant="secondary"
              disabled={form.processing || !form.data.current_password}
              onClick={() => {
                if (window.confirm(t('account.password.remove_confirm'))) submit('delete')
              }}
            >
              {t('account.password.remove')}
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}
