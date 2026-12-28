import { Head, Link } from '@inertiajs/react'
import { ArrowLeft, Printer } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { HelpButton } from '@/components/help/HelpButton'
import { formatDate, formatDecimal, strataLabel } from '@/components/plants/format'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatNumber, t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { STRATA_COLORS } from '@/map/plants/strataColors'
import type { Strata } from '@/types/plants'
import { chunk, heightParts, MONTH_ROWS, type PlantLabel } from '@/palette/labels'

type Props = {
  map: { id: number; name: string }
  labels: PlantLabel[]
  total: number
  truncated: boolean
  generatedOn: string
}

const PER_SHEET = 4

/**
 * The field labels of a map's plants (PlantLabels): four A6 cards per A4
 * sheet, to cut along the dotted lines, laminate and tie to each plant.
 * Eric's model: number and names, strata in nature and in the project,
 * training, uses, services, the year's calendar, the planting date and a QR
 * code that opens the plant's sheet on the phone, out in the garden.
 */
export default function PlantLabelsShow({ map, labels, total, truncated, generatedOn }: Props) {
  const sheets = chunk(labels, PER_SHEET)
  return (
    <div className="min-h-dvh bg-loam-100 text-loam-900 print:min-h-0 print:bg-white">
      <Head title={t('plant_labels.page_title', { map: map.name })} />
      {/* A4 without margins: the sheet itself draws the cutting lines. */}
      <style>{'@page { size: A4 portrait; margin: 0 } @media print { html, body { background: white } }'}</style>

      <div className="mx-auto max-w-[210mm] px-4 py-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={`/maps/${map.id}/palette?plants`} className="inline-flex items-center gap-1 text-sm text-loam-500 hover:text-loam-800">
            <ArrowLeft className="h-4 w-4" />{t('plant_labels.back')}
          </Link>
          <div className="flex items-center gap-2">
            <HelpButton compact slug="la-palette-vegetale-en-tableau" />
            {labels.length > 0 && <Button onClick={() => window.print()}><Printer className="h-4 w-4" />{t('plant_labels.print')}</Button>}
          </div>
        </div>
        <h1 className="mt-4 text-3xl">{t('plant_labels.title')}</h1>
        <p className="mt-1 text-sm text-loam-600">
          {map.name} · {t('plant_labels.count', { count: labels.length })} · {t('plant_labels.sheets', { count: sheets.length })}
        </p>
        {labels.length > 0 && <p className="mt-2 max-w-prose text-sm text-loam-700">{t('plant_labels.hint')}</p>}
        {truncated && (
          <p className="mt-2 rounded-xl bg-humus-50 px-3 py-2 text-sm text-humus-900 ring-1 ring-humus-200" role="status">
            {t('plant_labels.truncated', { limit: formatNumber(labels.length), total: formatNumber(total) })}
          </p>
        )}
        {labels.length === 0 && (
          <div className="mt-6 rounded-2xl border border-dashed border-loam-300 bg-white/60 px-6 py-10 text-center text-sm text-loam-600">
            <p>{t('plant_labels.empty')}</p>
            <ButtonLink href={`/maps/${map.id}/palette?plants`} variant="secondary" className="mt-4">{t('plant_labels.open_palette')}</ButtonLink>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-6 pb-10 print:block print:gap-0 print:pb-0">
        {sheets.map((sheet, i) => (
          <section
            key={i} aria-label={t('plant_labels.sheets', { count: i + 1 })}
            className="grid grid-cols-2 grid-rows-2 bg-white shadow-md print:shadow-none"
            style={{ width: '210mm', height: '297mm', breakAfter: i < sheets.length - 1 ? 'page' : 'auto', overflow: 'hidden' }}
          >
            {sheet.map((label, j) => <LabelCard key={label.id} label={label} mapName={map.name} generatedOn={generatedOn} position={j} />)}
          </section>
        ))}
      </div>
    </div>
  )
}

// No app chrome on paper: a layout resolver returning null renders the page alone.
PlantLabelsShow.layout = () => null

const pt = (size: number): CSSProperties => ({ fontSize: `${size}pt`, lineHeight: 1.25 })

/** One A6 card (105 × 148.5 mm), its cutting lines dotted on the inner edges. */
function LabelCard({ label, mapName, generatedOn, position }: { label: PlantLabel; mapName: string; generatedOn: string; position: number }) {
  const strata = (label.project?.strata ?? label.nature?.strata ?? null) as Strata | null
  const colour = strata ? STRATA_COLORS[strata] : undefined
  const edges: CSSProperties = {
    borderRight: position % 2 === 0 ? '0.3mm dashed rgb(0 0 0 / 0.25)' : undefined,
    borderBottom: position < 2 ? '0.3mm dashed rgb(0 0 0 / 0.25)' : undefined,
  }
  const months = useMemo(() => monthInitials(), [])
  const sameStrata = label.project && label.nature && label.project.strata === label.nature.strata && label.project.heightMax == null
  return (
    <article className="flex flex-col overflow-hidden" style={{ ...edges, padding: '6mm 6.5mm 5mm' }}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-sans font-semibold tabular-nums" style={{ ...pt(30), lineHeight: 1 }}>{label.number ?? '—'}</span>
            {colour && <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: '4mm', height: '4mm', background: colour }} />}
          </div>
          <p className="mt-1.5 font-semibold uppercase tracking-wide" style={pt(15)}>{label.name ?? label.featureName ?? t('plant_labels.unknown')}</p>
          {label.varietyName && <p className="font-medium" style={pt(11.5)}>« {label.varietyName} »</p>}
          {label.latinName && <p className="italic text-loam-700" style={pt(11.5)}>{label.latinName}</p>}
        </div>
        <Qr url={label.url} />
      </header>

      {label.nature && (
        <table className="mt-4 w-full border-collapse" style={pt(10)}>
          <tbody>
            <tr>
              <Head2 />
              <td className="pb-0.5 text-loam-500">{t('plant_labels.nature')}</td>
              {!sameStrata && <td className="pb-0.5 text-loam-500">{t('plant_labels.in_project')}</td>}
            </tr>
            <Row title={t('plant_labels.strata')}>
              <td className="align-top">{lower(strataLabel(label.nature.strata))} {heightText(label.nature.heightMin, label.nature.heightMax)}</td>
              {!sameStrata && label.project && (
                <td className="align-top font-medium">{lower(strataLabel(label.project.strata))} {heightText(null, label.project.heightMax)}</td>
              )}
            </Row>
            <Row title={t('plant_labels.training')}>
              <td colSpan={2}>
                {[label.training ? lower(t(`drawing.pdf.plant_list.trainings.${label.training}`)) : t('plant_labels.free'),
                  label.graftForm ? lower(t(`drawing.pdf.plant_list.graft_forms.${label.graftForm}`)) : null].filter(Boolean).join(' · ')}
              </td>
            </Row>
            {(label.edibleRating || label.edibleParts?.length || label.medicinalRating) ? (
              <Row title={t('plant_labels.uses')}>
                <td colSpan={2}>
                  {(label.edibleRating || label.edibleParts?.length) ? (
                    <span className="block">
                      {t('plant_labels.edible')} : {(label.edibleParts ?? []).map((part) => lower(t(`plants.vocabulary.edible_parts.${part}`))).join(', ')}
                      {label.edibleRating ? ` ${t('plant_labels.rating', { rating: label.edibleRating })}` : ''}
                    </span>
                  ) : null}
                  {label.medicinalRating ? <span className="block">{t('plant_labels.medicinal')} : {t('plant_labels.rating', { rating: label.medicinalRating })}</span> : null}
                </td>
              </Row>
            ) : null}
            {label.ecoServices && label.ecoServices.length > 0 && (
              <Row title={t('plant_labels.services')}>
                <td colSpan={2}>{label.ecoServices.map((s) => lower(t(`plants.vocabulary.eco_services.${s}`))).join(', ')}</td>
              </Row>
            )}
          </tbody>
        </table>
      )}

      {label.months && MONTH_ROWS.some((row) => label.months![row].length > 0) && (
        <table className="mt-4 w-full table-fixed border-collapse" style={pt(8.5)}>
          <thead>
            <tr>
              <th className="w-[19mm]" />
              {months.map((m, i) => <th key={i} className="pb-0.5 text-center font-normal text-loam-500">{m}</th>)}
            </tr>
          </thead>
          <tbody>
            {MONTH_ROWS.filter((row) => label.months![row].length > 0).map((row) => (
              <tr key={row}>
                <th scope="row" className="pr-1 text-left align-middle font-normal leading-none text-loam-600">{t(`plant_labels.calendar.${row}`)}</th>
                {months.map((_, i) => (
                  <td key={i} className="border border-loam-300 p-0" style={{ height: '4.2mm' }}>
                    {label.months![row].includes(i + 1) && <span aria-label="✓" className="block h-full w-full" style={{ background: colour ?? 'currentColor', opacity: 0.75 }} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="mt-4 flex-1" style={pt(10)}>
        <p><span className="text-loam-500">{t('plant_labels.planted')} :</span> {label.plantedOn ? plantedText(label) : ''}</p>
        <p className="mt-1 text-loam-500">{t('plant_labels.notes')} :</p>
        {/* Ruled lines to write on in the garden, with a marker on the laminate. */}
        <div aria-hidden className="mt-1 space-y-[6mm]">
          {[0, 1, 2, 3].map((i) => <div key={i} className="border-b border-loam-300" style={{ height: '1px' }} />)}
        </div>
      </div>

      <footer className="mt-2 flex items-center justify-between gap-2 text-loam-500" style={pt(7.5)}>
        <span className="truncate">{mapName} · {formatDate(generatedOn)}</span>
        <span className="shrink-0">Semisto Terranova</span>
      </footer>
    </article>
  )
}

const lower = (text: string) => text.toLocaleLowerCase(localeTag())

function Head2() {
  return <td className="w-[19mm]" />
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <tr>
      <th scope="row" className="w-[19mm] py-0.5 pr-1 text-left align-top font-normal text-loam-500">{title}</th>
      {children}
    </tr>
  )
}

/** « 20–30 m », « jusqu'à 5,5 m » or nothing. */
function heightText(min: number | null | undefined, max: number | null | undefined): string {
  const parts = heightParts(min, max)
  if (!parts) return ''
  const n = (v: number) => formatDecimal(v)
  return parts.min != null ? t('plant_labels.height_range', { min: n(parts.min), max: n(parts.max) }) : t('plant_labels.height_max', { max: n(parts.max) })
}

function plantedText(label: PlantLabel): string {
  if (!label.plantedOn) return ''
  if (label.plantedPrecision === 'year') return label.plantedOn.slice(0, 4)
  if (label.plantedPrecision === 'unknown') return ''
  return formatDate(label.plantedOn)
}

/** « j f m a m j j a s o n d », in the page's language. */
function monthInitials(): string[] {
  const format = new Intl.DateTimeFormat(localeTag(), { month: 'narrow' })
  return Array.from({ length: 12 }, (_, i) => format.format(new Date(2026, i, 15)).toLocaleLowerCase(localeTag()))
}

/** The plant's sheet in the editor, as a QR code a phone opens in the garden. */
function Qr({ url }: { url: string }) {
  const { path, count } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    const n = qr.getModuleCount()
    let d = ''
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`
    }
    return { path: d, count: n }
  }, [url])
  return (
    <figure className="shrink-0 text-center text-loam-500" style={{ width: '19mm' }}>
      <svg viewBox={`-1 -1 ${count + 2} ${count + 2}`} role="img" aria-label={t('plant_labels.scan')} style={{ width: '19mm', height: '19mm' }} shapeRendering="crispEdges">
        <path d={path} fill="currentColor" className="text-loam-900" />
      </svg>
      <figcaption style={pt(7)}>{t('plant_labels.scan')}</figcaption>
    </figure>
  )
}
