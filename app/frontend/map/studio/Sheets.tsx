import { Pin, PinOff, X } from 'lucide-react'
import { useEffect } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useEditor } from '@/map/editor/EditorContext'
import { ZoneCard } from '@/map/layout/ZoneLayer'
import { PRIORITY } from '@/map/layout/zones'
import { MODAL_PANEL_QUERY, type EditorPanel } from '@/map/panels/registry'
import { pin, studioStore, useStudio } from './store'

/**
 * The open sheet, on the left of the land. In the workshop it can be pinned:
 * the next one then opens on the right, and both stay.
 */
export function Sheets({ panels, simple }: { panels: EditorPanel[]; simple: boolean }) {
  const { activePanel, openPanel } = useEditor()
  const wide = useMediaQuery(MODAL_PANEL_QUERY)
  const pinnedId = useStudio((s) => (simple ? null : s.pinned))
  const active = panels.find((p) => p.id === activePanel)
  const pinned = panels.find((p) => p.id === pinnedId)
  useEffect(() => { if (activePanel) studioStore.set({ drawerOpen: false, finderOpen: false, outsideOpen: false, compartment: null }) }, [activePanel])
  const unpin = () => pin(null)

  return (
    <>
      {pinned && <Sheet key={pinned.id} panel={pinned} side="left" pinned onPin={() => { unpin(); openPanel(pinned.id) }} onClose={unpin} />}
      {active && active.id !== pinned?.id && (active.modal && wide ? (
        <Dialog open size="wide" title={t(active.label)} onClose={() => openPanel(null)}>
          <div data-editor-panel={active.id}><active.component /></div>
        </Dialog>
      ) : (
        <Sheet
          key={active.id} panel={active} side={pinned ? 'right' : 'left'} onClose={() => openPanel(null)}
          onPin={simple || pinned ? undefined : () => { pin(active.id); openPanel(null) }}
        />
      ))}
    </>
  )
}

function Sheet({ panel, side, pinned, onPin, onClose }: { panel: EditorPanel; side: 'left' | 'right'; pinned?: boolean; onPin?: () => void; onClose: () => void }) {
  return (
    <ZoneCard id={pinned ? 'panel-pinned' : 'panel'} zone={side} priority={PRIORITY.panel} className="max-h-full">
      <section data-editor-panel={panel.id} className="studio-card flex min-h-0 w-80 flex-col min-[1700px]:w-96 !p-0">
        <header className="flex items-center justify-between gap-1 py-2.5 pl-5 pr-2.5">
          <h2 className="min-w-0 font-serif text-2xl text-prune-800">{t(panel.label)}</h2>
          <span className="flex">
            {onPin && <IconButton label={pinned ? t('studio.sheet.unpin') : t('studio.sheet.pin')} pressed={pinned} onClick={onPin}>{pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}</IconButton>}
            <IconButton label={t('common.close')} onClick={onClose}><X aria-hidden /></IconButton>
          </span>
        </header>
        <div className="min-h-0 overflow-y-auto px-5 pb-5"><panel.component /></div>
      </section>
    </ZoneCard>
  )
}
