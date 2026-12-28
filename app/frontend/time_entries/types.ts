export type Phase = 'commercial' | 'pre_design' | 'design' | 'implementation'
export type Reason = 'offered' | 'travel' | 'other'

export type TimeEntry = {
  id: number
  mapId: number
  mapName?: string
  userId: number
  userName: string
  workedOn: string
  minutes: number
  phase: Phase
  /** « Type de travail »: a shared key (« communication ») or a team's own (« team:12 »); null when not given. */
  workType: string | null
  workTypeLabel: string | null
  billable: boolean
  nonBillableReason: Reason | null
  note: string | null
  billTo: string | null
  tripKm: number | null
  tripFrom: string | null
  tripTo: string | null
  status: 'noted' | 'invoiced'
  invoicedAt: string | null
  invoiceNumber: string | null
  source: 'web' | 'mcp' | 'app' | 'import'
}

/** A project the person may note time on, with what the form fills in. */
export type ProjectChoice = {
  id: number
  name: string
  teamName: string | null
  defaultPhase: Phase
  billTo: string | null
  usualTrip: { km: number; from: string | null; to: string | null } | null
  /** The types offered on this project: the shared five, then its team's own. */
  workTypes: WorkTypeChoice[]
}

export type WorkTypeChoice = { key: string; label: string; team: boolean }

export type WorkTypeTotal = { key: string | null; label: string | null; hours: number; billableHours: number; byPhase: Record<Phase, number> }

export type Catalog = { phases: Phase[]; reasons: Reason[]; stepMinutes: number }

export type PhaseEnvelope = {
  key: Phase
  enabledInOffer: boolean | null
  envelopeHours: number | null
  envelopeKm: number | null
  hours: number
  billableHours: number
  nonBillableHours: number
  invoicedHours: number
  km: number
  firstOn: string | null
  lastOn: string | null
  overHours: number | null
  usedPct: number | null
}

export type Envelopes = {
  version: { number: number; label: string; createdAt: string } | null
  phases: PhaseEnvelope[]
  totals: { hours: number; billableHours: number; nonBillableHours: number; km: number; envelopeHours: number | null; envelopeKm: number | null }
  people: { userId: number; name: string; hours: number; billableHours: number; km: number; trips: number; byPhase: Record<Phase, number> }[]
  workTypes: WorkTypeTotal[]
}

export type ExpenseCategory = 'plants' | 'mulch' | 'protections' | 'amendments' | 'small_material' | 'analysis' | 'rental' | 'other'
export type Payer = 'rebilled' | 'team' | 'client' | 'designer'

export type Expense = {
  id: number
  mapId: number
  spentOn: string
  label: string
  supplier: string | null
  category: ExpenseCategory
  phase: Phase | null
  amountCents: number | null
  vatRate: number
  vatCents: number | null
  totalCents: number | null
  paidBy: Payer
  note: string | null
  source: 'web' | 'mcp' | 'app'
  mine: boolean
  receipt: { name: string; contentType: string; url: string | null } | null
  userId?: number | null
  userName?: string | null
}

export type ExpenseCatalog = { categories: ExpenseCategory[]; payers: Payer[]; vatRates: number[]; phases: Phase[] }

export type ExpenseSummary = {
  byPayer: { paidBy: Payer; amountCents: number; totalCents: number; count: number }[]
  byGroup: { group: 'plants' | 'supplies' | 'other'; amountCents: number; plannedCents: number | null; overCents: number | null }[]
  totals: { amountCents: number; vatCents: number; totalCents: number; plannedCents: number | null }
}

export type BudgetItemKey = 'services' | 'expenses' | 'plants' | 'implementation'
export type BudgetStatus = 'not_invoiced' | 'partly' | 'invoiced' | 'over'

export type BudgetItem = {
  key: BudgetItemKey
  budgetCents: number | null
  budgetSource: 'offer' | 'manual' | null
  offerCents: number | null
  invoicedCents: number
  leftToInvoiceCents: number | null
  status: BudgetStatus
  spentCents: number | null
  hours: { done: number; envelope: number | null } | null
  km: number | null
  overBudget: boolean
  plantsLeft: { cents: number; count: number | null } | null
}

export type ProjectBudget = {
  version: { number: number; label: string } | null
  items: BudgetItem[]
  totals: { budgetCents: number | null; invoicedCents: number; vatCents: number; leftToInvoiceCents: number | null; paidCents: number; unpaidCents: number; invoices: number }
}

/** A season step whose amount waits for its invoice (SeasonSteps::Invoicing#steps_json). */
export type StepToInvoice = {
  id: number
  title: string
  kind: 'design' | 'site' | 'plant'
  dueOn: string
  done: boolean
  amountCents: number
  /** Its amount split over the items the budget has room for. */
  items: Partial<Record<BudgetItemKey, number>>
}

export type ProjectInvoice = {
  id: number
  mapId: number
  number: string
  issuedOn: string
  paidOn: string | null
  paid: boolean
  items: Record<BudgetItemKey, number>
  amountCents: number
  vatCents: number
  totalCents: number
  note: string | null
  source: 'web' | 'mcp' | 'app' | 'import'
  userName: string | null
  document: { name: string; contentType: string; url: string | null } | null
}
