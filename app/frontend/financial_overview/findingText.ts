import { CalendarClock, CircleAlert, Clock, FileClock, FilePlus2, Gauge, Scale, Sprout, Wallet, type LucideIcon } from 'lucide-react'
import { tf } from '@/lib/content'
import { formatNumber } from '@/lib/i18n'
import { formatEuros, formatHours } from '@/time_entries/format'
import type { PillTone } from '@/components/ui/Pill'
import type { Finding, FindingType } from './types'

/** clay: money at risk; humus: to do or to watch; leaf: something to go and plant. */
export const findingLook: Record<FindingType, { icon: LucideIcon; tone: PillTone }> = {
  unpaid_late: { icon: FileClock, tone: 'clay' },
  ready_to_invoice: { icon: FilePlus2, tone: 'humus' },
  step_late: { icon: CalendarClock, tone: 'humus' },
  over_spent: { icon: Wallet, tone: 'clay' },
  over_hours: { icon: Clock, tone: 'clay' },
  over_invoiced: { icon: CircleAlert, tone: 'humus' },
  no_budget: { icon: Scale, tone: 'humus' },
  near_envelope: { icon: Gauge, tone: 'humus' },
  low_hourly: { icon: Clock, tone: 'neutral' },
  plants_left: { icon: Sprout, tone: 'leaf' },
}

/** The finding as one sentence. */
export function findingText(finding: Finding): string {
  const amount = formatEuros(finding.amountCents ?? 0, true)
  const item = finding.item ? tf(`time_entries.budget.items.${finding.item}`) : ''
  const hours = formatHours(finding.hours ?? 0)
  switch (finding.type) {
    case 'unpaid_late': return tf('financial_overview.findings.unpaid_late', { count: finding.count ?? 1, number: finding.number ?? '', amount, days: finding.days ?? 0 })
    case 'ready_to_invoice':
      if (finding.reason === 'completed') return tf('financial_overview.findings.ready_completed', { amount })
      if (finding.reason === 'design_over') return tf('financial_overview.findings.ready_design_over', { amount })
      if (finding.reason === 'step_done') return tf('financial_overview.findings.ready_step_done', { amount })
      return tf('financial_overview.findings.ready_bought', { amount })
    case 'step_late': return tf('financial_overview.findings.step_late', { count: finding.count ?? 1, title: finding.title ?? '', days: finding.days ?? 0, amount })
    case 'over_spent': return tf('financial_overview.findings.over_spent', { item, amount })
    case 'over_hours': return tf('financial_overview.findings.over_hours', { item, hours })
    case 'over_invoiced': return tf('financial_overview.findings.over_invoiced', { item, amount })
    case 'no_budget': return tf('financial_overview.findings.no_budget')
    case 'near_envelope': return tf('financial_overview.findings.near_envelope', { item, pct: finding.pct ?? 0, hours })
    case 'low_hourly': return tf('financial_overview.findings.low_hourly', { amount: formatEuros(finding.hourlyCents ?? 0, true), average: formatEuros(finding.averageCents ?? 0, true) })
    case 'plants_left': return finding.count
      ? tf('financial_overview.findings.plants_left', { amount, count: formatNumber(finding.count) })
      : tf('financial_overview.findings.plants_left_plain', { amount })
  }
}
