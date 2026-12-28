import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Sprout } from 'lucide-react'
import { useEffect } from 'react'
import { ButtonLink } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Sheet } from '@/components/ui/Sheet'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { formatDate, formatEuros, formatHours, readableName } from '@/time_entries/format'
import type { BudgetItem } from '@/time_entries/types'
import { BudgetBar, BudgetLegend } from './BudgetBar'
import { findingLook, findingText } from './findingText'
import { StatusPills } from './ProjectList'
import type { Finding, OverviewProject } from './types'

/**
 * One project, read together: what to talk about, its budget item by item,
 * the invoices to be paid. The arrows (on screen or on the keyboard) go
 * through the projects in the order of the list, as a meeting does.
 */
export function ProjectSheet({ project, findings, order, onOpen, onClose }: { project: OverviewProject | null; findings: Finding[]; order: number[]; onOpen: (id: number) => void; onClose: () => void }) {
  const index = project ? order.indexOf(project.id) : -1
  const previous = index > 0 ? order[index - 1] : null
  const next = index >= 0 && index < order.length - 1 ? order[index + 1] : null

  useEffect(() => {
    if (!project) return
    const go = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return
      const to = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : null
      if (to == null) return
      event.preventDefault()
      onOpen(to)
    }
    document.addEventListener('keydown', go)
    return () => document.removeEventListener('keydown', go)
  }, [project, previous, next, onOpen])

  return (
    <Sheet
      open={project != null} onClose={onClose} title={project?.name ?? ''}
      footer={project && index >= 0 && order.length > 1 ? (
        <div className="flex w-full items-center justify-between">
          <IconButton label={t('financial_overview.detail.previous')} disabled={previous == null} onClick={() => previous != null && onOpen(previous)}><ChevronLeft /></IconButton>
          <span className="text-sm tabular-nums text-loam-600">{t('financial_overview.detail.position', { index: index + 1, total: order.length })}</span>
          <IconButton label={t('financial_overview.detail.next')} disabled={next == null} onClick={() => next != null && onOpen(next)}><ChevronRight /></IconButton>
        </div>
      ) : undefined}
    >
      {project && <Detail project={project} findings={findings.filter((f) => f.mapId === project.id)} />}
    </Sheet>
  )
}

function Detail({ project, findings }: { project: OverviewProject; findings: Finding[] }) {
  const plants = project.items.find((item) => item.key === 'plants')?.plantsLeft
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusPills project={project} />
        {project.lead && <span className="text-sm text-loam-500">· {t('financial_overview.detail.lead', { name: readableName(project.lead.name) })}</span>}
      </div>

      {findings.length > 0 && (
        <ul className="space-y-2">
          {findings.map((finding, i) => {
            const { icon: Icon, tone } = findingLook[finding.type]
            return (
              <li key={i} className="flex gap-2.5 text-loam-800">
                <Icon aria-hidden className={clsx('mt-1 h-4 w-4 shrink-0', tone === 'clay' ? 'text-clay-600' : tone === 'leaf' ? 'text-leaf-600' : 'text-humus-600')} />
                <span>{findingText(finding)}</span>
              </li>
            )
          })}
        </ul>
      )}

      <section>
        <p className="font-serif text-3xl font-semibold leading-none text-prune-800">
          {project.budgetCents != null ? formatEuros(project.budgetCents, true) : t('financial_overview.projects.no_budget')}
        </p>
        <BudgetBar project={project} className="mb-2 mt-3 h-3" />
        <BudgetLegend />
        <dl className="mt-4 grid grid-cols-2 gap-3">
          <Figure label={t('financial_overview.projects.columns.left')} value={project.leftToInvoiceCents == null ? '—' : formatEuros(project.leftToInvoiceCents, true)} />
          <Figure label={t('financial_overview.projects.columns.unpaid')} value={formatEuros(project.unpaidCents, true)} />
          <Figure label={t('financial_overview.projects.columns.hours')} value={formatHours(project.hours)} />
          <Figure
            label={t('financial_overview.projects.columns.hourly')} value={project.hourly ? formatEuros(project.hourly.cents, true) : '—'}
            note={project.hourly && !project.hourly.final ? t('financial_overview.projects.provisional') : undefined}
          />
        </dl>
      </section>

      <section>
        <h3 className="font-serif text-lg font-semibold text-prune-800">{t('financial_overview.detail.items')}</h3>
        <ul className="mt-1 divide-y divide-loam-900/10">{project.items.map((item) => <Item key={item.key} item={item} />)}</ul>
      </section>

      {project.unpaidInvoices.length > 0 && (
        <section>
          <h3 className="font-serif text-lg font-semibold text-prune-800">{t('financial_overview.detail.unpaid')}</h3>
          <ul className="mt-1 divide-y divide-loam-900/10">
            {project.unpaidInvoices.map((invoice) => (
              <li key={invoice.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-loam-700">{t('financial_overview.detail.unpaid_line', { number: invoice.number, date: formatDate(invoice.issuedOn) })}</span>
                <span className="shrink-0 font-semibold tabular-nums text-loam-900">{formatEuros(invoice.amountCents, true)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <ButtonLink href={`/maps/${project.id}/time_entries`} size="sm">{t('financial_overview.detail.open_time')}</ButtonLink>
        {plants && plants.cents > 0 && !project.closed && !project.archived && (
          <ButtonLink href={`/maps/${project.id}/implementation`} variant="secondary" size="sm"><Sprout className="h-4 w-4" aria-hidden />{t('financial_overview.detail.open_planting')}</ButtonLink>
        )}
      </div>
    </div>
  )
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-loam-900/10">
      <dt className="text-sm text-loam-600">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold text-loam-900">{value}{note && <span className="ml-1.5 text-sm font-normal text-loam-500">{note}</span>}</dd>
    </div>
  )
}

/** One of the four items: invoiced against its budget, then what was done for it. */
function Item({ item }: { item: BudgetItem }) {
  const invoiced = formatEuros(item.invoicedCents, true)
  const planned = !!item.budgetCents || item.invoicedCents > 0
  const done = [
    item.hours && item.hours.done > 0
      ? item.hours.envelope != null
        ? t('financial_overview.detail.hours_of', { done: formatHours(item.hours.done), envelope: formatHours(item.hours.envelope) })
        : t('financial_overview.detail.hours', { done: formatHours(item.hours.done) })
      : null,
    item.spentCents ? t('financial_overview.detail.spent', { amount: formatEuros(item.spentCents, true) }) : null,
  ].filter(Boolean)
  return (
    <li className="py-2.5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium text-loam-900">{t(`time_entries.budget.items.${item.key}`)}</span>
        <span className={clsx('text-sm tabular-nums', planned ? 'text-loam-700' : 'text-loam-500')}>
          {item.budgetCents ? tf('financial_overview.detail.invoiced_of', { invoiced, budget: formatEuros(item.budgetCents, true) })
            : item.invoicedCents > 0 ? tf('financial_overview.detail.invoiced_only', { invoiced }) : t('financial_overview.detail.not_planned')}
        </span>
      </p>
      {done.length > 0 && <p className={clsx('text-sm', item.overBudget ? 'text-clay-700' : 'text-loam-600')}>{done.join(' · ')}</p>}
    </li>
  )
}
