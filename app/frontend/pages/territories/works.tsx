import { Head } from '@inertiajs/react'
import clsx from 'clsx'
import { useEffect, useState, type ReactNode } from 'react'
import { formatNumber, t } from '@/lib/i18n'
import { formatDate } from '@/lib/money'
import { formatKm2 } from '@/territories/format'
import { renderWorksImage, type WorksImage } from '@/territories/works'
import { meters, Paper, Preparing, PrintStyles, quantityLine, surface, Toolbar, w, WorkBadge, WorksLegend, WorksMap } from '@/territories/WorksPaper'
import type { WorksProps } from '@/types/territories'

// A2 landscape: the map on the left, the title block, legend and list on the right.
const SHEET = { width: 594, height: 420, margin: 12, side: 160, gap: 8 }
const MAP_MM = { width: SHEET.width - 2 * SHEET.margin - SHEET.side - SHEET.gap, height: SHEET.height - 2 * SHEET.margin }

/**
 * The « plan des ouvrages » on one A2 sheet: every work numbered on the
 * aerial photo of the commune, from upstream down, with what it is and how
 * much, ready to print or to send to a print shop as PDF.
 */
export default function TerritoryWorksPlan(props: WorksProps) {
  const { territory, works, totals, version } = props
  const working = version === 'working'
  const [image, setImage] = useState<WorksImage | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    const px = (mm: number) => Math.round(mm * (96 / 25.4))
    renderWorksImage(props, { bbox: territory.bbox, width: px(MAP_MM.width), height: px(MAP_MM.height), padding: 0.03, lineScale: 1.4 })
      .then((result) => live && setImage(result))
      .catch(() => live && setFailed(true))
    return () => { live = false }
    // The plan is drawn once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stamp = working ? w('working_stamp', { date: formatDate(props.generatedOn) }) : w('public_stamp', { date: formatDate(props.generatedOn) })
  const totalsLines = [
    totals.treeLengthM > 0 && w('total_tree_length', { length: meters(totals.treeLengthM) }),
    totals.treeAreaM2 > 0 && w('total_tree_area', { area: surface(totals.treeAreaM2) }),
    totals.trees > 0 && w('total_trees', { count: formatNumber(totals.trees) }),
    totals.shrubs > 0 && w('total_shrubs', { count: formatNumber(totals.shrubs) }),
    totals.volumeM3 > 0 && w('total_volume', { volume: `${formatNumber(totals.volumeM3)} m³` }),
  ].filter(Boolean) as string[]

  return (
    <div className="min-h-screen bg-loam-100 print:bg-white">
      <Head title={`${w('title')} · ${territory.name}`} />
      <PrintStyles size="594mm 420mm" />
      <Toolbar territoryId={territory.id} working={working} here="plan" tip={w('print_tip_plan')} printLabel={w('print_plan')} />

      <div className="px-4 pb-10 print:p-0">
        {works.length === 0 && (
          <p className="mx-auto mb-6 max-w-2xl rounded-2xl bg-white p-5 text-base text-loam-700 ring-1 ring-loam-200 print:hidden">{w('empty')}</p>
        )}
        <Paper widthMm={SHEET.width} heightMm={SHEET.height}>
          <div className="grid h-full font-sans" style={{ padding: `${SHEET.margin}mm`, gridTemplateColumns: `${MAP_MM.width}mm ${SHEET.side}mm`, columnGap: `${SHEET.gap}mm` }}>
            <div className="relative overflow-hidden rounded-[3mm] bg-loam-200" style={{ height: `${MAP_MM.height}mm` }}>
              {image ? <WorksMap image={image} works={works} badgeMm={8} className="h-full w-full" /> : <Preparing text={failed ? w('map_failed') : w('preparing')} />}
            </div>

            <aside className="flex min-h-0 flex-col text-[4.2mm] leading-snug">
              <p className={clsx('self-start rounded-full px-[3mm] py-[1mm] text-[3.8mm] font-medium', working ? 'bg-humus-100 text-humus-800' : 'bg-leaf-100 text-leaf-800')}>{stamp}</p>
              <h1 className="mt-[4mm] font-serif text-[13mm] leading-none text-loam-900">{w('title')}</h1>
              <p className="mt-[2mm] font-serif text-[9mm] leading-tight text-prune-800">{territory.name}</p>
              <p className="mt-[1.5mm] text-loam-600">{[formatKm2(territory.areaM2), w('count', { count: works.length })].join(' · ')}</p>

              <SideTitle>{w('legend_title')}</SideTitle>
              <WorksLegend works={works} version={version} className="text-[3.8mm]" />

              <SideTitle>{w('list_title')}</SideTitle>
              <ol className="min-h-0 flex-1 overflow-hidden">
                {works.map((work) => (
                  <li key={work.id} className="flex items-start gap-[2.5mm] border-b border-loam-100 py-[1.4mm]">
                    <WorkBadge work={work} sizeMm={6} />
                    <div className="min-w-0">
                      <p className="font-medium leading-tight text-loam-900">{work.title}</p>
                      <p className="text-[3.6mm] text-loam-600">
                        {[work.workKind && t(`territories.show.values.work_kind.${work.workKind}`), quantityLine(work), !work.geometry && w('off_map')].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              {totalsLines.length > 0 && (
                <>
                  <SideTitle>{w('totals_title')}</SideTitle>
                  <ul className="grid gap-[0.8mm]">{totalsLines.map((line) => <li key={line}>{line}</li>)}</ul>
                </>
              )}
              {props.budget && <p className="mt-[3mm]"><span className="font-medium">{w('budget')} : </span>{props.budget}</p>}

              <div className="mt-[4mm] border-t border-loam-300 pt-[2.5mm] text-[3.4mm] text-loam-600">
                <p className="font-medium text-loam-800">{w('sizing')}</p>
                <p>{w('prepared_by', { team: territory.teamName })} · {formatDate(props.generatedOn)}</p>
                {props.base && <p>{w('base', { name: [props.base.name, props.base.attribution].filter(Boolean).join(', ') })}</p>}
                {territory.boundarySource.label && <p>{w('boundary', { label: territory.boundarySource.label })}</p>}
                <p>{w('made_with')}</p>
              </div>
            </aside>
          </div>
        </Paper>
      </div>
    </div>
  )
}

const SideTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="mb-[2mm] mt-[5mm] border-b border-loam-300 pb-[1mm] font-serif text-[6mm] leading-none text-loam-900">{children}</h2>
)
