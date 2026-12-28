import { router } from '@inertiajs/react'
import { Gift } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { t } from '@/lib/i18n'
import { formatDate } from '@/lib/money'
import type { AdminUserRow, PlanKey } from '@/types/admin'

const GIFT_PLANS: Exclude<PlanKey, 'free'>[] = ['yearly', 'atelier', 'bureau']
const today = () => new Date().toISOString().slice(0, 10)
// Billing::PlanGift::DURATIONS_IN_MONTHS, or a chosen last day ('date').
const DURATIONS = ['1', '3', '6', '12'] as const
type Duration = typeof DURATIONS[number] | 'date'

/** How long the gift lasts: a number of months, or until a chosen day. */
interface GiftTerms { plan: string; duration: Duration; endsOn: string; message: string; notify: boolean }
const initialTerms: GiftTerms = { plan: 'yearly', duration: '3', endsOn: '', message: '', notify: true }

/** The params Admin::PlanGiftsController reads. */
function giftParams(terms: GiftTerms) {
  return {
    plan_key: terms.plan,
    ...(terms.duration === 'date' ? { ends_on: terms.endsOn } : { months: terms.duration }),
    notify: terms.notify ? '1' : '0',
    message: terms.notify ? terms.message : '',
  }
}

/** The last day of the gift, for the confirmation of a bulk gift. */
function lastDay(terms: GiftTerms) {
  if (terms.duration === 'date') return terms.endsOn
  const end = new Date()
  end.setMonth(end.getMonth() + Number(terms.duration))
  end.setDate(end.getDate() - 1)
  return end.toISOString().slice(0, 10)
}

function DurationSelect({ value, onChange }: { value: Duration; onChange: (duration: Duration) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as Duration)} aria-label={t('admin.plan_gifts.duration')}>
      {DURATIONS.map((months) => <option key={months} value={months}>{t('admin.plan_gifts.months', { count: Number(months) })}</option>)}
      <option value="date">{t('admin.plan_gifts.until_date')}</option>
    </Select>
  )
}

/** Duration, end date when chosen, the e-mail and the admin's word. */
function GiftFields({ terms, set }: { terms: GiftTerms; set: (patch: Partial<GiftTerms>) => void }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <Field label={t('admin.plan_gifts.plan')}><PlanSelect value={terms.plan} onChange={(plan) => set({ plan })} /></Field>
        <Field label={t('admin.plan_gifts.duration')}><DurationSelect value={terms.duration} onChange={(duration) => set({ duration })} /></Field>
        {terms.duration === 'date' && (
          <Field label={t('admin.plan_gifts.until')}>
            <Input type="date" required min={today()} value={terms.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
          </Field>
        )}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm text-loam-700">
        <input type="checkbox" checked={terms.notify} onChange={(e) => set({ notify: e.target.checked })} />
        {t('admin.plan_gifts.notify')}
      </label>
      {terms.notify && (
        <Field label={t('admin.plan_gifts.message')} hint={t('admin.plan_gifts.message_hint')} className="mt-3">
          <Textarea rows={2} maxLength={1000} value={terms.message} onChange={(e) => set({ message: e.target.value })} />
        </Field>
      )}
    </>
  )
}

function useTerms() {
  const [terms, setTerms] = useState<GiftTerms>(initialTerms)
  return [terms, (patch: Partial<GiftTerms>) => setTerms((current) => ({ ...current, ...patch }))] as const
}

function PlanSelect({ value, onChange }: { value: string; onChange: (plan: string) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('admin.plan_gifts.plan')}>
      {GIFT_PLANS.map((plan) => <option key={plan} value={plan}>{t(`billing.plans.${plan}.name`)}</option>)}
    </Select>
  )
}

/** « Offrir une formule » to one account, or the running gift and « Reprendre ». */
export function PlanGift({ user }: { user: AdminUserRow }) {
  const [open, setOpen] = useState(false)

  if (user.gift) {
    const revoke = () => {
      if (!window.confirm(t('admin.plan_gifts.confirm_revoke', { name: user.name }))) return
      router.post(`/admin/plan-gifts/${user.gift!.id}/revoke`, {}, { preserveScroll: true })
    }
    return (
      <span className="flex flex-wrap items-center gap-1.5 text-sm text-leaf-800">
        <Gift className="h-4 w-4" aria-hidden />
        {t('admin.plan_gifts.gifted_until', { date: formatDate(user.gift.endsAt) })}
        <button type="button" onClick={revoke} className="text-prune-700 hover:underline">{t('admin.plan_gifts.revoke')}</button>
      </span>
    )
  }

  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} title={t('admin.plan_gifts.give')} aria-label={t('admin.plan_gifts.give')}>
        <Gift className="h-4 w-4" aria-hidden />
      </Button>
    )
  }
  return <PlanGiftForm user={user} onClose={() => setOpen(false)} />
}

/** The plan and how long to give one account; onClose once given or cancelled. */
export function PlanGiftForm({ user, onClose, className }: { user: AdminUserRow; onClose: () => void; className?: string }) {
  const [terms, set] = useTerms()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    router.post(`/admin/users/${user.id}/plan-gifts`, giftParams(terms), { preserveScroll: true, onSuccess: onClose })
  }
  return (
    <form onSubmit={submit} className={className}>
      <GiftFields terms={terms} set={set} />
      <div className="mt-3 flex gap-1.5">
        <Button size="sm" type="submit">{t('admin.plan_gifts.submit')}</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>{t('admin.plan_gifts.cancel')}</Button>
      </div>
    </form>
  )
}

/** The same gift to every account created before a date that is on the free plan. */
export function PlanGiftAll() {
  const [terms, set] = useTerms()
  const [before, setBefore] = useState(today())

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const message = t(terms.notify ? 'admin.plan_gifts.bulk.confirm_notify' : 'admin.plan_gifts.bulk.confirm', {
      plan: t(`billing.plans.${terms.plan}.name`), date: formatDate(lastDay(terms)), before: formatDate(before),
    })
    if (!window.confirm(message)) return
    router.post('/admin/plan-gifts', { ...giftParams(terms), created_before: before }, { preserveScroll: true })
  }

  return (
    <Card className="mt-6">
      <h2 className="flex items-center gap-2 text-lg"><Gift className="h-5 w-5 text-leaf-700" aria-hidden />{t('admin.plan_gifts.bulk.title')}</h2>
      <p className="mt-1 text-sm text-loam-500">{t('admin.plan_gifts.bulk.body')}</p>
      <form onSubmit={submit} className="mt-4">
        <GiftFields terms={terms} set={set} />
        <div className="mt-3 grid gap-3 sm:grid-cols-3 sm:items-end">
          <Field label={t('admin.plan_gifts.bulk.created_before')}>
            <Input type="date" required value={before} onChange={(e) => setBefore(e.target.value)} />
          </Field>
          <Button type="submit">{t('admin.plan_gifts.bulk.submit')}</Button>
        </div>
      </form>
    </Card>
  )
}
