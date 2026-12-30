import { Head, Link, router } from '@inertiajs/react'
import { ArrowLeft, Check, CheckCheck, ExternalLink, LoaderCircle, Search, Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { correctionValueLabel } from '@/components/plants/SuggestCorrection'
import { Button, ButtonLink } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/Card'
import { ChipButton } from '@/components/ui/ChipButton'
import { Input } from '@/components/ui/Field'
import { Pill } from '@/components/ui/Pill'
import { confirmAction } from '@/components/ui/confirm'
import { t } from '@/lib/i18n'
import { relativeTime } from '@/lib/relativeTime'

type State = 'ready' | 'attention' | 'unchecked'
type Proposal = {
  id: number; latinName: string; commonName: string | null; slug: string
  state: State; check: 'none' | 'pending' | 'done' | 'error'; contradicted: number; knownName: boolean
  proposedBy: string | null; proposedAt: string; mapsCount: number
  heldBy: { mine: boolean; asking: boolean; firstName: string | null } | null
}
type Correction = {
  id: number; field: string; currentValue: unknown; proposedValue: unknown; note: string | null; sourceUrl: string | null
  origin: 'web' | 'ai'; suggestedBy: string; suggestedAt: string
  species: { id: number; latinName: string; commonName: string | null; slug: string }
}
type Props = { proposals: Proposal[]; summary: Record<State, number>; corrections: Correction[]; jevAvailable: boolean }

const FILTERS = ['ready', 'attention', 'unchecked', 'all'] as const
type Filter = (typeof FILTERS)[number]

/** Everything waiting to join the catalogue: what can go in at once, what needs a look, who has what. */
export default function CatalogueReviewsStock({ proposals, summary, corrections, jevAvailable }: Props) {
  const [filter, setFilter] = useState<Filter>(() => (summary.ready > 0 ? 'ready' : 'all'))
  const [search, setSearch] = useState('')
  const [accepting, setAccepting] = useState(false)
  const words = search.trim().toLowerCase()
  const shown = proposals.filter((p) => (filter === 'all' || p.state === filter) && `${p.latinName} ${p.commonName ?? ''}`.toLowerCase().includes(words))
  const pending = proposals.some((p) => p.check === 'pending')
  // Only those on screen, and in nobody's hands (the server checks again).
  const ready = proposals.filter((p) => p.state === 'ready' && !p.heldBy)

  const acceptReady = async () => {
    const confirmed = await confirmAction({
      title: t('plant_review.stock.accept_batch.title', { count: ready.length }), body: t('plant_review.stock.accept_batch.body'),
      confirmLabel: t('plant_review.stock.accept_batch.confirm'), note: t('plant_review.stock.accept_batch.note'),
    })
    if (confirmed) router.post('/plants/review/stock/accept_ready', { ids: ready.map((p) => p.id) }, { preserveScroll: true, onStart: () => setAccepting(true), onFinish: () => setAccepting(false) })
  }

  // While Jev reads, the verdicts arrive line by line.
  useEffect(() => {
    if (!pending) return
    const timer = window.setInterval(() => router.reload({ only: ['proposals', 'summary'] }), 5000)
    return () => window.clearInterval(timer)
  }, [pending])

  return (
    <>
      <Head title={t('plant_review.stock.title')} />
      <Link href="/plants/review" className="inline-flex items-center gap-1 text-sm text-loam-500 hover:text-loam-800"><ArrowLeft className="h-4 w-4" aria-hidden />{t('plant_review.stock.back')}</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl">{t('plant_review.stock.title')}</h1>
          <p className="mt-1.5 text-loam-500">{t('plant_review.stock.intro')}</p>
        </div>
        <ButtonLink href="/plants/review">{t('plant_review.stock.take')}</ButtonLink>
      </div>

      {proposals.length === 0 ? <div className="mt-8"><EmptyState title={t('plant_review.stock.empty')} /></div> : (
        <>
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label={t('plant_review.stock.filter')} className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <ChipButton key={f} pressed={filter === f} onClick={() => setFilter(f)} className="min-h-10 px-3.5!">
                  {t(`plant_review.stock.filters.${f}`)} <span className="tabular-nums opacity-75">{f === 'all' ? proposals.length : summary[f]}</span>
                </ChipButton>
              ))}
            </div>
            <span className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-loam-400" aria-hidden />
              <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('plant_review.stock.search')} aria-label={t('plant_review.stock.search')} className="pl-9!" />
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm text-loam-500">{t(`plant_review.stock.filters.${filter}_hint`)}</p>
            {filter === 'ready' && ready.length > 0 && (
              <Button size="sm" variant="leaf" disabled={accepting || pending} onClick={() => void acceptReady()}>
                {accepting ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCheck className="h-4 w-4" aria-hidden />}{t('plant_review.stock.accept_batch.button', { count: ready.length })}
              </Button>
            )}
            {filter !== 'ready' && summary.unchecked > 0 && (jevAvailable ? (
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => router.post('/plants/review/stock/check', {}, { preserveScroll: true })}>
                <Sparkles className="h-4 w-4" aria-hidden />{t('plant_review.stock.check', { count: summary.unchecked })}
              </Button>
            ) : <p className="text-sm text-loam-500">{t('plant_review.stock.check_unavailable')}</p>)}
          </div>
          {shown.length === 0 ? <p className="mt-6 text-loam-500">{t('plant_review.stock.filters.empty')}</p> : (
            <ul className="mt-4 divide-y divide-loam-100 rounded-2xl bg-white ring-1 ring-loam-200">{shown.map((p) => <Row key={p.id} proposal={p} />)}</ul>
          )}
        </>
      )}

      {corrections.length > 0 && (
        <section id="corrections" className="mt-10">
          <h2 className="text-xl">{t('plants.corrections.review.title')} <span className="text-loam-500">{corrections.length}</span></h2>
          <p className="mt-1 max-w-2xl text-sm text-loam-500">{t('plants.corrections.review.intro')}</p>
          <ul className="mt-4 space-y-3">{corrections.map((c) => <CorrectionCard key={c.id} correction={c} />)}</ul>
        </section>
      )}
    </>
  )
}

function Row({ proposal: p }: { proposal: Proposal }) {
  const review = () => router.post('/plants/review/lot', { species_id: p.id })
  const when = relativeTime(p.proposedAt)
  const held = p.heldBy
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-48 flex-1">
        <a href={`/plants/${p.slug}`} className="font-semibold text-loam-900 hover:underline">{p.latinName}</a>{p.commonName && <span className="text-loam-600">, {p.commonName}</span>}
        <p className="text-sm text-loam-500">
          {p.proposedBy ? t('plant_review.stock.proposed_by', { name: p.proposedBy, date: when }) : t('plant_review.stock.proposed_by_unknown', { date: when })}
          {p.mapsCount > 0 && <>, {t('plant_review.stock.on_maps', { count: p.mapsCount })}</>}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {p.check === 'pending' && <Pill>{t('plant_review.stock.pending')}</Pill>}
        {p.check === 'error' && <Pill tone="clay">{t('plant_review.stock.error')}</Pill>}
        {p.contradicted > 0 && <Pill tone="humus">{t('plant_review.stock.contradicted', { count: p.contradicted })}</Pill>}
        {p.check === 'done' && !p.knownName && <Pill tone="humus">{t('plant_review.stock.unknown_name')}</Pill>}
      </div>
      {held && !held.mine ? <p className="text-sm text-loam-500">{t(held.asking ? 'plant_review.stock.asked_by' : 'plant_review.stock.held_by', { name: held.firstName ?? '…' })}</p>
        : <Button size="sm" variant="secondary" onClick={review}>{t(held ? 'plant_review.stock.resume' : 'plant_review.stock.review')}</Button>}
    </li>
  )
}

/** A correction someone suggested for a species already in the catalogue. */
function CorrectionCard({ correction: c }: { correction: Correction }) {
  const post = (action: 'accept' | 'reject') => router.post(`/plants/review/corrections/${c.id}/${action}`, {}, { preserveScroll: true })
  const from = correctionValueLabel(c.field, c.currentValue) ?? '—'
  const to = correctionValueLabel(c.field, c.proposedValue)
  return (
    <li className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-200">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <a href={`/plants/${c.species.slug}`} className="font-serif text-lg text-loam-900 hover:underline">{c.species.commonName ?? c.species.latinName}</a>
          <p className="text-sm italic text-loam-600">{c.species.latinName}</p>
          <p className="mt-1 text-sm text-loam-500">
            {t('plants.corrections.review.suggested_by', { name: c.suggestedBy, date: relativeTime(c.suggestedAt) })}
            {c.origin === 'ai' && <> ({t('plants.corrections.review.by_ai')})</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="leaf" onClick={() => post('accept')}>
            <Check className="h-4 w-4" aria-hidden />{t(c.field === 'other' ? 'plants.corrections.review.close' : 'plants.corrections.review.apply')}
          </Button>
          <Button size="sm" variant="danger-ghost" onClick={() => post('reject')}>
            <X className="h-4 w-4" aria-hidden />{t('plants.corrections.review.reject')}
          </Button>
        </div>
      </div>
      <p className="mt-3 text-sm">
        <span className="font-medium text-loam-700">{t(`plants.corrections.fields.${c.field}`)}</span>
        {to && <> : {t('plants.corrections.review.from_to', { from, to })}</>}
      </p>
      {c.note && <p className="mt-1 whitespace-pre-line text-sm text-loam-700">{c.note}</p>}
      {c.sourceUrl && (
        <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-prune-700 hover:underline">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />{t('plants.corrections.review.source')}
        </a>
      )}
    </li>
  )
}
