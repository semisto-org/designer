import { Head, Link, router } from '@inertiajs/react'
import { Clock, UsersRound } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { plansHref } from '@/components/billing/PlanGate'
import { HelpButton } from '@/components/help/HelpButton'
import { ButtonLink } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { CompanionEmpty } from '@/components/ui/Companion'
import { Findings } from '@/financial_overview/Findings'
import { Forecast } from '@/financial_overview/Forecast'
import { MonthsChart } from '@/financial_overview/MonthsChart'
import { listed, ProjectList, type ListState } from '@/financial_overview/ProjectList'
import { ProjectSheet } from '@/financial_overview/ProjectSheet'
import type { Overview, PendingOffer, Scope } from '@/financial_overview/types'
import { tf } from '@/lib/content'
import { formatNumber, t } from '@/lib/i18n'
import { formatDate, formatDuration, formatEuros } from '@/time_entries/format'

type Props = {
  team: { id: number; name: string } | null
  scopes: Scope[]
  /** null without a Pro or Team plan. */
  overview: Overview | null
}

const pathOf = (id: number | null) => (id == null ? '/financial-overview' : `/teams/${id}/financial-overview`)

/**
 * « Situation financière »: every project's money on one page, read from
 * top to bottom at a team meeting, or alone by a freelance designer. Four
 * figures, what to talk about, the months ahead, then project by project.
 * Nothing is entered here: it all comes from each project's « Temps et
 * dépenses » and its season steps.
 */
export default function FinancialOverview({ team, scopes, overview }: Props) {
  return (
    <div className="space-y-6">
      <Head title={team ? `${t('financial_overview.page.title')} · ${team.name}` : t('financial_overview.page.title')} />
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-serif text-4xl leading-tight text-loam-900 sm:text-5xl">{t('financial_overview.page.title')}</h1>
          <div className="flex items-center gap-1">
            {team && <ButtonLink href={`/teams/${team.id}/board`} variant="ghost" size="sm"><UsersRound className="h-4 w-4" aria-hidden />{t('financial_overview.page.board')}</ButtonLink>}
            <HelpButton slug="situation-financiere" />
          </div>
        </div>
        <p className="mt-2 max-w-3xl text-loam-600">{tf(team ? 'financial_overview.page.intro_team' : 'financial_overview.page.intro_own')}</p>
        {scopes.length > 1 && (
          <nav aria-label={t('financial_overview.page.scope')} className="mt-4 flex flex-wrap gap-2">
            {scopes.map((scope) => {
              const on = scope.id === (team?.id ?? null)
              return (
                <ChipButton key={scope.id ?? 'own'} tone={on ? 'prune' : 'neutral'} aria-current={on ? 'page' : undefined} onClick={() => !on && router.visit(pathOf(scope.id))} className={on ? 'font-semibold' : undefined}>
                  {scope.name ?? t('financial_overview.page.own_projects')}
                </ChipButton>
              )
            })}
          </nav>
        )}
      </header>
      {overview ? <Content key={team?.id ?? 'own'} overview={overview} teamId={team?.id ?? null} /> : (
        <CompanionEmpty
          title={tf('financial_overview.locked.title')} why={tf('financial_overview.locked.why')}
          action={<ButtonLink href={plansHref({ plan: 'atelier', returnTo: pathOf(team?.id ?? null) })}>{t('financial_overview.locked.action')}</ButtonLink>}
        />
      )}
    </div>
  )
}

function Content({ overview, teamId }: { overview: Overview; teamId: number | null }) {
  const { projects, findings, pendingOffers, ownHours } = overview
  const [openId, setOpenId] = useState<number | null>(null)
  const [list, setList] = useState<ListState>({ show: 'current', column: 'left', asc: false })
  const rows = useMemo(() => listed(projects, list), [projects, list])
  const order = useMemo(() => rows.map((p) => p.id), [rows])
  const open = useCallback((id: number) => {
    // A point to look at is always on a project under way.
    if (!order.includes(id)) setList((state) => ({ ...state, show: 'current' }))
    setOpenId(id)
  }, [order])
  const close = useCallback(() => setOpenId(null), [])

  const hours = ownHours && (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-prune-50 px-4 py-3 text-loam-800">
      <Clock className="h-4 w-4 shrink-0 text-prune-600" aria-hidden />
      <span>{ownHours.km > 0
        ? tf('financial_overview.own_hours.text', { duration: formatDuration(ownHours.minutes), km: formatNumber(ownHours.km) })
        : tf('financial_overview.own_hours.text_hours', { duration: formatDuration(ownHours.minutes) })}</span>
      <Link href="/time_entries" className="font-medium text-prune-700 hover:underline">{t('financial_overview.own_hours.action')}</Link>
    </p>
  )

  if (projects.length === 0 && pendingOffers.length === 0 && overview.forecast.entries.length === 0) {
    return (
      <>
        {hours}
        <CompanionEmpty title={tf('financial_overview.empty.title')} why={tf('financial_overview.empty.why')} action={<ButtonLink href="/maps">{t('financial_overview.empty.action')}</ButtonLink>} />
      </>
    )
  }
  return (
    <>
      <Figures overview={overview} />
      {hours}
      <Findings findings={findings} team={teamId != null} onOpen={open} />
      <Forecast forecast={overview.forecast} boardHref={teamId ? `/teams/${teamId}/board#board-season` : '/maps'} />
      <ProjectList overview={overview} rows={rows} state={list} onState={setList} onOpen={open} />
      {pendingOffers.length > 0 && <PendingOffers offers={pendingOffers} />}
      <MonthsChart overview={overview} />
      <ProjectSheet project={projects.find((p) => p.id === openId) ?? null} findings={findings} order={order} onOpen={open} onClose={close} />
    </>
  )
}

function Figures({ overview: { totals, years, today } }: { overview: Overview }) {
  const year = Number(today.slice(0, 4))
  const invoiced = (y: number) => years.find((entry) => entry.year === y)?.invoicedCents ?? 0
  const before = years.some((entry) => entry.year < year && entry.invoicedCents > 0)
  const figures = [
    {
      key: 'left', label: t('financial_overview.figures.left'), cents: totals.leftToInvoiceCents,
      note: totals.readyToInvoiceCents > 0 ? tf('financial_overview.figures.ready', { amount: formatEuros(totals.readyToInvoiceCents, true) }) : t('financial_overview.figures.ready_none'),
    },
    {
      key: 'unpaid', label: t('financial_overview.figures.unpaid'), cents: totals.unpaidCents,
      note: totals.unpaidCount > 0 ? tf('financial_overview.figures.unpaid_detail', { count: totals.unpaidCount, days: Math.max(0, totals.oldestUnpaidDays ?? 0) }) : t('financial_overview.figures.unpaid_none'),
    },
    {
      key: 'year', label: t('financial_overview.figures.year', { year }), cents: invoiced(year),
      note: before ? tf('financial_overview.figures.year_before', { amount: formatEuros(invoiced(year - 1), true), year: year - 1 }) : t('financial_overview.figures.year_first'),
    },
    {
      key: 'offers', label: t('financial_overview.figures.offers'), cents: totals.pendingOffersCents,
      note: totals.pendingOffersCount > 0 ? tf('financial_overview.figures.offers_detail', { count: totals.pendingOffersCount }) : t('financial_overview.figures.offers_none'),
    },
  ]
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-dashed border-loam-300 py-5 lg:grid-cols-4">
      {figures.map((figure) => (
        <div key={figure.key}>
          <dt className="text-sm font-medium text-loam-700">{figure.label}</dt>
          <dd className="mt-1">
            <span className="block text-2xl font-semibold sm:text-3xl leading-tight text-prune-800">{formatEuros(figure.cents, true)}</span>
            <span className="mt-0.5 block text-sm text-loam-600">{figure.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

function PendingOffers({ offers }: { offers: PendingOffer[] }) {
  return (
    <section aria-labelledby="offers" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10 sm:p-5">
      <h2 id="offers" className="font-serif text-2xl font-semibold text-prune-800">{t('financial_overview.offers.title')}</h2>
      <p className="mt-1 text-sm text-loam-600">{tf('financial_overview.offers.hint')}</p>
      <ul className="mt-2 divide-y divide-loam-900/5">
        {offers.map((offer) => (
          <li key={offer.mapId} className="flex items-baseline justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <Link href={`/maps/${offer.mapId}/offer`} className="font-semibold text-prune-700 hover:underline">{offer.name}</Link>
              <span className="block text-sm text-loam-600">{t('financial_overview.offers.line', { version: offer.version, date: formatDate(offer.savedOn) })}</span>
            </span>
            {offer.amountCents != null && <span className="shrink-0 font-semibold tabular-nums text-loam-900">{formatEuros(offer.amountCents, true)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
