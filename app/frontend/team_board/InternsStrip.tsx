import { Link } from '@inertiajs/react'
import { ArrowRight, Sprout } from 'lucide-react'
import { t } from '@/lib/i18n'

/**
 * « Stagiaires » on the team board: how many people wait for an answer, one
 * click from the pool. Quiet when nobody waits.
 */
export function InternsStrip({ teamId, interns }: { teamId: number; interns: { waiting: number; total: number; live: boolean } }) {
  return (
    <Link href={`/teams/${teamId}/interns`}
      className="group flex items-center gap-4 rounded-2xl border border-loam-200 season-paper px-4 py-3.5 shadow-[0_1px_0_var(--color-loam-200)] transition hover:border-leaf-400">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-leaf-50 text-leaf-700"><Sprout className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-xl text-loam-900 group-hover:text-prune-700">{t('internships.board.title')}</span>
        <span className="block text-sm text-loam-600">
          {interns.waiting > 0
            ? t('internships.board.waiting', { count: interns.waiting })
            : t('internships.board.pool', { count: interns.total })}
        </span>
      </span>
      {interns.waiting > 0 && <span className="rounded-full bg-humus-100 px-2.5 py-0.5 text-sm font-semibold text-humus-800 tabular-nums">{interns.waiting}</span>}
      <ArrowRight className="h-5 w-5 shrink-0 text-loam-400 group-hover:text-prune-600" aria-hidden />
    </Link>
  )
}
