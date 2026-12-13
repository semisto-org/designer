import { BookOpen, Download, FileJson, FileText, Network, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t } from '@/lib/i18n'
import { RevealLabel } from '@/components/ui/RevealLabel'
import { useEditor } from '@/map/editor/EditorContext'
import { deferred } from '@/map/panels/deferred'

// The PDF maker and the offline site are fetched when first asked for.
const PdfExportPanel = deferred<{ onClose: () => void; initialKind?: 'plan' | 'book' | 'master' | 'set'; initialPlantList?: boolean }>(() => import('@/map/drawing/PdfExportPanel').then((m) => ({ default: m.PdfExportPanel })), 'none')
const OfflineSiteDialog = deferred<{ mapId: number; onClose: () => void }>(() => import('@/map/drawing/OfflineSiteDialog').then((m) => ({ default: m.OfflineSiteDialog })), 'none')

/**
 * `?export=plan` or `?export=book` (the links an AI gives through the MCP)
 * opens the PDF plan ready to make, as one plan, a book of sheets or
 * (`?export=master_plan`) the « Plan directeur », or (`?export=set`) the
 * « Jeu de plans » with its saved views; `&plant_list=1` ticks
 * « Numéroter les plantes et joindre leur liste ».
 */
function exportFromUrl(): { kind: 'plan' | 'book' | 'master_plan' | 'set'; plantList: boolean } | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const value = url.searchParams.get('export')
  if (!value) return null
  const plantList = url.searchParams.get('plant_list') === '1'
  url.searchParams.delete('export')
  url.searchParams.delete('plant_list')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  return value === 'plan' || value === 'book' || value === 'master_plan' || value === 'set' ? { kind: value, plantList } : null
}

function MenuItem({ icon: Icon, label, hint, badge, href, onClick }: {
  icon: typeof Download; label: string; hint: string; badge?: string; href?: string; onClick?: () => void
}) {
  const body = (
    <>
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-loam-500" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium text-loam-900">
          {label}
          {badge && <span className="rounded-full bg-humus-100 px-1.5 py-0.5 text-[11px] font-semibold text-humus-700">{badge}</span>}
        </span>
        <span className="block text-xs text-loam-500">{hint}</span>
      </span>
    </>
  )
  const className = 'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-loam-100'
  if (href) {
    return <a role="menuitem" href={href} download className={className} onClick={onClick}>{body}</a>
  }
  return <button role="menuitem" type="button" className={className} onClick={onClick}>{body}</button>
}

/**
 * "Exporter" in the editor's top bar: the plan at scale (PDF, paid plans),
 * the map as an offline website (every plan: nothing is taken hostage) and
 * the GeoJSON of the design. Sensitive networks stay out unless an editor
 * asks for them explicitly.
 */
export default function ExportMenu() {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const [asked] = useState(exportFromUrl)
  const [pdfOpen, setPdfOpen] = useState(asked != null)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const geojson = `/maps/${editor.map.id}/export.geojson`

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('drawing.export.button')}
        className="group hidden h-8 items-center rounded-lg px-2 text-sm md:flex font-medium text-loam-700 ring-1 ring-inset ring-loam-200 hover:bg-loam-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600"
      >
        <Download className="h-4 w-4" />
        <RevealLabel>{t('drawing.export.button')}</RevealLabel>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1rem)] rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-loam-200">
          <MenuItem icon={BookOpen} label={t('dossier.open')} hint={t('dossier.open_hint')} onClick={() => { setOpen(false); window.open(`/maps/${editor.map.id}/dossier`, '_blank', 'noopener') }} />
          <MenuItem
            icon={FileText}
            label={t('drawing.export.pdf')}
            hint={t('drawing.export.pdf_hint')}
            badge={editor.entitlements.pdfExport ? undefined : t('drawing.export.paid')}
            onClick={() => {
              setOpen(false)
              setPdfOpen(true)
            }}
          />
          <MenuItem
            icon={WifiOff}
            label={t('offline_site.menu.label')}
            hint={t('offline_site.menu.hint')}
            onClick={() => {
              setOpen(false)
              setOfflineOpen(true)
            }}
          />
          <MenuItem icon={FileJson} label={t('drawing.export.geojson')} hint={t('drawing.export.geojson_hint')} href={geojson} onClick={() => setOpen(false)} />
          {editor.canEdit && (
            <MenuItem
              icon={Network}
              label={t('drawing.export.geojson_networks')}
              hint={t('drawing.export.geojson_networks_hint')}
              href={`${geojson}?networks=1`}
              onClick={() => setOpen(false)}
            />
          )}
        </div>
      )}
      {pdfOpen && <PdfExportPanel initialKind={asked?.kind === 'book' ? 'book' : asked?.kind === 'master_plan' ? 'master' : asked?.kind === 'set' ? 'set' : 'plan'} initialPlantList={asked?.plantList} onClose={() => setPdfOpen(false)} />}
      {offlineOpen && <OfflineSiteDialog mapId={editor.map.id} onClose={() => setOfflineOpen(false)} />}
    </div>
  )
}
