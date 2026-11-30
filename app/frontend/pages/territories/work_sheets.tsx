import { Head } from '@inertiajs/react'
import clsx from 'clsx'
import { Snowflake } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Pill } from '@/components/ui/Pill'
import { formatNumber, t } from '@/lib/i18n'
import { formatDate } from '@/lib/money'
import { PRIORITY_TONES } from '@/territories/Summary'
import { renderWorksImage, workFrame, type WorksImage } from '@/territories/works'
import { meters, MM, Paper, Preparing, PrintStyles, surface, Toolbar, w, WorkBadge, WorksMap } from '@/territories/WorksPaper'
import type { Work, WorksProps } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => w(`sheet.${key}`, options)
const v = (group: string, key: string) => t(`territories.show.values.${group}.${key}`)

// A3 portrait, one work per sheet.
const SHEET = { width: 297, height: 420, margin: 14 }
const MAP_MM = { width: SHEET.width - 2 * SHEET.margin, height: 150 }
const LOCATOR_MM = 58

/**
 * One A3 sheet per work of the « plan des ouvrages »: the work on the
 * aerial photo with its surroundings and where it sits in the commune, why
 * here (the damage told in its sub-basin, what the commune already voted),
 * what is planted or built and how much, who keeps it, when, and who could
 * fund it. Ready for the collège, the contractor or the volunteers.
 */
export default function TerritoryWorkSheets(props: WorksProps) {
  const { territory, version } = props
  const working = version === 'working'
  const works = props.only ? props.works.filter((work) => work.id === props.only) : props.works
  const [images, setImages] = useState<Record<number, WorksImage | null>>({})
  const [locator, setLocator] = useState<WorksImage | null>(null)
  const [done, setDone] = useState(0)

  useEffect(() => {
    let live = true
    const px = (mm: number) => Math.round(mm * MM)
    void (async () => {
      try {
        const overview = await renderWorksImage(props, { bbox: territory.bbox, width: px(LOCATOR_MM), height: px(LOCATOR_MM), padding: 0.04, lineScale: 0.6 })
        if (live) setLocator(overview)
      } catch { /* the sheets still print without it */ }
      for (const work of works) {
        if (!live) return
        const frame = workFrame(work)
        let image: WorksImage | null = null
        if (frame) {
          try {
            image = await renderWorksImage(props, { bbox: frame, width: px(MAP_MM.width), height: px(MAP_MM.height), focus: work.id, padding: 0.04, lineScale: 1.2 })
          } catch { image = null }
        }
        if (!live) return
        setImages((current) => ({ ...current, [work.id]: image }))
        setDone((n) => n + 1)
      }
    })()
    return () => { live = false }
    // Drawn once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="min-h-screen bg-loam-100 print:bg-white">
      <Head title={`${w('sheets_title')} · ${territory.name}`} />
      <PrintStyles size="297mm 420mm" />
      <Toolbar territoryId={territory.id} working={working} here="sheets" tip={w('print_tip_sheets')} printLabel={w('print_sheets')}
        extra={done < works.length ? <span className="text-base text-loam-600">{w('preparing_sheets', { done, total: works.length })}</span> : null} />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-6 print:block print:max-w-none print:p-0">
        {works.length === 0 && <p className="rounded-2xl bg-white p-5 text-base text-loam-700 ring-1 ring-loam-200">{w('empty')}</p>}
        {works.map((work) => (
          <Paper key={work.id} widthMm={SHEET.width} heightMm={SHEET.height}>
            <Sheet work={work} props={props} image={images[work.id]} locator={locator} total={props.works.length} />
          </Paper>
        ))}
      </div>
    </div>
  )
}

function Sheet({ work, props, image, locator, total }: { work: Work; props: WorksProps; image: WorksImage | null | undefined; locator: WorksImage | null; total: number }) {
  const q = work.quantities
  const quantities: [string, string][] = []
  if (q.lengthM) quantities.push([s('length'), `${meters(q.lengthM)}${q.lengthMeasured ? ` (${s('measured')})` : ''}`])
  if (q.areaM2) quantities.push([s('area'), `${surface(q.areaM2)}${q.areaMeasured ? ` (${s('measured')})` : ''}`])
  if (q.trees) quantities.push([s('trees'), formatNumber(q.trees)])
  if (q.shrubs) quantities.push([s('shrubs'), formatNumber(q.shrubs)])
  if (q.volumeM3) quantities.push([s('volume'), `${formatNumber(q.volumeM3)} m³`])
  if (work.magnitude) quantities.push([s('magnitude'), work.magnitude])
  const keeper = work.keeper
  const subtitle = [work.workKind && v('work_kind', work.workKind), work.basin && s('basin', { title: work.basin.title }), `${s('land')} : ${v('land', work.land).toLowerCase()}`].filter(Boolean).join(' · ')

  return (
    <div className="flex h-full flex-col font-sans text-[4.4mm] leading-snug" style={{ padding: `${SHEET.margin}mm` }}>
      <header className="flex items-start gap-[5mm]">
        <WorkBadge work={work} sizeMm={17} />
        <div className="min-w-0 flex-1">
          <p className="text-[4mm] font-medium uppercase tracking-wide text-loam-500">{s('number', { number: work.number })}</p>
          <h1 className="mt-[1mm] font-serif text-[10mm] leading-tight text-loam-900">{work.title}</h1>
          <p className="mt-[1.5mm] text-loam-600">{subtitle}</p>
        </div>
        <Stamp work={work} />
      </header>

      <div className="relative mt-[6mm] overflow-hidden rounded-[3mm] bg-loam-200" style={{ height: `${MAP_MM.height}mm` }}>
        {image === undefined && <Preparing text={w('preparing')} />}
        {image === null && <div className="absolute inset-0 grid place-items-center text-[5mm] text-loam-600">{w('off_map')}</div>}
        {image && <WorksMap image={image} works={props.works} badgeMm={9} highlight={work.id} className="h-full w-full" />}
        {locator && (
          <div className="absolute bottom-[3mm] right-[3mm] overflow-hidden rounded-[2mm] ring-[0.6mm] ring-white" style={{ width: `${LOCATOR_MM * 0.75}mm`, height: `${LOCATOR_MM * 0.75}mm` }}>
            <img src={locator.url} alt="" className="h-full w-full object-cover" />
            {locator.positions[work.id] && (
              <span className="absolute h-[5mm] w-[5mm] -translate-x-1/2 -translate-y-1/2 rounded-full border-[0.8mm] border-white bg-clay-500"
                style={{ left: `${locator.positions[work.id][0]}%`, top: `${locator.positions[work.id][1]}%` }} aria-hidden />
            )}
          </div>
        )}
      </div>

      <div className="mt-[7mm] grid min-h-0 flex-1 grid-cols-2 gap-[9mm] overflow-hidden">
        <div className="min-w-0">
          <Block title={s('why')}>
            {work.body && <p className="whitespace-pre-line">{work.body}</p>}
            {work.basin?.priority && (
              <p className="mt-[2mm] flex flex-wrap items-center gap-[2mm]">
                <span className="text-loam-600">{s('priority')}</span>
                <Pill tone={PRIORITY_TONES[work.basin.priority]}>{t(`territories.legend.priority_${work.basin.priority}`)}</Pill>
              </p>
            )}
            {work.basin?.reason && <p className="mt-[1mm] text-loam-700">{work.basin.reason}</p>}
          </Block>
          {work.damage.length > 0 && (
            <Block title={s('damage')}>
              <ul className="grid gap-[1mm]">
                {work.damage.map((event, index) => (
                  <li key={index}><span className="font-medium">{event.occurredOn}</span> · {event.title}</li>
                ))}
              </ul>
            </Block>
          )}
          {work.answers.length > 0 && (
            <Block title={s('answers')}>
              <ul className="grid gap-[1mm]">{work.answers.map((answer, index) => <li key={index}>{answer.title}{answer.year ? ` (${answer.year})` : ''}</li>)}</ul>
            </Block>
          )}
          <Block title={s('check')}>
            {work.status === 'fuzzy' && <p>{s('fuzzy_note')}</p>}
            {work.verification.level === 'desk' ? <p>{s('check_desk')}</p> : <p>{t(`territories.show.values.verification.${work.verification.level}`)}{work.verification.by ? ` · ${work.verification.by}` : ''}{work.verification.on ? ` · ${formatDate(work.verification.on)}` : ''}</p>}
            {work.confirmWith && <p className="mt-[1mm]">{s('confirm_with', { actor: work.confirmWith })}</p>}
          </Block>
        </div>

        <div className="min-w-0">
          <Block title={s('what')}>
            {quantities.length === 0 ? <p className="text-loam-600">{s('no_quantities')}</p> : (
              <dl className="grid grid-cols-[auto_1fr] gap-x-[4mm] gap-y-[1mm]">
                {quantities.map(([label, value]) => <Row key={label} label={label}>{value}</Row>)}
              </dl>
            )}
          </Block>
          {work.species.length > 0 && (
            <Block title={s('species')}>
              <ul className="grid list-disc gap-[0.6mm] pl-[5mm]">{work.species.map((name, index) => <li key={index}>{name}</li>)}</ul>
            </Block>
          )}
          <Block title={s('keeper')}>
            {keeper?.role ? (
              <p>
                {t('territories.notebook.lead.keeper_line', { role: keeper.role, hours: keeper.hours_per_year ?? '?', lifespan: keeper.lifespan_years ?? '?' })}
                {keeper.gestures && <span className="block text-loam-700">{keeper.gestures}</span>}
                {keeper.agreement && <span className="block text-loam-700">{keeper.agreement}</span>}
              </p>
            ) : <p className="text-clay-700">{s('keeper_missing')}</p>}
          </Block>
          {(work.timing || work.thisWinter || work.firstStep) && (
            <Block title={s('when')}>
              {work.timing && <p>{work.timing}</p>}
              <p className="mt-[1mm] flex flex-wrap gap-[2mm]">
                {work.firstStep && <Pill tone="prune">{s('first_step', { order: work.firstStep })}</Pill>}
                {work.thisWinter && <Pill tone="leaf" icon={<Snowflake aria-hidden />}>{t('territories.show.badges.this_winter')}</Pill>}
              </p>
            </Block>
          )}
          {work.funding && <Block title={s('funding')}><p>{work.funding}</p></Block>}
        </div>
      </div>

      <footer className="mt-[5mm] border-t border-loam-300 pt-[2.5mm] text-[3.6mm] text-loam-600">
        <p className="font-medium text-loam-800">{w('sizing')}</p>
        <p className="flex justify-between gap-[4mm]">
          <span>{s('footer', { territory: props.territory.name, date: formatDate(props.generatedOn) })} · {w('prepared_by', { team: props.territory.teamName })}</span>
          <span className="shrink-0">{s('page', { number: work.number, total })}</span>
        </p>
      </footer>
    </div>
  )
}

function Stamp({ work }: { work: Work }) {
  return (
    <span className={clsx('shrink-0 -rotate-3 rounded-[2mm] border-[0.7mm] px-[3mm] py-[1.5mm] text-[4mm] font-bold uppercase tracking-wide',
      work.status === 'verified' ? 'border-leaf-600 text-leaf-700' : work.status === 'to_check' ? 'border-humus-500 text-humus-700' : 'border-loam-400 text-loam-600')}>
      {w(`stamp.${work.status}`)}
    </span>
  )
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-[5mm] break-inside-avoid">
    <h2 className="mb-[1.5mm] border-b border-loam-200 pb-[1mm] font-serif text-[6mm] leading-none text-prune-900">{title}</h2>
    {children}
  </section>
)

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <><dt className="text-loam-600">{label}</dt><dd className="font-medium">{children}</dd></>
)
