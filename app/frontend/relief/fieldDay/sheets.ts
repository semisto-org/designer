// The two sides of the notebook page, ready to look at, to print or to keep
// in the phone as a PDF that opens without a connection.

import qrcode from 'qrcode-generator'
import { backPages, frontPage, SHEET, type PageInput } from './page.ts'
import { drawPage, measureText, readyFonts } from './pagePen.ts'
import { deflated, pdfOf, rowsOf, type Picture } from './pdf.ts'
import { idsText } from './runs.ts'
import { pageWords } from './words.ts'
import type { StakingPage } from './types.ts'

/** The address of the page itself: scanned on paper, it opens the stakes again. */
export function pageUrl(mapId: number, { staking, day }: Pick<StakingPage, 'staking' | 'day'>): string {
  const { a, b } = staking.fixed
  const query = new URLSearchParams({ features: idsText(staking.features.map((f) => f.id)), spacing: String(staking.spacing), on: day, ...(staking.part ? { part: String(staking.part.n) } : {}), ...(a && b ? { a: a.key, b: b.key } : {}) })
  // A comma is as good as « %2C » there, and three times shorter on the printed code.
  return `/maps/${mapId}/staking?${query.toString().replaceAll('%2C', ',').replaceAll('%3A', ':')}`
}

function codeOf(text: string): boolean[][] {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  const count = code.getModuleCount()
  return Array.from({ length: count }, (_, r) => Array.from({ length: count }, (_, c) => code.isDark(r, c)))
}

export async function drawSheets(map: { id: number; name: string }, page: StakingPage): Promise<HTMLCanvasElement[]> {
  await readyFonts()
  const input: PageInput = {
    staking: page.staking, sketch: page.sketch, // The first step of the work is already to check the two fixed points.
    doubts: page.doubts.filter((doubt) => doubt.key !== 'fixed'), words: pageWords(page, map.name),
    code: codeOf(`${window.location.origin}${pageUrl(map.id, page)}`),
  }
  return [frontPage(input, measureText), ...backPages(input, measureText)].map((side) => drawPage(side))
}

const slug = (text: string) => text.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60)

/** Exact where the browser can pack it, a photograph's way on an older one. */
async function pictureOf(sheet: HTMLCanvasElement): Promise<Picture> {
  const { width, height } = sheet
  if (typeof CompressionStream !== 'undefined') {
    const { data } = sheet.getContext('2d')!.getImageData(0, 0, width, height)
    return { width, height, filter: 'FlateDecode', bytes: await deflated(rowsOf(data, width, height)) }
  }
  const photo = await new Promise<Blob | null>((done) => sheet.toBlob(done, 'image/jpeg', 0.92))
  if (!photo) throw new Error('This browser gave no picture of the page')
  return { width, height, filter: 'DCTDecode', bytes: new Uint8Array(await photo.arrayBuffer()) }
}

export async function sheetsPdf(sheets: readonly HTMLCanvasElement[], title: string): Promise<File> {
  const pictures: Picture[] = []
  for (const sheet of sheets) pictures.push(await pictureOf(sheet))
  return new File([pdfOf(pictures, { ...SHEET, title })], `${slug(title) || 'page'}.pdf`, { type: 'application/pdf' })
}

/** On a tablet or a phone, through the system's own sheet (Files, Books, a message); elsewhere, a download. False when put away. */
export async function handOver(file: File, touch: boolean): Promise<boolean> {
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name })
      return true
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return true
}
