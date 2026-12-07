import clsx from 'clsx'
import type { DiffPart } from './textDiff'

const words = (text: string) => text.split(/(\s+)/)

/** A long unchanged run, cut to the words around the change. */
function shorten(text: string, first: boolean, last: boolean, keep = 8) {
  const tokens = words(text)
  const count = tokens.filter((w) => w.trim()).length
  if (count <= keep * 2) return text
  const head = tokens.slice(0, keep * 2).join('')
  const tail = tokens.slice(-keep * 2).join('')
  if (first) return `… ${tail.trimStart()}`
  if (last) return `${head.trimEnd()} …`
  return `${head.trimEnd()} … ${tail.trimStart()}`
}

/**
 * Removed words struck through on clay, added words on leaf, as on a
 * proofread page; the unchanged words around them stay plain, cut short
 * when `compact`.
 */
export function ChangeText({ parts, compact = false, className }: { parts: DiffPart[]; compact?: boolean; className?: string }) {
  return (
    <span className={clsx('whitespace-pre-wrap break-words', className)}>
      {(compact ? parts.map((p) => ({ ...p, text: p.text.replace(/\s*\n\s*/g, ' ') })) : parts).map((part, i) => {
        if (part.op === 'eq') return <span key={i}>{compact ? shorten(part.text, i === 0, i === parts.length - 1) : part.text}</span>
        if (part.op === 'del') return <del key={i} className="rounded bg-clay-100 px-0.5 text-clay-800 decoration-clay-700">{part.text}</del>
        return <ins key={i} className="rounded bg-leaf-100 px-0.5 text-leaf-900 no-underline">{part.text}</ins>
      })}
    </span>
  )
}
