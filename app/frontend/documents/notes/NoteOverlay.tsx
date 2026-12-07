import clsx from 'clsx'
import { useRef, useState, type PointerEvent } from 'react'
import { NumberPin } from '@/components/ui/NumberPin'
import { t } from '@/lib/i18n'
import type { DocumentNotes } from './useDocumentNotes'
import type { NoteRect } from './types'

/** A tap without a drag (a phone): a box of this size around the finger. */
const TAP_BOX = { w: 0.3, h: 0.06 }

const clamp = (v: number) => Math.min(1, Math.max(0, v))

function boxStyle(rect: NoteRect) {
  return { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }
}

/**
 * The notes of one PDF page, drawn over it: a highlighted box per note with
 * its number (pressed, it opens the note beside the page), and, while the
 * person is « Commenter », the box they draw around a passage.
 */
export function NoteOverlay({ page, notes, onDrawn }: {
  page: number
  notes: DocumentNotes
  onDrawn: (rect: NoteRect) => void
}) {
  const layer = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState<{ x: number; y: number } | null>(null)
  const [box, setBox] = useState<NoteRect | null>(null)

  function at(event: PointerEvent) {
    const bounds = layer.current!.getBoundingClientRect()
    return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) }
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    if (!notes.drawing) return
    event.preventDefault()
    layer.current!.setPointerCapture(event.pointerId)
    const point = at(event)
    setStart(point)
    setBox({ x: point.x, y: point.y, w: 0, h: 0 })
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!start) return
    const point = at(event)
    setBox({ x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), w: Math.abs(point.x - start.x), h: Math.abs(point.y - start.y) })
  }

  function up() {
    if (!start || !box) return
    let rect = box
    if (rect.w < 0.02 || rect.h < 0.01) {
      rect = { x: clamp(start.x - TAP_BOX.w / 2), y: clamp(start.y - TAP_BOX.h / 2), w: TAP_BOX.w, h: TAP_BOX.h }
      rect = { ...rect, w: Math.min(rect.w, 1 - rect.x), h: Math.min(rect.h, 1 - rect.y) }
    }
    setStart(null)
    setBox(null)
    onDrawn(rect)
  }

  const draft = notes.draft?.page === page ? notes.draft.rect : null
  const shown = notes.visible.filter((n) => n.page === page)

  return (
    <div
      ref={layer}
      className={clsx('absolute inset-0', notes.drawing && 'cursor-crosshair touch-none')}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { setStart(null); setBox(null) }}
    >
      {shown.map((note) => {
        const selected = notes.selectedId === note.id
        const resolved = !!note.resolvedAt
        const number = notes.numbers.get(note.id)
        return (
          <div key={note.id} className="pointer-events-none absolute" style={boxStyle(note.rect)} data-note={note.id}>
            <div className={clsx(
              'h-full w-full rounded-sm transition-colors duration-200',
              resolved ? 'border border-dashed border-leaf-500/70 bg-leaf-200/20'
                : selected ? 'bg-prune-200/30 ring-2 ring-prune-600' : 'bg-humus-200/40 ring-2 ring-humus-500/80',
            )} />
            <NumberPin
              number={number ?? ''}
              label={t('documents.notes.pin', { number: number ?? '' })}
              tone={resolved ? 'leaf' : selected ? 'prune' : 'humus'}
              pressed={selected}
              onClick={(event) => { event.stopPropagation(); notes.select(selected ? null : note.id) }}
              onPointerDown={(event) => event.stopPropagation()}
              className={clsx('pointer-events-auto absolute -top-3.5', note.rect.x > 0.03 ? '-left-3.5' : 'left-1')}
            />
          </div>
        )
      })}
      {draft && <div className="pointer-events-none absolute rounded-sm border-2 border-dashed border-prune-600 bg-prune-200/30" style={boxStyle(draft)} />}
      {box && <div className="pointer-events-none absolute rounded-sm border-2 border-dashed border-prune-600 bg-prune-200/20" style={boxStyle(box)} />}
    </div>
  )
}
