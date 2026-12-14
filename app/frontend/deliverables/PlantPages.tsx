// The client deliverable's plant pages (Michael, 2026-12-01): « Palette
// végétale » (the plants of the plan, what already grows on the land, then
// each variant's project) and « Calendrier de récolte » (what the garden
// gives, month by month), and the sheet a plant opens, from the plan or the
// palette: this plant (its number, when it went into the ground, its size)
// and what the catalogue knows of its species and variety.
import clsx from 'clsx'
import { CalendarPlus, Check, ListPlus, Sprout } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MonthsCalendar } from '@/components/plants/MonthsCalendar'
import { MONTH_KEYS, formatDecimal, metres, strataLabel, vocab } from '@/components/plants/format'
import { photoCredit } from '@/components/plants/SpeciesPhoto'
import { Button, ButtonLink } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { downloadIcs, icsCalendar, monthRuns, type MonthRun } from '@/deliverables/calendarIcs'
import { Segmented } from '@/components/ui/Segmented'
import { Sheet } from '@/components/ui/Sheet'
import { formatDate } from '@/collab/time'
import { t } from '@/lib/i18n'
import { STRATA_COLORS, inkOn } from '@/map/plants/strataColors'
import type { PublicGrowth } from '@/public_maps/garden'
import type { DeliverablePlantGroup, DeliverablePlantRow, DeliverablePlants, DeliverableTasks } from '@/types/collab'
import type { SpeciesPhoto } from '@/types/plants'

const monthName = (month: number) => t(`plants.vocabulary.months.${MONTH_KEYS[month - 1]}`)
const colorOf = (strata: string) => STRATA_COLORS[strata as keyof typeof STRATA_COLORS] ?? STRATA_COLORS.shrub

export function groupLabel(group: DeliverablePlantGroup) {
  if (group.key === 'existing') return t('deliverables.page.group_existing')
  return group.name ?? t('deliverables.page.group_project')
}

export const rowName = (row: { name: string | null }) => row.name ?? t('deliverables.page.unnamed_plant')

/** The group shown: the one the plan shows (its variant), else the first project group, else the first. */
function useGroup(groups: DeliverablePlantGroup[], variantId: number | null) {
  const initial = groups.find((g) => g.variantId != null && g.variantId === variantId)?.key
    ?? groups.find((g) => g.key !== 'existing')?.key ?? groups[0]?.key ?? ''
  const [key, setKey] = useState(initial)
  const group = groups.find((g) => g.key === key) ?? groups[0]
  return [group, setKey] as const
}

function GroupSwitch({ groups, value, onChange }: { groups: DeliverablePlantGroup[]; value: string; onChange: (key: string) => void }) {
  if (groups.length < 2) return null
  return (
    <div className="overflow-x-auto pb-1">
      <Segmented value={value} onChange={onChange} label={t('deliverables.page.palette_title')}
        options={groups.map((g) => ({ value: g.key, label: groupLabel(g) }))} />
    </div>
  )
}

/** A plant's number as the plan draws it: a circle of its strata colour on a white ring. */
function Pastille({ strata, children, className }: { strata: string; children: React.ReactNode; className?: string }) {
  const color = colorOf(strata)
  return (
    <span className={clsx('inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 text-sm font-medium shadow-sm ring-2 ring-white', className)} style={{ background: color, color: inkOn(color) }}>
      {children}
    </span>
  )
}

/** The numbers of a line of the palette, each in its circle, as on the plan. */
function Pastilles({ numbers, strata }: { numbers: string[]; strata: string }) {
  if (numbers.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1" aria-label={t('deliverables.page.numbers', { numbers: numbers.join(', ') })}>
      {numbers.map((n) => <Pastille key={n} strata={strata}>{n}</Pastille>)}
    </span>
  )
}

/** « Palette végétale »: one line per species and variety, by layer of the forest. */
export function PalettePage({ plants, variantId, onOpen }: { plants: DeliverablePlants; variantId: number | null; onOpen: (row: DeliverablePlantRow) => void }) {
  const [group, setGroup] = useGroup(plants.groups, variantId)
  const byStrata = useMemo(() => {
    const map = new Map<string, DeliverablePlantRow[]>()
    group?.rows.forEach((row) => map.set(row.strata, [...(map.get(row.strata) ?? []), row]))
    return [...map.entries()]
  }, [group])
  if (!group) return null
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h2 className="font-serif text-3xl">{t('deliverables.page.palette_title')}</h2>
        <p className="max-w-2xl text-loam-600">{t(plants.speciesToCome ? 'deliverables.page.palette_intro_species_to_come' : 'deliverables.page.palette_intro')}</p>
      </header>
      <GroupSwitch groups={plants.groups} value={group.key} onChange={setGroup} />
      {byStrata.map(([strata, rows]) => (
        <section key={strata} className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium uppercase tracking-wide text-loam-500">
            <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: colorOf(strata) }} />
            {strataLabel(strata)}
          </h3>
          <ul className="grid gap-2 md:grid-cols-2">
            {rows.map((row) => {
              const species = row.speciesId != null ? plants.species[String(row.speciesId)] : undefined
              return (
                <li key={row.key} className="rounded-2xl bg-white shadow-sm ring-1 ring-loam-900/10">
                  <RowButton onClick={() => onOpen(row)} className="p-3">
                    <Thumb photo={species?.photo ?? null} strata={row.strata} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-loam-900">{rowName(row)}</span>
                      {row.latinName && <span className="block truncate text-sm text-loam-500">{row.latinName}</span>}
                      {row.numbers.length > 0 && <span className="mt-1.5 block"><Pastilles numbers={row.numbers} strata={row.strata} /></span>}
                      <OwnNames row={row} />
                    </span>
                    <span className="shrink-0 text-sm text-loam-600">{t('deliverables.page.plants_count', { count: row.count })}</span>
                  </RowButton>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** « 5 Cerisier Tardif de Schneider, 25 Cerisier Annabella »: the names the team gave the line's plants. */
function OwnNames({ row }: { row: DeliverablePlantRow }) {
  if (!row.ownNames?.length) return null
  return (
    <span className="mt-1.5 block text-sm text-loam-700">
      {row.ownNames.map((n) => (n.number ? `${n.number} ${n.name}` : n.name)).join(' · ')}
    </span>
  )
}

function Thumb({ photo, strata }: { photo: Pick<SpeciesPhoto, 'cardUrl'> | null; strata: string }) {
  if (photo) return <img src={photo.cardUrl} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
  return (
    <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-xl text-loam-400"
      style={{ background: `color-mix(in srgb, ${colorOf(strata)} 18%, var(--color-loam-50))` }}>
      <Sprout className="h-6 w-6 opacity-60" />
    </span>
  )
}

/** The three readings of the year: what one picks, what flowers, what one prunes (Eric, 3 December 2026: never two on one line). */
type CalendarView = 'harvest' | 'flowering' | 'care'
const VIEWS: Record<CalendarView, { months: (row: DeliverablePlantRow) => number[]; cell: string; legend: string; empty: string }> = {
  harvest: { months: (row) => row.harvestMonths, cell: 'bg-humus-400', legend: 'deliverables.page.harvest_legend', empty: 'deliverables.page.harvest_empty' },
  flowering: { months: (row) => row.floweringMonths, cell: 'bg-prune-300', legend: 'deliverables.page.flowering_legend', empty: 'deliverables.page.flowering_empty' },
  care: { months: (row) => row.pruningMonths ?? [], cell: 'bg-leaf-400', legend: 'deliverables.page.pruning_legend', empty: 'deliverables.page.care_empty' },
}

/** « Calendrier du jardin »: the twelve months, one line per plant, harvests, flowerings or care apart, this month circled. */
export function HarvestPage({ plants, variantId, onOpen, path, title, tasks }: {
  plants: DeliverablePlants
  variantId: number | null
  onOpen: (row: DeliverablePlantRow) => void
  /** The deliverable's address (/livrable/:token), for « En faire une tâche ». */
  path: string
  title: string
  tasks: DeliverableTasks
}) {
  const [group, setGroup] = useGroup(plants.groups, variantId)
  const [view, setView] = useState<CalendarView>('harvest')
  const [month] = useState(() => new Date().getMonth() + 1)
  const reading = VIEWS[view]
  const rows = (group?.rows ?? []).filter((row) => reading.months(row).length > 0)
  const [added, setAdded] = useState<Record<string, true>>({})

  // L02 (Eric, 3 December 2026): a line becomes a task of the client's
  // maintenance notebook, or a yearly reminder in their own agenda.
  const rangeText = (run: MonthRun) => (run.start === 1 && run.end === 12
    ? t('deliverables.page.every_month')
    : run.start === run.end ? t('deliverables.page.single_month', { month: monthName(run.start) })
      : t('deliverables.page.range', { from: monthName(run.start), to: monthName(run.end) }))
  // The run that comes next from this month on.
  const nextRun = (row: DeliverablePlantRow) => monthRuns(reading.months(row)).sort((a, b) => ((a.start - month + 12) % 12) - ((b.start - month + 12) % 12))[0]
  const taskTitle = (row: DeliverablePlantRow) => t(`deliverables.page.task_title.${view}`, { plant: rowName(row) })
  const addKey = (row: DeliverablePlantRow) => `${view}:${row.key}`
  async function makeTask(row: DeliverablePlantRow) {
    const run = nextRun(row)
    if (!run) return
    try {
      const res = await api<{ tasksUrl: string }>(`${path}/tasks`, { method: 'POST', body: { title: taskTitle(row), month: run.start, notes: rangeText(run) } })
      setAdded((list) => ({ ...list, [addKey(row)]: true }))
      toast(t('deliverables.page.task_added'), { tone: 'success', action: { label: t('deliverables.page.open_notebook'), run: () => { window.location.href = res.tasksUrl } } })
    } catch {
      toast(t('deliverables.page.task_failed'), { tone: 'error' })
    }
  }
  function toAgenda(list: DeliverablePlantRow[]) {
    const events = list.flatMap((row) => monthRuns(reading.months(row)).map((run) => ({
      uid: `${path.split('/').pop()}-${view}-${row.key}-${run.start}@terranova.semisto.org`,
      title: taskTitle(row),
      description: t('deliverables.page.agenda_description', { range: rangeText(run) }),
      month: run.start,
    })))
    if (events.length === 0) return
    const name = t('deliverables.page.agenda_name', { title })
    const slug = list.length === 1 ? rowName(list[0]) : title
    downloadIcs(icsCalendar(events, { year: new Date().getFullYear(), name, stamp: new Date() }), `${slug.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'jardin'}.ics`)
  }
  // On a phone the twelve months do not fit: open the table on this month.
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const now = box?.querySelector<HTMLElement>('[data-now]')
    if (box && now && box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, now.offsetLeft - box.clientWidth / 2)
  }, [group, view])
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h2 className="font-serif text-3xl">{t('deliverables.page.harvest_title')}</h2>
        <p className="max-w-2xl text-loam-600">{t(`deliverables.page.calendar_intro.${view}`)}</p>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        {group && <GroupSwitch groups={plants.groups} value={group.key} onChange={setGroup} />}
        <Segmented
          value={view} onChange={setView} label={t('deliverables.page.calendar_views')}
          options={(['harvest', 'flowering', 'care'] as const).map((value) => ({ value, label: t(`deliverables.page.calendar_view.${value}`) }))}
        />
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-loam-600">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className={clsx('h-2 w-4 rounded-full', reading.cell)} />{t(reading.legend)}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-4 w-4 rounded ring-2 ring-leaf-600" />{t('deliverables.page.harvest_now', { month: monthName(month) })}</span>
        {rows.length > 0 && (
          <Button variant="ghost" size="sm" className="-my-1" onClick={() => toAgenda(rows)}>
            <CalendarPlus className="h-4 w-4" aria-hidden />{t('deliverables.page.whole_agenda')}
          </Button>
        )}
      </p>
      {rows.length > 0 && (
        tasks.canCreate
          ? <p className="max-w-2xl text-sm text-loam-600">{t('deliverables.page.notebook_hint')}</p>
          : !tasks.signedIn && (
            <p className="flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-1 text-sm text-loam-600">
              {t('deliverables.page.sign_in_for_tasks')}
              <ButtonLink href={`${path}?sign_in=1`} variant="secondary" size="sm">{t('deliverables.page.sign_in')}</ButtonLink>
            </p>
          )
      )}
      {rows.length === 0 ? (
        <p className="text-loam-600">{t(reading.empty)}</p>
      ) : (
        <div ref={scroller} className="overflow-x-auto rounded-2xl bg-white p-3 shadow-sm ring-1 ring-loam-900/10 sm:p-4">
          <table className="w-full min-w-[40rem] table-fixed border-separate border-spacing-x-0.5 border-spacing-y-1 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-36 bg-white text-left font-normal text-loam-400 sm:w-56"><span className="sr-only">{t('deliverables.page.palette_title')}</span></th>
                {MONTH_KEYS.map((key, i) => (
                  <th key={key} data-now={i + 1 === month ? '' : undefined} className={clsx('font-normal', i + 1 === month ? 'font-semibold text-leaf-800' : 'text-loam-400')} title={monthName(i + 1)}>
                    {t(`plants.vocabulary.months_short.${key}`)}
                  </th>
                ))}
                <th className={clsx(tasks.canCreate ? 'w-20' : 'w-10')}><span className="sr-only">{t('deliverables.page.calendar_actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const months = reading.months(row)
                return (
                  <tr key={row.key}>
                    <th scope="row" className="sticky left-0 z-10 bg-white pr-2 text-left font-normal">
                      <RowButton onClick={() => onOpen(row)} className="items-center gap-2 px-1 py-0.5">
                        <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorOf(row.strata) }} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-loam-900">{rowName(row)}</span>
                          {view === 'harvest' && row.productionStartYear != null && row.productionStartYear > 1 && (
                            <span className="block truncate text-loam-500">{t('deliverables.page.harvest_from', { after: t('plants.units.after_years', { count: row.productionStartYear }) })}</span>
                          )}
                        </span>
                      </RowButton>
                    </th>
                    {MONTH_KEYS.map((key, i) => {
                      const on = months.includes(i + 1)
                      return (
                        <td key={key} className={clsx('h-7 rounded', on ? reading.cell : 'bg-loam-100', i + 1 === month && 'ring-2 ring-inset ring-leaf-600')}>
                          <span className="sr-only">{on ? `${monthName(i + 1)} : ${t(reading.legend)}` : ''}</span>
                        </td>
                      )
                    })}
                    <td className="pl-1 whitespace-nowrap">
                      <span className="flex items-center justify-end">
                        {tasks.canCreate && (
                          added[addKey(row)]
                            ? <span className="grid h-8 w-8 place-items-center text-leaf-700" title={t('deliverables.page.task_added')}><Check className="h-4 w-4" aria-hidden /><span className="sr-only">{t('deliverables.page.task_added')}</span></span>
                            : <IconButton size="sm" label={`${t('deliverables.page.to_task')} · ${taskTitle(row)}`} onClick={() => void makeTask(row)}><ListPlus /></IconButton>
                        )}
                        <IconButton size="sm" label={`${t('deliverables.page.to_agenda')} · ${taskTitle(row)}`} onClick={() => toAgenda([row])}><CalendarPlus /></IconButton>
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {view === 'care' && <p className="max-w-2xl text-sm text-loam-600">{t('deliverables.page.care_note')}</p>}
      <aside className="max-w-2xl rounded-2xl bg-leaf-50 p-5 ring-1 ring-leaf-200">
        <h3 className="font-serif text-xl text-loam-900">{t('deliverables.page.semisto.title')}</h3>
        <p className="mt-1 text-loam-700">{t('deliverables.page.semisto.body')}</p>
        <a href={t('deliverables.page.semisto.url')} target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1.5 font-medium text-leaf-800 underline decoration-leaf-300 underline-offset-4 hover:decoration-leaf-700">
          {t('deliverables.page.semisto.link')}
        </a>
      </aside>
    </div>
  )
}

/** What the sheet opens on: a plant of the plan (with its growth data and feature), or a line of the palette. */
export type PlantFocus =
  /** `ownName`: the name the team gave it on the plan (« Cerisier Tardif de Schneider »), when it says more than its species. */
  | { kind: 'plant'; plant: PublicGrowth['plants'][number]; ownName?: string | null }
  | { kind: 'row'; row: DeliverablePlantRow }

/** The side sheet: this plant first (when one was touched), then its variety and species. */
export function PlantSheet({ focus, plants, onClose }: { focus: PlantFocus | null; plants: DeliverablePlants | null; onClose: () => void }) {
  const speciesId = focus?.kind === 'plant' ? focus.plant.speciesId : focus?.row.speciesId
  const varietyId = focus?.kind === 'plant' ? focus.plant.varietyId : focus?.row.varietyId
  const strata = (focus?.kind === 'plant' ? focus.plant.strata : focus?.row.strata) ?? 'shrub'
  // A plant to come whose species the team keeps for the detailed design: named by its strata.
  const speciesToCome = focus?.kind === 'plant' && focus.plant.speciesId == null && !focus.plant.name && !focus.plant.existing && !!plants?.speciesToCome
  const ownName = focus?.kind === 'plant' ? focus.ownName ?? null : null
  const name = speciesToCome ? strataLabel(strata) : focus?.kind === 'plant' ? ownName ?? focus.plant.name : focus?.row.name
  const species = speciesId != null ? plants?.species[String(speciesId)] : undefined
  const variety = varietyId != null ? plants?.varieties[String(varietyId)] : undefined
  const number = focus?.kind === 'plant' ? focus.plant.number : null

  return (
    <Sheet
      open={focus != null}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          {number != null && <Pastille strata={strata} className="font-sans">{number}</Pastille>}
          <span>{name ?? t('deliverables.page.unnamed_plant')}</span>
        </span>
      }
    >
      {focus && (
        <div className="space-y-5">
          {species?.photo && (
            <figure className="space-y-1">
              <img src={species.photo.url} alt="" className="aspect-[4/3] w-full rounded-2xl object-cover" />
              <figcaption className="text-sm text-loam-500">{photoCredit(species.photo as SpeciesPhoto)}</figcaption>
            </figure>
          )}
          {(species?.latinName || variety?.latinName) && (
            <p className="text-loam-600">
              {[ownName && focus?.kind === 'plant' ? focus.plant.name : null, variety?.latinName ?? species?.latinName, strataLabel(strata)].filter(Boolean).join(' · ')}
            </p>
          )}
          {ownName && !variety && species && (
            <p className="rounded-2xl bg-humus-50 p-3 text-sm text-humus-900">{t('deliverables.page.sheet_own_name', { name: ownName, species: focus?.kind === 'plant' ? focus.plant.name ?? species.latinName : species.latinName })}</p>
          )}

          {focus.kind === 'plant' && <ThisPlant focus={focus} />}
          {speciesToCome && <p className="text-sm text-loam-700">{t('deliverables.page.sheet_species_to_come')}</p>}
          {focus.kind === 'row' && (
            <div className="space-y-2">
              <p className="text-sm text-loam-700">{t('deliverables.page.sheet_count', { count: t('deliverables.page.plants_count', { count: focus.row.count }) })}</p>
              <Pastilles numbers={focus.row.numbers} strata={focus.row.strata} />
              <OwnNames row={focus.row} />
            </div>
          )}

          {variety && (
            <section className="space-y-1">
              <h3 className="font-serif text-lg text-prune-800">{t('deliverables.page.sheet_variety')} « {variety.name} »</h3>
              <ul className="space-y-0.5 text-sm text-loam-700">
                {variety.pickingMonth != null && <li>{t('deliverables.page.sheet_picking', { month: monthName(variety.pickingMonth) })}</li>}
                {variety.eatingFromMonth != null && variety.eatingUntilMonth != null && (
                  <li>{t('deliverables.page.sheet_eating', { from: monthName(variety.eatingFromMonth), until: monthName(variety.eatingUntilMonth) })}</li>
                )}
                {variety.uses.length > 0 && <li>{t('deliverables.page.sheet_uses', { uses: variety.uses.map((u) => t(`plant_harvests.advice.variety_uses.${u}`)).join(', ') })}</li>}
                {variety.tasteRating != null && <li>{t('plants.fields.taste_rating')} : {t('plants.units.rating', { value: variety.tasteRating })}</li>}
                {variety.ripening && <li>{t('plants.fields.ripening')} : {variety.ripening}</li>}
                {variety.diseaseResistance && <li>{t('plants.fields.disease_resistance')} : {variety.diseaseResistance}</li>}
              </ul>
            </section>
          )}

          {species ? (
            <section className="space-y-3">
              <h3 className="font-serif text-lg text-prune-800">{t('deliverables.page.sheet_species_named', { name: species.commonName ?? species.latinName })}</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <Fact label={t('plants.fields.height_max_m')} value={species.heightMaxM != null ? metres(species.heightMaxM) : null} />
                <Fact label={t('plants.fields.spread_max_m')} value={species.spreadMaxM != null ? metres(species.spreadMaxM) : null} />
                <Fact label={t('plants.fields.min_temperature_c')} value={species.minTemperatureC != null ? t('plants.units.celsius', { value: formatDecimal(species.minTemperatureC) }) : null} />
                <Fact label={t('plants.fields.exposures')} value={list('exposures', species.exposures)} />
                <Fact label={t('plants.fields.soil_moisture')} value={list('soil_moisture', species.soilMoisture)} />
                <Fact label={t('plants.fields.edible_parts')} value={list('edible_parts', species.edibleParts)} />
                <Fact label={t('plants.fields.eco_services')} value={list('eco_services', species.ecoServices)} />
                <Fact label={t('plants.fields.production_start_year')} value={species.productionStartYear ? t('plants.units.after_years', { count: species.productionStartYear }) : null} />
                <Fact label={t('plants.fields.maturity_years')} value={species.maturityYears ? t('plants.units.years', { count: species.maturityYears }) : null} />
              </dl>
              <div className="space-y-1">
                <h4 className="text-sm font-medium text-loam-700">{t('deliverables.page.sheet_calendar')}</h4>
                <MonthsCalendar rows={[
                  { key: 'flowering', label: t('plants.fields.flowering_months'), months: species.floweringMonths, color: 'var(--color-prune-300)' },
                  { key: 'harvest', label: t('plants.fields.harvest_months'), months: variety?.pickingMonth ? [variety.pickingMonth] : (species.harvestMonths.length ? species.harvestMonths : species.fruitingMonths), color: 'var(--color-humus-400)' },
                  { key: 'pruning', label: t('plants.fields.pruning_months'), months: species.pruningMonths, color: 'var(--color-leaf-400)' },
                ]} />
              </div>
            </section>
          ) : (
            <p className="text-sm text-loam-600">{t('deliverables.page.sheet_unknown')}</p>
          )}
        </div>
      )}
    </Sheet>
  )
}

function ThisPlant({ focus }: { focus: Extract<PlantFocus, { kind: 'plant' }> }) {
  const { plant } = focus
  const measured = plant.measures
  const values = measured ? [
    measured.height ? t('deliverables.page.sheet_height', { value: metres(measured.height) }) : null,
    measured.crown ? t('deliverables.page.sheet_crown', { value: metres(measured.crown) }) : null,
    measured.girth ? t('deliverables.page.sheet_girth', { value: measured.girth }) : null,
  ].filter(Boolean) : []
  const when = plant.existing || plant.plantedLongAgo
    ? t('deliverables.page.sheet_already_there')
    : plant.plantedOn && plant.plantedOn <= new Date().toISOString().slice(0, 10)
      ? t('deliverables.page.sheet_planted_on', { date: formatDate(plant.plantedOn) })
      : t('deliverables.page.sheet_to_plant')
  return (
    <section className="space-y-1 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-loam-900/10">
      <h3 className="font-serif text-lg text-prune-800">{t('deliverables.page.sheet_plant')}</h3>
      <p className="text-sm text-loam-700">{when}</p>
      {values.length > 0 && <p className="text-sm text-loam-700">{t('deliverables.page.sheet_measured', { values: values.join(', ') })}</p>}
      {!plant.existing && plant.heightM > 0 && (
        <p className="text-sm text-loam-700">{t('deliverables.page.sheet_adult', { height: metres(plant.heightM), spread: metres(plant.spreadM) })}</p>
      )}
    </section>
  )
}

function Fact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null
  return (
    <>
      <dt className="text-loam-500">{label}</dt>
      <dd className="text-loam-800">{value}</dd>
    </>
  )
}

const list = (facet: string, keys: string[]) => (keys.length ? keys.map((k) => vocab(facet, k)).join(', ') : null)
