import { router } from '@inertiajs/react'
import { MapPin, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { t } from '@/lib/i18n'
import type { Geometry } from 'geojson'
import { WORK_KINDS } from '@/territories/works'
import type { TerritoryItem, TerritoryItemKind, TerritoryItemProperties } from '@/types/territories'

const f = (key: string) => t(`territories.show.fields.${key}`)
const v = (group: string, key: string) => t(`territories.show.values.${group}.${key}`)

const SOURCE_KINDS = ['plan', 'council', 'press', 'map', 'study', 'call', 'other']
const RIGHTS = ['open', 'restricted', 'unknown']
const MARKER_KINDS = ['flood', 'mudflow', 'erosion', 'lost_pond', 'lost_hedge', 'spring', 'other']
const PRECISIONS = ['day', 'month', 'season', 'year']
const RANKS = ['soil', 'slow', 'structure']
const THEMES = ['water', 'tree']
const LANDS = ['public', 'agricultural', 'private', 'unknown']
const ANSWERS = ['yes', 'no', 'thinking']
const DECISIONS = ['retained', 'postponed', 'dismissed']
const REQUEST_KINDS = ['document', 'info']
const REQUEST_STATES = ['to_ask', 'asked', 'received', 'refused']
const VERIFICATIONS = ['desk', 'actor', 'site']
const VERIFIABLE: TerritoryItemKind[] = ['expectation', 'basin', 'marker', 'lead']

/** The verification keys left empty are sent as null, so the server drops them (it merges what it receives). */
const VERIFICATION_KEYS = ['verified_by_id', 'verified_by', 'verified_on', 'confirm_with_id', 'confirm_question'] as const
const withCleared = (props: TerritoryItemProperties) =>
  ({ ...Object.fromEntries(VERIFICATION_KEYS.map((key) => [key, null])), ...Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined && value !== '')) })

/** One excerpt per paragraph: a blank line between two. */
const splitExcerpts = (text: string) => text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)
const joinExcerpts = (excerpts: unknown) => (Array.isArray(excerpts) ? excerpts.join('\n\n') : typeof excerpts === 'string' ? excerpts : '')

type Props = {
  territoryId: number
  kind: TerritoryItemKind
  item?: TerritoryItem
  /** Sources and expectations a marker, an expectation or a lead can point to. */
  sources: TerritoryItem[]
  expectations: TerritoryItem[]
  /** The territory's sub-basins, upstream first, that a marker or a lead belongs to. */
  basins: TerritoryItem[]
  /** The people and organisations a request is addressed to. */
  actors: TerritoryItem[]
  /** Asks the map for one click; resolves the point, or null when cancelled. */
  place: (done: (geometry: Geometry | null) => void) => void
  onDone: () => void
}

/** Adds or changes one entry of the dossier, with the fields its kind keeps. */
export function ItemForm({ territoryId, kind, item, sources, expectations, basins, actors, place, onDone }: Props) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [body, setBody] = useState(item?.body ?? '')
  const [props, setProps] = useState<TerritoryItemProperties>(item?.properties ?? (kind === 'marker' ? { proof: 'computed', verification: 'desk' } : kind === 'lead' ? { rank: 'soil', theme: 'water', land: 'unknown' } : kind === 'request' ? { request_kind: 'document', state: 'to_ask' } : {}))
  const [excerpts, setExcerpts] = useState(joinExcerpts(item?.properties.excerpts))
  const [species, setSpecies] = useState(joinExcerpts(item?.properties.species))
  const [geometry, setGeometry] = useState<Geometry | null>(item?.geometry ?? null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)

  const set = <K extends keyof TerritoryItemProperties>(key: K, value: TerritoryItemProperties[K]) => setProps((p) => ({ ...p, [key]: value }))
  const setIn = <K extends 'farmer' | 'keeper' | 'decision' | 'quantities'>(group: K, key: string, value: unknown) =>
    setProps((p) => ({ ...p, [group]: { ...(p[group] ?? {}), [key]: value } }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    const data: Record<string, string | number | File> = {
      kind, title: title.trim(), body,
      properties: JSON.stringify(kind === 'source' ? { ...props, excerpts: splitExcerpts(excerpts) } : kind === 'lead' ? withCleared({ ...props, species: splitExcerpts(species) }) : VERIFIABLE.includes(kind) ? withCleared(props) : props),
      geometry: geometry ? JSON.stringify(geometry) : '',
      tab: kind,
    }
    if (file) data.file = file
    const options = { preserveScroll: true, forceFormData: !!file, onSuccess: onDone, onFinish: () => setBusy(false) }
    if (item) router.post(`/territories/${territoryId}/items/${item.id}`, { ...data, _method: 'patch', lock_version: item.lockVersion }, options)
    else router.post(`/territories/${territoryId}/items`, data, options)
  }

  const pickIds = (key: 'source_ids' | 'expectation_ids', list: TerritoryItem[], label: string) => list.length > 0 && (
    <fieldset>
      <legend className="text-base font-medium text-loam-700">{label}</legend>
      <div className="mt-1 grid gap-1">
        {list.map((other) => {
          const ids = props[key] ?? []
          return (
            <label key={other.id} className="flex items-start gap-2 text-base text-loam-700">
              <input type="checkbox" className="mt-0.5" checked={ids.includes(other.id)}
                onChange={(e) => set(key, e.target.checked ? [...ids, other.id] : ids.filter((id) => id !== other.id))} />
              {other.title}
            </label>
          )
        })}
      </div>
    </fieldset>
  )

  const choice = (label: string, value: string | undefined, values: string[], group: string, onChange: (value: string) => void, blank = false) => (
    <Field label={label}>
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {blank && <option value="">{t('territories.show.values.none')}</option>}
        {values.map((key) => <option key={key} value={key}>{v(group, key)}</option>)}
      </Select>
    </Field>
  )

  const basinPick = basins.length > 0 && (
    <Field label={f('basin_id')}>
      <Select value={props.basin_id ?? ''} onChange={(e) => set('basin_id', e.target.value ? Number(e.target.value) : undefined)}>
        <option value="">{t('territories.show.values.none')}</option>
        {basins.map((basin) => <option key={basin.id} value={basin.id}>{basin.properties.order ? `${basin.properties.order}. ` : ''}{basin.title}</option>)}
      </Select>
    </Field>
  )

  const placeButton = (kind === 'marker' || kind === 'lead') && (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" onClick={() => place((g) => { if (g) setGeometry(g) })}>
        <MapPin className="h-4 w-4" aria-hidden />
        {geometry ? t('territories.show.placed') : t('territories.show.place_on_map')}
      </Button>
      {geometry && (
        <Button size="sm" variant="ghost" onClick={() => setGeometry(null)}>
          <X className="h-4 w-4" aria-hidden />
          {t('territories.show.remove_place')}
        </Button>
      )}
    </div>
  )

  let fields: ReactNode = null
  if (kind === 'actor') {
    fields = (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f('organization')}><Input value={props.organization ?? ''} onChange={(e) => set('organization', e.target.value)} /></Field>
          <Field label={f('function')}><Input value={props.function ?? ''} onChange={(e) => set('function', e.target.value)} /></Field>
          <Field label={f('met_on')}><Input type="date" value={props.met_on ?? ''} onChange={(e) => set('met_on', e.target.value)} /></Field>
          <Field label={f('contact')}><Input value={props.contact ?? ''} onChange={(e) => set('contact', e.target.value)} /></Field>
        </div>
      </>
    )
  } else if (kind === 'source') {
    fields = (
      <>
        <Field label={f('url')}><Input type="url" value={props.url ?? ''} onChange={(e) => set('url', e.target.value)} placeholder="https://" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f('author')}><Input value={props.author ?? ''} onChange={(e) => set('author', e.target.value)} /></Field>
          <Field label={f('published_on')}><Input value={props.published_on ?? ''} onChange={(e) => set('published_on', e.target.value)} placeholder="2021-07" /></Field>
          {choice(f('source_kind'), props.source_kind, SOURCE_KINDS, 'source_kind', (x) => set('source_kind', x), true)}
          {choice(f('rights'), props.rights ?? 'unknown', RIGHTS, 'rights', (x) => set('rights', x as TerritoryItemProperties['rights']))}
        </div>
        <Field label={f('excerpts')} hint={f('excerpts_hint')}><Textarea rows={4} value={excerpts} onChange={(e) => setExcerpts(e.target.value)} /></Field>
        {props.rights === 'open' && (
          <Field label={f('file')} hint={item?.file?.name}>
            <Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
        )}
      </>
    )
  } else if (kind === 'expectation') {
    fields = (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f('year')}><Input type="number" min={1900} max={2100} value={props.year ?? ''} onChange={(e) => set('year', e.target.value ? Number(e.target.value) : undefined)} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-base text-loam-700">
            <input type="checkbox" checked={props.validated === true} onChange={(e) => set('validated', e.target.checked)} />
            {f('validated')}
          </label>
        </div>
        {pickIds('source_ids', sources, f('source_ids'))}
      </>
    )
  } else if (kind === 'basin') {
    fields = (
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={f('basin_order')} hint={f('basin_order_hint')}>
          <Input type="number" min={1} max={99} value={props.order ?? ''} onChange={(e) => set('order', e.target.value ? Number(e.target.value) : undefined)} />
        </Field>
        <Field label={f('outlet')}><Input value={props.outlet ?? ''} onChange={(e) => set('outlet', e.target.value)} placeholder="le Bocq" /></Field>
        <Field label={f('priority')}>
          <Select value={props.priority ?? ''} onChange={(e) => set('priority', (e.target.value || undefined) as TerritoryItemProperties['priority'])}>
            <option value="">{v('priority', 'derived')}</option>
            {(['high', 'medium', 'low'] as const).map((key) => <option key={key} value={key}>{v('priority', key)}</option>)}
          </Select>
        </Field>
        <Field label={f('priority_reason')}><Input value={props.priority_reason ?? ''} onChange={(e) => set('priority_reason', e.target.value)} /></Field>
      </div>
    )
  } else if (kind === 'marker') {
    fields = (
      <>
        {basinPick}
        <div className="grid gap-3 sm:grid-cols-3">
          {choice(f('marker_kind'), props.marker_kind, MARKER_KINDS, 'marker_kind', (x) => set('marker_kind', x), true)}
          <Field label={f('occurred_on')}><Input value={props.occurred_on ?? ''} onChange={(e) => set('occurred_on', e.target.value)} placeholder="2021-07-14" /></Field>
          {choice(f('occurred_precision'), props.occurred_precision, PRECISIONS, 'occurred_precision', (x) => set('occurred_precision', (x || undefined) as TerritoryItemProperties['occurred_precision']), true)}
        </div>
        {pickIds('source_ids', sources, f('source_ids'))}
        {placeButton}
      </>
    )
  } else if (kind === 'lead') {
    const needsFarmer = props.land === 'agricultural' || props.land === 'private'
    fields = (
      <>
        {basinPick}
        <div className="grid gap-3 sm:grid-cols-3">
          {choice(f('rank'), props.rank, RANKS, 'rank', (x) => set('rank', x as TerritoryItemProperties['rank']))}
          {choice(f('theme'), props.theme, THEMES, 'theme', (x) => set('theme', x as TerritoryItemProperties['theme']))}
          {choice(f('land'), props.land ?? 'unknown', LANDS, 'land', (x) => set('land', x as TerritoryItemProperties['land']))}
        </div>
        <Field label={f('magnitude')} hint={f('magnitude_hint')}><Input value={props.magnitude ?? ''} onChange={(e) => set('magnitude', e.target.value)} /></Field>
        <Group title={f('work')}>
          {choice(f('work_kind'), props.work_kind, WORK_KINDS, 'work_kind', (x) => set('work_kind', x as TerritoryItemProperties['work_kind']), true)}
          <div className="grid gap-3 sm:grid-cols-3">
            {(['length_m', 'area_m2', 'trees', 'shrubs', 'volume_m3'] as const).map((key) => (
              <Field key={key} label={f(key)}>
                <Input type="number" min={0} value={props.quantities?.[key] ?? ''} onChange={(e) => setIn('quantities', key, e.target.value ? Number(e.target.value) : undefined)} />
              </Field>
            ))}
          </div>
          <p className="text-base text-loam-500">{f('quantities_hint')}</p>
          <Field label={f('species')} hint={f('species_hint')}><Textarea rows={3} value={species} onChange={(e) => setSpecies(e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={f('timing')}><Input value={props.timing ?? ''} placeholder={f('timing_placeholder')} onChange={(e) => set('timing', e.target.value)} /></Field>
            <Field label={f('funding')}><Input value={props.funding ?? ''} placeholder={f('funding_placeholder')} onChange={(e) => set('funding', e.target.value)} /></Field>
          </div>
        </Group>
        {pickIds('expectation_ids', expectations, f('expectation_ids'))}
        {placeButton}
        {needsFarmer && (
          <Group title={f('farmer')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={f('farmer_contacted_on')}><Input type="date" value={props.farmer?.contacted_on ?? ''} onChange={(e) => setIn('farmer', 'contacted_on', e.target.value)} /></Field>
              {choice(f('farmer_answer'), props.farmer?.answer, ANSWERS, 'farmer_answer', (x) => setIn('farmer', 'answer', x), true)}
            </div>
            <Field label={f('farmer_note')}><Input value={props.farmer?.note ?? ''} onChange={(e) => setIn('farmer', 'note', e.target.value)} /></Field>
          </Group>
        )}
        <Group title={f('keeper')}>
          <Field label={f('keeper_role')}><Input value={props.keeper?.role ?? ''} onChange={(e) => setIn('keeper', 'role', e.target.value)} /></Field>
          <Field label={f('keeper_gestures')}><Input value={props.keeper?.gestures ?? ''} onChange={(e) => setIn('keeper', 'gestures', e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={f('keeper_hours')}><Input type="number" min={0} value={props.keeper?.hours_per_year ?? ''} onChange={(e) => setIn('keeper', 'hours_per_year', e.target.value ? Number(e.target.value) : undefined)} /></Field>
            <Field label={f('keeper_lifespan')}><Input type="number" min={0} value={props.keeper?.lifespan_years ?? ''} onChange={(e) => setIn('keeper', 'lifespan_years', e.target.value ? Number(e.target.value) : undefined)} /></Field>
            <Field label={f('keeper_agreement')}><Input value={props.keeper?.agreement ?? ''} onChange={(e) => setIn('keeper', 'agreement', e.target.value)} /></Field>
          </div>
        </Group>
        <Group title={f('decision')}>
          <div className="grid gap-3 sm:grid-cols-3">
            {choice(f('decision_status'), props.decision?.status, DECISIONS, 'decision', (x) => setIn('decision', 'status', x), true)}
            <Field label={f('decision_on')}><Input type="date" value={props.decision?.decided_on ?? ''} onChange={(e) => setIn('decision', 'decided_on', e.target.value)} /></Field>
            <Field label={f('first_step')}>
              <Select value={props.first_step ?? ''} onChange={(e) => set('first_step', e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">{t('territories.show.values.none')}</option>
                {[1, 2, 3].map((n) => <option key={n} value={n}>{v('first_step', String(n))}</option>)}
              </Select>
            </Field>
          </div>
          <Field label={f('decision_reason')}><Input value={props.decision?.reason ?? ''} onChange={(e) => setIn('decision', 'reason', e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-base text-loam-700">
            <input type="checkbox" checked={props.this_winter === true} onChange={(e) => set('this_winter', e.target.checked)} />
            {f('this_winter')}
          </label>
        </Group>
      </>
    )
  }

  if (kind === 'request') {
    const pick = (key: 'actor_id' | 'source_id', list: TerritoryItem[]) => list.length > 0 && (
      <Field label={f(key)}>
        <Select value={props[key] ?? ''} onChange={(e) => set(key, e.target.value ? Number(e.target.value) : undefined)}>
          <option value="">{t('territories.show.values.none')}</option>
          {list.map((other) => <option key={other.id} value={other.id}>{other.title}</option>)}
        </Select>
      </Field>
    )
    fields = (
      <>
        <div className="grid gap-3 sm:grid-cols-2">
          {choice(f('request_kind'), props.request_kind, REQUEST_KINDS, 'request_kind', (x) => set('request_kind', x as TerritoryItemProperties['request_kind']))}
          {choice(f('state'), props.state ?? 'to_ask', REQUEST_STATES, 'request_state', (x) => set('state', x as TerritoryItemProperties['state']))}
        </div>
        <Field label={f('from')}><Input value={props.from ?? ''} onChange={(e) => set('from', e.target.value)} placeholder={f('from_placeholder')} /></Field>
        {pick('actor_id', actors)}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f('asked_on')}><Input type="date" value={props.asked_on ?? ''} onChange={(e) => set('asked_on', e.target.value)} /></Field>
          <Field label={f('received_on')}><Input type="date" value={props.received_on ?? ''} onChange={(e) => set('received_on', e.target.value)} /></Field>
        </div>
        {props.state === 'received' && pick('source_id', sources)}
      </>
    )
  }

  const level = props.verification ?? 'desk'
  const verification = VERIFIABLE.includes(kind) && (
    <Group title={f('verification')}>
      <p className="text-base text-loam-600">{f('verification_hint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {choice(f('verification_level'), level, VERIFICATIONS, 'verification', (x) => {
          set('verification', x as TerritoryItemProperties['verification'])
          if (x !== 'desk' && !props.verified_on) set('verified_on', new Date().toISOString().slice(0, 10))
        })}
        {level !== 'desk' && <Field label={f('verified_on')}><Input type="date" value={props.verified_on ?? ''} onChange={(e) => set('verified_on', e.target.value)} /></Field>}
      </div>
      {level === 'actor' && actors.length > 0 && (
        <Field label={f('verified_by_id')}>
          <Select value={props.verified_by_id ?? ''} onChange={(e) => set('verified_by_id', e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">{t('territories.show.values.none')}</option>
            {actors.map((actor) => <option key={actor.id} value={actor.id}>{actor.title}</option>)}
          </Select>
        </Field>
      )}
      {level !== 'desk' && (!props.verified_by_id || level === 'site') && (
        <Field label={level === 'site' ? f('verified_by_site') : f('verified_by')}><Input value={props.verified_by ?? ''} onChange={(e) => set('verified_by', e.target.value)} /></Field>
      )}
      {level !== 'site' && actors.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f('confirm_with_id')}>
            <Select value={props.confirm_with_id ?? ''} onChange={(e) => set('confirm_with_id', e.target.value ? Number(e.target.value) : undefined)}>
              <option value="">{t('territories.show.values.none')}</option>
              {actors.map((actor) => <option key={actor.id} value={actor.id}>{actor.title}</option>)}
            </Select>
          </Field>
          {props.confirm_with_id && (
            <Field label={f('confirm_question')}><Input value={props.confirm_question ?? ''} onChange={(e) => set('confirm_question', e.target.value)} placeholder={f('confirm_question_placeholder')} /></Field>
          )}
        </div>
      )}
    </Group>
  )

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-2xl bg-loam-50 p-4 ring-1 ring-loam-200">
      <Field label={f('title')}><Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus /></Field>
      {fields}
      {verification}
      <Field label={f('body')}><Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>{t('territories.show.cancel')}</Button>
        <Button type="submit" disabled={busy || !title.trim()}>{t('territories.show.save')}</Button>
      </div>
    </form>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3 rounded-xl bg-white p-3 ring-1 ring-loam-200">
      <legend className="px-1 text-base font-semibold text-prune-800">{title}</legend>
      {children}
    </fieldset>
  )
}
