import clsx from 'clsx'
import { Archive } from 'lucide-react'
import { IconButton } from '@/components/ui/IconButton'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { usePhases } from './store'

/**
 * « Phase en cours · Avant-projet », on a map without the design steps (see
 * map/editor/designSteps): the thread of a professional's project, at the
 * top of the rail and of the phone's list of tools. A click opens « Phases
 * du projet ».
 */
export function CurrentPhase({ collapsed = false, onOpen, className }: { collapsed?: boolean; onOpen: () => void; className?: string }) {
  const editor = useEditor()
  // Brought by the page (PhaseOverlay), then as « Phases du projet » reads or renames it.
  const name = usePhases((s) => (s.mapId === editor.map.id ? s.current : ''))
  const open = editor.activePanel === 'design-phases'
  if (!name) return null
  if (collapsed) {
    return (
      <div className={clsx('flex justify-center', className)}>
        <IconButton size="sm" label={`${t('design_phases.in_progress')} : ${name}`} pressed={open} onClick={onOpen} className="text-prune-700">
          <Archive />
        </IconButton>
      </div>
    )
  }
  return (
    <div className={className}>
      <RowButton aria-pressed={open} onClick={onOpen} className="!items-center bg-prune-50 px-3 py-2 ring-1 ring-prune-200 hover:bg-prune-100">
        <Archive className="h-4 w-4 shrink-0 text-prune-700" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-loam-600">{t('design_phases.in_progress')}</span>
          <span className="block truncate font-serif text-lg leading-tight text-prune-900" title={name}>{name}</span>
        </span>
      </RowButton>
    </div>
  )
}
