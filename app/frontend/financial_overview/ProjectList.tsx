import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useMemo } from 'react'
import { Pill } from '@/components/ui/Pill'
import { RowButton } from '@/components/ui/RowButton'
import { Segmented } from '@/components/ui/Segmented'
import { tf } from '@/lib/content'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { formatEuros, formatHours } from '@/time_entries/format'
import { BudgetBar, BudgetLegend } from './BudgetBar'
import type { Overview, OverviewProject } from './types'

const COLUMNS = ['name', 'budget', 'left', 'unpaid', 'spent', 'hours', 'hourly'] as const
type Column = (typeof COLUMNS)[number]
export type ListState = { show: 'current' | 'done'; column: Column; asc: boolean }

const value = (project: OverviewProject, column: Column): number => ({
  name: 0, budget: project.budgetCents ?? -1, left: project.leftToInvoiceCents ?? -1, unpaid: project.unpaidCents,
  spent: project.spentCents, hours: project.hours, hourly: project.hourly?.cents ?? -1,
})[column]

/** The projects as the list shows them: the ones under way or done, sorted. */
export function listed(projects: OverviewProject[], { show, column, asc }: ListState): OverviewProject[] {
  const sign = asc ? 1 : -1
  return projects.filter((p) => p.done === (show === 'done')).sort((a, b) => {
    const byName = a.name.localeCompare(b.name, localeTag())
    return column === 'name' ? sign * byName : sign * (value(a, column) - value(b, column)) || byName
  })
}

/** Zero is quiet, unknown is a dash. */
const Money = ({ cents, strong }: { cents: number | null; strong?: boolean }) =>
  cents ? <span className={clsx('tabular-nums', strong ? 'font-semibold text-loam-900' : 'text-loam-700')}>{formatEuros(cents, true)}</span> : <span className="text-loam-400">—</span>

export function StatusPills({ project }: { project: OverviewProject }) {
  return (
    <>
      <span className="text-sm text-loam-500">{t(`team_board.phases.${project.phase}`)}</span>
      {project.closed && <Pill>{t('financial_overview.projects.closed')}</Pill>}
      {project.onHold && !project.closed && <Pill>{t('financial_overview.projects.on_hold')}</Pill>}
      {project.archived && <Pill>{t('financial_overview.projects.archived')}</Pill>}
    </>
  )
}

function Hourly({ project }: { project: OverviewProject }) {
  if (!project.hourly) return <span className="text-loam-400">—</span>
  return (
    <span className={clsx('tabular-nums', project.hourly.final ? 'text-loam-900' : 'text-loam-500')}>
      {formatEuros(project.hourly.cents, true)}
      {!project.hourly.final && <span className="block text-sm">{t('financial_overview.projects.provisional')}</span>}
    </span>
  )
}

/** « Projet par projet »: a table to sort on a computer, cards on a phone. */
export function ProjectList({ overview, rows, state, onState, onOpen }: { overview: Overview; rows: OverviewProject[]; state: ListState; onState: (state: ListState) => void; onOpen: (mapId: number) => void }) {
  const hasDone = useMemo(() => overview.projects.some((p) => p.done), [overview.projects])
  const sort = (column: Column) => onState({ ...state, column, asc: state.column === column ? !state.asc : column === 'name' })
  return (
    <section aria-labelledby="projects" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10 sm:p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="projects" className="font-serif text-2xl font-semibold text-prune-800">{t('financial_overview.projects.title')}</h2>
          <p className="mt-1 text-sm text-loam-600 max-md:hidden">{t('financial_overview.projects.hint')}</p>
        </div>
        {hasDone && (
          <Segmented
            label={t('financial_overview.projects.filter')} value={state.show} onChange={(show) => onState({ ...state, show })}
            options={[{ value: 'current', label: t('financial_overview.projects.current') }, { value: 'done', label: t('financial_overview.projects.done') }]}
          />
        )}
      </header>
      <div className="mt-3"><BudgetLegend /></div>

      {rows.length === 0 ? (
        <p className="mt-4 text-loam-600">{t(state.show === 'done' ? 'financial_overview.projects.none_done' : 'financial_overview.projects.none_current')}</p>
      ) : (
        <>
          <table className="mt-3 w-full max-md:hidden">
            <thead>
              <tr className="border-b border-loam-900/10 text-sm text-loam-600">
                {COLUMNS.map((column) => {
                  const on = state.column === column
                  const Arrow = state.asc ? ArrowUp : ArrowDown
                  return (
                    <th key={column} scope="col" aria-sort={on ? (state.asc ? 'ascending' : 'descending') : undefined} className={clsx('font-medium', column === 'budget' && 'w-[26%]')}>
                      <RowButton
                        onClick={() => sort(column)} title={t('financial_overview.projects.sort_by', { column: t(`financial_overview.projects.columns.${column}`) })}
                        className={clsx('items-center gap-1! px-2 py-2', column !== 'name' && column !== 'budget' && 'justify-end', on && 'text-loam-900')}
                      >
                        {t(`financial_overview.projects.columns.${column}`)}
                        {on && <Arrow className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                      </RowButton>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((project) => (
                <tr key={project.id} onClick={() => onOpen(project.id)} className="cursor-pointer border-b border-loam-900/5 align-top last:border-0 hover:bg-loam-50">
                  <td className="py-1">
                    <RowButton onClick={(e) => { e.stopPropagation(); onOpen(project.id) }} className="px-2 py-2">
                      <span className="min-w-0">
                        <span className="block font-semibold text-loam-900">{project.name}</span>
                        <span className="flex flex-wrap items-center gap-1.5"><StatusPills project={project} /></span>
                      </span>
                    </RowButton>
                  </td>
                  <td className="px-2 py-3">
                    {project.budgetCents != null ? <Money cents={project.budgetCents} /> : <span className="text-sm text-humus-700">{t('financial_overview.projects.no_budget')}</span>}
                    <BudgetBar project={project} className="mt-1.5" />
                  </td>
                  <td className="px-2 py-3 text-right"><Money cents={project.leftToInvoiceCents} strong /></td>
                  <td className="px-2 py-3 text-right"><Money cents={project.unpaidCents} strong /></td>
                  <td className="px-2 py-3 text-right"><Money cents={project.spentCents} /></td>
                  <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums text-loam-700">{project.hours > 0 ? formatHours(project.hours) : <span className="text-loam-400">—</span>}</td>
                  <td className="px-2 py-3 text-right"><Hourly project={project} /></td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="mt-3 divide-y divide-loam-900/5 md:hidden">
            {rows.map((project) => (
              <li key={project.id}>
                <RowButton onClick={() => onOpen(project.id)} className="flex-col gap-2! py-3">
                  <span className="flex w-full items-baseline justify-between gap-3">
                    <span className="min-w-0 font-semibold text-loam-900">{project.name}</span>
                    {project.budgetCents != null ? <Money cents={project.budgetCents} /> : <span className="shrink-0 text-sm text-humus-700">{t('financial_overview.projects.no_budget')}</span>}
                  </span>
                  <BudgetBar project={project} className="w-full" />
                  <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-sm text-loam-600">
                    <StatusPills project={project} />
                    {!!project.leftToInvoiceCents && <span>{t('financial_overview.projects.columns.left')} <Money cents={project.leftToInvoiceCents} strong /></span>}
                    {project.unpaidCents > 0 && <span>{t('financial_overview.projects.columns.unpaid')} <Money cents={project.unpaidCents} strong /></span>}
                  </span>
                </RowButton>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="mt-3 text-sm text-loam-500">
        {tf('financial_overview.projects.hourly_note')}
        {overview.totals.averageHourlyCents != null && ` ${tf('financial_overview.projects.hourly_average', { amount: formatEuros(overview.totals.averageHourlyCents, true) })}`}
      </p>
      {overview.quiet.length > 0 && state.show === 'current' && (
        <p className="mt-2 text-sm text-loam-600">
          {tf('financial_overview.projects.quiet', { count: overview.quiet.length })}{' '}
          {overview.quiet.map((map, i) => (
            <span key={map.id}>{i > 0 && ', '}<Link href={`/maps/${map.id}/time_entries`} className="font-medium text-prune-700 hover:underline">{map.name}</Link></span>
          ))}
        </p>
      )}
    </section>
  )
}
