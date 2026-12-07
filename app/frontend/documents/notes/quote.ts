import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { NoteRect } from './types'

type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean }

/**
 * The words of a PDF page that fall inside a box (fractions of the page):
 * what the note is about, kept with it so that a reader, and the AI, know
 * the passage without the page. Empty for a scanned page.
 */
export async function quoteInside(pdf: PDFDocumentProxy, number: number, rect: NoteRect): Promise<string | null> {
  try {
    const page = await pdf.getPage(number)
    const viewport = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const words: string[] = []
    for (const raw of content.items) {
      const item = raw as TextItem
      if (!('str' in item) || !item.str.trim()) { if (item.hasEOL && words.length) words.push('\n'); continue }
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
      const height = Math.abs(item.height || item.transform[3]) || 10
      // The middle of the item's line, in fractions of the page.
      const cx = (x + item.width / 2) / viewport.width
      const cy = (y - height / 2) / viewport.height
      const inside = cx >= rect.x && cx <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h
      // A long line crossing the box: keep it when the box covers its start or end.
      const startIn = x / viewport.width >= rect.x && x / viewport.width <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h
      if (inside || startIn) words.push(item.str)
      if (item.hasEOL && words.length) words.push('\n')
    }
    const text = words.join(' ').replace(/ *\n */g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim()
    return text ? text.slice(0, 2000) : null
  } catch {
    return null
  }
}
