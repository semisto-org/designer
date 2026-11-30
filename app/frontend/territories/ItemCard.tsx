import { router } from '@inertiajs/react'
import clsx from 'clsx'
import { Bot, ExternalLink, FileText, MapPin, Pencil, Snowflake, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { confirmAction } from '@/components/ui/confirm'
import { Pill } from '@/components/ui/Pill'
import { Tooltip } from '@/components/ui/Tooltip'
import { t } from '@/lib/i18n'
import { formatDate } from '@/lib/money'
import type { TerritoryItem } from '@/types/territories'
import { UpdateReview } from './UpdateReview'
import { PRIORITY_TONES } from './Summary'

const v = (group: string, key: string) => t(`territories.show.values.${group}.${key}`)
const date = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? formatDate(iso) : iso)

/** One entry of the dossier, as read; a draft from the AI carries its reason and the two choices. */
export function ItemCard({ item, territoryId, canEdit, selected, onEdit, onSelect, titles, review = false }: {
  item: TerritoryItem
  territoryId: number
  canEdit: boolean
  selected: boolean
  onEdit: () => void
  onSelect: () => void
  /** Titles of the other entries, by id (sources, expectations). */
  titles: Map<number, string>
  /** Shows the change an AI proposed to this entry, to accept field by field. */
  review?: boolean
}) {
  const p = item.properties
  const base = `/territories/${territoryId}/items/${item.id}`
  const decide = (action: 'accept' | 'reject') => router.post(`${base}/${action}`, { tab: item.kind }, { preserveScroll: true })
  const remove = async () => {
    if (await confirmAction({ title: t('territories.show.delete_confirm', { title: item.title }), confirmLabel: t('territories.show.delete'), tone: 'danger' })) {
      router.delete(base, { data: { tab: item.kind }, preserveScroll: true })
    }
  }
  const refs = (ids?: number[]) => (ids ?? []).map((id) => titles.get(id)).filter(Boolean).join(' · ')

  const lines: ReactNode[] = []
  let context = ''
  const line = (label: string, value: ReactNode) => value ? lines.push(<p key={label}><span className="text-loam-500">{label} : </span>{value}</p>) : null
  const fl = (key: string) => t(`territories.show.fields.${key}`)
  switch (item.kind) {
    case 'actor':
      // Who they are reads as one line under the name, not as form fields.
      context = [p.organization, p.function].filter(Boolean).join(' · ')
      line(fl('met_on'), date(p.met_on))
      line(fl('contact'), p.contact)
      break
    case 'source':
      context = [p.author, date(p.published_on), p.source_kind && v('source_kind', p.source_kind)].filter(Boolean).join(' · ')
      // Unknown rights are the default; only a known licence is worth a line.
      if (p.rights && p.rights !== 'unknown') line(fl('rights'), v('rights', p.rights))
      break
    case 'expectation':
      line(fl('year'), p.year)
      line(fl('source_ids'), refs(p.source_ids))
      break
    case 'basin':
      line(fl('outlet'), p.outlet)
      line(fl('priority_reason'), p.priority_reason)
      break
    case 'marker':
      line(fl('basin_id'), p.basin_id ? titles.get(p.basin_id) : null)
      line(fl('marker_kind'), p.marker_kind && v('marker_kind', p.marker_kind))
      line(fl('occurred_on'), item.occurredLabel ?? date(p.occurred_on))
      line(fl('source_ids'), refs(p.source_ids))
      break
    case 'lead':
      line(fl('basin_id'), p.basin_id ? titles.get(p.basin_id) : null)
      line(fl('magnitude'), p.magnitude)
      line(fl('expectation_ids'), refs(p.expectation_ids))
      line(fl('farmer'), p.farmer?.answer ? `${v('farmer_answer', p.farmer.answer)}${p.farmer.contacted_on ? `, ${date(p.farmer.contacted_on)}` : ''}${p.farmer.note ? ` (${p.farmer.note})` : ''}` : null)
      line(fl('keeper'), p.keeper?.role ? [p.keeper.role, p.keeper.hours_per_year != null ? `${p.keeper.hours_per_year} h/an` : null, p.keeper.lifespan_years ? `${p.keeper.lifespan_years} ans` : null].filter(Boolean).join(' · ') : null)
      line(fl('decision'), p.decision?.status ? `${v('decision', p.decision.status)}${p.decision.reason ? `, ${p.decision.reason}` : ''}${p.decision.decided_on ? ` (${date(p.decision.decided_on)})` : ''}` : null)
      line(fl('first_step'), p.first_step ? v('first_step', String(p.first_step)) : null)
      break
    case 'request':
      line(fl('request_kind'), p.request_kind && v('request_kind', p.request_kind))
      line(fl('from'), p.from)
      line(fl('actor_id'), p.actor_id ? titles.get(p.actor_id) : null)
      line(fl('asked_on'), date(p.asked_on))
      line(fl('received_on'), date(p.received_on))
      line(fl('source_id'), p.source_id ? titles.get(p.source_id) : null)
      break
  }
  const excerpts = Array.isArray(p.excerpts) ? p.excerpts : typeof p.excerpts === 'string' ? [p.excerpts] : []

  return (
    <li
      id={`item-${item.id}`}
      className={clsx('group min-w-0 break-words rounded-2xl bg-white p-4 ring-1 transition [overflow-wrap:anywhere]', selected ? 'ring-2 ring-prune-500' : 'ring-loam-200', item.status === 'draft' && 'bg-humus-50/60 ring-humus-200')}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5">
            <span className="text-lg font-medium text-loam-900">{item.title}</span>
            {item.kind === 'basin' && p.order && <Pill tone="lichen">{t('territories.show.badges.basin_order', { order: p.order })}</Pill>}
            {item.kind === 'basin' && p.priority && <Pill tone={PRIORITY_TONES[p.priority]}>{v('priority', p.priority)}</Pill>}
            {item.kind === 'request' && (
              <Pill tone={p.state === 'received' ? 'leaf' : p.state === 'refused' ? 'clay' : p.state === 'asked' ? 'lichen' : 'humus'}>{v('request_state', p.state ?? 'to_ask')}</Pill>
            )}
            {item.pendingUpdate && !review && <Pill tone="humus" icon={<Bot aria-hidden />}>{t('territories.show.updates.pending')}</Pill>}
            {item.verification && <VerificationPill item={item} titles={titles} />}
            {item.kind === 'marker' && item.verification === 'desk' && <Pill tone="humus">{t('territories.show.badges.concordance')}</Pill>}
            {p.confirm_with_id && titles.get(p.confirm_with_id) && <Pill tone="lichen">{t('territories.show.badges.confirm_with', { actor: titles.get(p.confirm_with_id) ?? '' })}</Pill>}
            {item.kind === 'lead' && p.rank && <Pill tone="lichen">{v('rank_short', p.rank)}</Pill>}
            {item.kind === 'lead' && p.land && <Pill>{v('land', p.land)}</Pill>}
            {item.orphan && (
              <Tooltip content={t('territories.show.badges.orphan_why')}>
                <span><Pill tone="clay">{t('territories.show.badges.orphan')}</Pill></span>
              </Tooltip>
            )}
            {item.waitingForFarmer && (
              <Tooltip content={t('territories.show.badges.waiting_farmer_why')}>
                <span><Pill tone="humus">{t('territories.show.badges.waiting_farmer')}</Pill></span>
              </Tooltip>
            )}
            {p.this_winter && <Pill tone="leaf" icon={<Snowflake aria-hidden />}>{t('territories.show.badges.this_winter')}</Pill>}
            {item.source === 'ai' && item.status !== 'draft' && (
              // One discreet sign per card; the panel says once for the whole dossier (AiNote).
              <Tooltip content={t('territories.show.from_ai')}>
                <span className="inline-flex text-loam-400" aria-label={t('territories.show.from_ai')}><Bot className="h-4 w-4" aria-hidden /></span>
              </Tooltip>
            )}
          </p>
          {context && <p className="mt-0.5 text-base text-loam-600">{context}</p>}
          {item.kind === 'source' && p.url && (
            <a href={p.url} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-base text-prune-700 hover:underline">
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{p.url.replace(/^https?:\/\//, '')}</span>
            </a>
          )}
          {item.file && (
            <a href={`/territories/${territoryId}/items/${item.id}/file`} className="mt-1 flex items-center gap-1 text-base text-prune-700 hover:underline">
              <FileText className="h-3.5 w-3.5" aria-hidden />{item.file.name}
            </a>
          )}
          {item.body && <p className="mt-2 whitespace-pre-line text-base text-loam-800">{item.body}</p>}
          {item.kind === 'source' && excerpts.map((excerpt, i) => (
            <blockquote key={i} className="mt-2 border-l-2 border-loam-300 pl-3 text-base text-loam-700">{excerpt}</blockquote>
          ))}
          {lines.length > 0 && <div className="mt-2 grid gap-1 text-base text-loam-800">{lines}</div>}
          {item.status === 'draft' && item.rationale && (
            <p className="mt-2 rounded-lg bg-white/80 p-2 text-base text-loam-800 ring-1 ring-humus-200">
              <span className="font-medium text-humus-800">{t('territories.show.drafts.rationale')} : </span>{item.rationale}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center">
          {canEdit && !review && item.status !== 'draft' && (
            // A kept entry is read first: its edit gestures stay small, in
            // the corner, and show on hover, on focus or once it is chosen
            // (always on a phone, which has no hover).
            <span className={clsx('flex items-center', !selected && 'md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100')}>
              <IconButton size="sm" label={t('territories.show.edit')} onClick={onEdit}><Pencil aria-hidden /></IconButton>
              <IconButton size="sm" label={t('territories.show.delete')} onClick={remove}><Trash2 aria-hidden /></IconButton>
            </span>
          )}
          {item.geometry && (
            <Tooltip content={t('territories.show.placed')}>
              <Button size="sm" variant="ghost" onClick={onSelect} aria-label={t('territories.show.placed')}><MapPin className="h-4 w-4" aria-hidden /></Button>
            </Tooltip>
          )}
        </div>
      </div>
      {review && item.pendingUpdate && <UpdateReview item={item} update={item.pendingUpdate} territoryId={territoryId} canEdit={canEdit} titles={titles} />}
      {canEdit && !review && item.status === 'draft' && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => decide('reject')}>{t('territories.show.drafts.reject')}</Button>
          <Button size="sm" variant="secondary" onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden />{t('territories.show.edit')}</Button>
          <Button size="sm" onClick={() => decide('accept')}>{t('territories.show.drafts.accept')}</Button>
        </div>
      )}
    </li>
  )
}

/** « Vu au bureau », « Confirmé par un acteur : GISER, 12 nov. », « Vu sur place, 3 nov. ». */
function VerificationPill({ item, titles }: { item: TerritoryItem; titles: Map<number, string> }) {
  const p = item.properties
  const level = item.verification ?? 'desk'
  const label = v('verification', level)
  const by = level === 'actor' ? (p.verified_by_id ? titles.get(p.verified_by_id) : null) ?? p.verified_by : level === 'site' ? p.verified_by : null
  const when = date(p.verified_on)
  const text = level === 'desk' ? label
    : by ? t('territories.show.badges.verification_by', { level: label, by, date: when ?? '' })
      : t('territories.show.badges.verification_on', { level: label, date: when ?? '' })
  return <Pill tone={level === 'site' ? 'leaf' : level === 'actor' ? 'prune' : 'humus'} className="max-w-full whitespace-normal!">{text}</Pill>
}
