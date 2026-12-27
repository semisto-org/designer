import { Plus } from 'lucide-react'
import clsx from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatDate, formatDecimal, plantedPrecision, strataLabel } from '@/components/plants/format'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { RowButton } from '@/components/ui/RowButton'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import PhaseSection, { loadPhases, type PhaseOption } from '@/map/implementation/PhaseSection'
import { appliesToPhase, appliesToVariant } from '@/map/panels/applies'
import { supportBearing } from '@/map/plants/espalier'
import IdentifySection from '@/map/plants/IdentifySection'
import KeptSizeFields from '@/map/plants/KeptSizeFields'
import { isNeighbour } from '@/map/plants/neighbour'
import OtherPropertiesSection from '@/map/plants/OtherPropertiesSection'
import { GRAFTABLE_STRATA, graftProperties, graftProperty, isSupportPlant, keptProperty, numberProperty, ownProperties, SUPPORT_ROLES, TRAINABLE_STRATA, trainingProperty } from '@/map/plants/properties'
import { knownRootstock, rootstocksFor } from '@/map/plants/rootstocks'
import { paletteItemOf } from '@/map/plants/strata'
import { trainedStrata } from '@/map/plants/trainedStrata'
import TreeLinksSection from '@/map/plants/TreeLinksSection'
import { VarietyField } from '@/map/plants/VarietyField'
import { tagsOf } from '@/map/tags/tags'
import TagsSection from '@/map/tags/TagsSection'
import { useVariants } from '@/map/variants/store'
import { variantOf } from '@/map/variants/variants'
import VariantSection from '@/map/variants/VariantSection'
import { GRAFT_FORMS, GRAFT_TRUNK, PLANT_TRAININGS, ROOTSTOCK_VIGORS, TRUNK_RANGE, type GraftForm } from '@/relief/growth'
import type { MapFeature } from '@/types'
import type { PlantSearchResult, SpeciesSummary } from '@/types/plants'
import type { PlantFacts } from './hooks'
import { NESTED, Part, reveal } from './parts'
import { PlantedForm } from './PlantedSheet'

type Line = {
  id: string
  label: string
  /** What the « + » chip says when it is more than the line's own name. */
  add?: string
  /** Null: nothing noted yet, the line waits as a chip. */
  value: ReactNode | null
  edit: ReactNode
}

const NURSERY_FORMS = ['bare_root', 'pot', 'root_ball'] as const

/**
 * « Fiche »: what is known of the plant, a line per fact. A line is touched
 * to be changed in place; what is not known yet waits in small « + » chips,
 * so an empty form never stands between the person and what is written.
 */
export function SheetTab({ feature, facts, save, open, onOpen, end }: {
  feature: MapFeature
  facts: PlantFacts
  save: (patch: Record<string, unknown>) => Promise<boolean>
  /** The line being changed. */
  open: string | null
  onOpen: (id: string | null) => void
  /** Sections other parts of the editor add to any element. */
  end: ReactNode
}) {
  const editor = useEditor()
  const p = feature.properties
  const id = p.id
  const { species, variety, grows, data } = facts
  const store = async (patch: Record<string, unknown>) => { await save(patch) }
  const training = trainingProperty(feature)
  const trainable = grows != null && TRAINABLE_STRATA.includes(grows)
  const lowered = trainable ? trainedStrata(grows, training) : null
  const graftable = training === 'free' && grows != null && GRAFTABLE_STRATA.includes(grows)
  const kept = keptProperty(feature)
  const succession = p.succession === 'support' || p.succession === 'productive' ? p.succession : ''
  const paletteRole = paletteItemOf(feature, data)?.role
  const support = isSupportPlant(feature, paletteRole)
  const supportUntil = numberProperty(feature, 'support_until')
  const nursery = NURSERY_FORMS.find((form) => form === p.nursery_form)
  const precision = plantedPrecision(p.planted_on_precision)
  const phases = usePhases(editor.map.id, appliesToPhase(feature))
  const phase = phases?.find((option) => option.id === p.phase_id)
  const variants = useVariants((s) => s.variants)
  const tags = tagsOf(feature)
  const apart = [isNeighbour(feature, editor.map.boundary) && t('plant_panel.sheet.neighbour'), p.potted === true && t('plant_panel.sheet.potted')].filter(Boolean).join(', ')

  // An espalier follows the wall, fence or trellis it stands by, when there is one.
  function train(value: string) {
    if (value === 'free') void save({ training: null, kept_height: null, kept_width: null, espalier_bearing: null })
    else void save({ training: value, espalier_bearing: value === 'espalier' ? p.espalier_bearing ?? supportBearing(feature, editor.features) : null })
  }

  const plant: Line[] = []
  if (species) {
    plant.push(
      { id: 'species', label: t('plant_panel.sheet.species'), value: species.commonName ?? species.latinName, edit: <SpeciesPicker feature={feature} facts={facts} onDone={() => onOpen(null)} /> },
      { id: 'variety', label: t('plant_panel.sheet.variety'), value: variety?.name ?? null, edit: <VarietyField species={species} variety={variety} onSave={store} /> },
    )
  }
  if (trainable) {
    plant.push({
      id: 'training', label: t('plant_panel.sheet.training'),
      value: training === 'free' && !kept ? null : [t(`plant_feature.trainings.${training}`), ...(['height', 'width'] as const).filter((k) => kept?.[k] != null).map((k) => t(`plant_feature.kept.value_kept_${k}`, { value: formatDecimal(kept![k]!) }))].join(', '),
      edit: (
        <>
          <Field label={t('plant_feature.training')} hint={t('plant_feature.training_hint')}>
            <Select value={training} onChange={(e) => train(e.target.value)}>
              {PLANT_TRAININGS.map((value) => <option key={value} value={value}>{t(`plant_feature.trainings.${value}`)}</option>)}
            </Select>
          </Field>
          {lowered && lowered !== grows && <p className="text-loam-700">{t('plant_feature.training_strata', { strata: strataLabel(lowered) })}</p>}
          {training !== 'free' && <KeptSizeFields feature={feature} training={training} save={store} />}
        </>
      ),
    })
  }
  if (facts.speciesId != null) {
    plant.push({
      id: 'succession', label: t('plant_panel.sheet.succession'),
      value: support ? (supportUntil != null ? t('plant_feature.support_summary_until', { count: supportUntil }) : t('plant_feature.support_summary'))
        : succession ? t(`plant_feature.successions.${succession}`) : null,
      edit: (
        <>
          <Field label={t('plant_feature.succession')} hint={t('plant_feature.succession_hint')}>
            <Select value={succession} onChange={(e) => void save({ succession: e.target.value || null })}>
              <option value="">{t(paletteRole != null && SUPPORT_ROLES.includes(paletteRole) ? 'plant_feature.successions.default_support' : 'plant_feature.successions.default_productive')}</option>
              <option value="support">{t('plant_feature.successions.support')}</option>
              <option value="productive">{t('plant_feature.successions.productive')}</option>
            </Select>
          </Field>
          {support && (
            <Field label={t('plant_feature.support_until')} hint={t('plant_feature.support_until_hint')}>
              <NumberInput key={`${id}:until:${supportUntil ?? ''}`} value={supportUntil} min={1} max={60} digits={0}
                placeholder={t('plant_feature.support_until_placeholder')} onValue={(value) => void save({ support_until: value })} />
            </Field>
          )}
        </>
      ),
    })
  }
  if (graftable) plant.push({ id: 'graft', label: t('plant_panel.sheet.graft'), value: graftText(feature, grows), edit: <GraftFields feature={feature} facts={facts} save={store} /> })
  plant.push(
    { id: 'number', label: t('plant_panel.sheet.number'), value: facts.number != null ? <span className="tabular-nums">{facts.number}</span> : null, edit: <NumberField feature={feature} number={facts.number} /> },
    { id: 'name', label: t('plant_panel.sheet.name'), value: p.name?.trim() || null, edit: <NameField feature={feature} /> },
  )

  const planting: Line[] = []
  if (!facts.draft) {
    planting.push({
      id: 'date', label: t('plant_panel.sheet.date'),
      value: !facts.plantedOn ? null : precision === 'unknown' ? t('plant_panel.sheet.date_unknown') : precision === 'year' ? facts.plantedOn.slice(0, 4) : formatDate(facts.plantedOn),
      edit: <PlantedForm key={`${id}:${facts.plantedOn}:${precision}`} feature={feature} planted={facts.plantedOn != null} onDone={() => onOpen(null)} />,
    })
  }
  planting.push({
    id: 'nursery', label: t('plant_panel.sheet.nursery'), value: nursery ? t(`plant_panel.sheet.nursery_forms.${nursery}`) : null,
    edit: (
      <Field label={t('plant_panel.sheet.nursery')} hint={t('plant_panel.sheet.nursery_hint')}>
        <Select value={nursery ?? ''} onChange={(e) => void save({ nursery_form: e.target.value || null })}>
          <option value="">{t('plant_panel.sheet.nursery_none')}</option>
          {NURSERY_FORMS.map((form) => <option key={form} value={form}>{t(`plant_panel.sheet.nursery_forms.${form}`)}</option>)}
        </Select>
      </Field>
    ),
  })

  const project: Line[] = []
  if (appliesToVariant(feature)) {
    const own = variantOf(p)
    project.push({ id: 'variant', label: t('plant_panel.sheet.visible_in'), value: variants.find((v) => v.id === own)?.name ?? t('plant_panel.sheet.everywhere'), edit: <VariantSection feature={feature} /> })
  }
  project.push(
    { id: 'notes', label: t('plant_panel.sheet.notes'), value: p.notes?.trim() ? <span className="whitespace-pre-line">{p.notes}</span> : null, edit: <NotesField feature={feature} /> },
    { id: 'tags', label: t('plant_panel.sheet.tags'), value: tags.length ? tags.join(', ') : null, edit: <TagsSection feature={feature} /> },
  )
  if (appliesToPhase(feature)) project.push({ id: 'phase', label: t('plant_panel.sheet.phase'), value: phase?.name ?? null, edit: <PhaseSection feature={feature} /> })
  project.push({ id: 'apart', label: t('plant_panel.sheet.apart'), add: t('plant_panel.sheet.apart_add'), value: apart || null, edit: <TreeLinksSection feature={feature} /> })

  return (
    <div className="space-y-4">
      {facts.speciesId == null && editor.canEdit && <WhoIsIt feature={feature} facts={facts} />}
      <Lines title={t('plant_panel.sheet.plant')} lines={plant} open={open} onOpen={onOpen} />
      <Lines title={t('plant_panel.sheet.planting')} lines={planting} open={open} onOpen={onOpen} />
      <Lines title={t('plant_panel.sheet.project')} lines={project} open={open} onOpen={onOpen} />
      <OtherPropertiesSection feature={feature} />
      {end}
    </div>
  )
}

/** A group of the sheet: its known lines, then what can be added to it. */
function Lines({ title, lines, open, onOpen }: { title: string; lines: Line[]; open: string | null; onOpen: (id: string | null) => void }) {
  const { canEdit } = useEditor()
  const shown = lines.filter((line) => line.value != null || (canEdit && open === line.id))
  const missing = canEdit ? lines.filter((line) => !shown.includes(line)) : []
  if (shown.length === 0 && missing.length === 0) return null
  return (
    <Part title={title}>
      {shown.length > 0 && (
        <div className="divide-y divide-loam-200">
          {shown.map((line) => <LineRow key={line.id} line={line} open={canEdit && open === line.id} onToggle={canEdit ? () => onOpen(open === line.id ? null : line.id) : undefined} />)}
        </div>
      )}
      {missing.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {missing.map((line) => (
            <ChipButton key={line.id} icon={<Plus aria-hidden />} className="min-h-9 !bg-white !ring-loam-400" onClick={() => onOpen(line.id)}>{line.add ?? line.label}</ChipButton>
          ))}
        </div>
      )}
    </Part>
  )
}

function LineRow({ line, open, onToggle }: { line: Line; open: boolean; onToggle?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const editId = `plant-line-${line.id}`
  // Opened from elsewhere (« Donner une date de plantation »), the line comes into view, ready to type in.
  useEffect(() => {
    if (!open) return
    reveal(box.current)
    box.current?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true })
  }, [open])
  const text = (
    <>
      <span className="w-26 shrink-0 text-loam-700">{line.label}</span>
      <span className="min-w-0 flex-1 break-words font-medium text-loam-900">{line.value ?? ''}</span>
    </>
  )
  if (!onToggle) return <div className="flex gap-2 py-2.5">{text}</div>
  return (
    <div>
      <RowButton aria-expanded={open} aria-controls={open ? editId : undefined} title={t('plant_panel.sheet.change')} onClick={onToggle} className="min-h-11 !items-center !gap-2 py-1.5">{text}</RowButton>
      {open && <div id={editId} ref={box} className={clsx('space-y-3 pb-3.5 pt-1', NESTED)}>{line.edit}</div>}
    </div>
  )
}

function usePhases(mapId: number, wanted: boolean): PhaseOption[] | null {
  const [phases, setPhases] = useState<PhaseOption[] | null>(null)
  useEffect(() => {
    if (!wanted) return
    let live = true
    void loadPhases(mapId).then((list) => { if (live) setPhases(list) })
    return () => { live = false }
  }, [mapId, wanted])
  return phases
}

/** A number typed freely, saved when one leaves the field; out of range, the last good value comes back. */
function NumberInput({ value, min, max, digits, placeholder, onValue }: { value: number | null; min: number; max: number; digits: number; placeholder?: string; onValue: (value: number | null) => void }) {
  return (
    <Input inputMode={digits ? 'decimal' : 'numeric'} className="!w-28" defaultValue={value ?? ''} placeholder={placeholder}
      onBlur={(e) => {
        const text = e.target.value.replace(',', '.').trim()
        const next = text === '' ? null : Number(Number(text).toFixed(digits))
        if (next === value) return
        if (next === null || (Number.isFinite(next) && next >= min && next <= max)) onValue(next)
        else e.target.value = value != null ? String(value) : ''
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
  )
}

/** The plant's number on the plan. One another plant holds is refused, then offered as a swap. */
function NumberField({ feature, number }: { feature: MapFeature; number: number | null }) {
  const editor = useEditor()
  const [taken, setTaken] = useState<number | null>(null)

  async function renumber(value: number, swap = false) {
    try {
      const saved = await editor.updateFeature(feature.properties.id, { properties: { ...ownProperties(feature), number: value }, swap_number: swap || undefined })
      setTaken(null)
      const other = saved.swapped?.properties.number
      if (swap && other != null) editor.notify(t('plant_feature.number_swapped', { number: String(other) }))
    } catch (e) {
      if (!swap && e instanceof ApiError && e.data.codes && JSON.stringify(e.data.codes).includes('number_taken')) setTaken(value)
      else editor.notify(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  return (
    <>
      <Field label={t('plant_feature.number')} hint={t('plant_feature.number_hint')}>
        <Input key={`${feature.properties.id}:${number ?? ''}`} type="number" min={1} inputMode="numeric" className="!w-28" defaultValue={number ?? ''}
          onBlur={(e) => {
            const value = Number(e.target.value)
            if (Number.isInteger(value) && value > 0 && value !== number) void renumber(value)
            else { e.target.value = number != null ? String(number) : ''; setTaken(null) }
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </Field>
      {taken != null && (
        <div role="alert" className="space-y-2 rounded-xl bg-humus-50 p-3 text-humus-900">
          <p>{t('plant_feature.number_taken', { number: String(taken) })}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void renumber(taken, true)}>{t('plant_feature.number_swap')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setTaken(null)}>{t('common.cancel')}</Button>
          </div>
        </div>
      )}
    </>
  )
}

/** Text a teammate can change live, never over the field one is typing in. */
function useLiveText(feature: MapFeature, key: 'name' | 'notes') {
  const editor = useEditor()
  const saved = feature.properties[key] ?? ''
  const [text, setText] = useState(saved)
  const typing = useRef(false)
  useEffect(() => { if (!typing.current) setText(saved) }, [saved])
  return {
    value: text,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onFocus: () => { typing.current = true },
    onBlur: () => {
      typing.current = false
      if (text !== saved) editor.updateFeature(feature.properties.id, { [key]: text }).catch((e: Error) => editor.notify(e.message, 'error'))
    },
  }
}

function NameField({ feature }: { feature: MapFeature }) {
  return <Field label={t('plant_panel.sheet.name')} hint={t('plant_panel.sheet.name_hint')}><Input {...useLiveText(feature, 'name')} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></Field>
}

function NotesField({ feature }: { feature: MapFeature }) {
  return <Field label={t('plant_panel.sheet.notes')}><Textarea rows={4} {...useLiveText(feature, 'notes')} /></Field>
}

function graftText(feature: MapFeature, strata: string): string | null {
  const graft = graftProperty(feature, strata)
  if (!graft) return null
  const stored = graftProperties(feature)
  const form = GRAFT_FORMS.find((f) => f === stored.form)
  const text = [
    form && t(`plant_feature.graft_form_names.${form}`),
    t('relief.page.growth.card.trunk', { value: formatDecimal(graft.trunk) }),
    t('relief.page.growth.card.vigor', { value: t(`plant_feature.vigor_names.${graft.vigor}`) }),
    stored.rootstock,
  ].filter(Boolean).join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** A grafted fruit tree: its form, its trunk and its rootstock. */
function GraftFields({ feature, facts, save }: { feature: MapFeature; facts: PlantFacts; save: (patch: Record<string, unknown>) => Promise<void> }) {
  const id = feature.properties.id
  const stored = graftProperties(feature)
  const graft = graftProperty(feature, facts.grows)
  const form = GRAFT_FORMS.includes(stored.form as GraftForm) ? (stored.form as GraftForm) : null
  return (
    <>
      <Field label={t('plant_feature.graft_form')} hint={t('plant_feature.graft_form_hint')}>
        <Select value={graft ? form ?? 'custom' : ''} onChange={(e) => {
          const value = e.target.value
          // A new form takes its usual trunk; « Non greffé » forgets the graft.
          if (value === '') void save({ graft_form: null, trunk_height: null, rootstock_vigor: null, rootstock: null })
          else if (value !== 'custom') void save({ graft_form: value, trunk_height: null })
        }}>
          <option value="">{t('plant_feature.graft_forms.none')}</option>
          {GRAFT_FORMS.map((value) => <option key={value} value={value}>{t(`plant_feature.graft_forms.${value}`)}</option>)}
          {graft && !form && <option value="custom">{t('plant_feature.graft_forms.custom')}</option>}
        </Select>
      </Field>
      {graft && (
        <>
          <Field label={t('plant_feature.trunk_height')} hint={t('plant_feature.trunk_height_hint')}>
            <NumberInput key={`${id}:trunk:${stored.trunkHeight ?? ''}:${form ?? ''}`} value={stored.trunkHeight ?? null} min={TRUNK_RANGE.min} max={TRUNK_RANGE.max} digits={2}
              placeholder={formatDecimal(form ? GRAFT_TRUNK[form] : graft.trunk)} onValue={(value) => void save({ trunk_height: value })} />
          </Field>
          <Field label={t('plant_feature.rootstock_vigor')} hint={t('plant_feature.rootstock_vigor_hint')}>
            <Select value={stored.vigor ?? ''} onChange={(e) => void save({ rootstock_vigor: e.target.value || null })}>
              <option value="">{t('plant_feature.rootstock_vigors.default', { vigor: t(`plant_feature.vigor_names.${graft.vigor}`) })}</option>
              {ROOTSTOCK_VIGORS.map((value) => <option key={value} value={value}>{t(`plant_feature.rootstock_vigors.${value}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('plant_feature.rootstock')} hint={t('plant_feature.rootstock_hint')}>
            <Input key={`${id}:rootstock:${stored.rootstock ?? ''}`} list={`rootstocks-${id}`} maxLength={40} defaultValue={stored.rootstock ?? ''} placeholder={t('plant_feature.rootstock_placeholder')}
              onBlur={(e) => {
                const value = e.target.value.trim() || null
                if (value === (stored.rootstock ?? null)) return
                // A known rootstock says how vigorous the tree will be.
                const known = knownRootstock(value)
                void save({ rootstock: known?.name ?? value, ...(known ? { rootstock_vigor: known.vigor } : {}) })
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
            <datalist id={`rootstocks-${id}`}>
              {rootstocksFor(facts.species?.latinName).map((r) => <option key={r.name} value={r.name}>{t(`plant_feature.vigor_names.${r.vigor}`)}</option>)}
            </datalist>
          </Field>
        </>
      )}
    </>
  )
}

/** « Qui est-ce ? »: a plant without a species, named by someone who knows it or from photos. */
function WhoIsIt({ feature, facts }: { feature: MapFeature; facts: PlantFacts }) {
  const month = new Date().getMonth() + 1
  return (
    <section className="space-y-3 rounded-2xl bg-white p-3.5 text-sm shadow-sm">
      <h3 className="font-serif text-xl font-medium text-loam-900">{t('plant_panel.sheet.who')}</h3>
      <p className="leading-relaxed text-loam-900">{t('plant_panel.sheet.who_why')}</p>
      <p className="font-semibold text-loam-900">{t('plant_panel.sheet.i_know')}</p>
      <SpeciesPicker feature={feature} facts={facts} />
      <HandNote tone="leaf">{t(month >= 11 || month <= 3 ? 'plant_panel.sheet.winter_photo' : 'plant_panel.sheet.photo_tip')}</HandNote>
    </section>
  )
}

/** The species, from the map's palette, the whole catalogue, or photos (Pl@ntNet). */
function SpeciesPicker({ feature, facts, onDone }: { feature: MapFeature; facts: PlantFacts; onDone?: () => void }) {
  const editor = useEditor()
  const palette = facts.data?.palette ?? []
  const current = palette.find((item) => item.speciesId === facts.speciesId && item.varietyId === facts.varietyId)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SpeciesSummary[] | null>(null)
  const [photo, setPhoto] = useState(false)
  const typed = query.trim()

  useEffect(() => {
    setResults(null)
    if (typed.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api<PlantSearchResult>(`/plants?${new URLSearchParams({ q: typed })}`, { signal: controller.signal })
        .then((r) => setResults(r.results.slice(0, 6)))
        .catch(() => undefined)
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [typed])

  async function choose(speciesId: number, varietyId: number | null) {
    const properties: Record<string, unknown> = { ...ownProperties(feature), species_id: speciesId, variety_id: varietyId }
    if (varietyId == null) delete properties.variety_id
    try {
      await editor.updateFeature(feature.properties.id, { properties })
      setQuery('')
      onDone?.()
    } catch (e) {
      editor.notify(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  return (
    <div className="space-y-3">
      {palette.length > 0 && (
        <Field label={t('plant_panel.sheet.from_palette')}>
          <Select value={current ? String(current.id) : ''} onChange={(e) => {
            const item = palette.find((i) => String(i.id) === e.target.value)
            if (item) void choose(item.speciesId, item.varietyId)
          }}>
            <option value="" disabled>{t('plant_feature.choose_placeholder')}</option>
            {palette.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </Field>
      )}
      <Field label={t('plant_panel.sheet.search')}>
        <Input type="search" value={query} placeholder={t('plant_panel.sheet.search_placeholder')} onChange={(e) => setQuery(e.target.value)} />
      </Field>
      <div aria-live="polite">
        {typed.length >= 2 && (!results ? <p className="text-loam-600">{t('plant_panel.sheet.searching')}</p>
          : results.length === 0 ? <p className="text-loam-700">{t('plant_panel.sheet.no_result')}</p> : (
            <ul className="divide-y divide-loam-200 rounded-xl bg-white ring-1 ring-loam-300">
              {results.map((species) => (
                <li key={species.id}>
                  <RowButton className="min-h-11 !flex-col !gap-0 px-3 py-1.5" onClick={() => void choose(species.id, null)}>
                    <span className="font-medium text-loam-900">{species.commonName ?? species.latinName}</span>
                    {species.commonName && <i className="text-loam-700">{species.latinName}</i>}
                  </RowButton>
                </li>
              ))}
            </ul>
          ))}
      </div>
      {photo ? <IdentifySection feature={feature} />
        : <Button variant="secondary" className="min-h-11 w-full" onClick={() => setPhoto(true)}>{t('plant_panel.sheet.by_photo')}</Button>}
    </div>
  )
}
