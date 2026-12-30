import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { RowButton } from '@/components/ui/RowButton'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { PlantSearchResult, SpeciesSummary } from '@/types/plants'
import { Choice, Line } from './FieldRow'
import { NAME, nameOptions, sameNaming } from './model'
import type { GbifNaming, ReviewSheet } from './types'
import type { Review } from './useReview'

const SAYS: Record<GbifNaming['status'], string> = {
  synonym: 'plant_review.name.gbif_synonym', fuzzy: 'plant_review.name.gbif_fuzzy', unknown: 'plant_review.name.gbif_unknown', accepted: 'plant_review.name.gbif_accepted',
}
const TITLES: Record<GbifNaming['status'], string> = {
  synonym: 'plant_review.name.synonym', fuzzy: 'plant_review.name.fuzzy', unknown: 'plant_review.name.unknown', accepted: 'plant_review.name.accepted',
}
export const gbifSays = (n: GbifNaming) => t(SAYS[n.status], { name: n.suggestedName ?? '' })

/** The plant's name: GBIF files it elsewhere, does not know it, or the catalogue already has this plant. */
export function NameRow({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const chosen = s.decisions.naming
  const options = nameOptions(s, review.target)
  const picked = options.find((o) => sameNaming(chosen, o.naming))
  const title = s.naming ? t(TITLES[s.naming.status], { name: s.latinName }) : t('plant_review.name.label')
  const labelOf = (o: (typeof options)[number]) => t(o.act === 'merge' ? 'plant_review.name.merge' : o.act === 'rename' ? 'plant_review.name.rename' : 'plant_review.name.keep', { name: o.label })
  return (
    <div className="mb-2 rounded-2xl bg-white ring-1 ring-loam-200">
      <Line mark={chosen || !s.doubtfulName ? 'done' : 'todo'} on={review.line === NAME} onOpen={() => review.focus(s.id, NAME)}
        label={review.line === NAME ? title : t('plant_review.name.label')} value={picked ? labelOf(picked) : title} status={t(picked ? 'plant_review.name.chosen' : 'plant_review.name.to_choose')}>
        {s.naming && (
          <RowButton onClick={() => { review.setTab('gbif'); review.setReaderOpen(true) }} className="block! rounded-md! text-sm text-loam-500 hover:bg-transparent! hover:underline">
            <b className="font-semibold text-loam-900">GBIF</b> {gbifSays(s.naming)}
          </RowButton>
        )}
        {options.map((o, i) => (
          <Choice key={i} wide keyHint={String(i + 1)} chosen={sameNaming(chosen, o.naming)} onPick={() => review.choose(i)} value={labelOf(o)}>
            <p>{t(o.act === 'merge' ? 'plant_review.name.merge_why' : o.act === 'rename' ? 'plant_review.name.rename_why' : 'plant_review.name.keep_why')}</p>
          </Choice>
        ))}
        {!review.locked && <OtherName sheet={s} review={review} />}
      </Line>
    </div>
  )
}

/** A name GBIF did not give, or the species of the catalogue this one duplicates. */
function OtherName({ sheet, review }: { sheet: ReviewSheet; review: Review }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<SpeciesSummary[]>([])
  const q = query.trim()
  useEffect(() => {
    if (q.length < 2) { setFound([]); return }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api<PlantSearchResult>(`/plants?${new URLSearchParams({ q })}`, { signal: controller.signal })
        .then((r) => setFound(r.results.filter((s) => s.id !== sheet.id && (s.reviewStatus ?? 'reviewed') === 'reviewed').slice(0, 5)))
        .catch(() => undefined)
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [q, sheet.id])
  // A latin name has two words at least, and starts none of the catalogue's.
  const usable = /^\p{Lu}[\p{L}-]+ (× ?)?[\p{L}-]+/u.test(q) && q !== sheet.latinName && !found.some((s) => s.latinName.toLowerCase().startsWith(q.toLowerCase()))
  return (
    <div className="mt-3">
      <label className="block">
        <span className="mb-1 block text-loam-500">{t('plant_review.name.other')}</span>
        <span className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-loam-400" aria-hidden />
          <Input type="search" value={query} maxLength={120} onChange={(e) => setQuery(e.target.value)} placeholder={t('plant_review.name.search')} className="min-h-11 pl-9!" />
        </span>
      </label>
      {found.length > 0 && <p className="mt-2 text-sm text-loam-500">{t('plant_review.name.in_catalogue')}</p>}
      <ul>
        {found.map((s) => (
          <li key={s.id}>
            <RowButton onClick={() => review.chooseName({ act: 'merge', target_id: s.id })} className="min-h-11 items-center! px-2 py-1.5 hover:bg-white!">
              <span><span className="font-semibold">{t('plant_review.name.merge', { name: s.latinName })}</span>{s.commonName && <span className="text-loam-500">, {s.commonName}</span>}</span>
            </RowButton>
          </li>
        ))}
      </ul>
      {usable && <Button variant="secondary" className="mt-2 min-h-11" onClick={() => review.chooseName({ act: 'rename', to: q })}>{t('plant_review.name.use', { name: q })}</Button>}
    </div>
  )
}
