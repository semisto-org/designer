import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { findingLook, findingText } from './findingText'
import type { Finding } from './types'

const FIRST = 6
const tones = { clay: 'bg-clay-50 text-clay-700', humus: 'bg-humus-50 text-humus-700', leaf: 'bg-leaf-50 text-leaf-700', neutral: 'bg-loam-100 text-loam-700', prune: 'bg-prune-50 text-prune-700', lichen: 'bg-lichen-100 text-lichen-700' }

/** « À regarder ensemble »: the agenda of the meeting, one line per point, each opening its project. */
export function Findings({ findings, team, onOpen }: { findings: Finding[]; team: boolean; onOpen: (mapId: number) => void }) {
  const [all, setAll] = useState(false)
  const shown = all ? findings : findings.slice(0, FIRST)
  const rest = findings.length - FIRST
  return (
    <section aria-labelledby="findings" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10 sm:p-5">
      <h2 id="findings" className="font-serif text-2xl font-semibold text-prune-800">{t(team ? 'financial_overview.findings.title_team' : 'financial_overview.findings.title_own')}</h2>
      {findings.length === 0 ? <HandNote tone="leaf" className="mt-3">{t('financial_overview.findings.none')}</HandNote> : (
        <ul className="mt-2 divide-y divide-loam-900/5">
          {shown.map((finding, i) => {
            const { icon: Icon, tone } = findingLook[finding.type]
            return (
              <li key={`${finding.mapId}-${finding.type}-${finding.item ?? i}`}>
                <RowButton onClick={() => onOpen(finding.mapId)} title={t('financial_overview.findings.open', { project: finding.name })} className="px-2 py-3">
                  <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-full', tones[tone])}><Icon className="h-4 w-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-loam-900">{finding.name}</span>
                    <span className="block text-loam-700">{findingText(finding)}</span>
                  </span>
                  <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-loam-400" aria-hidden />
                </RowButton>
              </li>
            )
          })}
        </ul>
      )}
      {rest > 0 && (
        <Button variant="ghost" size="sm" className="mt-2" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('financial_overview.findings.less') : t('financial_overview.findings.more', { count: rest })}
        </Button>
      )}
    </section>
  )
}
