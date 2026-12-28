import clsx from 'clsx'
import { t } from '@/lib/i18n'
import { formatEuros } from '@/time_entries/format'
import type { OverviewProject } from './types'

/** Paid, sent and still to invoice: the same three colours everywhere on the page. */
export const PAID = 'bg-prune-600'
export const SENT = 'bg-humus-500'
const LEFT = 'bg-loam-200'

/** A project's budget as one bar: paid, invoiced and not paid yet, left to invoice. */
export function BudgetBar({ project, className }: { project: OverviewProject; className?: string }) {
  const left = project.leftToInvoiceCents ?? 0
  const total = project.paidCents + project.unpaidCents + left
  if (total === 0) return null
  const parts = [[project.paidCents, PAID], [project.unpaidCents, SENT], [left, LEFT]] as const
  const label = t('financial_overview.projects.bar', { paid: formatEuros(project.paidCents, true), unpaid: formatEuros(project.unpaidCents, true), left: formatEuros(left, true) })
  return (
    <div role="img" aria-label={label} title={label} className={clsx('flex h-2 gap-0.5 overflow-hidden rounded-full', className)}>
      {parts.map(([cents, color]) => cents > 0 && <span key={color} className={color} style={{ width: `${(cents / total) * 100}%` }} />)}
    </div>
  )
}

export function BudgetLegend() {
  const entries = [[PAID, 'paid'], [SENT, 'sent'], [LEFT, 'left']] as const
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-loam-600">
      {entries.map(([color, key]) => (
        <li key={key} className="inline-flex items-center gap-1.5"><span aria-hidden className={clsx('h-2.5 w-2.5 rounded-sm', color)} />{t(`financial_overview.projects.${key}`)}</li>
      ))}
    </ul>
  )
}
