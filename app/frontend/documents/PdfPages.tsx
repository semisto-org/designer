import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '@/lib/i18n'
import { NoteOverlay } from '@/documents/notes/NoteOverlay'
import { quoteInside } from '@/documents/notes/quote'
import type { DocumentNotes } from '@/documents/notes/useDocumentNotes'

/**
 * The pages of a PDF, one under the other, drawn by pdf.js as they scroll
 * into view: the same on a computer and on a phone (whose browsers often
 * cannot show a PDF inside a page).
 */
export function PdfPages({ url, title, notes, goTo }: {
  url: string
  title: string
  notes?: DocumentNotes
  /** A page to bring into view (a change chosen in « Comparer »); `at` makes the same page asked twice move again. */
  goTo?: { page: number; at: number } | null
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | null = null
    setPdf(null)
    setFailed(false)
    import('@/map/plan_images/pdf')
      .then(({ openPdfUrl }) => openPdfUrl(url))
      .then((doc) => {
        loaded = doc
        if (cancelled) void doc.loadingTask.destroy()
        else setPdf(doc)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      void loaded?.loadingTask.destroy()
    }
  }, [url])

  useEffect(() => {
    if (!goTo || !pdf || !box.current) return
    const page = box.current.querySelector<HTMLElement>(`[data-page="${goTo.page}"]`)
    if (page) box.current.scrollTo({ top: Math.max(0, page.offsetTop - 8), behavior: 'smooth' })
  }, [goTo, pdf, width])

  // A note chosen beside the pages (or by a link) comes into view.
  const focus = notes?.focus
  useEffect(() => {
    if (!focus || !pdf || !box.current || !notes) return
    const note = notes.notes.find((n) => n.id === focus.id)
    const page = note && box.current.querySelector<HTMLElement>(`[data-page="${note.page}"]`)
    if (!note || !page) return
    const top = page.offsetTop + note.rect.y * page.offsetHeight - box.current.clientHeight / 3
    box.current.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, pdf, width])

  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} className="relative h-full w-full overflow-y-auto overscroll-contain" aria-label={title}>
      {failed && <p className="p-6 text-center text-loam-200">{t('documents.viewer.pdf_failed')}</p>}
      {!pdf && !failed && (
        <p className="flex h-full items-center justify-center gap-2 text-loam-200"><Loader2 className="h-5 w-5 animate-spin" />{t('documents.viewer.loading')}</p>
      )}
      {pdf && width > 0 && (
        <div className="mx-auto flex max-w-4xl flex-col gap-3 py-1">
          {Array.from({ length: pdf.numPages }, (_, i) => (
            <PdfPage key={i} pdf={pdf} number={i + 1} width={Math.min(width - 8, 896)}>
              {notes?.enabled && (
                <NoteOverlay page={i + 1} notes={notes}
                  onDrawn={(rect) => void quoteInside(pdf, i + 1, rect).then((quote) => notes.drawn({ page: i + 1, rect, quote }))} />
              )}
            </PdfPage>
          ))}
        </div>
      )}
    </div>
  )
}

function PdfPage({ pdf, number, width, children }: { pdf: PDFDocumentProxy; number: number; width: number; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ratio, setRatio] = useState(1.414)
  const [visible, setVisible] = useState(number === 1)

  useEffect(() => {
    const element = canvas.current
    if (!element || visible) return
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { rootMargin: '600px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible || !canvas.current) return
    let cancelled = false
    let task: { cancel: () => void } | null = null
    void pdf.getPage(number).then((page) => {
      if (cancelled || !canvas.current) return
      const base = page.getViewport({ scale: 1 })
      setRatio(base.height / base.width)
      const scale = (width / base.width) * Math.min(window.devicePixelRatio || 1, 2)
      const viewport = page.getViewport({ scale })
      const element = canvas.current
      element.width = Math.round(viewport.width)
      element.height = Math.round(viewport.height)
      const context = element.getContext('2d')!
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, element.width, element.height)
      const render = page.render({ canvas: element, canvasContext: context, viewport })
      task = render
      render.promise.catch(() => undefined)
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, number, width, visible])

  return (
    <div className="relative mx-auto" style={{ width, height: Math.round(width * ratio) }} data-page={number}>
      <canvas
        ref={canvas}
        aria-label={t('documents.viewer.page', { number })}
        className="block bg-white shadow-lg"
        style={{ width, height: Math.round(width * ratio) }}
      />
      {children}
    </div>
  )
}
