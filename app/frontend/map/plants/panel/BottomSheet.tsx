import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'

/** A slip of paper over the foot of the panel: a note to write, a planting to date. The map stays in sight beside it. */
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const from = useRef<Element | null>(null)
  useEffect(() => {
    from.current = document.activeElement
    box.current?.focus({ preventScroll: true })
    return () => { if (from.current instanceof HTMLElement && from.current.isConnected) from.current.focus({ preventScroll: true }) }
  }, [])
  return (
    <div
      ref={box}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        // Only this slip closes, not the plant's sheet under it.
        e.stopPropagation()
        e.nativeEvent.stopImmediatePropagation()
        onClose()
      }}
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-full flex-col rounded-t-2xl bg-loam-50 shadow-[0_-12px_32px_rgb(38_37_34/0.24)] outline-none"
    >
      <div className="flex items-center justify-between gap-2 pb-1 pl-4 pr-2 pt-3">
        <h3 className="font-serif text-2xl leading-tight text-loam-900">{title}</h3>
        <IconButton label={t('common.close')} onClick={onClose}><X aria-hidden /></IconButton>
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-4 text-sm">{children}</div>
    </div>
  )
}
