import { Link } from '@inertiajs/react'
import { Box } from 'lucide-react'
import EditorPresence from '@/collab/presence/EditorPresence'
import { Tooltip } from '@/components/ui/Tooltip'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { HEADER_ACTIONS } from '@/map/panels'

/** What a first visit needs at hand: who is here, talking, sharing, help. The rest waits in the workshop. */
const SIMPLE = new Set(['read-only-notice', 'transfer-notice', 'chat', 'share', 'help'])

/** Top right: the people of the map and what one does with them; the header's own actions, fewer in Simple. */
export function Corner({ simple }: { simple: boolean }) {
  const { map } = useEditor()
  const actions = [...HEADER_ACTIONS].filter((a) => !simple || SIMPLE.has(a.id)).sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
  return (
    <div className="studio-corner pointer-events-auto flex shrink-0 items-center gap-1">
      <EditorPresence />
      <Tooltip content={t('studio.notebook.in_3d')} side="bottom">
        <Link href={`/maps/${map.id}/relief`} aria-label={t('studio.notebook.in_3d')} className="grid h-11 w-11 place-items-center rounded-full text-prune-700 hover:bg-white">
          <Box className="h-5 w-5" aria-hidden />
        </Link>
      </Tooltip>
      {actions.map((a) => <a.component key={a.id} />)}
    </div>
  )
}
