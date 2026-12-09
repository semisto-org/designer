import type { jsPDF as JsPDF } from 'jspdf'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { formatArea, formatNumber, t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import {
  drawLegendSwatch, drawNorthArrow, drawPlanPages, fitScale, frameGeometry, logoSize, mmToCss, pageLayout, pdfText, renderMap, slug,
  PAPER_MM, type LegendEntry, type PdfInput, type Signature,
} from '@/map/drawing/pdf'
import { drawPlantList } from '@/map/drawing/plantListPdf'
import type { PlantListRow } from '@/map/drawing/plantList'
import { framesBounds, summaryRows, type PrintView } from '@/map/drawing/planSetRows'

/**
 * « Jeu de plans » (Eric, 2026-12-09): a cover page (title, date, author,
 * the team's signature, a key map with every view's frame numbered, the
 * list of views with their scale, and the legend), then each view on its
 * own sheet at its own scale and paper (its scale in its title block), and
 * the plant lists: one after each view, or one summary at the end that says
 * on which views each plant is.
 */
export type PlanSetView = {
  view: PrintView
  /** Plants left out of this view's sheet: the print's own, and those outside its zone. */
  hiddenIds: number[]
  plantList: PlantListRow[]
  legend: LegendEntry[]
}

export type PlanSetInput = {
  title: string
  author: string | null
  areaM2: number | null
  views: PlanSetView[]
  /** What every sheet shares: layers, kinds, variant, étiquette, boundary, sources. */
  base: Pick<PdfInput, 'hiddenLayers' | 'hiddenKinds' | 'hideBoundary' | 'variant' | 'tag' | 'author' | 'areaM2' | 'sources'>
  /** Hidden on every sheet (strata, drafts), for the key map. */
  hiddenIds: number[]
  /** Every entry drawn on the set, for the cover. */
  legend: LegendEntry[]
  numbered: boolean
  lists: 'each' | 'summary' | 'none'
  signature: Signature | null
  colors: { heading: string; accent: string; text: string }
  footer: string | null
  /** The terrain (or the drawing) the key map keeps in view, with the frames. */
  extent: [number, number, number, number] | null
}

/** Semisto's charter (DocumentTheme::DEFAULTS), when the map's own could not be read. */
export const SEMISTO_COLORS = { heading: '#3c3956', accent: '#4d5500', text: '#36342f' }

type Progress = (step: 'cover' | 'map', page: number, pages: number) => void

export async function exportPlanSet(source: MapLibreMap, input: PlanSetInput, onProgress?: Progress): Promise<string> {
  const first = input.views[0].view
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: first.orientation, unit: 'mm', format: first.paper.toLowerCase(), compress: true })
  doc.setProperties({ title: pdfText(input.title), creator: 'Semisto Terranova', author: pdfText(input.author ?? '') })

  onProgress?.('cover', 0, input.views.length)
  await drawCover(doc, source, input)

  const allLetters = new Map<number, string>()
  for (const [index, entry] of input.views.entries()) {
    const { view } = entry
    onProgress?.('map', index + 1, input.views.length)
    const pdfInput: PdfInput = {
      ...input.base,
      title: `${index + 1}. ${view.title}`,
      paper: view.paper,
      orientation: view.orientation,
      scale: view.scale,
      center: view.center,
      hiddenIds: entry.hiddenIds,
      legend: entry.legend,
      plantList: input.numbered ? entry.plantList : undefined,
      signature: input.signature,
    }
    const letters = await drawPlanPages(doc, source, pdfInput, { firstPage: false, numbering: { page: index + 1, pages: input.views.length } })
    for (const [id, letter] of letters) allLetters.set(id, `${index + 1}${letter}`)
    if (input.numbered && input.lists === 'each' && entry.plantList.length > 0) {
      drawPlantList(doc, entry.plantList, {
        title: input.title, paper: view.paper, orientation: view.orientation, details: letters,
        heading: t('plan_set.pdf.list_heading', { number: index + 1, title: view.title }),
      })
    }
  }
  if (input.numbered && input.lists === 'summary') {
    const rows = summaryRows(input.views.map((v) => v.plantList))
    if (rows.length > 0) {
      drawPlantList(doc, rows, { title: input.title, paper: first.paper, orientation: first.orientation, details: allLetters, heading: t('plan_set.pdf.summary_heading') })
    }
  }
  const fileName = `${slug(input.title) || 'plan'}-${t('plan_set.file')}.pdf`
  doc.save(fileName)
  return fileName
}

/** The cover: who and what, where each view lies, what each one is. */
async function drawCover(doc: JsPDF, source: MapLibreMap, input: PlanSetInput) {
  const first = input.views[0].view
  const [short, long] = PAPER_MM[first.paper]
  const [width, height] = first.orientation === 'portrait' ? [short, long] : [long, short]
  const big = first.paper === 'A3'
  const margin = big ? 18 : 14
  let y = margin

  // Signature: the team's logo and name, top left, as on its other documents.
  const logo = input.signature?.logo
  if (logo) {
    const size = logoSize(logo, big ? 48 : 38, big ? 20 : 16)
    doc.addImage(logo.data, 'PNG', margin, y, size.w, size.h)
    if (input.signature?.name) {
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(big ? 11 : 9.5)
      doc.setTextColor(input.colors.accent)
      doc.text(pdfText(input.signature.name), margin + size.w + 4, y + size.h / 2 + 1.5)
    }
    y += size.h + (big ? 8 : 6)
  } else if (input.signature?.name) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(big ? 11 : 9.5)
    doc.setTextColor(input.colors.accent)
    doc.text(pdfText(input.signature.name), margin, y + 4)
    y += big ? 12 : 10
  }

  // Title and facts.
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(big ? 28 : 22)
  doc.setTextColor(input.colors.heading)
  const titleLines: string[] = doc.splitTextToSize(pdfText(input.title), width - 2 * margin)
  doc.text(titleLines.slice(0, 2), margin, y + (big ? 9 : 7))
  y += (big ? 11 : 9) * Math.min(2, titleLines.length) + 2
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(big ? 10 : 9)
  doc.setTextColor(input.colors.text)
  const date = new Intl.DateTimeFormat(localeTag(), { dateStyle: 'long' }).format(new Date())
  const facts = [
    t('plan_set.pdf.kind', { count: input.views.length }),
    `${t('drawing.pdf.date')} : ${date}`,
    input.author ? `${t('drawing.pdf.author')} : ${input.author}` : null,
    input.areaM2 ? `${t('drawing.pdf.area')} : ${formatArea(input.areaM2)}` : null,
  ].filter((v): v is string => Boolean(v))
  doc.text(pdfText(facts.join('  ·  ')), margin, y + 3)
  y += big ? 10 : 8

  // Key map on one side (landscape) or above (portrait); views and legend beside or below.
  const footerHeight = input.footer ? (big ? 14 : 12) : (big ? 8 : 7)
  const bottom = height - margin - footerHeight
  const landscape = first.orientation === 'landscape'
  const keyBox = landscape
    ? { x: margin, y, w: (width - 2 * margin) * 0.58, h: bottom - y }
    : { x: margin, y, w: width - 2 * margin, h: (bottom - y) * 0.55 }
  const side = landscape
    ? { x: keyBox.x + keyBox.w + 8, y, w: width - 2 * margin - keyBox.w - 8, h: bottom - y }
    : { x: margin, y: keyBox.y + keyBox.h + 6, w: width - 2 * margin, h: bottom - keyBox.y - keyBox.h - 6 }
  await drawKeyMap(doc, source, input, keyBox)
  const after = drawViewTable(doc, input, side, big)
  drawCoverLegend(doc, input.legend, { x: side.x, y: after + (big ? 6 : 5), w: side.w, h: side.y + side.h - after - 5 }, big)

  // Footer: the team's own lines (address, contacts), then Terranova.
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(big ? 7.5 : 6.5)
  doc.setTextColor('#6e6355')
  if (input.footer) {
    const lines: string[] = doc.splitTextToSize(pdfText(input.footer.replace(/\s*\n\s*/g, ' · ')), width - 2 * margin)
    doc.text(lines.slice(0, 2), margin, height - margin - (big ? 6 : 5))
  }
  doc.text(pdfText(t('drawing.pdf.made_with')), margin, height - margin)
}

/** The whole place with every view's frame, numbered as the sheets. */
async function drawKeyMap(doc: JsPDF, source: MapLibreMap, input: PlanSetInput, box: { x: number; y: number; w: number; h: number }) {
  const frames = input.views.map(({ view }) => frameGeometry(view.center, view.scale, viewFrame(view)))
  const bounds = framesBounds(frames)
  if (!bounds) return
  const [w, s, e, n] = input.extent
    ? [Math.min(bounds[0], input.extent[0]), Math.min(bounds[1], input.extent[1]), Math.max(bounds[2], input.extent[2]), Math.max(bounds[3], input.extent[3])]
    : bounds
  const scale = fitScale([w, s, e, n], box)
  const center: [number, number] = [(w + e) / 2, (s + n) / 2]
  let corners: { x: number; y: number }[][] = []
  const image = await renderMap(source, {
    center, scale, frame: box, hiddenLayers: [...new Set([...input.base.hiddenLayers, 'networks'])], variant: input.base.variant, tag: input.base.tag,
    hiddenKinds: input.base.hiddenKinds, hiddenIds: input.hiddenIds, hideBoundary: input.base.hideBoundary, withoutNames: true,
    inspect: (map) => {
      const pxToMm = 1 / mmToCss(1)
      corners = frames.map((f) => f.coordinates[0].slice(0, 4).map(([lng, lat]) => {
        const p = map.project([lng, lat])
        return { x: box.x + p.x * pxToMm, y: box.y + p.y * pxToMm }
      }))
    },
  })
  doc.addImage(image, 'JPEG', box.x, box.y, box.w, box.h, undefined, 'FAST')
  doc.setDrawColor('#1b1712')
  doc.setLineWidth(0.3)
  doc.rect(box.x, box.y, box.w, box.h, 'S')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7)
  doc.setTextColor('#1b1712')
  doc.text(pdfText(t('plan_set.pdf.key_map')), box.x + 2, box.y - 1.5)
  corners.forEach((ring, i) => {
    doc.setDrawColor(input.colors.accent)
    doc.setLineWidth(0.6)
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k]
      const b = ring[(k + 1) % ring.length]
      doc.line(a.x, a.y, b.x, b.y)
    }
    // The view's number in a disc on its top left corner.
    const tl = ring.reduce((best, p) => (p.x + p.y < best.x + best.y ? p : best), ring[0])
    doc.setFillColor(input.colors.accent)
    doc.circle(tl.x, tl.y, 3, 'F')
    doc.setTextColor('#ffffff')
    doc.setFontSize(7.5)
    doc.text(String(i + 1), tl.x, tl.y + 1.1, { align: 'center' })
  })
  drawNorthArrow(doc, box.x + box.w - 9, box.y + 9, 0.8)
}

/** The frame (mm) of a view's sheet, as the plan lays it out. */
function viewFrame(view: PrintView) {
  return pageLayout(view.paper, view.orientation).frame
}

/** The views, one line each: number, title, scale, paper, zone. Returns where it ends (mm). */
function drawViewTable(doc: JsPDF, input: PlanSetInput, box: { x: number; y: number; w: number }, big: boolean): number {
  const row = big ? 6.5 : 5.5
  let y = box.y + 3
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(big ? 11 : 9.5)
  doc.setTextColor(input.colors.heading)
  doc.text(pdfText(t('plan_set.pdf.views')), box.x, y)
  y += row
  const columns = [0, 0.08, 0.6, 0.78]
  doc.setFontSize(big ? 8 : 7)
  doc.setTextColor('#6e6355')
  ;[t('plan_set.pdf.view_number'), t('plan_set.pdf.view_title'), t('plan_set.pdf.scale'), t('plan_set.pdf.paper')].forEach((head, i) => doc.text(pdfText(head), box.x + box.w * columns[i], y))
  doc.setDrawColor('#d9d0c1')
  doc.setLineWidth(0.3)
  doc.line(box.x, y + 1.5, box.x + box.w, y + 1.5)
  y += row
  doc.setFontSize(big ? 9 : 8)
  input.views.forEach(({ view }, i) => {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(input.colors.accent)
    doc.text(String(i + 1), box.x, y)
    doc.setTextColor(input.colors.text)
    const title = view.zoneName ? `${view.title} (${t('plan_set.pdf.zone', { zone: view.zoneName })})` : view.title
    const lines: string[] = doc.splitTextToSize(pdfText(title), box.w * (columns[2] - columns[1]) - 2)
    doc.text(lines[0] ?? '', box.x + box.w * columns[1], y)
    doc.setFont('helvetica', 'normal')
    doc.text(pdfText(`1:${formatNumber(view.scale)}`), box.x + box.w * columns[2], y)
    doc.text(pdfText(`${view.paper} ${t(`drawing.pdf.${view.orientation}`).toLowerCase()}`), box.x + box.w * columns[3], y)
    y += row
  })
  return y
}

function drawCoverLegend(doc: JsPDF, legend: LegendEntry[], box: { x: number; y: number; w: number; h: number }, big: boolean) {
  if (legend.length === 0 || box.h < 12) return
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(big ? 9 : 8)
  doc.setTextColor('#1b1712')
  doc.text(pdfText(t('drawing.pdf.legend')), box.x, box.y + 3)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(big ? 7.5 : 6.5)
  const rowHeight = big ? 4.6 : 4
  const rows = Math.max(1, Math.floor((box.h - 8) / rowHeight))
  const columns = Math.max(1, Math.min(3, Math.floor(box.w / 45)))
  const columnWidth = box.w / columns
  legend.slice(0, rows * columns).forEach((entry, i) => {
    const x = box.x + Math.floor(i / rows) * columnWidth
    const y = box.y + 8 + (i % rows) * rowHeight
    drawLegendSwatch(doc, entry, x, y - 1)
    doc.setTextColor('#332d25')
    const label: string[] = doc.splitTextToSize(pdfText(entry.label), columnWidth - 9)
    doc.text(label[0] ?? '', x + 8, y)
  })
}

/** The team's logo as a PNG data URL (jsPDF reads PNG and JPEG; the logo may be SVG or WebP), or null when it cannot be read. */
export async function loadLogo(url: string | null | undefined): Promise<Signature['logo']> {
  if (!url) return null
  try {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = url
    await image.decode()
    const width = image.naturalWidth || 400
    const height = image.naturalHeight || 200
    const k = Math.min(1, 800 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * k)
    canvas.height = Math.round(height * k)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return { data: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
  } catch (error) {
    console.warn(error)
    return null
  }
}
