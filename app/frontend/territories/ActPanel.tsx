import clsx from 'clsx'
import { ChevronDown, Copy, Footprints, MapPin, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { Pill } from '@/components/ui/Pill'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { TerritoryItem, VerificationCounts } from '@/types/territories'
import { basinName, type BasinRow } from './act'
import { PRIORITY_TONES, VerificationProgress } from './Summary'

const a = (key: string, options?: Record<string, string | number>) => t(`territories.act.${key}`, options)

/**
 * « Agir »: where to act first, sub-basin by sub-basin, and the works
 * proposed in each with their quantities. A sub-basin without works says
 * what to ask your AI, and the main way forward is outdoors (the tour of
 * what is left to check on site).
 */
export function ActPanel({ territoryId, territoryName, rows, verification, canEdit, openBasin, onOpenBasin, selected, onSelect, onAddLead }: {
  territoryId: number
  territoryName: string
  rows: BasinRow[]
  verification: VerificationCounts
  canEdit: boolean
  openBasin: number | null
  onOpenBasin: (id: number | null) => void
  selected: number | null
  onSelect: (id: number) => void
  onAddLead: () => void
}) {
  const [othersOpen, setOthersOpen] = useState(false)
  const first = rows.filter((row) => row.rank != null)
  const others = rows.filter((row) => row.rank == null)
  const shownOthers = othersOpen || others.some((row) => row.item.id === openBasin) ? others : []

  return (
    <div className="grid gap-6 px-5 py-5">

      <section aria-labelledby="act-first">
        <h2 id="act-first" className="text-2xl">{a('first_title')}</h2>
        {first.length === 0 ? (
          <p className="mt-2 text-base text-loam-600">{rows.length === 0 ? a('no_basins') : a('first_none')}</p>
        ) : (
          <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
            {first.map((row) => (
              <BasinCard key={row.item.id} row={row} open={openBasin === row.item.id} onToggle={() => onOpenBasin(openBasin === row.item.id ? null : row.item.id)}
                territoryName={territoryName} canEdit={canEdit} selected={selected} onSelect={onSelect} onAddLead={onAddLead} />
            ))}
          </ol>
        )}
      </section>

      {others.length > 0 && (
        <section aria-labelledby="act-others">
          <Button variant="ghost" className="-mx-3" onClick={() => setOthersOpen((o) => !o)} aria-expanded={shownOthers.length > 0}>
            <span id="act-others" className="text-base">{a('others', { count: others.length })}</span>
            <ChevronDown className={clsx('h-4 w-4 transition-transform', shownOthers.length > 0 && 'rotate-180')} aria-hidden />
          </Button>
          {shownOthers.length > 0 && (
            <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2">
              {shownOthers.map((row) => (
                <BasinCard key={row.item.id} row={row} compact open={openBasin === row.item.id} onToggle={() => onOpenBasin(openBasin === row.item.id ? null : row.item.id)}
                  territoryName={territoryName} canEdit={canEdit} selected={selected} onSelect={onSelect} onAddLead={onAddLead} />
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="act-check" className="grid gap-3 border-t border-loam-100 pt-5">
        <h2 id="act-check" className="text-2xl">{a('check_title')}</h2>
        <VerificationProgress counts={verification} territoryId={territoryId} />
        {(verification.toVisit > 0 || verification.waiting > 0) && (
          <ButtonLink href={`/territories/${territoryId}/confirmations?view=tour`} variant="leaf" className="justify-self-start">
            <Footprints className="h-4 w-4" aria-hidden />{a('tour', { count: verification.toVisit + verification.waiting })}
          </ButtonLink>
        )}
      </section>
    </div>
  )
}

function BasinCard({ row, open, onToggle, compact = false, territoryName, canEdit, selected, onSelect, onAddLead }: {
  row: BasinRow
  open: boolean
  onToggle: () => void
  compact?: boolean
  territoryName: string
  canEdit: boolean
  selected: number | null
  onSelect: (id: number) => void
  onAddLead: () => void
}) {
  const { name, code } = basinName(row.item.title)
  const tone = row.level === 'high' ? 'text-clay-700' : row.level === 'medium' ? 'text-humus-700' : 'text-prune-700'
  return (
    <li id={`basin-${row.item.id}`} className={clsx('min-w-0 rounded-2xl ring-1 transition', open ? (row.level === 'high' ? 'bg-clay-50/50 ring-clay-200' : 'bg-loam-50 ring-loam-300') : 'bg-white ring-loam-200')}>
      <RowButton onClick={onToggle} aria-expanded={open} className={clsx('p-3.5', open && 'hover:bg-transparent')}>
        {row.rank != null && (
          <span className={clsx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white font-serif text-lg font-semibold ring-2 ring-current', tone)} aria-label={a('rank', { rank: row.rank })}>{row.rank}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className={clsx('block font-medium text-loam-900', compact ? 'text-base' : 'text-lg leading-snug')}>{name}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-loam-600">
            {row.level && <Pill tone={PRIORITY_TONES[row.level]}>{t(`territories.legend.priority_${row.level}`)}</Pill>}
            {row.damage.length > 0 && (
              <span className="inline-flex flex-wrap items-center gap-x-2" aria-label={a('damage_years', { count: row.damage.length })}>
                {row.damage.map((d) => (
                  <span key={d.id} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-clay-500" aria-hidden />{d.year ?? '?'}</span>
                ))}
              </span>
            )}
            <span>{row.leads.length > 0 ? a('works_count', { count: row.leads.length }) : a('works_none')}</span>
            {code && <span className="text-loam-500">{code}</span>}
          </span>
        </span>
        <ChevronDown className={clsx('mt-1.5 h-4 w-4 shrink-0 text-loam-500 transition-transform', open && 'rotate-180')} aria-hidden />
      </RowButton>

      {open && (
        <div className="grid min-w-0 gap-3 px-3.5 pb-4">
          {row.item.properties.priority_reason && <p className="text-base text-loam-800">{row.item.properties.priority_reason}</p>}
          {row.leads.length > 0 ? (
            <ul className="grid gap-1.5">
              {row.leads.map((lead) => <WorkRow key={lead.id} lead={lead} selected={selected === lead.id} onSelect={() => onSelect(lead.id)} />)}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-loam-300 bg-white p-3.5">
              <p className="flex items-center gap-2 font-medium text-loam-900"><Sparkles className="h-4 w-4 text-prune-600" aria-hidden />{a('empty_title')}</p>
              <p className="mt-1 text-base text-loam-700">{a('empty_why')}</p>
              <PromptToCopy text={a('empty_prompt', { basin: name, territory: territoryName })} />
              {canEdit && (
                <Button size="sm" variant="ghost" className="-mx-3 mt-1" onClick={onAddLead}><Plus className="h-4 w-4" aria-hidden />{a('add_work')}</Button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/** One work under its sub-basin: what, how much, and how far it was checked. */
function WorkRow({ lead, selected, onSelect }: { lead: TerritoryItem; selected: boolean; onSelect: () => void }) {
  const p = lead.properties
  const seen = lead.verification === 'site'
  return (
    <li>
      <RowButton onClick={onSelect} aria-pressed={selected} className={clsx('bg-white px-3 py-2.5', selected ? 'ring-2 ring-prune-500' : seen ? 'ring-1 ring-loam-200' : 'border border-dashed border-loam-300')}>
        <span className={clsx('mt-2 block h-1 w-5 shrink-0 rounded-full', p.theme === 'tree' ? 'bg-leaf-600' : 'bg-prune-500')} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium text-loam-900">{lead.title}</span>
          <span className="mt-0.5 flex flex-wrap gap-x-2 text-base text-loam-600">
            {p.rank && <span>{t(`territories.show.values.rank_short.${p.rank}`)}</span>}
            <span>{seen ? a('work_seen') : a('work_to_check')}</span>
          </span>
        </span>
        {p.magnitude && <span className="shrink-0 text-base font-semibold tabular-nums text-loam-900">{p.magnitude}</span>}
        {lead.geometry && <MapPin className="mt-1 h-4 w-4 shrink-0 text-loam-500" aria-hidden />}
      </RowButton>
    </li>
  )
}

/** The request to hand to your AI, readable in full, copied in one gesture. */
function PromptToCopy({ text }: { text: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast(a('prompt_copied'))
    } catch {
      toast(a('prompt_copy_failed'))
    }
  }
  return (
    <div className="mt-2">
      <blockquote className="border-l-2 border-prune-300 pl-3 text-base text-loam-800">{text}</blockquote>
      <Button size="sm" variant="secondary" className="mt-2" onClick={copy}><Copy className="h-4 w-4" aria-hidden />{a('prompt_copy')}</Button>
    </div>
  )
}
