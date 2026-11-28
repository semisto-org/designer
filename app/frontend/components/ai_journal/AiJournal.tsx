import { Link } from '@inertiajs/react'
import { AlertTriangle, Apple, Bot, Camera, Check, Eye, FileText, Layers, ListChecks, MapPin, NotebookPen, PencilLine, Plane, Sparkles, ThermometerSnowflake, Trash2, Undo2, Upload, WifiOff, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { AiActionData } from '@/types/mcp'
import { localeTag } from '@/lib/locale'

type Page = { actions: AiActionData[]; nextBeforeId: number | null }

const ICONS: Record<string, typeof Bot> = {
  propose_features: Sparkles,
  propose_feature_updates: PencilLine,
  propose_deletions: Trash2,
  withdraw_draft: Undo2,
  list_features: Layers,
  get_region_layers: Layers,
  identify_at_point: MapPin,
  list_tasks: ListChecks,
  create_tasks: ListChecks,
  update_tasks: ListChecks,
  list_harvests: Apple,
  record_harvests: Apple,
  list_plant_observations: NotebookPen,
  record_plant_observations: NotebookPen,
  list_storage_readings: ThermometerSnowflake,
  record_storage_readings: ThermometerSnowflake,
  list_drone_pilots: Plane,
  list_drone_missions: Plane,
  list_documents: FileText,
  get_document: FileText,
  add_document: FileText,
  update_document: FileText,
  convert_document_to_pdf: FileText,
  list_photos: Camera,
  get_photo: Camera,
  add_photo: Camera,
  update_photos: Camera,
  update_palette_budget: NotebookPen,
  delete_photos: Camera,
  create_upload: Upload,
  attach_photos: Camera,
  attach_documents: FileText,
  import_from_url: Upload,
  delete_documents: FileText,
  prepare_offline_site: WifiOff,
}

const relative = new Intl.RelativeTimeFormat(localeTag(), { numeric: 'auto' })

export function timeAgo(iso: string): string {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]]
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return relative.format(0, 'second')
}

/** What a journal entry says the AI did, in a sentence. */
function describe(action: AiActionData): string {
  const n = (key: string) => Number(action.result[key] ?? 0)
  switch (action.tool) {
    case 'list_features': return t('ai_journal.actions.list_features', { count: n('features') })
    case 'propose_features': return t('ai_journal.actions.propose_features', { count: n('created') })
    case 'propose_sectors': return t('ai_journal.actions.propose_sectors', { count: n('created') })
    case 'propose_zones': return t('ai_journal.actions.propose_zones', { count: n('created') })
    case 'propose_feature_updates': return t('ai_journal.actions.propose_feature_updates', { count: n('created') })
    case 'propose_deletions': return t('ai_journal.actions.propose_deletions', { count: n('created') })
    case 'propose_palette': return t('ai_journal.actions.propose_palette', { count: n('created') })
    case 'propose_project_sheet': return t('ai_journal.actions.propose_project_sheet', { count: n('created') })
    case 'propose_phases': return t('ai_journal.actions.propose_phases', { count: n('created') })
    case 'propose_presentation_slides': return t('ai_journal.actions.propose_presentation_slides', { count: n('created') })
    case 'propose_bioindicators': return t('ai_journal.actions.propose_bioindicators', { count: n('created') })
    case 'propose_soil_results': return t('ai_journal.actions.propose_soil_results', { count: n('created') })
    case 'withdraw_draft': return t('ai_journal.actions.withdraw_draft', { count: n('withdrawn') })
    case 'create_tasks': return t('ai_journal.actions.create_tasks', { count: n('created') })
    case 'update_tasks': return t('ai_journal.actions.update_tasks', { count: n('updated') })
    case 'record_harvests': return t('ai_journal.actions.record_harvests', { count: n('created') })
    case 'record_plant_observations': return t('ai_journal.actions.record_plant_observations', { count: n('created') })
    case 'record_storage_readings': return t('ai_journal.actions.record_storage_readings', { count: n('created') })
    case 'update_photos': return t('ai_journal.actions.update_photos', { count: n('updated') })
    case 'update_palette_budget': return t('ai_journal.actions.update_palette_budget', { count: n('updated') })
    case 'delete_photos': return t('ai_journal.actions.delete_photos', { count: n('deleted') })
    case 'create_upload': return t('ai_journal.actions.create_upload', { count: n('prepared') })
    case 'attach_photos': return t('ai_journal.actions.attach_photos', { count: n('attached') })
    case 'attach_documents': return t('ai_journal.actions.attach_documents', { count: n('attached') })
    case 'import_from_url': return t('ai_journal.actions.import_from_url', { count: n('imported') })
    case 'rename_document_tag': return t('ai_journal.actions.rename_document_tag', { count: n('renamed') })
    case 'mark_for_deliverable': return t('ai_journal.actions.mark_for_deliverable', { count: n('changed') })
    case 'delete_documents': return t('ai_journal.actions.delete_documents', { count: n('deleted') })
    default: return t(`ai_journal.actions.${action.tool}`)
  }
}

/**
 * « Journal IA »: every MCP call made on this map, for its owner. A view of
 * the project (« Carte ▾ › Journal IA », pages/maps/ai_journals/show).
 */
export function AiJournal({ mapId }: { mapId: number }) {
  const [actions, setActions] = useState<AiActionData[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  const load = useCallback(async (before?: number) => {
    try {
      const page = await api<Page>(`/maps/${mapId}/ai_actions${before ? `?before_id=${before}` : ''}`)
      setActions((current) => (before ? [...current, ...page.actions] : page.actions))
      setNext(page.nextBeforeId)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [mapId])

  useEffect(() => { void load() }, [load])

  return (
    <div className="space-y-4">
      <p className="text-sm text-loam-600">{t('ai_journal.intro')}</p>
      {state === 'loading' && <p className="text-sm text-loam-500">{t('common.loading')}</p>}
      {state === 'error' && <p className="text-sm text-clay-500">{t('ai_journal.error')}</p>}
      {state === 'ready' && actions.length === 0 && (
        <div className="rounded-lg border border-dashed border-loam-300 p-4 text-sm text-loam-500">
          <p>{t('ai_journal.empty')}</p>
        </div>
      )}
      {actions.length > 0 && (
        <ol className="space-y-3">
          {actions.map((action) => {
            const Icon = action.status === 'error' ? AlertTriangle : ICONS[action.tool] ?? Eye
            const summary = typeof action.arguments.summary === 'string' ? action.arguments.summary : null
            return (
              <li key={action.id} className="flex gap-2.5">
                <span className={'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ' + (action.status === 'error' ? 'bg-clay-50 text-clay-500' : 'bg-prune-50 text-prune-600')}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="text-loam-800">
                    <span className="font-medium">{action.clientName || t('drafts.default_author')}</span>{' '}
                    {action.status === 'error'
                      ? t('ai_journal.refused', { tool: t(`mcp.tools.${action.tool}.title`) })
                      : describe(action)}
                  </p>
                  {action.status === 'error' && action.errorMessage && action.errorMessage !== 'internal_error' && (
                    <p className="mt-0.5 text-sm text-clay-500">{action.errorMessage}</p>
                  )}
                  {summary && <p className="mt-1 line-clamp-3 border-l-2 border-humus-200 pl-2 text-sm text-loam-600">{summary}</p>}
                  {action.outcome && <Outcome outcome={action.outcome} />}
                  <p className="mt-0.5 text-sm text-loam-400">
                    {t('ai_journal.by', { name: action.userName })} · {timeAgo(action.createdAt)}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {next && (
        <Button variant="secondary" size="sm" className="w-full" onClick={() => load(next)}>
          {t('ai_journal.more')}
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-loam-100 pt-3 text-sm text-loam-500">
        <Link href="/account/ai" className="inline-flex items-center gap-1 font-medium text-prune-600 hover:text-prune-800">
          <Bot className="h-3.5 w-3.5" />
          {t('ai_journal.connect')}
        </Link>
        <a href="/docs/mcp" className="hover:text-loam-800">{t('ai_journal.docs')}</a>
      </div>
    </div>
  )
}

function Outcome({ outcome }: { outcome: NonNullable<AiActionData['outcome']> }) {
  const items: [keyof typeof outcome, typeof Check, string][] = [
    ['active', Check, 'text-leaf-600'],
    ['rejected', X, 'text-clay-500'],
    ['draft', Sparkles, 'text-humus-600'],
    ['withdrawn', Undo2, 'text-loam-400'],
  ]
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
      {items.filter(([key]) => (outcome[key] ?? 0) > 0).map(([key, Icon, color]) => (
        <span key={key} className={'inline-flex items-center gap-1 ' + color}>
          <Icon className="h-3 w-3" />
          {t(`ai_journal.outcome.${key}`, { count: outcome[key] ?? 0 })}
        </span>
      ))}
    </p>
  )
}
