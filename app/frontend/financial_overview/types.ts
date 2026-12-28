import type { BudgetItem, BudgetItemKey } from '@/time_entries/types'
import type { BoardPhase, StepKind } from '@/types/teamBoard'

/** What a page covers: my own projects (`id` null) or one of my teams. */
export type Scope = { id: number | null; name: string | null }

export type FindingType =
  | 'unpaid_late' | 'ready_to_invoice' | 'step_late' | 'over_spent' | 'over_hours' | 'over_invoiced'
  | 'no_budget' | 'near_envelope' | 'low_hourly' | 'plants_left'

/** Something worth talking about, on one project (FinancialOverview::Project#findings). */
export type Finding = {
  type: FindingType
  mapId: number
  name: string
  item?: BudgetItemKey
  amountCents?: number
  hours?: number
  days?: number
  count?: number | null
  number?: string
  pct?: number
  reason?: 'design_over' | 'completed' | 'step_done' | 'bought'
  hourlyCents?: number
  averageCents?: number
  /** step_late: the season step whose end has passed. */
  title?: string
  stepId?: number
}

export type OverviewProject = {
  id: number
  name: string
  phase: BoardPhase
  closed: boolean
  archived: boolean
  onHold: boolean
  /** Over, everything invoiced and paid. */
  done: boolean
  lead: { id: number; name: string } | null
  items: BudgetItem[]
  budgetCents: number | null
  invoicedCents: number
  paidCents: number
  unpaidCents: number
  leftToInvoiceCents: number | null
  readyToInvoiceCents: number
  spentCents: number
  hours: number
  /** What an hour of design is worth; it moves until the design is over (`final`). */
  hourly: { cents: number; final: boolean } | null
  unpaidInvoices: { id: number; number: string; issuedOn: string; amountCents: number; days: number }[]
}

export type OverviewMonth = { month: string; paidCents: number; unpaidCents: number; spentCents: number }
export type OverviewYear = { year: number; invoicedCents: number; spentCents: number; hours: number }
export type PendingOffer = { mapId: number; name: string; version: string; savedOn: string; amountCents: number | null }

/** An amount a season step brings in when it ends (FinancialOverview::Forecast). */
export type ForecastEntry = {
  stepId: number
  mapId: number
  name: string
  title: string
  kind: StepKind
  endsOn: string
  done: boolean
  /** Its end has passed and it is not ticked. */
  late: boolean
  /** An offer not signed yet: never added to the signed amounts. */
  pencilled: boolean
  amountCents: number
  invoiceOn: string
  paymentOn: string
}
export type Forecast = {
  paymentDays: number
  months: { month: string; signedCents: number; pencilledCents: number; receivedSentCents: number; receivedSignedCents: number; receivedPencilledCents: number }[]
  totals: { signedCents: number; pencilledCents: number; laterCents: number; laterPencilledCents: number }
  entries: ForecastEntry[]
  /** Projects under way with money left that no step dates. */
  undated: { mapId: number; name: string; amountCents: number }[]
}

export type Overview = {
  today: string
  totals: {
    leftToInvoiceCents: number
    readyToInvoiceCents: number
    unpaidCents: number
    unpaidCount: number
    oldestUnpaidDays: number | null
    pendingOffersCents: number
    pendingOffersCount: number
    averageHourlyCents: number | null
  }
  findings: Finding[]
  projects: OverviewProject[]
  /** Followed projects with nothing noted yet. */
  quiet: { id: number; name: string }[]
  pendingOffers: PendingOffer[]
  forecast: Forecast
  months: OverviewMonth[]
  years: OverviewYear[]
  ownHours: { minutes: number; km: number; recipients: number } | null
}
