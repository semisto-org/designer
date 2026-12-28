import clsx from 'clsx'
import { Fragment, useMemo, type ReactNode } from 'react'
import { formatBlocks, type Mark, type Span } from './format'

const TAGS: Record<Mark, (children: ReactNode) => ReactNode> = {
  bold: (children) => <strong className="font-semibold text-loam-900">{children}</strong>,
  italic: (children) => <em>{children}</em>,
  strike: (children) => <s className="text-loam-500">{children}</s>,
  code: (children) => <code className="rounded bg-loam-100 px-1 font-mono text-[0.9em]">{children}</code>,
}

/**
 * A message with its formatting (paragraphs, lists, quotes, bold…). `render`
 * draws each stretch of plain text, to mark the mentions, the cited elements
 * and the links. Nothing is ever read as HTML.
 */
export function FormattedText({ body, render, className = 'text-sm text-loam-800' }: { body: string; render: (text: string) => ReactNode; className?: string }) {
  const blocks = useMemo(() => formatBlocks(body), [body])
  const inline = (spans: Span[]) => spans.map((span, i) => (
    <Fragment key={i}>{span.marks.reduceRight<ReactNode>((inner, mark) => TAGS[mark](inner), span.marks.includes('code') ? span.text : render(span.text))}</Fragment>
  ))
  return (
    <div className={clsx('space-y-1.5 break-words', className)}>
      {blocks.map((block, i) => {
        if (block.kind === 'text') return <p key={i} className="whitespace-pre-wrap">{inline(block.spans)}</p>
        if (block.kind === 'quote') return <blockquote key={i} className="whitespace-pre-wrap border-l-2 border-loam-300 pl-3 text-loam-600">{inline(block.spans)}</blockquote>
        const items = block.items.map((item, j) => <li key={j} className="pl-0.5 marker:text-loam-500">{inline(item)}</li>)
        return block.kind === 'bullets'
          ? <ul key={i} className="list-disc space-y-0.5 pl-5">{items}</ul>
          : <ol key={i} start={block.start} className="list-decimal space-y-0.5 pl-6">{items}</ol>
      })}
    </div>
  )
}
