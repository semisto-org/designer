import { useEffect, useState } from 'react'
import { diffLines, toLines, type TextDiff, type TextLine } from './textDiff'

/** How the two versions are read: a PDF's text, page by page, or a text file. */
export type DiffSource = 'pdf' | 'text'

export type VersionDiffState =
  | { status: 'loading' }
  | { status: 'ready'; diff: TextDiff }
  /** One of the files has no text to read (a scanned PDF, an image). */
  | { status: 'no_text' }
  | { status: 'too_many' }
  | { status: 'failed' }

type TextItem = { str?: string; hasEOL?: boolean }

async function pdfLines(url: string): Promise<TextLine[]> {
  const { openPdfUrl } = await import('@/map/plan_images/pdf')
  const pdf = await openPdfUrl(url)
  try {
    const lines: TextLine[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      const text = (content.items as TextItem[]).map((item) => (item.str ?? '') + (item.hasEOL ? '\n' : '')).join('')
      lines.push(...toLines(text, number))
    }
    return lines
  } finally {
    void pdf.loadingTask.destroy()
  }
}

async function textLines(url: string): Promise<TextLine[]> {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return toLines(await response.text())
}

/**
 * The words that changed between the document as it is and a proposed
 * version, read in the browser (pdf.js for a PDF): nothing is sent anywhere.
 */
export function useVersionDiff(currentUrl: string | null, proposedUrl: string | null, source: DiffSource | null): VersionDiffState {
  const [state, setState] = useState<VersionDiffState>({ status: 'loading' })
  useEffect(() => {
    if (!currentUrl || !proposedUrl || !source) return
    let live = true
    setState({ status: 'loading' })
    const read = source === 'pdf' ? pdfLines : textLines
    Promise.all([read(currentUrl), read(proposedUrl)])
      .then(([before, after]) => {
        if (!live) return
        if (!before.length || !after.length) return setState({ status: 'no_text' })
        const diff = diffLines(before, after)
        setState(diff ? { status: 'ready', diff } : { status: 'too_many' })
      })
      .catch(() => live && setState({ status: 'failed' }))
    return () => { live = false }
  }, [currentUrl, proposedUrl, source])
  return state
}

const TEXT_FILE = /\.(md|markdown|txt)$/i

/**
 * How a proposal is compared with the document: two PDFs or two images side
 * by side, a text file with its changes in place, or the proposal alone when
 * it is another kind of file. `source` says where the words come from.
 */
export function compareMode(doc: { preview: string | null; previewUrl: string | null; filename: string | null; markdown: boolean }, version: { preview: string | null; filename: string | null }) {
  if (doc.preview === 'pdf' && version.preview === 'pdf' && doc.previewUrl) return { view: 'pdf', source: 'pdf' } as const
  if (doc.preview === 'image' && version.preview === 'image' && doc.previewUrl) return { view: 'image', source: null } as const
  if ((doc.markdown || TEXT_FILE.test(doc.filename ?? '')) && TEXT_FILE.test(version.filename ?? '')) return { view: 'text', source: 'text' } as const
  return { view: 'single', source: null } as const
}

export type CompareMode = ReturnType<typeof compareMode>
