import { useEffect, useRef } from 'react'
import { countryName } from '@/components/plants/format'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Input, Select } from '@/components/ui/Field'
import { Kbd } from '@/components/ui/Kbd'
import { MonthCells } from '@/components/ui/MonthCells'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { pageUrl } from './articles'
import type { Proof, ReviewSheet, Value } from './types'
import type { Review } from './useReview'
import { fieldLabel, pageLabel, wordOf } from './values'

// ISO 3166-1, the countries a plant can be native to.
const COUNTRIES = 'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FO FR GA GB GD GE GH GL GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'.split(' ')

const PROOFS: Proof[] = ['wikipedia_en', 'wikipedia_fr', 'web', 'observed']
const proofLabel = (p: Proof) => (p === 'web' ? t('plant_review.edit.web') : p === 'observed' ? t('plant_review.edit.observed') : pageLabel(p))

/** Writing another value, and saying where it comes from: the page being read, another one, or the plant itself. */
export function ValueEditor({ sheet, field, review }: { sheet: ReviewSheet; field: string; review: Review }) {
  const box = useRef<HTMLFormElement>(null)
  const draft = review.draft!
  const { kind, options = [] } = review.specs[field]
  const set = (value: Value) => review.setDraft({ ...draft, value })
  const list = Array.isArray(draft.value) ? (draft.value as (string | number)[]) : []
  const toggle = (item: string | number) => set((list.includes(item) ? list.filter((x) => x !== item) : [...list, item]) as Value)
  useEffect(() => { box.current?.querySelector<HTMLElement>('input,select,button')?.focus() }, [])

  return (
    <form ref={box} className="mt-2 space-y-3 rounded-xl bg-white p-3.5 ring-1 ring-inset ring-prune-300"
      onSubmit={(e) => { e.preventDefault(); review.saveDraft((page) => pageUrl(sheet, page)) }}>
      {kind === 'months' ? (
        <MonthCells months={list as number[]} label={fieldLabel(field)} tone={field === 'flowering_months' ? 'prune' : 'humus'} onToggle={toggle} />
      ) : kind === 'one' || kind === 'many' ? (
        <div role="group" aria-label={fieldLabel(field)} className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <Chip key={o} on={kind === 'many' ? list.includes(o) : draft.value === o} onClick={() => (kind === 'many' ? toggle(o) : set(o))}>{wordOf(field, o)}</Chip>
          ))}
        </div>
      ) : kind === 'countries' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">{(list as string[]).map((c) => <Chip key={c} on onClick={() => toggle(c)}>{countryName(c)}</Chip>)}</div>
          <Select value="" aria-label={t('plant_review.edit.add_country')} className="min-h-11 max-w-xs" onChange={(e) => e.target.value && toggle(e.target.value)}>
            <option value="">{t('plant_review.edit.add_country')}</option>
            {COUNTRIES.filter((c) => !list.includes(c)).map((c) => ({ c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name, localeTag())).map(({ c, name }) => <option key={c} value={c}>{name}</option>)}
          </Select>
        </div>
      ) : (
        <label className="block">
          {kind !== 'text' && <span className="mb-1 block text-sm text-loam-500">{t(kind === 'metres' ? 'plant_review.edit.number' : kind === 'rating' ? 'plant_review.edit.rating' : 'plant_review.edit.whole')}</span>}
          <Input value={String(draft.value ?? '')} aria-label={kind === 'text' ? fieldLabel(field) : undefined} inputMode={kind === 'text' ? undefined : 'decimal'} maxLength={120}
            onChange={(e) => set(e.target.value)} className={kind === 'text' ? 'min-h-11 text-base!' : 'min-h-11 w-32! text-base!'} />
        </label>
      )}
      {draft.quote && <blockquote className="rounded-lg bg-humus-50 px-3 py-2.5 text-sm">« {draft.quote} »</blockquote>}
      <fieldset>
        <legend className="mb-1.5 text-loam-500">{t('plant_review.edit.proof')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {PROOFS.map((p) => <Chip key={p} on={draft.page === p} onClick={() => review.setDraft({ ...draft, page: draft.page === p ? null : p })}>{proofLabel(p)}</Chip>)}
        </div>
        {draft.page === 'web' && (
          <Input type="url" autoFocus value={draft.url} placeholder="https://" aria-label={t('plant_review.edit.url')} onChange={(e) => review.setDraft({ ...draft, url: e.target.value })} className="mt-2 min-h-11" />
        )}
        {!draft.page && <p className="mt-1.5 text-sm text-loam-500">{t('plant_review.edit.proof_none')}</p>}
      </fieldset>
      <div className="flex flex-wrap gap-1.5">
        <Button type="submit" className="min-h-11">{t('plant_review.edit.save')} <Kbd onDark>↵</Kbd></Button>
        <Button variant="ghost" className="min-h-11" onClick={() => review.setDraft(null)}>{t('plant_review.edit.cancel')} <Kbd>{t('plant_review.edit.escape')}</Kbd></Button>
      </div>
    </form>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return <ChipButton aria-pressed={on} onClick={onClick} className={on ? 'min-h-11 px-3.5! text-base! bg-prune-600! font-semibold text-white! ring-0!' : 'min-h-11 px-3.5! text-base! bg-white!'}>{children}</ChipButton>
}
