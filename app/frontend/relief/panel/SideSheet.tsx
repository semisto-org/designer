import clsx from 'clsx'
import { ArrowLeft, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'

/** The sheet on the right of the 3D view, at the foot of a phone: « Ajouter », « Variantes ». Escape closes it. */
export function SideSheet({ title, onBack, onClose, bodyClass, children }: {
  title: string
  onBack?: () => void
  onClose: () => void
  bodyClass?: string
  children: ReactNode
}) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A dialog over the sheet (« Un retour ? », the suggestions) keeps its own Escape.
      if (event.key === 'Escape' && !document.querySelector('dialog[open], [aria-modal="true"]')) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <section
      role="dialog" aria-label={title}
      className="absolute inset-x-0 bottom-0 z-30 flex h-[66dvh] flex-col rounded-t-3xl bg-paper shadow-2xl ring-1 ring-loam-200 sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:h-auto sm:w-92 sm:rounded-2xl"
    >
      <header className="flex shrink-0 items-center gap-1 pb-1.5 pl-4 pr-2 pt-2.5">
        {onBack && <IconButton className="-ml-2.5" label={t('relief_panel.add.back')} onClick={onBack}><ArrowLeft /></IconButton>}
        <h2 className="min-w-0 flex-1 font-serif text-2xl leading-tight text-loam-900">{title}</h2>
        <IconButton label={t('common.close')} onClick={onClose}><X /></IconButton>
      </header>
      <div className={clsx('flex min-h-0 flex-1 flex-col px-4 pb-3', bodyClass)}>{children}</div>
    </section>
  )
}
