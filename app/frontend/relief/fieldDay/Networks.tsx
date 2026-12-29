import { TriangleAlert } from 'lucide-react'
import { t } from '@/lib/i18n'
import type { KnownNetwork, StakingPage } from './types.ts'
import { metres, upper } from './words.ts'

/** A pipe or a cable the map knows, across the work or right beside it: named to who may see it, only said to be there to the others. */
export function NetworkAlert({ page: { knownNetwork, networks } }: { page: StakingPage }) {
  if (!knownNetwork) return null
  return (
    <div role="note" className="mt-3 flex gap-2.5 rounded-2xl bg-clay-50 p-3 text-sm leading-snug text-loam-950 ring-1 ring-clay-100">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-clay-700" aria-hidden />
      {networks?.length ? (
        <div className="min-w-0">
          <p className="text-base font-semibold leading-tight">{t('field_day.networks.title')}</p>
          <ul className="mt-1 space-y-1">{networks.flatMap((network, i) => whereText(network).map((text, k) => <li key={`${i}-${k}`}>{text}</li>))}</ul>
          <p className="mt-1">{t('field_day.networks.ask')}</p>
        </div>
      ) : <p className="min-w-0">{t('field_day.networks.known')}</p>}
    </div>
  )
}

function whereText({ label, overhead, crosses, spots, metres: away }: KnownNetwork): string[] {
  const name = upper(overhead ? t('field_day.networks.overhead', { name: label }) : label)
  return spots.map(([a, b]) => {
    if (crosses) return b == null ? t('field_day.networks.crosses_at', { name, a }) : t('field_day.networks.crosses_between', { name, a, b })
    return b == null ? t('field_day.networks.near_at', { name, a, metres: metres(away ?? 0) }) : t('field_day.networks.near_between', { name, a, b, metres: metres(away ?? 0) })
  })
}
